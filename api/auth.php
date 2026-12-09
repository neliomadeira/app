<?php
// =====================================================
// AUTENTICAÇÃO DO PAINEL — Juventude Sport Campinense
// =====================================================
// Substitui o login que era feito só em JavaScript, onde as credenciais
// ficavam no localStorage e a comparação corria no browser do visitante.
//
// Ações (?acao=...):
//   estado            GET   diz se há sessão e se é o primeiro arranque
//   criar-primeiro    POST  cria o Super Admin, só enquanto não houver nenhum
//   entrar            POST  inicia sessão
//   sair              POST  termina sessão
//   mudar-password    POST  muda a palavra-passe do próprio
//   utilizadores      GET   lista (só quem gere utilizadores)
//   criar-utilizador  POST  cria (só quem gere utilizadores)
//   apagar-utilizador POST  apaga (só quem gere utilizadores)
// =====================================================

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
require_once __DIR__ . '/sessao.php';

function jsc_responder($dados, $codigo = 200) {
    // Estado de sessão não se guarda em lado nenhum: nem no browser, nem
    // no service worker, nem num proxy pelo caminho.
    header('Cache-Control: no-store, no-cache, must-revalidate');
    header('Pragma: no-cache');
    http_response_code($codigo);
    echo json_encode($dados, JSON_UNESCAPED_UNICODE);
    exit;
}

function jsc_corpo() {
    $raw = file_get_contents('php://input');
    $d = json_decode($raw, true);
    return is_array($d) ? $d : [];
}

// A jsc_validar_password() vive agora no api/sessao.php, para a ferramenta
// de linha de comandos tools/repor-password.php usar as MESMAS regras. Uma
// cópia das regras acabaria por divergir da outra, e a divergência daria
// uma porta lateral com critério mais fraco.

function jsc_normalizar_utilizador($u) {
    $u = trim((string)$u);
    return preg_match('/^[A-Za-z0-9._-]{3,32}$/', $u) ? $u : null;
}

// Porque é que o nome não serve — e não só "não serve".
//
// A mensagem era "Nome de utilizador inválido." e mais nada. Quem escrevia
// "José" ficava a olhar: o nome parece-lhe perfeitamente válido, e é — só
// que o acento não entra, e ninguém lho dizia. O mesmo com um espaço, com
// um nome de duas letras, ou com um endereço de email colado ao campo, que
// é o engano mais comum de todos.
//
// A REGRA NÃO MUDA, e isso é de propósito. O nome de utilizador entra em
// comparações, em nomes de ficheiro de sessão e em registos: alargá-lo a
// acentos obrigaria a normalizar o Unicode em todo o lado onde hoje se
// compara com strcasecmp, e duas formas da mesma letra passariam a ser duas
// contas diferentes com o mesmo aspecto. O que muda é a explicação.
//
// Devolve null quando está bom, ou a frase a mostrar.
function jsc_erro_utilizador($cru) {
    $u = trim((string)$cru);
    $regra = 'São permitidos letras sem acentos, algarismos, ponto, hífen e underscore.';

    if ($u === '') return 'Indique um nome de utilizador.';

    // Os caracteres que não entram, nomeados um a um. É isto que faltava:
    // dizer QUAL é o caractere que está a impedir, e não que "há" um.
    $letras = preg_split('//u', $u, -1, PREG_SPLIT_NO_EMPTY);
    if ($letras === false) return 'Nome de utilizador inválido. ' . $regra;
    $maus = [];
    foreach ($letras as $c) {
        if (preg_match('/^[A-Za-z0-9._-]$/', $c)) continue;
        $nome = $c === ' ' ? 'espaço' : '«' . $c . '»';
        if (!in_array($nome, $maus, true)) $maus[] = $nome;
        if (count($maus) === 4) { $maus[] = '…'; break; }
    }
    if ($maus) {
        return 'O nome de utilizador não pode ter ' . implode(', ', $maus) . '. ' . $regra;
    }

    // Só depois o comprimento: quem escreveu "zé" tem dois problemas, e o
    // acento é o que interessa ouvir primeiro.
    $n = function_exists('mb_strlen') ? mb_strlen($u, 'UTF-8') : strlen($u);
    if ($n < 3)  return 'O nome de utilizador precisa de pelo menos 3 caracteres — este tem ' . $n . '.';
    if ($n > 32) return 'O nome de utilizador não pode passar de 32 caracteres — este tem ' . $n . '.';

    return null;
}

