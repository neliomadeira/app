<?php
// Ligação PDO à base de dados MySQL (opcional).
// Se DB_NAME estiver vazio em config.php, o site funciona sem base de
// dados: os formulários continuam a guardar localmente + email.
require_once __DIR__ . '/config.php';

function jsc_db() {
    static $pdo = null;
    static $tried = false;
    if ($tried) return $pdo;
    $tried = true;
    if (!defined('DB_NAME') || DB_NAME === '') return null;
    try {
        $pdo = new PDO(
            'mysql:host=' . DB_HOST . ';dbname=' . DB_NAME . ';charset=utf8mb4',
            DB_USER,
            DB_PASS,
            [
                PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            ]
        );
        // Criar tabelas se ainda não existirem (idempotente)
        $pdo->exec("CREATE TABLE IF NOT EXISTS jsc_inscricoes (
            id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
            dados LONGTEXT NOT NULL,
            estado VARCHAR(20) NOT NULL DEFAULT 'Pendente',
            criado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        $pdo->exec("CREATE TABLE IF NOT EXISTS jsc_mensagens (
            id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
            dados LONGTEXT NOT NULL,
            estado VARCHAR(20) NOT NULL DEFAULT 'Não lida',
            criado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    } catch (Exception $e) {
        $pdo = null;
        // O MOTIVO NÃO SE PERDE. Este catch era mudo, e foi por isso que o
        // "bd nao configurada" do painel não dizia nada: credenciais erradas,
        // host errado, extensão em falta e base inexistente acabavam todos
        // aqui, indistinguíveis de fora. Custou duas semanas e um ficheiro de
        // diagnóstico temporário a descobrir que era um byte a mais no
        // config.local.php. Com esta linha, bastava ler o log de erros.
        //
        // CREDENCIAIS FORA. O MySQL põe o utilizador, o host e o nome da base
        // entre apóstrofos — "Access denied for user 'x'@'y'" — e um log pode
        // ser copiado para fora do servidor, anexado a um pedido de ajuda ou
        // lido por quem tenha acesso ao cPanel e não às senhas. Fica o código
        // de erro, que é o que diagnostica, e o texto com o que está entre
        // apóstrofos apagado.
        //
        // O caso de DB_NAME vazia, acima, não passa por aqui e não se
        // registra: um site sem base de dados configurada funciona à mesma, de
        // propósito, e não tem de encher o log a cada visita.
        $msg = preg_replace("/'[^']*'/", "'…'", $e->getMessage());
        $msg = preg_replace('/\s+/', ' ', (string)$msg);
        error_log('[JSC] ligacao MySQL falhou: ' . substr($msg, 0, 200));
    }
    return $pdo;
}

function jsc_tabela($tipo) {
    return $tipo === 'inscricao' ? 'jsc_inscricoes' : 'jsc_mensagens';
}

// =====================================================================
// O QUE UM REGISTO TEM DE TRAZER PARA SER ACEITE
// =====================================================================
// Vive aqui, e nao em cada endpoint, porque sao dois a gravar registos: o
// api/submit.php, que recebe o formulario publico, e o api/registos.php,
// que recebe o que se escreve no painel. Ate agora so o segundo verificava
// alguma coisa; o primeiro aceitava um objecto vazio e escrevia-o na base
// de dados. Uma inscricao sem nome, sem data de nascimento e sem
// consentimento ficava la, indistinguivel de uma verdadeira.
//
// A LISTA NAO FOI INVENTADA AQUI. E exactamente a que os formularios ja
// exigem ao visitante, lida do atributo required do HTML:
//
//   inscricao.html  nomeAtleta, dataNasc, telefoneResp, codigoPostal,
//                   rua, termos
//   contacto.html   nome, email
//
// Isso e deliberado e e a parte que mais importa: o servidor nao pode ser
// mais exigente do que o formulario, senao recusa submissoes legitimas de
// gente que preencheu tudo o que lhe foi pedido. O browser trava o que
// falta; isto trava o que nao passou pelo browser.
//
// REPARE-SE NO QUE NAO ESTA AQUI: a mensagem do formulario de contacto. O
// contacto.html nao a marca como obrigatoria, e por isso tambem nao a
// exijo. Se um dia se quiser exigir, muda-se nos dois sitios ao mesmo
// tempo — primeiro o HTML, depois esta lista.
function jsc_registo_regras($tipo) {
    if ($tipo === 'inscricao') {
        return [
            'campos' => [
                'nome'         => 'nome do atleta',
                'dataNasc'     => 'data de nascimento',
                'telefone'     => 'telefone do encarregado de educacao',
                'codigoPostal' => 'codigo postal',
                'rua'          => 'rua / morada',
            ],
            'consentimento' => true,
        ];
    }
    if ($tipo === 'contacto') {
        return [
            'campos'        => ['nome' => 'nome', 'email' => 'email'],
            'consentimento' => false,
        ];
    }
    return null;
}

// Devolve a lista do que falta, por nomes legiveis. Lista vazia = esta bem.
// Nunca lanca, e nunca escreve nada: so olha.
function jsc_registo_campos_em_falta($tipo, array $dados) {
    $regras = jsc_registo_regras($tipo);
    if ($regras === null) return ['tipo de registo desconhecido'];

    $faltam = [];
    foreach ($regras['campos'] as $campo => $rotulo) {
        $v = isset($dados[$campo]) ? $dados[$campo] : null;
        // Um array ou um objecto onde se espera texto nao e um valor em
        // falta por acaso: e um pedido mal formado. Conta como falta, e
        // trata-se aqui para o (string) nao dar "Array to string
        // conversion" — um aviso do PHP 8 no meio de uma resposta JSON.
        if (is_array($v) || is_object($v)) { $faltam[] = $rotulo; continue; }
        if ($v === null || trim((string)$v) === '') $faltam[] = $rotulo;
    }

    // O CONSENTIMENTO E UM SIM EXPLICITO, nao "qualquer coisa que nao seja
    // vazia". Com um empty() simples, a string "false" — que e o que um
    // cliente mal feito manda ao serializar um booleano — passava como
    // consentimento dado. Para a autorizacao de uso de imagem de um menor,
    // isso nao serve: ou ha um sim reconhecivel, ou nao ha.
    if (!empty($regras['consentimento'])) {
        $c = isset($dados['consentimento']) ? $dados['consentimento'] : null;
        $sim = ($c === true || $c === 1 || $c === '1' || $c === 'true' || $c === 'on');
        if (!$sim) $faltam[] = 'a declaracao de consentimento do encarregado de educacao';
    }

    return $faltam;
}
