<?php
// =====================================================
// PUBLICAR — Juventude Sport Campinense
// =====================================================
// Recebe o conteúdo do painel e grava-o em data/db.json, que é o que as
// páginas públicas leem.
//
// O painel envia sempre tudo, mesmo o que não mexeu. Por isso a
// verificação não é "pode publicar?" mas "pode alterar cada uma das áreas
// que de facto mudaram?". Assim um perfil de Comunicação publica notícias
// sem poder tocar nos atletas, mesmo enviando o conteúdo inteiro.
// =====================================================

header('Content-Type: application/json; charset=utf-8');
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/sessao.php';
require_once __DIR__ . '/sanitizar.php';

function jsc_saida($dados, $codigo = 200) {
    http_response_code($codigo);
    echo json_encode($dados, JSON_UNESCAPED_UNICODE);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    jsc_saida(['ok' => false, 'error' => 'method not allowed'], 405);
}

$perfil = jsc_perfil_do_utilizador();
if (!$perfil) {
    jsc_saida(['ok' => false, 'error' => 'sem sessao'], 401);
}

$raw = file_get_contents('php://input');

// ---- Corpo vazio por engano, ou corpo recusado pelo servidor? -------
// As imagens do painel não são enviadas como ficheiros: ficam dentro deste
// JSON, como data: URI. Quando o conteúdo passa o post_max_size, o PHP
// descarta o corpo inteiro e o que chega aqui é uma string vazia — enquanto o
// CONTENT_LENGTH continua a anunciar o tamanho que o browser enviou.
//
// Antes, as duas situações davam a mesma resposta: "corpo vazio". Quem
// publicasse uma notícia com imagens via isso e não tinha como saber que o
// problema era o limite do servidor.
$anunciado = isset($_SERVER['CONTENT_LENGTH']) ? (int)$_SERVER['CONTENT_LENGTH'] : 0;
$recebido  = $raw === false ? 0 : strlen($raw);
if ($anunciado > 0 && $recebido < $anunciado) {
    $mb = function ($n) { return number_format($n / 1048576, 2, ',', ' ') . ' MB'; };
    jsc_saida([
        'ok'    => false,
        'error' => 'O conteudo enviado (' . $mb($anunciado) . ') foi recusado pelo servidor antes de '
                 . 'chegar aqui: excede o post_max_size, que neste alojamento esta em '
                 . (string)ini_get('post_max_size') . '. Remova ou substitua as imagens mais pesadas, '
                 . 'ou peca ao alojamento para aumentar o limite.',
        'limite' => (string)ini_get('post_max_size'),
        'enviado' => $anunciado,
        'recebido' => $recebido,
    ], 413);
}
if (!$raw) jsc_saida(['ok' => false, 'error' => 'corpo vazio'], 400);
$novos = json_decode($raw, true);
if (!is_array($novos)) jsc_saida(['ok' => false, 'error' => 'json invalido'], 400);

// ---- A confirmação de esvaziamento não é conteúdo ----------------------
// Sai do pedido aqui, antes de tudo: antes da contagem das áreas alteradas, que
// a trataria como uma área sem permissão, e antes do array_merge, que a
// gravaria dentro do data/db.json para sempre.
$confirmacao = null;
if (array_key_exists('confirmarEsvaziar', $novos)) {
    $confirmacao = $novos['confirmarEsvaziar'];
    unset($novos['confirmarEsvaziar']);
}

$antigos = [];
if (is_file(DATA_FILE)) {
    $d = json_decode(file_get_contents(DATA_FILE), true);
    if (is_array($d)) $antigos = $d;
}