$acao   = isset($_GET['acao']) ? $_GET['acao'] : '';
$metodo = $_SERVER['REQUEST_METHOD'];

// ---------------------------------------------------------------
// estado — o painel chama isto ao abrir
// ---------------------------------------------------------------
if ($acao === 'estado' && $metodo === 'GET') {
    $u = jsc_utilizador();
    $perfis = [];
    foreach (jsc_perfis() as $k => $p) {
        $perfis[$k] = ['nome' => $p['nome'], 'definido' => !empty($p['permissoes'])];
    }
    jsc_responder([
        'ok'              => true,
        'primeiroArranque'=> jsc_primeiro_arranque(),
        'sessao'          => $u ? [
            'utilizador' => $u['utilizador'],
            'nome'       => $u['nome'],
            'perfil'     => $u['perfil'],
            'perfilNome' => jsc_perfis()[$u['perfil']]['nome'] ?? $u['perfil'],
            'permissoes' => jsc_perfil_do_utilizador()['permissoes'],
            'modalidade' => jsc_perfil_do_utilizador()['modalidade'],
        ] : null,
        'perfis'          => $perfis,
    ]);
}

if ($metodo !== 'POST' && $acao !== 'utilizadores') {
    jsc_responder(['ok' => false, 'error' => 'acao invalida'], 400);
}

if ($metodo === 'POST') jsc_exigir_pedido_do_painel();

// ---------------------------------------------------------------
// criar-primeiro — só funciona enquanto não existir nenhum utilizador
// ---------------------------------------------------------------
if ($acao === 'criar-primeiro') {
    if (!jsc_primeiro_arranque()) {
        jsc_responder(['ok' => false, 'error' => 'ja existe um administrador'], 409);
    }
    $b = jsc_corpo();
    $user = jsc_normalizar_utilizador(isset($b['utilizador']) ? $b['utilizador'] : '');
    $pass = isset($b['password']) ? (string)$b['password'] : '';
    $nome = trim(isset($b['nome']) ? (string)$b['nome'] : '');
    if (!$user) jsc_responder(['ok' => false, 'error' => jsc_erro_utilizador(isset($b['utilizador']) ? $b['utilizador'] : '')], 400);
    $erro = jsc_validar_password($pass);
    if ($erro) jsc_responder(['ok' => false, 'error' => $erro], 400);

    $dados = ['versao' => 1, 'utilizadores' => [[
        'utilizador' => $user,
        'nome'       => $nome !== '' ? $nome : $user,
        'perfil'     => 'super-admin',
        'hash'       => password_hash($pass, PASSWORD_BCRYPT, ['cost' => 12]),
        'criadoEm'   => date('c'),
    ]]];
    if (!jsc_gravar_utilizadores($dados)) {
        jsc_responder(['ok' => false, 'error' => 'Não foi possível gravar. Confirme que a pasta data/ tem permissão de escrita.'], 500);
    }
    jsc_sessao_iniciar();
    session_regenerate_id(true);
    $_SESSION['jsc_user']  = $user;
    // Quando esta sessão nasceu. O jsc_utilizador() compara-o com o
    // credenciaisEm da conta para fechar sessões anteriores a uma reposição.
    $_SESSION['jsc_desde'] = time();
    $p = jsc_perfis()['super-admin'];
    jsc_responder(['ok' => true, 'sessao' => [
        'utilizador' => $user, 'nome' => $dados['utilizadores'][0]['nome'], 'perfil' => 'super-admin',
        'perfilNome' => $p['nome'], 'permissoes' => $p['permissoes'], 'modalidade' => $p['modalidade'],
    ]]);
}

