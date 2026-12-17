<?php
// =====================================================================
// CORREIO — o único sítio do projeto que sabe enviar email
// =====================================================================
// Existe porque dois sítios precisam de enviar: o api/submit.php, quando
// alguém preenche um formulário público, e o mail.php, quando se carrega no
// botão de teste do painel. Duas cópias da mesma máquina divergem, e aqui a
// divergência seria grave: o caminho com a verificação mais fraca passaria a
// ser a forma de a contornar. É o mesmo argumento que levou a
// jsc_validar_password() para o api/sessao.php.
//
// DE ONDE VEM A CONFIGURAÇÃO, por esta ordem:
//   1. constantes do api/config.local.php  (o sítio recomendado)
//   2. variáveis de ambiente               (como o mail.php fazia)
//   3. valores por omissão
// O config.local.php é o mesmo ficheiro que já guarda a palavra-passe do
// MySQL: um só ficheiro de segredos, já protegido, e já conhecido.
//
// O DESTINATÁRIO NÃO VEM DAQUI por omissão. Vem do campo "Email de destino"
// do painel, que vive no data/db.json. Assim quem manda no destino é quem
// usa o painel, e não quem edita ficheiros no servidor. A constante MAIL_TO,
// se existir, tem precedência — serve para o fixar quando se quer.
//
// NUNCA LANÇA EXCEPÇÃO PARA FORA. Devolve true ou false e escreve o motivo
// em $erro. A razão é concreta: isto passa a correr dentro do pedido de quem
// submete uma inscrição, e uma excepção ali deitava abaixo o registo de uma
// criança por causa de um servidor de email com soluços.
// =====================================================================