// ---- Que áreas mudaram de facto? -----------------------------------
$chaves = array_unique(array_merge(array_keys($novos), array_keys($antigos)));
$alteradas = [];
foreach ($chaves as $k) {
    if ($k === 'publicadoEm') continue;   // muda sempre, não é conteúdo
    // Uma chave que NÃO vem no pedido significa "inalterada", não "alterada".
    // O array_merge mais abaixo já preserva o que lá está — a intenção está
    // escrita no comentário dele —, mas esta contagem tratava a ausência como
    // uma alteração e recusava com 403 um pedido parcial que não mudava nada.
    // Nada se perde em permissões: o que não vem no pedido não é escrito.
    if (!array_key_exists($k, $novos)) continue;
    $a = isset($antigos[$k]) ? json_encode($antigos[$k]) : null;
    $b = isset($novos[$k])   ? json_encode($novos[$k])   : null;
    if ($a !== $b) $alteradas[] = $k;
}

$permitidas = jsc_areas_permitidas();
$negadas = array_values(array_diff($alteradas, $permitidas));
if ($negadas) {
    jsc_saida([
        'ok'      => false,
        'error'   => 'sem permissao para alterar: ' . implode(', ', $negadas),
        'areas'   => $negadas,
        'perfil'  => $perfil['nome'],
    ], 403);
}

// ---- Âmbito por modalidade -----------------------------------------
// Os perfis de Futebol e Futsal só podem mexer nos registos da sua
// modalidade. Os registos que ainda não têm o campo 'modalidade' ficam
// acessíveis a ambos: essa separação só existe depois de o campo entrar
// no modelo de dados, e recusar por omissão deixaria estes perfis sem
// nada que pudessem fazer.
if (!empty($perfil['modalidade'])) {
    $mod = $perfil['modalidade'];
    $fora = [];
    foreach (['atletas', 'treinadores', 'jogos', 'escaloes'] as $seccao) {
        if (!in_array($seccao, $alteradas, true)) continue;
        foreach ([$antigos[$seccao] ?? [], $novos[$seccao] ?? []] as $lista) {
            if (!is_array($lista)) continue;
            foreach ($lista as $item) {
                if (!is_array($item) || !isset($item['modalidade'])) continue;
                if (strcasecmp((string)$item['modalidade'], $mod) !== 0) {
                    $fora[$seccao] = true;
                }
            }
        }
    }
    if ($fora) {
        jsc_saida([
            'ok'    => false,
            'error' => 'a alteração inclui registos de outra modalidade: ' . implode(', ', array_keys($fora)),
        ], 403);
    }
}

// ---- Publicar vazio por cima de conteúdo: nunca em silêncio ---------
// O painel guarda o conteúdo no localStorage do browser de quem escreve, e
// publica o que lá estiver. Se esse armazém se perder — limpeza de dados do
// site, despejo do browser, outro perfil — o painel arranca vazio, e até aqui
// um Publicar substituía o data/db.json por listas vazias sem uma pergunta:
// o único "corpo vazio" recusado era o corpo do pedido, não o conteúdo dele.
//
// Passa a ser preciso dizer explicitamente o que se está a apagar. Uma área
// que chegue vazia e que aqui esteja preenchida recusa a publicação inteira
// com 409, e o erro nomeia as áreas e quantos registos se perderiam. Para
// avançar, o pedido tem de voltar com confirmarEsvaziar a repetir exactamente
// essas áreas e essas contagens: um painel que não saiba o que lá está não as
// consegue adivinhar, e uma confirmação guardada de outra vez deixa de servir
// assim que o conteúdo mude.
//
// Uma área AUSENTE do pedido continua a querer dizer "inalterada" — é o
// array_merge lá abaixo — e não entra nesta conta. Só conta o que vem
// presente e vazio.
function jsc_vazio($v) {
    if ($v === null) return true;
    if (is_array($v))  return count($v) === 0;
    if (is_string($v)) return trim($v) === '';
    return false;   // números e booleanos são conteúdo, o zero incluído
}

function jsc_dimensao($v) {
    if ($v === null)   return 0;
    if (is_array($v))  return count($v);
    if (is_string($v)) return strlen($v);
    return 1;
}