// ---------------------------------------------------------------
// entrar
// ---------------------------------------------------------------
if ($acao === 'entrar') {
    $b = jsc_corpo();
    $user = trim(isset($b['utilizador']) ? (string)$b['utilizador'] : '');
    $pass = isset($b['password']) ? (string)$b['password'] : '';
    if ($user === '' || $pass === '') jsc_responder(['ok' => false, 'error' => 'Indique utilizador e palavra-passe.'], 400);

    $espera = jsc_bloqueado($user);
    if ($espera > 0) {
        jsc_responder(['ok' => false, 'error' => 'Demasiadas tentativas. Tente daqui a ' . ceil($espera / 60) . ' minuto(s).'], 429);
    }

    $d = jsc_ler_utilizadores();
    $encontrado = null;
    if ($d) foreach ($d['utilizadores'] as $u) {
        if (strcasecmp($u['utilizador'], $user) === 0) { $encontrado = $u; break; }
    }

    // Verificar sempre um hash, exista ou não o utilizador, para o tempo de
    // resposta não revelar quais os nomes que existem.
    $hash = $encontrado ? $encontrado['hash'] : '$2y$12$' . str_repeat('.', 53);
    $valido = password_verify($pass, $hash) && $encontrado;

    if (!$valido) {
        $esperaNova = jsc_registar_falha($user);
        jsc_responder(['ok' => false, 'error' => 'Utilizador ou palavra-passe incorretos.'
            . ($esperaNova ? ' Aguarde ' . ceil($esperaNova / 60) . ' minuto(s).' : '')], 401);
    }

    if (password_needs_rehash($encontrado['hash'], PASSWORD_BCRYPT, ['cost' => 12])) {
        foreach ($d['utilizadores'] as &$u) {
            if ($u['utilizador'] === $encontrado['utilizador']) $u['hash'] = password_hash($pass, PASSWORD_BCRYPT, ['cost' => 12]);
        }
        unset($u);
        jsc_gravar_utilizadores($d);
    }

    jsc_limpar_falhas($user);
    jsc_sessao_iniciar();
    session_regenerate_id(true);
    $_SESSION['jsc_user']  = $encontrado['utilizador'];
    $_SESSION['jsc_desde'] = time();
    $p = jsc_perfis()[$encontrado['perfil']] ?? ['nome' => $encontrado['perfil'], 'permissoes' => [], 'modalidade' => null];
    jsc_responder(['ok' => true, 'sessao' => [
        'utilizador' => $encontrado['utilizador'], 'nome' => $encontrado['nome'], 'perfil' => $encontrado['perfil'],
        'perfilNome' => $p['nome'], 'permissoes' => $p['permissoes'], 'modalidade' => $p['modalidade'],
    ]]);
}

// ---------------------------------------------------------------
// sair
// ---------------------------------------------------------------
if ($acao === 'sair') {
    jsc_sessao_iniciar();
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $p = session_get_cookie_params();
        setcookie(session_name(), '', time() - 42000, $p['path'], $p['domain'], $p['secure'], $p['httponly']);
    }
    session_destroy();
    jsc_responder(['ok' => true]);
}

