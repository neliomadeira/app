<?php
/**
 * =====================================================
 * JUVENTUDE SPORT CAMPINENSE — o botão de teste do painel
 * =====================================================
 * ISTO JÁ NÃO É O CAMINHO DO EMAIL DO SITE. Quem envia o aviso de uma
 * inscrição ou de um contacto é o api/submit.php, no servidor, logo a
 * seguir a gravar o registo. Este ficheiro sobrevive por uma única razão:
 * o botão "Enviar email de teste" do painel, que precisa de um endereço
 * onde bater para provar que o SMTP está bem configurado.
 *
 * Não requer PHPMailer nenhum — o cabeçalho antigo dizia que sim e estava
 * errado desde que o envio passou para o api/correio.php, que fala SMTP
 * por sockets. Também não há "secção CONFIG abaixo": a configuração vive
 * no api/config.local.php.
 * =====================================================
 */

// ---- CORS -----------------------------------------------
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, X-Secret-Token');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204); exit;
}
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'Method not allowed']); exit;
}

// =====================================================
// A CONFIGURACAO E O ENVIO VIVEM NO api/correio.php
// =====================================================
// Este ficheiro deixou de ter a sua propria copia da maquina de enviar. A
// razao e a de sempre: o api/submit.php tambem precisa de enviar, e duas
// copias divergem — aqui a divergencia seria o caminho com a verificacao
// mais fraca a servir de porta lateral.
//
// O que mudou no comportamento, e e deliberado:
//
//   O TOKEN PASSOU A SER EXIGIDO SEMPRE. Antes, enquanto o token fosse o
//   valor por omissao "ALTERE_ESTE_TOKEN", a verificacao era SALTADA — e
//   medi-o: um pedido sem token nenhum passava e o servidor enviava. Como
//   o mail.php envia sempre para o endereco do clube, nao era um relay
//   aberto; era uma forma de qualquer pessoa encher a caixa do clube.
//   Agora, sem MAIL_TOKEN definido no api/config.local.php, este endpoint
//   recusa tudo. E o que se quer: ele existe so para o botao de teste do
//   painel, e o formulario publico ja nao passa por aqui.
require_once __DIR__ . '/api/correio.php';

$data = json_decode(file_get_contents('php://input'), true);
if (!is_array($data)) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => 'JSON inválido']); exit;
}

$cfg      = jsc_correio_cfg();
$esperado = (string)$cfg['token'];
$token    = isset($_SERVER['HTTP_X_SECRET_TOKEN']) ? $_SERVER['HTTP_X_SECRET_TOKEN']
          : (isset($data['_token']) ? $data['_token'] : '');

if ($esperado === '' || $esperado === 'ALTERE_ESTE_TOKEN') {
    http_response_code(403);
    echo json_encode(['ok' => false, 'error' =>
        'Este endereço está fechado: falta definir MAIL_TOKEN no api/config.local.php.']); exit;
}
if (!hash_equals($esperado, (string)$token)) {
    http_response_code(403);
    echo json_encode(['ok' => false, 'error' => 'Token inválido']); exit;
}

// =====================================================
// SO O TESTE DO PAINEL PASSA AQUI
// =====================================================
// Este endereco aceitava _tipo "inscricao" e "contacto" — exactamente os
// dois que o formulario publico enviava quando o envio ainda era feito
// pelo browser. Desde que passou a ser o api/submit.php a enviar, qualquer
// browser que ainda corra o js/email.js antigo continua a bater aqui com
// um desses dois tipos, POR CIMA do email que o servidor ja mandou. E o
// duplicado, e ele nao depende de nada que se arranje do lado do browser:
// quem tem um ficheiro velho em cache nao sabe que o tem.
//
// Fecha-se do lado que mandamos. Fica so o tipo "teste", que e o que o
// botao do painel envia e que nenhum formulario publico envia nem nunca
// enviou. Um pedido antigo passa a levar 403 e nao sai email nenhum — e o
// js/email.js antigo engole o erro em silencio, por isso ninguem ve nada
// estranho: ve so deixar de receber o segundo email.
//
// A mensagem continua a ser montada com o modelo de contacto, que e o que
// o painel preenche. O tipo "teste" e so a chave da porta.
$tipo = isset($data['_tipo']) ? (string)$data['_tipo'] : '';
if ($tipo !== 'teste') {
    http_response_code(403);
    echo json_encode(['ok' => false, 'error' =>
        'Este endereco serve apenas o botao de teste do painel. As inscricoes e os '
        . 'contactos do site sao enviados pelo api/submit.php, no servidor.']);
    exit;
}

$erro = '';
if (jsc_correio_enviar('contacto', $data, $erro)) {
    echo json_encode(['ok' => true]);
} else {
    error_log('[JSC correio] mail.php: ' . $erro);
    http_response_code(500);
    echo json_encode(['ok' => false, 'error' => $erro]);
}
return;

// Daqui para baixo nao ha mais nada: as funcoes de envio e os modelos de
// email mudaram-se para o api/correio.php, onde o api/submit.php tambem lhes
// chega. O que ficava aqui era uma segunda copia, e era so questao de tempo
// ate as duas deixarem de dizer o mesmo.
