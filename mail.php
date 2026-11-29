<?php
/**
 * =====================================================
 * JUVENTUDE SPORT CAMPINENSE — Mail Handler
 * =====================================================
 * Dois modos de envio:
 *   1. SMTP (recomendado) — requer PHPMailer
 *      Instalar: composer require phpmailer/phpmailer
 *   2. PHP mail() nativo — sem dependências
 *
 * CONFIGURAÇÃO: edite a secção CONFIG abaixo
 * ou defina variáveis de ambiente no servidor.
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

$tipo = isset($data['_tipo']) ? (string)$data['_tipo'] : 'contacto';
$erro = '';
if (jsc_correio_enviar($tipo, $data, $erro)) {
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