// ---------------------------------------------------------------
// mudar-password (do próprio)
// ---------------------------------------------------------------
if ($acao === 'mudar-password') {
    $eu = jsc_utilizador();
    if (!$eu) jsc_responder(['ok' => false, 'error' => 'sem sessao'], 401);
    $b = jsc_corpo();
    $atual = isset($b['atual']) ? (string)$b['atual'] : '';
    $nova  = isset($b['nova'])  ? (string)$b['nova']  : '';
    $erro = jsc_validar_password($nova);
    if ($erro) jsc_responder(['ok' => false, 'error' => $erro], 400);

    $agora = time();
    $d = jsc_ler_utilizadores();
    $ok = false;
    foreach ($d['utilizadores'] as &$u) {
        if ($u['utilizador'] === $eu['utilizador']) {
            if (!password_verify($atual, $u['hash'])) {
                jsc_responder(['ok' => false, 'error' => 'A palavra-passe atual está errada.'], 401);
            }
            $u['hash'] = password_hash($nova, PASSWORD_BCRYPT, ['cost' => 12]);
            // O mesmo instante nos dois sítios, de propósito: a conta fica
            // carimbada e esta sessão fica carimbada igual. Assim quem muda
            // a sua própria palavra-passe continua autenticado, e qualquer
            // OUTRA sessão desta conta — noutro browser, noutro computador —
            // é anterior ao carimbo e morre no pedido seguinte.
            $u['credenciaisEm'] = date('c', $agora);
            $ok = true;
        }
    }
    unset($u);
    if (!$ok || !jsc_gravar_utilizadores($d)) jsc_responder(['ok' => false, 'error' => 'Não foi possível gravar.'], 500);
    jsc_sessao_iniciar();
    $_SESSION['jsc_desde'] = $agora;
    jsc_responder(['ok' => true]);
}

// ---------------------------------------------------------------
// utilizadores — listar, criar, apagar
// ---------------------------------------------------------------
function jsc_exigir_gestor() {
    $eu = jsc_utilizador();
    if (!$eu) jsc_responder(['ok' => false, 'error' => 'sem sessao'], 401);
    if (!jsc_pode('utilizadores')) {
        jsc_responder(['ok' => false, 'error' => 'sem permissao para gerir utilizadores'], 403);
    }
    return $eu;
}

if ($acao === 'utilizadores' && $metodo === 'GET') {
    jsc_exigir_gestor();
    $d = jsc_ler_utilizadores();
    $lista = [];
    foreach ($d['utilizadores'] as $u) {
        $lista[] = ['utilizador' => $u['utilizador'], 'nome' => $u['nome'], 'perfil' => $u['perfil'], 'criadoEm' => isset($u['criadoEm']) ? $u['criadoEm'] : null];
    }
    jsc_responder(['ok' => true, 'utilizadores' => $lista]);
}

if ($acao === 'criar-utilizador') {
    jsc_exigir_gestor();
    $b = jsc_corpo();
    $user   = jsc_normalizar_utilizador(isset($b['utilizador']) ? $b['utilizador'] : '');
    $pass   = isset($b['password']) ? (string)$b['password'] : '';
    $nome   = trim(isset($b['nome']) ? (string)$b['nome'] : '');
    $perfil = isset($b['perfil']) ? (string)$b['perfil'] : '';
    if (!$user) jsc_responder(['ok' => false, 'error' => jsc_erro_utilizador(isset($b['utilizador']) ? $b['utilizador'] : '')], 400);
    if (!isset(jsc_perfis()[$perfil])) jsc_responder(['ok' => false, 'error' => 'Perfil desconhecido.'], 400);
    $erro = jsc_validar_password($pass);
    if ($erro) jsc_responder(['ok' => false, 'error' => $erro], 400);

    $d = jsc_ler_utilizadores();
    foreach ($d['utilizadores'] as $u) {
        if (strcasecmp($u['utilizador'], $user) === 0) jsc_responder(['ok' => false, 'error' => 'Já existe um utilizador com esse nome.'], 409);
    }
    $d['utilizadores'][] = [
        'utilizador' => $user,
        'nome'       => $nome !== '' ? $nome : $user,
        'perfil'     => $perfil,
        'hash'       => password_hash($pass, PASSWORD_BCRYPT, ['cost' => 12]),
        'criadoEm'   => date('c'),
    ];
    if (!jsc_gravar_utilizadores($d)) jsc_responder(['ok' => false, 'error' => 'Não foi possível gravar.'], 500);
    jsc_responder(['ok' => true]);
}