$esvaziamentos = [];
foreach ($novos as $k => $v) {
    if ($k === 'publicadoEm') continue;
    if (!jsc_vazio($v)) continue;
    if (!array_key_exists($k, $antigos) || jsc_vazio($antigos[$k])) continue;
    $esvaziamentos[] = [
        'area'   => (string)$k,
        'antes'  => jsc_dimensao($antigos[$k]),
        'depois' => jsc_dimensao($v),
    ];
}

if ($esvaziamentos) {
    $esperado = [];
    foreach ($esvaziamentos as $e) $esperado[$e['area']] = (int)$e['antes'];
    $dado = [];
    if (is_array($confirmacao)) {
        foreach ($confirmacao as $c) {
            if (is_array($c) && isset($c['area'])) {
                $dado[(string)$c['area']] = isset($c['antes']) ? (int)$c['antes'] : -1;
            }
        }
    }
    ksort($esperado);
    ksort($dado);
    if ($dado !== $esperado) {
        $lista = [];
        foreach ($esvaziamentos as $e) $lista[] = $e['area'] . ' (' . $e['antes'] . ' -> ' . $e['depois'] . ')';
        jsc_saida([
            'ok'             => false,
            'codigo'         => 'esvaziamento',
            'error'          => 'esta publicacao deixaria vazio o que esta publicado: '
                              . implode(', ', $lista) . '. Nada foi alterado.',
            'esvaziamentos'  => $esvaziamentos,
            'palavra'        => 'APAGAR',
        ], 409);
    }
}

// ---- Textos formatados: filtrar antes de gravar ---------------------
// Privacidade e Termos são inseridos nas páginas como HTML. Sem isto,
// quem entre no painel pode pôr script no site público.
if (isset($novos['siteLegal']) && is_array($novos['siteLegal'])) {
    foreach (['privacidade', 'termos'] as $campo) {
        if (isset($novos['siteLegal'][$campo]) && is_string($novos['siteLegal'][$campo])) {
            $novos['siteLegal'][$campo] = jsc_sanitizar_html($novos['siteLegal'][$campo]);
        }
    }
}

// O título do herói e a morada são os outros dois textos do painel que chegam
// às páginas como HTML — o primeiro precisa do <span> que o CSS pinta, a
// segunda do <br> que separa a rua do código postal. Sem filtro, quem entre no
// painel punha <img onerror> no título da página inicial, e corria no browser
// de todos os visitantes: foi medido a correr antes desta linha existir.
//
// Filtro estreito, não o dos textos legais: aqui não fazem sentido ligações,
// listas nem títulos.
if (isset($novos['siteConfig']) && is_array($novos['siteConfig'])) {
    foreach (['heroTitle', 'contactAddress'] as $campo) {
        if (isset($novos['siteConfig'][$campo]) && is_string($novos['siteConfig'][$campo])) {
            $novos['siteConfig'][$campo] = jsc_sanitizar_inline($novos['siteConfig'][$campo]);
        }
    }
}

// ---- Corpo das notícias: filtrar só o que mudou ---------------------
// As notícias também vão para a página como HTML, pelo mesmo caminho.
// Mas o painel envia sempre todas, e filtrar todas reescreveria em
// silêncio o que já está escrito. Por isso só passam pelo filtro as
// notícias novas e aquelas cujo texto foi alterado.
//
// As que ficaram por tocar mantêm-se exatamente como estavam. Para as
// tratar é preciso uma migração à parte, com o impacto à vista primeiro:
// ver tools/impacto-noticias.js.
if (isset($novos['noticias']) && is_array($novos['noticias'])) {
    $antesPorId = [];
    if (isset($antigos['noticias']) && is_array($antigos['noticias'])) {
        foreach ($antigos['noticias'] as $n) {
            if (is_array($n) && isset($n['id'])) $antesPorId[(string)$n['id']] = $n;
        }
    }
    foreach ($novos['noticias'] as $i => $n) {
        if (!is_array($n) || !isset($n['resumo']) || !is_string($n['resumo'])) continue;
        $id = isset($n['id']) ? (string)$n['id'] : null;
        $antiga = ($id !== null && isset($antesPorId[$id])) ? $antesPorId[$id] : null;
        $inalterada = $antiga !== null
            && isset($antiga['resumo']) && is_string($antiga['resumo'])
            && $antiga['resumo'] === $n['resumo'];
        if ($inalterada) continue;
        $novos['noticias'][$i]['resumo'] = jsc_sanitizar_noticia($n['resumo']);
    }
}