if (!defined('JSC_CORREIO')) {
    define('JSC_CORREIO', 1);

require_once __DIR__ . '/config.php';   // traz o config.local.php, se existir

// Quanto tempo se espera por cada resposta do servidor de email. O mail.php
// tinha limite na ligação e nenhum na leitura: um servidor que aceitasse a
// ligação e ficasse calado prendia o pedido até ao max_execution_time, que
// no alojamento é 30 segundos. Quem está à espera é uma pessoa a inscrever
// um filho.
if (!defined('JSC_CORREIO_ESPERA')) define('JSC_CORREIO_ESPERA', 10);

// UMA CONSTANTE DEFINIDA GANHA, MESMO VAZIA. Antes o vazio contava como
// "nao foi definida" e caia no valor por omissao — o que tornava impossivel
// dizer "sem cifra": define('SMTP_SECURE', '') acabava em 'tls' na mesma.
// Quem escreve a constante esta a decidir; o vazio e uma decisao.
function jsc_correio_valor($constante, $ambiente, $omissao) {
    if (defined($constante)) {
        $v = constant($constante);
        if ($v !== null) return $v;
    }
    $e = getenv($ambiente);
    if ($e !== false && $e !== '') return $e;
    return $omissao;
}

function jsc_correio_cfg() {
    return [
        'token'       => (string)jsc_correio_valor('MAIL_TOKEN',     'MAIL_TOKEN',     ''),
        'to_name'     => (string)jsc_correio_valor('MAIL_TO_NAME',   'MAIL_TO_NAME',   'JS Campinense'),
        'from_email'  => (string)jsc_correio_valor('SMTP_FROM',      'MAIL_FROM',      'noreply@campinense.pt'),
        'from_name'   => (string)jsc_correio_valor('MAIL_FROM_NAME', 'MAIL_FROM_NAME', 'Site JS Campinense'),
        'smtp_host'   => (string)jsc_correio_valor('SMTP_HOST',      'SMTP_HOST',      ''),
        'smtp_port'   => (int)   jsc_correio_valor('SMTP_PORT',      'SMTP_PORT',      587),
        'smtp_secure' => (string)jsc_correio_valor('SMTP_SECURE',    'SMTP_SECURE',    'tls'),
        'smtp_user'   => (string)jsc_correio_valor('SMTP_USER',      'SMTP_USER',      ''),
        'smtp_pass'   => (string)jsc_correio_valor('SMTP_PASS',      'SMTP_PASS',      ''),
    ];
}

// O destino, por ordem: a constante, depois o painel, depois nada. Devolver
// vazio é uma resposta legítima — quer dizer "ainda não foi configurado" — e
// quem chama trata disso sem enviar para um endereço inventado.
function jsc_correio_destino() {
    $fixo = jsc_correio_valor('MAIL_TO', 'MAIL_TO', '');
    if ($fixo !== '') return (string)$fixo;
    if (defined('DATA_FILE') && is_file(DATA_FILE)) {
        $cru = @file_get_contents(DATA_FILE);
        if ($cru !== false && $cru !== '') {
            $d = json_decode($cru, true);
            if (is_array($d) && isset($d['emailConfig']['dest'])) {
                $dest = trim((string)$d['emailConfig']['dest']);
                if ($dest !== '') return $dest;
            }
        }
    }
    return '';
}

// O mesmo s() que o mail.php tinha, e agora num sítio só. A limpeza acontece
// AQUI DENTRO, nos modelos, e não em quem chama: um campo novo acrescentado
// amanhã fica protegido sem ninguém se lembrar de o escapar.
function jsc_correio_limpar($s) {
    return htmlspecialchars(strip_tags(trim((string)$s)), ENT_QUOTES, 'UTF-8');
}

// O MESMO CAMPO COM DOIS NOMES. O mail.php antigo aceitava o endereco de
// quem escreveu sob 'email' OU sob 'email_resp', e eu deitei essa tolerancia
// fora ao reescrever. Custou dois emails para dar por isso: o do
// api/submit.php trazia o endereco do encarregado, e o que vinha pelo
// browser — que manda email_resp, ver js/inscricao.js — chegava sem ele e
// sem Reply-To, que e o que permite responder a quem se inscreveu.
//
// Fica aqui, e nao repetido nos dois modelos: dois sitios a decidir o mesmo
// divergem, e o que ficasse para tras perdia o campo outra vez.
function jsc_correio_primeiro(array $d, array $nomes) {
    foreach ($nomes as $n) {
        if (isset($d[$n]) && trim((string)$d[$n]) !== '') return (string)$d[$n];
    }
    return '';
}

function jsc_correio_cabecalho($titulo, $distintivo) {
    $t = jsc_correio_limpar($titulo);
    $d = $distintivo === '' ? '' : '<div class="badge">' . jsc_correio_limpar($distintivo) . '</div>';
    return '<!DOCTYPE html><html lang="pt-PT"><head><meta charset="UTF-8"><style>'
        . 'body{font-family:Arial,sans-serif;background:#f5f7fa;margin:0;padding:20px}'
        . '.w{max-width:560px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,.1)}'
        . '.h{background:#003B8E;padding:28px 32px;text-align:center}'
        . '.h h1{color:#FFD100;font-size:20px;margin:0;letter-spacing:1px}'
        . '.h p{color:rgba(255,255,255,.7);font-size:12px;margin:6px 0 0}'
        . '.badge{display:inline-block;background:#FFD100;color:#003B8E;font-weight:700;font-size:13px;padding:5px 18px;border-radius:20px;margin-top:10px}'
        . '.b{padding:28px 32px}'
        . '.g{display:grid;grid-template-columns:1fr 1fr;gap:12px}'
        . '.lbl{font-size:10px;font-weight:700;color:#666;text-transform:uppercase;letter-spacing:1px;margin-bottom:4px}'
        . '.val{font-size:14px;color:#111;padding:10px 14px;background:#f5f7fa;border-radius:6px;border-left:3px solid #003B8E;margin-bottom:14px}'
        . '.msg{background:#f5f7fa;border-radius:8px;padding:16px;font-size:13px;line-height:1.7;color:#333;border-left:3px solid #FFD100}'
        . '.ft{background:#f5f7fa;padding:14px 32px;text-align:center;font-size:10px;color:#999}'
        . '</style></head><body><div class="w"><div class="h"><h1>' . $t . '</h1>'
        . '<p>Juventude Sport Campinense · Loulé</p>' . $d . '</div><div class="b">';
}

function jsc_correio_rodape($quando) {
    return '</div><div class="ft">Enviado pelo site campinense.pt em '
        . jsc_correio_limpar($quando) . '</div></div></body></html>';
}

function jsc_correio_campo($rotulo, $valor) {
    return '<div class="lbl">' . jsc_correio_limpar($rotulo) . '</div>'
        . '<div class="val">' . jsc_correio_limpar($valor === '' ? '—' : $valor) . '</div>';
}

// Devolve ['assunto' => …, 'corpo' => …, 'responder_a' => …] ou null se o
// tipo não for conhecido.
function jsc_correio_mensagem($tipo, array $d) {
    $quando = date('d/m/Y H:i');
    $nome   = isset($d['nome']) ? (string)$d['nome'] : '';
    if (trim($nome) === '') return null;

    if ($tipo === 'inscricao') {
        // O EMAIL LEVA A INSCRIÇÃO TODA, e não um resumo.
        //
        // Levava seis campos de vinte: nome, escalão, nível, posição,
        // telefone e email. Ficavam de fora a data de nascimento, o NIF, o
        // nome e o parentesco do encarregado, a morada inteira, a altura, o
        // peso, o pé preferido, a experiência anterior e o consentimento.
        //
        // Quem recebe este aviso tinha de ir ao painel buscar metade do que
        // precisava — e o aviso existe precisamente para evitar essa ida.
        //
        // A ordem é a mesma da janela de detalhe do painel, de propósito:
        // quem confere uma coisa contra a outra lê as duas pela mesma ordem.
        $mod = isset($d['modalidade']) ? (string)$d['modalidade'] : '';
        $v = function ($k) use ($d) { return isset($d[$k]) ? (string)$d[$k] : ''; };

        // A morada numa linha só, montada como no painel: rua e número, e
        // depois código postal e localidade. As partes que faltarem não
        // deixam vírgulas penduradas.
        $linha = trim(implode(' ', array_filter([$v('rua'), $v('numero')], 'strlen')));
        $local = trim(implode(' ', array_filter([$v('codigoPostal'), $v('localidade')], 'strlen')));
        $morada = implode(', ', array_filter([$linha, $local], 'strlen'));

        // O consentimento é um sim ou um não, nunca um campo vazio: a
        // ausência de resposta é ela própria a informação que interessa.
        $cons = !empty($d['consentimento'])
            ? 'Sim — declarado no formulário'
            : 'NÃO REGISTADO';

        $corpo = jsc_correio_cabecalho('Nova Inscrição de Atleta', $mod)
            . jsc_correio_campo('Nome do Atleta', $nome)
            . '<div class="g">'
            . '<div>' . jsc_correio_campo('Data de nascimento', $v('dataNasc')) . '</div>'
            . '<div>' . jsc_correio_campo('NIF',                $v('nifAtleta')) . '</div>'
            . '<div>' . jsc_correio_campo('Escalão',            $v('escalao')) . '</div>'
            . '<div>' . jsc_correio_campo('Nível',              $v('nivel')) . '</div>'
            . '<div>' . jsc_correio_campo('Posição',            $v('posicao')) . '</div>'
            . '<div>' . jsc_correio_campo('Pé preferido',       $v('pePreferido')) . '</div>'
            . '<div>' . jsc_correio_campo('Altura',             $v('altura')) . '</div>'
            . '<div>' . jsc_correio_campo('Peso',               $v('peso')) . '</div>'
            . '</div>'
            . jsc_correio_campo('Experiência anterior', $v('experiencia'))
            . '<div class="g">'
            . '<div>' . jsc_correio_campo('Encarregado de educação', $v('nomeResp')) . '</div>'
            . '<div>' . jsc_correio_campo('Parentesco',              $v('parentesco')) . '</div>'
            . '<div>' . jsc_correio_campo('Telefone',                $v('telefone')) . '</div>'
            . '<div>' . jsc_correio_campo('Email', jsc_correio_primeiro($d, ['email', 'email_resp'])) . '</div>'
            . '</div>'
            . jsc_correio_campo('Morada', $morada)
            . jsc_correio_campo('Consentimento RGPD', $cons)
            . jsc_correio_rodape($quando);
        return [
            'assunto'     => '[JSC] Nova Inscrição — ' . trim($nome) . ($mod !== '' ? ' (' . $mod . ')' : ''),
            'corpo'       => $corpo,
            'responder_a' => jsc_correio_primeiro($d, ['email', 'email_resp']),
        ];
    }

    if ($tipo === 'contacto') {
        $assunto = isset($d['assunto']) ? trim((string)$d['assunto']) : '';
        $corpo = jsc_correio_cabecalho('Nova Mensagem de Contacto', '')
            . jsc_correio_campo('Nome',     $nome)
            . jsc_correio_campo('Email',    jsc_correio_primeiro($d, ['email', 'email_resp']))
            . jsc_correio_campo('Telefone', isset($d['telefone']) ? $d['telefone'] : '')
            . jsc_correio_campo('Assunto',  $assunto)
            . '<div class="lbl">Mensagem</div><div class="msg">'
            . nl2br(jsc_correio_limpar(isset($d['mensagem']) ? $d['mensagem'] : ''))
            . '</div>'
            . jsc_correio_rodape($quando);
        return [
            'assunto'     => '[JSC] Contacto — ' . ($assunto !== '' ? $assunto : 'Mensagem do site') . ' (de ' . trim($nome) . ')',
            'corpo'       => $corpo,
            'responder_a' => jsc_correio_primeiro($d, ['email', 'email_resp']),
        ];
    }

    return null;
}

// ---------------------------------------------------------------------
// Teto de avisos por hora
// ---------------------------------------------------------------------
// Vive aqui, e nao em quem chama, por duas razoes: e parte de enviar avisos,
// e no api/submit.php nao era testavel sem correr o endpoint inteiro.
if (!defined('JSC_AVISO_POR_IP'))   define('JSC_AVISO_POR_IP',   5);
if (!defined('JSC_AVISO_GLOBAL'))   define('JSC_AVISO_GLOBAL',  60);
if (!defined('JSC_AVISO_JANELA'))   define('JSC_AVISO_JANELA', 3600);

function jsc_correio_limite() {
    $f = __DIR__ . '/../data/correio-limite.json';
    $agora = time();
    $d = ['janela' => $agora, 'global' => 0, 'ips' => []];
    if (is_file($f)) {
        $cru = @file_get_contents($f);
        $lido = $cru === false ? null : json_decode($cru, true);
        if (is_array($lido) && isset($lido['janela'])) $d = $lido;
    }
    // A janela e simples de proposito: passada a hora, zera tudo. Um
    // contador deslizante guardaria um instante por pedido, e isso seria
    // guardar quem visitou e quando — num ficheiro, sem necessidade.
    if (($agora - (int)$d['janela']) > JSC_AVISO_JANELA) {
        $d = ['janela' => $agora, 'global' => 0, 'ips' => []];
    }
    $ip = isset($_SERVER['REMOTE_ADDR']) ? (string)$_SERVER['REMOTE_ADDR'] : '?';
    // Guarda-se o resumo do IP, nao o IP: chega para contar e nao deixa a
    // morada de ninguem escrita em disco.
    $chave = substr(hash('sha256', $ip . '|jsc-aviso'), 0, 16);
    $neste = isset($d['ips'][$chave]) ? (int)$d['ips'][$chave] : 0;

    $pode = ($neste < JSC_AVISO_POR_IP) && ((int)$d['global'] < JSC_AVISO_GLOBAL);
    if ($pode) {
        $d['ips'][$chave] = $neste + 1;
        $d['global'] = (int)$d['global'] + 1;
        $tmp = $f . '.tmp';
        if (@file_put_contents($tmp, json_encode($d)) !== false) {
            @chmod($tmp, 0600);
            @rename($tmp, $f);
        }
    }
    return $pode;
}

// ---------------------------------------------------------------------
// O envio
// ---------------------------------------------------------------------
// Devolve true/false. O motivo da falha fica em $erro, já sem credenciais:
// uma palavra-passe num registo de erros é uma palavra-passe publicada.
function jsc_correio_enviar($tipo, array $dados, &$erro) {
    $erro = '';
    $cfg  = jsc_correio_cfg();
    $para = jsc_correio_destino();

    if ($para === '') {
        $erro = 'sem endereco de destino: preencha "Email de destino" no painel e publique';
        return false;
    }
    $m = jsc_correio_mensagem($tipo, $dados);
    if ($m === null) {
        $erro = 'tipo desconhecido ou sem nome: ' . $tipo;
        return false;
    }

    if ($cfg['smtp_host'] !== '') {
        return jsc_correio_smtp($cfg, $para, $m, $erro);
    }
    return jsc_correio_nativo($cfg, $para, $m, $erro);
}

function jsc_correio_cabecalhos_mime(array $cfg, $para, array $m) {
    $h = "MIME-Version: 1.0\r\n"
       . "Content-Type: text/html; charset=UTF-8\r\n"
       . "From: " . $cfg['from_name'] . " <" . $cfg['from_email'] . ">\r\n";
    // O Reply-To leva o endereço de quem escreveu, para se responder
    // directamente. Só entra se for um endereço com forma de endereço: um
    // campo livre a entrar num cabeçalho é injecção de cabeçalhos.
    $r = trim((string)$m['responder_a']);
    if ($r !== '' && filter_var($r, FILTER_VALIDATE_EMAIL) && strpbrk($r, "\r\n") === false) {
        $h .= "Reply-To: " . $r . "\r\n";
    }
    return $h;
}

function jsc_correio_nativo(array $cfg, $para, array $m, &$erro) {
    $h = jsc_correio_cabecalhos_mime($cfg, $para, $m);
    $ok = @mail($para, $m['assunto'], $m['corpo'], $h);
    if (!$ok) {
        $erro = 'a funcao mail() do PHP falhou (sendmail do alojamento)';
        return false;
    }
    return true;
}

// ---------------------------------------------------------------------
// SMTP por sockets, sem dependências
// ---------------------------------------------------------------------
// Veio do mail.php, com três correcções que lá faltavam:
//
//   1. O STARTTLS É VERIFICADO. Antes mandava-se STARTTLS, não se olhava
//      para a resposta e seguia-se. Num servidor que o recusasse, o código
//      continuava em claro e o AUTH LOGIN a seguir punha a palavra-passe em
//      base64 — que não é cifra — num canal aberto. Agora exige-se o 220 E
//      que o stream_socket_enable_crypto() devolva true, e aborta-se sem
//      nunca chegar ao AUTH.
//
//   2. HÁ LIMITE DE TEMPO NA LEITURA, não só na ligação.
//
//   3. CADA RESPOSTA É CONFERIDA. Antes só o AUTH e o RCPT TO eram olhados;
//      um MAIL FROM recusado passava despercebido e a função dizia que
//      tinha enviado.
function jsc_correio_smtp(array $cfg, $para, array $m, &$erro) {
    $prefixo = ($cfg['smtp_secure'] === 'ssl') ? 'ssl://' : '';
    $sock = @fsockopen($prefixo . $cfg['smtp_host'], $cfg['smtp_port'], $en, $es, JSC_CORREIO_ESPERA);
    if (!$sock) {
        $erro = 'nao foi possivel ligar a ' . $cfg['smtp_host'] . ':' . $cfg['smtp_port'] . ' — ' . $es;
        return false;
    }
    stream_set_timeout($sock, JSC_CORREIO_ESPERA);

    $falhou = null;
    $ler = function () use ($sock, &$falhou) {
        $linha = '';
        // Uma resposta SMTP pode vir em várias linhas: continuam enquanto o
        // quarto caractere for '-'. A última tem espaço.
        while (true) {
            $l = fgets($sock, 1024);
            $meta = stream_get_meta_data($sock);
            if (!empty($meta['timed_out'])) { $falhou = 'o servidor de email nao respondeu a tempo'; return ''; }
            if ($l === false) { $falhou = 'o servidor de email fechou a ligacao'; return ''; }
            $linha = $l;
            if (strlen($l) < 4 || $l[3] !== '-') break;
        }
        return $linha;
    };
    $escrever = function ($c) use ($sock) { @fwrite($sock, $c . "\r\n"); };
    $espera   = function ($r, $codigo) { return strpos((string)$r, (string)$codigo) === 0; };
    $desistir = function ($msg) use ($sock, &$erro) {
        $erro = $msg;
        @fwrite($sock, "QUIT\r\n");
        @fclose($sock);
        return false;
    };

    $r = $ler(); if ($falhou) return $desistir($falhou);
    if (!$espera($r, 220)) return $desistir('o servidor nao se apresentou: ' . trim((string)$r));

    $eu = gethostname() ?: 'localhost';
    $escrever('EHLO ' . $eu);
    $r = $ler(); if ($falhou) return $desistir($falhou);
    if (!$espera($r, 250)) return $desistir('EHLO recusado: ' . trim((string)$r));

    if ($cfg['smtp_secure'] === 'tls') {
        $escrever('STARTTLS');
        $r = $ler(); if ($falhou) return $desistir($falhou);
        if (!$espera($r, 220)) {
            return $desistir('o servidor recusou STARTTLS (' . trim((string)$r)
                . '); nao envio credenciais por um canal aberto');
        }
        if (!@stream_socket_enable_crypto($sock, true, STREAM_CRYPTO_METHOD_TLS_CLIENT)) {
            return $desistir('o TLS nao foi estabelecido; nao envio credenciais por um canal aberto');
        }
        // Depois do TLS repete-se o EHLO: as capacidades anunciadas antes
        // já não valem.
        $escrever('EHLO ' . $eu);
        $r = $ler(); if ($falhou) return $desistir($falhou);
        if (!$espera($r, 250)) return $desistir('EHLO recusado depois do TLS: ' . trim((string)$r));
    }

    if ($cfg['smtp_user'] !== '') {
        $escrever('AUTH LOGIN');
        $r = $ler(); if ($falhou) return $desistir($falhou);
        if (!$espera($r, 334)) return $desistir('o servidor nao aceita AUTH LOGIN: ' . trim((string)$r));
        $escrever(base64_encode($cfg['smtp_user']));
        $r = $ler(); if ($falhou) return $desistir($falhou);
        if (!$espera($r, 334)) return $desistir('utilizador recusado: ' . trim((string)$r));
        $escrever(base64_encode($cfg['smtp_pass']));
        $r = $ler(); if ($falhou) return $desistir($falhou);
        // A resposta pode trazer o motivo; não se repete aqui para não
        // arrastar a credencial para o registo de erros.
        if (!$espera($r, 235)) return $desistir('autenticacao recusada pelo servidor de email');
    }

    $escrever('MAIL FROM:<' . $cfg['from_email'] . '>');
    $r = $ler(); if ($falhou) return $desistir($falhou);
    if (!$espera($r, 250)) return $desistir('remetente recusado: ' . trim((string)$r));

    $escrever('RCPT TO:<' . $para . '>');
    $r = $ler(); if ($falhou) return $desistir($falhou);
    if (!$espera($r, 250) && !$espera($r, 251)) return $desistir('destinatario recusado: ' . trim((string)$r));

    $escrever('DATA');
    $r = $ler(); if ($falhou) return $desistir($falhou);
    if (!$espera($r, 354)) return $desistir('o servidor nao aceitou DATA: ' . trim((string)$r));

    $cab = jsc_correio_cabecalhos_mime($cfg, $para, $m)
         . 'To: ' . $cfg['to_name'] . ' <' . $para . ">\r\n"
         . 'Subject: =?UTF-8?B?' . base64_encode($m['assunto']) . "?=\r\n"
         . 'Message-ID: <' . md5(uniqid('', true)) . "@campinense.pt>\r\n"
         . 'Date: ' . date('r') . "\r\n"
         . "Content-Transfer-Encoding: base64\r\n";
    $escrever($cab . "\r\n" . chunk_split(base64_encode($m['corpo'])));
    $escrever('.');
    $r = $ler(); if ($falhou) return $desistir($falhou);
    if (!$espera($r, 250)) return $desistir('o servidor nao aceitou a mensagem: ' . trim((string)$r));

    $escrever('QUIT');
    @fclose($sock);
    return true;
}

}  // JSC_CORREIO
