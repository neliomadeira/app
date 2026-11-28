<?php
// =====================================================================
// REPOR A PALAVRA-PASSE DE UMA CONTA DO PAINEL — LINHA DE COMANDOS
// =====================================================================
// Existe para o caso que o painel não pode resolver: o Super Admin
// esquecer-se da sua própria palavra-passe.
//
// No painel, quem gere contas pode repor a de outra pessoa — mas não a
// sua, de propósito: o "Alterar palavra-passe" exige a atual para que uma
// sessão esquecida aberta não baste para tomar a conta. Logo, quando é o
// próprio Super Admin a esquecer-se, não há caminho pela web. Há este.
//
// O QUE ISTO SUBSTITUI, e porque é melhor: até aqui o único recurso era
// apagar o data/utilizadores.json pelo cPanel, para o painel voltar ao
// arranque inicial. Isso perde TODAS as contas de uma vez, e entre apagar
// e criar há uma janela em que o painel aceita a primeira pessoa que lá
// chegue a reclamar o arranque. Esta ferramenta muda uma conta só, sem
// janela nenhuma.
//
// SEGURANÇA. Não acrescenta um único endereço à web: corre apenas na
// linha de comandos, e quem tem o Terminal do cPanel já tem controlo
// total do alojamento — não há poder novo a dar aqui.
//
// USO
//   php tools/repor-password.php --listar
//   php tools/repor-password.php <utilizador>
//
// A palavra-passe é pedida pelo teclado, duas vezes, e NÃO é escrita na
// linha de comandos — senão ficava no histórico da shell. Com um terminal
// a sério o que se escreve não aparece no ecrã.
//
// NÃO TOCA EM MAIS NADA: não mexe no perfil, no nome, nas outras contas,
// na base de dados, no conteúdo do site nem nas cópias de segurança. Só
// troca o hash de uma conta e carimba a data.
//
// Tal como a reposição pelo painel, isto FECHA as sessões que essa conta
// tenha abertas — é o carimbo credenciaisEm que o api/sessao.php lê.
// =====================================================================

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    header('Content-Type: text/plain; charset=utf-8');
    echo "nada aqui\n";
    exit;
}

// As regras da palavra-passe e a leitura/escrita do ficheiro de contas
// vêm daqui. Não há cópia local de nenhuma das duas: uma cópia divergiria
// e esta ferramenta passaria a ser a porta com o critério mais fraco.
require_once __DIR__ . '/../api/sessao.php';

function jsc_rp_sair($msg, $codigo = 1) {
    fwrite($codigo === 0 ? STDOUT : STDERR, $msg . "\n");
    exit($codigo);
}

function jsc_rp_uso() {
    jsc_rp_sair(
        "Repor a palavra-passe de uma conta do painel.\n\n" .
        "  php tools/repor-password.php --listar\n" .
        "  php tools/repor-password.php <utilizador>\n\n" .
        "A palavra-passe é pedida pelo teclado, nunca na linha de comandos."
    );
}

// Lê sem mostrar no ecrã, quando o terminal o permite. O stty não existe
// em todo o lado; onde não existir, avisa-se em vez de fingir que esconde.
function jsc_rp_ler_escondido($pergunta) {
    fwrite(STDOUT, $pergunta);
    $temStty = false;
    if (function_exists('shell_exec') && stripos(PHP_OS, 'WIN') !== 0) {
        $r = @shell_exec('stty -g 2>/dev/null');
        if (is_string($r) && trim($r) !== '') {
            $antes = trim($r);
            @shell_exec('stty -echo 2>/dev/null');
            $temStty = true;
        }
    }
    $linha = fgets(STDIN);
    if ($temStty) {
        @shell_exec('stty ' . escapeshellarg($antes) . ' 2>/dev/null');
        fwrite(STDOUT, "\n");
    } else {
        fwrite(STDOUT, "  (atenção: o terminal não permite esconder o que escreve)\n");
    }
    return $linha === false ? '' : rtrim($linha, "\r\n");
}

