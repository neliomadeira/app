<?php
// Endpoint público: recebe inscrições e mensagens de contacto do site
// e guarda-as na base de dados (se configurada em config.php).
header('Content-Type: application/json; charset=utf-8');
require_once __DIR__ . '/db.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo '{"ok":false,"error":"method not allowed"}';
    exit;
}

$raw = file_get_contents('php://input');
if (strlen($raw) > 65536) {
    http_response_code(413);
    echo '{"ok":false,"error":"payload demasiado grande"}';
    exit;
}

$body = json_decode($raw, true);
if (!is_array($body)) {
    http_response_code(400);
    echo '{"ok":false,"error":"json invalido"}';
    exit;
}

$tipo  = isset($body['tipo']) ? $body['tipo'] : '';
$dados = isset($body['dados']) && is_array($body['dados']) ? $body['dados'] : null;

if (!in_array($tipo, ['inscricao', 'contacto'], true) || !$dados) {
    http_response_code(400);
    echo '{"ok":false,"error":"pedido invalido"}';
    exit;
}

// Honeypot: bots preenchem o campo escondido — fingir sucesso sem guardar
if (!empty($dados['hp_website'])) {
    echo '{"ok":true}';
    exit;
}

// ---------------------------------------------------------------------
// OS CAMPOS OBRIGATORIOS, VERIFICADOS AQUI E NAO SO NO BROWSER
// ---------------------------------------------------------------------
// Este endpoint aceitava {"tipo":"inscricao","dados":{}} e escrevia a linha
// vazia na base de dados. A validacao existia so no inscricao.html, no
// atributo required, e um atributo HTML nao e uma garantia: quem fale
// directamente com este endereco nunca passou por ele.
//
// A lista esta no api/db.php, partilhada com o api/registos.php, e e a
// mesma que o formulario ja exige. Ver la o porque de ser exactamente essa.
//
// VEM DEPOIS DO HONEYPOT de proposito: a um bot apanhado responde-se
// "ok" e nao se lhe diz o que falhou. Quem for recusado aqui e porque
// chegou por outro caminho que nao o formulario, e ai dizer o que falta e
// util para quem esteja a integrar alguma coisa, e inofensivo — sao os
// nomes dos campos do formulario publico, que qualquer pessoa ve.
$faltam = jsc_registo_campos_em_falta($tipo, $dados);
if ($faltam) {
    http_response_code(400);
    echo json_encode([
        'ok'    => false,
        'error' => 'faltam campos obrigatorios: ' . implode(', ', $faltam),
    ], JSON_UNESCAPED_UNICODE);
    exit;
}
unset($dados['hp_website']);

// ---------------------------------------------------------------------
// O aviso por email
// ---------------------------------------------------------------------
// Decisao tomada e assumida: O REGISTO NUNCA DEPENDE DO EMAIL. A gravacao
// acontece primeiro, a resposta ao visitante e escrita antes de se tentar
// enviar seja o que for, e uma falha de envio nao muda uma letra do que a
// pessoa ve. Um pai a inscrever um filho nao pode ser bloqueado por um
// servidor de email com solucos.
//
// Por isso tambem nao ha "tentar outra vez": se o email nao sair, fica no
// php.error.log e a inscricao esta na base de dados a espera no painel, que
// e onde ela tem de estar de qualquer maneira.
require_once __DIR__ . '/correio.php';

// Teto por IP e teto global, por hora. Limita O AVISO, nunca o registo:
// quem submeter duas vezes fica gravado duas vezes, como sempre; o que nao
// acontece e a caixa do clube levar um email por cada pedido de quem
// resolva martelar o formulario. O honeypot acima ja filtra os bots
// simples; isto e o que sobra para os outros.
function jsc_avisar_por_email($tipo, array $dados, $id) {
    // A resposta ja foi escrita. Em PHP-FPM fecha-se o pedido primeiro,
    // para quem submeteu nao esperar pelo servidor de email; onde essa
    // funcao nao existe, esvazia-se o que da e envia-se a seguir.
    if (function_exists('fastcgi_finish_request')) {
        @fastcgi_finish_request();
    } else {
        @ignore_user_abort(true);
        if (function_exists('ob_get_level')) { while (ob_get_level() > 0) @ob_end_flush(); }
        @flush();
    }
    if (!jsc_correio_limite()) {
        error_log('[JSC correio] aviso nao enviado (limite por hora atingido); registo ' . $id . ' gravado');
        return;
    }
    $erro = '';
    if (!jsc_correio_enviar($tipo, $dados, $erro)) {
        // O registo esta gravado. Isto e so o aviso.
        error_log('[JSC correio] o aviso do registo ' . $id . ' nao saiu: ' . $erro);
    }
}

$pdo = jsc_db();
if (!$pdo) {
    // Base de dados não configurada — o site continua a funcionar
    // (localStorage + email); informar o cliente sem erro.
    echo '{"ok":false,"error":"bd nao configurada"}';
    exit;
}

// O identificador é gerado aqui. Antes vinha do cliente e a gravação
// usava ON DUPLICATE KEY UPDATE: como os identificadores eram timestamps
// em milissegundos, quem acertasse num que já existisse substituía os
// dados dessa inscrição — de um menor, com contactos do encarregado de
// educação — sem qualquer autenticação.
unset($dados['id']);
$estado = $tipo === 'inscricao' ? 'Pendente' : 'Não lida';
$tabela = jsc_tabela($tipo);

try {
    $stmt = $pdo->prepare("INSERT INTO $tabela (id, dados, estado) VALUES (?, ?, ?)");
    // Milissegundos mais um sufixo aleatório, para duas submissões no mesmo
    // instante não colidirem. Em caso de colisão, tenta outro.
    $id = 0;
    for ($tentativa = 0; $tentativa < 5; $tentativa++) {
        $id = (int)(microtime(true) * 1000) * 1000 + random_int(0, 999);
        try {
            $stmt->execute([$id, json_encode($dados, JSON_UNESCAPED_UNICODE), $estado]);
            echo json_encode(['ok' => true, 'id' => $id]);
            jsc_avisar_por_email($tipo, $dados, $id);
            exit;
        } catch (PDOException $e) {
            // 23000 = chave duplicada. Qualquer outro erro não se repete.
            if ($e->getCode() !== '23000') throw $e;
        }
    }
    http_response_code(500);
    echo '{"ok":false,"error":"erro ao guardar"}';
} catch (Exception $e) {
    http_response_code(500);
    echo '{"ok":false,"error":"erro ao guardar"}';
}