// ---- Gravar e gerar ------------------------------------------------
// As áreas que não venham no pedido ficam como estavam. O painel envia
// sempre tudo, mas assim um pedido parcial nunca apaga o que não menciona.
$gravar = array_merge($antigos, $novos);

$dir = dirname(DATA_FILE);
if (!is_dir($dir) && !mkdir($dir, 0755, true)) {
    jsc_saida(['ok' => false, 'error' => 'nao foi possivel criar a pasta data/'], 500);
}

$bytes = json_encode($gravar, JSON_UNESCAPED_UNICODE);
if ($bytes === false) {
    jsc_saida(['ok' => false, 'error' => 'nao foi possivel converter o conteudo para JSON'], 500);
}

// ---- Uma cópia do que está, antes de lhe escrever por cima -----------
// A guarda do esvaziamento, lá em cima, só apanha o VAZIO. Uma área que
// chegue com menos registos do que os que estão publicados — 40 notícias no
// servidor, 3 no painel de um browser que perdeu o armazém — passa por ela:
// o jsc_vazio() dá falso para 3. A publicação avança, o array_merge substitui
// a chave, e os 37 que faltavam desaparecem sem ninguém ter sido avisado.
//
// Até aqui não havia de onde os recuperar. O data/publicacao/anterior/ guarda
// a geração anterior, que é o HTML, não os dados; e o "Exportar tudo" do
// painel corre no browser e depende de alguém se lembrar de o fazer.
//
// UMA CÓPIA, SUBSTITUÍDA A CADA PUBLICAÇÃO, e não um arquivo. O
// api/backup.php sabe guardar séries datadas, e de propósito não é isso que
// aqui se faz: a etiqueta 'pre-publicacao' é protegida da retenção, e o
// JSC_BK_POLITICA_APROVADA está a false, pelo que nada apaga nada. Uma cópia
// nova a cada Publicar seriam ~3 MB de datas de nascimento, encarregados e
// telefones de menores a acumular-se para sempre — exactamente a
// "responsabilidade que cresce sozinha" de que o próprio backup.php avisa.
// O que este caso precisa é de desfazer A ÚLTIMA publicação, e para isso
// basta uma cópia de tamanho constante.
//
// Reaproveita-se a biblioteca para as duas coisas que ela faz melhor: decidir
// a pasta (fora da raiz web em primeira escolha, porque isto são dados
// pessoais) e escrever com segurança — temporário, hash verificado em disco,
// e só então rename.
require_once __DIR__ . '/backup.php';