$args = array_slice($argv, 1);
if (!$args) jsc_rp_uso();

$d = jsc_ler_utilizadores();
if (!$d || empty($d['utilizadores'])) {
    jsc_rp_sair(
        "Não há contas em " . JSC_UTILIZADORES . "\n" .
        "Se o ficheiro não existe, o painel está no arranque inicial e a\n" .
        "primeira conta cria-se pelo próprio painel."
    );
}

// ---- --listar -------------------------------------------------------
if ($args[0] === '--listar' || $args[0] === '-l') {
    fwrite(STDOUT, "Contas do painel (" . count($d['utilizadores']) . "):\n\n");
    foreach ($d['utilizadores'] as $u) {
        $perfis = jsc_perfis();
        $nomePerfil = isset($perfis[$u['perfil']]) ? $perfis[$u['perfil']]['nome'] : $u['perfil'];
        fwrite(STDOUT, sprintf(
            "  %-20s %-16s criada em %s%s\n",
            $u['utilizador'],
            $nomePerfil,
            isset($u['criadoEm']) ? substr((string)$u['criadoEm'], 0, 10) : '?',
            !empty($u['credenciaisEm']) ? '   (palavra-passe mudada em ' . substr((string)$u['credenciaisEm'], 0, 10) . ')' : ''
        ));
    }
    fwrite(STDOUT, "\nNenhum hash é mostrado: não há forma de ler uma palavra-passe de volta.\n");
    exit(0);
}

// ---- repor ----------------------------------------------------------
$alvo = (string)$args[0];
if ($alvo === '' || $alvo[0] === '-') jsc_rp_uso();

$indice = null;
foreach ($d['utilizadores'] as $i => $u) {
    if (strcasecmp((string)$u['utilizador'], $alvo) === 0) { $indice = $i; break; }
}
if ($indice === null) {
    jsc_rp_sair("Não existe a conta \"$alvo\".\nUse --listar para ver os nomes exactos.");
}

$conta  = $d['utilizadores'][$indice];
$perfis = jsc_perfis();
$nomePerfil = isset($perfis[$conta['perfil']]) ? $perfis[$conta['perfil']]['nome'] : $conta['perfil'];

fwrite(STDOUT, "Conta ...: " . $conta['utilizador'] . "\n");
fwrite(STDOUT, "Perfil ..: " . $nomePerfil . "\n");
fwrite(STDOUT, "Atenção .: as sessões que esta conta tenha abertas vão ser fechadas.\n\n");

$nova = jsc_rp_ler_escondido("Nova palavra-passe: ");
$erro = jsc_validar_password($nova);
if ($erro !== null) jsc_rp_sair($erro);

$conf = jsc_rp_ler_escondido("Confirmar .........: ");
if ($nova !== $conf) jsc_rp_sair("As palavras-passe não coincidem. Nada foi alterado.");

$agora = time();
$d['utilizadores'][$indice]['hash']          = password_hash($nova, PASSWORD_BCRYPT, ['cost' => 12]);
$d['utilizadores'][$indice]['credenciaisEm'] = date('c', $agora);
$d['utilizadores'][$indice]['repostaPor']    = 'linha-de-comandos';
$d['utilizadores'][$indice]['repostaEm']     = date('c', $agora);

if (!jsc_gravar_utilizadores($d)) {
    jsc_rp_sair(
        "NÃO FOI POSSÍVEL GRAVAR em " . JSC_UTILIZADORES . "\n" .
        "Nada foi alterado. Confirme que a pasta data/ tem permissão de escrita."
    );
}

fwrite(STDOUT, "\nFeito. A palavra-passe de \"" . $conta['utilizador'] . "\" foi reposta.\n");
fwrite(STDOUT, "As sessões que estavam abertas nesta conta deixaram de valer.\n");
fwrite(STDOUT, "Entre no painel e mude-a para uma que só você conheça.\n");
exit(0);