if ($acao === 'apagar-utilizador') {
    $eu = jsc_exigir_gestor();
    $b = jsc_corpo();
    $alvo = isset($b['utilizador']) ? (string)$b['utilizador'] : '';
    if (strcasecmp($alvo, $eu['utilizador']) === 0) {
        jsc_responder(['ok' => false, 'error' => 'Não pode apagar a sua própria conta.'], 400);
    }
    $d = jsc_ler_utilizadores();
    $antes = count($d['utilizadores']);
    $d['utilizadores'] = array_values(array_filter($d['utilizadores'], function ($u) use ($alvo) {
        return strcasecmp($u['utilizador'], $alvo) !== 0;
    }));
    if (count($d['utilizadores']) === $antes) jsc_responder(['ok' => false, 'error' => 'Utilizador não encontrado.'], 404);
    // Nunca deixar o painel sem quem possa gerir utilizadores.
    $gestores = 0;
    foreach ($d['utilizadores'] as $u) {
        $perfil = jsc_perfis()[$u['perfil']] ?? null;
        if ($perfil && in_array('utilizadores', $perfil['permissoes'], true)) $gestores++;
    }
    if ($gestores === 0) jsc_responder(['ok' => false, 'error' => 'Tem de ficar pelo menos um Super Admin.'], 400);
    if (!jsc_gravar_utilizadores($d)) jsc_responder(['ok' => false, 'error' => 'Não foi possível gravar.'], 500);
    jsc_responder(['ok' => true]);
}