$copiaFeita = null;
if (is_file(DATA_FILE)) {
    $onde   = jsc_bk_onde();
    // AO LADO DE conteudo/, NUNCA DENTRO. Esteve dentro, e foi um erro meu
    // com consequência medida: o jsc_bk_verificar() trata todo o ficheiro de
    // conteudo/ que não esteja no manifesto como ERRO — e este nunca lá entra,
    // nem deve, porque é reescrito a cada Publicar e o manifesto regista
    // impressões digitais fixas. Resultado: a verificação nocturna passou a
    // enviar «FALHOU: 1 cópia com problema» todos os dias, por causa de um
    // ficheiro a fazer exactamente aquilo para que foi feito.
    //
    // O estrago não era perda de dados — a retenção só consulta a lista de
    // inválidas contra entradas do manifesto, e este ficheiro nunca casa com
    // nenhuma — mas um alerta que grita todos os dias é um alerta que se
    // deixa de ler, e no dia em que uma cópia a sério ficar má o e-mail é
    // igual a este.
    //
    // A pasta conteudo/ pertence ao sistema de cópias e ao seu manifesto.
    // Isto é outra coisa, com outro dono e outro ciclo de vida: não é uma
    // cópia de segurança, é a rede para desfazer a última publicação. Fica
    // fora, e a verificação de órfãos fica com a força toda.
    //
    // A pasta já existe: o jsc_bk_iniciar() logo abaixo cria-a.
    $destino = $onde['caminho'] . '/antes-do-ultimo-publicar.json';
    $erroBk = '';

    if (!jsc_bk_iniciar($onde['caminho'], $erroBk)) {
        jsc_saida(['ok' => false, 'error' => 'nao foi possivel preparar a pasta das copias de '
            . 'seguranca (' . $erroBk . '). Nada foi publicado: publicar sem conseguir guardar '
            . 'o estado anterior deixaria esta publicacao sem forma de ser desfeita.'], 500);
    }

    $atual = @file_get_contents(DATA_FILE);
    if ($atual === false) {
        jsc_saida(['ok' => false, 'error' => 'o data/db.json existe mas nao foi possivel le-lo. '
            . 'Nada foi publicado.'], 500);
    }

    // Já é esta a cópia? Então não se reescreve. Duas publicações seguidas sem
    // alterações não têm de mexer no disco.
    $iguais = is_file($destino) && @hash_file('sha256', $destino) === hash('sha256', $atual);
    if (!$iguais && !jsc_bk_escrever($destino, $atual, $erroBk)) {
        jsc_saida(['ok' => false, 'error' => 'nao foi possivel guardar a copia do conteudo atual ('
            . $erroBk . '). Nada foi publicado.'], 500);
    }
    // Onde ficou, dito de forma a ser útil sem expor o alojamento. O
    // jsc_bk_relativo() devolve o caminho absoluto quando o ficheiro está
    // fora da árvore do projeto — que é o caso normal, porque a primeira
    // escolha é fora da raiz web — e isso punha /home/<utilizador-cpanel>/…
    // na resposta da API, à vista de qualquer perfil que possa publicar. O
    // nome da conta de alojamento não é um segredo, mas é metade de um login
    // e não tem de andar aqui. Em vez disso diz-se onde está em relação à
    // pasta do site, que é o que quem o vai buscar precisa de saber.
    $copiaFeita = jsc_bk_relativo($destino);
    if (strpos($copiaFeita, '/') === 0) {
        $raiz = @realpath(JSC_BK_RAIZ);
        $real = @realpath($destino);
        $copiaFeita = ($raiz && $real && strpos($real, dirname($raiz) . '/') === 0)
            ? '../' . substr($real, strlen(dirname($raiz)) + 1)
            : basename($destino) . ' (fora da raiz web)';
    }
}

// O data/db.json e as páginas geradas movem-se juntos, numa só transação.
// Se a geração falhar, nada avança: o conteúdo antigo fica onde estava e o
// painel fica a saber. Assim nunca há dados novos com HTML antigo, nem
// metade do site publicado. Ver api/geracao.php.
require_once __DIR__ . '/geracao.php';
$pub = jsc_publicar($gravar, $bytes, $perfil['nome']);

if (!$pub['ok']) {
    jsc_saida([
        'ok'        => false,
        'error'     => 'publicacao abortada: ' . implode('; ', $pub['erros']),
        'revertido' => $pub['revertido'],
        'avisos'    => $pub['avisos'],
    ], 500);
}

jsc_saida([
    'ok'        => true,
    'savedAt'   => date('c'),
    'alteradas' => $alteradas,
    'porQuem'   => $perfil['nome'],
    'gerados'   => $pub['ficheiros'],
    'avisos'    => $pub['avisos'],
    // Onde ficou o estado anterior, para quem precisar de o ir buscar.
    'copiaAnterior' => $copiaFeita,
]);