// ---------------------------------------------------------------
// editar-utilizador — mudar o perfil e o nome de uma conta
// ---------------------------------------------------------------
// ATÉ AQUI NÃO HAVIA CAMINHO NENHUM. Para passar alguém de Comunicação a
// Administrador era preciso apagar a conta e criar outra — o que perde a
// data de criação e obriga a inventar uma palavra-passe nova a quem não
// tinha problema nenhum com a dela. O mesmo para corrigir um nome mal
// escrito: o campo ficava como foi criado, para sempre.
//
// O QUE ISTO NÃO TOCA, e é a parte que importa: a palavra-passe, o hash, a
// data de criação e o carimbo credenciaisEm. As sessões abertas NÃO são
// fechadas. Ao contrário da reposição de palavra-passe, aqui não há
// credencial comprometida — expulsar alguém por lhe terem corrigido o nome
// seria um efeito que ninguém pediu.
//
// O EFEITO É IMEDIATO E NÃO PRECISA DE NADA. O jsc_utilizador() relê o
// ficheiro de contas a cada pedido, por isso o perfil novo vale já no
// pedido seguinte. Quem tiver o painel aberto continua a ver os menus
// antigos até recarregar a página, mas o servidor recusa-lhe as acções na
// mesma: quem manda é esta camada, não o menu.
//
// O PRÓPRIO PODE MUDAR O SEU NOME, NUNCA O SEU PERFIL. São dois riscos
// diferentes e não se tratam da mesma maneira: corrigir o nome a mostrar
// não tem consequência nenhuma, enquanto despromover-se a si mesmo fecha
// quem o faz fora da gestão de contas, sem caminho de volta pelo painel.
// É a mesma razão por que já não se pode apagar a própria conta.
if ($acao === 'editar-utilizador') {
    $eu = jsc_exigir_gestor();
    $b  = jsc_corpo();
    $alvo = isset($b['utilizador']) ? (string)$b['utilizador'] : '';
    $sou  = strcasecmp($alvo, $eu['utilizador']) === 0;

    $d = jsc_ler_utilizadores();
    $indice = null;
    foreach ($d['utilizadores'] as $i => $u) {
        if (strcasecmp((string)$u['utilizador'], $alvo) === 0) { $indice = $i; break; }
    }
    if ($indice === null) jsc_responder(['ok' => false, 'error' => 'Utilizador não encontrado.'], 404);
    $conta  = $d['utilizadores'][$indice];
    $perfis = jsc_perfis();

    // ---- o perfil ----
    // Ausente ou vazio quer dizer "não mexer", e não "apagar": o painel
    // esconde o seletor na própria conta e não manda campo nenhum.
    $perfilNovo = isset($b['perfil']) ? trim((string)$b['perfil']) : '';
    if ($perfilNovo !== '' && $perfilNovo !== (string)$conta['perfil']) {
        if ($sou) {
            jsc_responder(['ok' => false, 'error' =>
                'Não pode alterar o seu próprio perfil. Peça a outro Super Admin.'], 400);
        }
        if (!isset($perfis[$perfilNovo])) {
            jsc_responder(['ok' => false, 'error' => 'Perfil desconhecido.'], 400);
        }
        // Nunca deixar o painel sem quem possa gerir utilizadores. Conta-se
        // o estado COMO FICARIA, não o de agora.
        //
        // DIGA-SE O QUE ISTO É: hoje esta guarda não consegue disparar, e
        // tentei fazê-la disparar. Quem chama esta acção é obrigatoriamente
        // um gestor — é o jsc_exigir_gestor() acima — e não pode mudar o seu
        // próprio perfil, logo sobra sempre pelo menos ele. Fica à mesma, e
        // de propósito: no dia em que a regra do próprio mudar, ou em que
        // outro perfil receba a capacidade 'utilizadores', ela passa a ser a
        // única coisa entre uma despromoção e um painel sem ninguém que
        // possa gerir contas. Uma guarda inalcançável custa cinco linhas;
        // descobrir que fazia falta custa o acesso ao painel.
        $gestores = 0;
        foreach ($d['utilizadores'] as $i => $u) {
            $p   = ($i === $indice) ? $perfilNovo : (string)$u['perfil'];
            $def = isset($perfis[$p]) ? $perfis[$p] : null;
            if ($def && in_array('utilizadores', $def['permissoes'], true)) $gestores++;
        }
        if ($gestores === 0) {
            jsc_responder(['ok' => false, 'error' => 'Tem de ficar pelo menos um Super Admin.'], 400);
        }
        $d['utilizadores'][$indice]['perfil'] = $perfilNovo;
    }

    // ---- o nome a mostrar ----
    // Ausente quer dizer "não mexer". Presente e vazio quer dizer "volta ao
    // nome de utilizador", que é a mesma regra do criar-utilizador.
    if (array_key_exists('nome', $b)) {
        $nome = (string)$b['nome'];
        // Os caracteres de controlo saem, mas DÃO LUGAR A UM ESPAÇO e não
        // ao nada. Um \n num nome parte o alinhamento da lista e não serve
        // para nada que se queira guardar — só que apagá-lo sem mais colava
        // as palavras: um "João\nSilva" colado de outro sítio ficava
        // "JoãoSilva". O espaço a mais desaparece no colapso logo a seguir.
        $limpo = preg_replace('/[\x00-\x1F\x7F]/u', ' ', $nome);
        if ($limpo === null) jsc_responder(['ok' => false, 'error' => 'Nome inválido.'], 400);
        $limpo = preg_replace('/\s+/u', ' ', $limpo);
        if ($limpo === null) jsc_responder(['ok' => false, 'error' => 'Nome inválido.'], 400);
        $limpo = trim($limpo);
        if ($limpo === '') $limpo = (string)$conta['utilizador'];
        if (function_exists('mb_strlen') && mb_strlen($limpo, 'UTF-8') > 60) {
            $limpo = mb_substr($limpo, 0, 60, 'UTF-8');
        }
        $d['utilizadores'][$indice]['nome'] = $limpo;
    }

    // Nada mudou: responde-se bem, e diz-se que não houve alteração. Gravar
    // o ficheiro à mesma seria escrever por escrever.
    if ($d['utilizadores'][$indice] === $conta) {
        jsc_responder(['ok' => true, 'alterado' => false]);
    }

    $d['utilizadores'][$indice]['editadoPor'] = $eu['utilizador'];
    $d['utilizadores'][$indice]['editadoEm']  = date('c');

    if (!jsc_gravar_utilizadores($d)) {
        jsc_responder(['ok' => false, 'error' => 'Não foi possível gravar.'], 500);
    }
    jsc_responder([
        'ok'       => true,
        'alterado' => true,
        'perfil'   => $d['utilizadores'][$indice]['perfil'],
        'nome'     => $d['utilizadores'][$indice]['nome'],
    ]);
}

// ---------------------------------------------------------------
// repor-password — o gestor define uma palavra-passe nova a OUTRA conta
// ---------------------------------------------------------------
// Para quando alguém se esquece da sua. Quem gere contas já pode apagá-las
// por inteiro, por isso poder repor-lhes a palavra-passe não lhe dá poder
// novo nenhum — dá-lhe uma alternativa menos destrutiva.
//
// NÃO SERVE PARA A PRÓPRIA CONTA, e isso é de propósito. O mudar-password
// exige a palavra-passe atual precisamente para que uma sessão esquecida
// aberta não baste para tomar a conta. Se esta acção aceitasse o próprio,
// quem encontrasse essa sessão mudava a palavra-passe sem saber a antiga e
// essa protecção deixava de existir. Para a própria conta há o
// mudar-password; para o Super Admin que se esqueceu da sua há a ferramenta
// de linha de comandos, fora da web.
//
// A palavra-passe nova passa pelas MESMAS regras de sempre: não há uma porta
// lateral que aceite uma palavra-passe fraca por vir de um gestor.
//
// Fica registado quem repôs e quando. Não se escreve a palavra-passe em
// lado nenhum, nem no registo de erros: só o hash entra no ficheiro.
if ($acao === 'repor-password') {
    $eu = jsc_exigir_gestor();
    $b  = jsc_corpo();
    $alvo = isset($b['utilizador']) ? (string)$b['utilizador'] : '';
    $nova = isset($b['nova']) ? (string)$b['nova'] : '';

    if ($alvo === '') jsc_responder(['ok' => false, 'error' => 'Falta dizer de quem é a conta.'], 400);
    if (strcasecmp($alvo, $eu['utilizador']) === 0) {
        jsc_responder(['ok' => false, 'error' => 'Para a sua própria conta use «Alterar palavra-passe», que pede a atual.'], 400);
    }
    $erro = jsc_validar_password($nova);
    if ($erro) jsc_responder(['ok' => false, 'error' => $erro], 400);

    $agora = time();
    $d = jsc_ler_utilizadores();
    if (!$d) jsc_responder(['ok' => false, 'error' => 'Não foi possível ler as contas.'], 500);
    $achou = false;
    foreach ($d['utilizadores'] as &$u) {
        if (strcasecmp($u['utilizador'], $alvo) === 0) {
            $u['hash']          = password_hash($nova, PASSWORD_BCRYPT, ['cost' => 12]);
            $u['credenciaisEm'] = date('c', $agora);
            $u['repostaPor']    = $eu['utilizador'];
            $u['repostaEm']     = date('c', $agora);
            $achou = true;
        }
    }
    unset($u);
    if (!$achou) jsc_responder(['ok' => false, 'error' => 'Utilizador não encontrado.'], 404);
    if (!jsc_gravar_utilizadores($d)) jsc_responder(['ok' => false, 'error' => 'Não foi possível gravar.'], 500);

    error_log('[JSC] palavra-passe reposta a ' . $alvo . ' por ' . $eu['utilizador']);
    jsc_responder(['ok' => true, 'utilizador' => $alvo, 'sessoesFechadas' => true]);
}

jsc_responder(['ok' => false, 'error' => 'acao invalida'], 400);
