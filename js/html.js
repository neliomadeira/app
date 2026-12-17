// =====================================================
// ESCAPE DE HTML — Juventude Sport Campinense
// =====================================================
// Tudo o que venha de fora — o que um visitante escreve num formulário, o
// que um administrador escreve no painel, o que chega do servidor — tem de
// passar por aqui antes de entrar em innerHTML.
//
// Sem isto, um nome como <img src=x onerror="..."> deixa de ser texto e
// passa a ser código a correr na página de quem o lê.
//
// Uso:
//     el.innerHTML = `<td>${jscEsc(m.nome)}</td>`;
//
// Não usar em valores que são HTML de propósito (por exemplo o resultado
// de statusBadge()): esses são construídos pelo código, não escritos por
// ninguém, e escapá-los faria aparecer as etiquetas como texto.
// =====================================================
(function (global) {
  'use strict';

  var MAPA = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  };

  function jscEsc(valor) {
    if (valor === null || valor === undefined) return '';
    return String(valor).replace(/[&<>"']/g, function (c) { return MAPA[c]; });
  }

  // Para valores que vão dentro de url(...) ou de href/src: além do escape
  // de HTML, recusa esquemas perigosos como javascript: e data:text/html.
  function jscEscUrl(valor) {
    if (valor === null || valor === undefined) return '';
    var s = String(valor).trim();
    if (/^\s*(javascript|vbscript)\s*:/i.test(s)) return '';
    if (/^\s*data\s*:/i.test(s) && !/^\s*data:image\//i.test(s)) return '';
    return jscEsc(s);
  }

  // Percent-encode de um caractere, byte a byte em UTF-8 e em maiúsculas,
  // igual ao rawurlencode() do PHP. Feito à mão porque o
  // encodeURIComponent deixa passar ' ( ) — precisamente os que fechariam
  // o url(...) do CSS.
  function pctCss(c) {
    return Array.from(new TextEncoder().encode(c))
      .map(function (b) { return '%' + b.toString(16).toUpperCase().padStart(2, '0'); })
      .join('');
  }

  // Para URLs atribuídos DIRECTAMENTE a uma propriedade de style — o
  // element.style.backgroundImage de um url('...'). Recusa esquemas
  // perigosos e percent-encode os caracteres que fechariam a função ou a
  // string: sem isso, um apóstrofo no nome do ficheiro fecha o url(...) e o
  // resto do valor passa a ser CSS.
  //
  // Aqui NÃO se escapa HTML. O valor não passa por um parser de HTML, e
  // escapá-lo transformaria um & legítimo da query em &amp; — a imagem
  // deixava de carregar. Para um style="..." dentro de innerHTML é o
  // jscEscUrlCss() abaixo que serve.
  // A ordem é a mesma do jsc_esc_url_css() do api/conteudo.php: primeiro o
  // percent-encoding, depois o trim e a recusa de esquemas. Trocá-la fazia
  // os dois divergirem num endereço com espaços à volta — o PHP encodava-os
  // e o JavaScript cortava-os.
  function jscUrlCss(valor) {
    if (valor === null || valor === undefined) return '';
    var s = String(valor).replace(/['"()\\\s]/g, pctCss).trim();
    if (/^\s*(javascript|vbscript)\s*:/i.test(s)) return '';
    if (/^\s*data\s*:/i.test(s) && !/^\s*data:image\//i.test(s)) return '';
    return s;
  }

  // Para URLs que vão dentro de url('...') num style="..." escrito em
  // innerHTML: o mesmo que o jscUrlCss(), mais o escape de HTML que esse
  // contexto exige. Construído sobre ele, para não haver duas versões da
  // mesma regra.
  //
  // Tem de dar exatamente o mesmo resultado que o jsc_esc_url_css() do
  // api/conteudo.php: o mesmo cartão é desenhado aqui e gerado lá.
  function jscEscUrlCss(valor) {
    return jscEsc(jscUrlCss(valor));
  }

  // O id de um vídeo do YouTube, a partir de qualquer dos endereços que o
  // painel aceita. Devolve '' quando não é um deles: é por isso que o
  // endereço do iframe nunca é o endereço que alguém escreveu, mas sempre um
  // construído a partir de onze caracteres validados aqui.
  //
  // Réplica exacta do jsc_video_id() do api/conteudo.php. Substitui o _ytId()
  // do js/videos.js e o _ytIdAdmin() do painel, que eram a mesma expressão
  // escrita duas vezes.
  function jscVideoId(url) {
    var m = String(url === null || url === undefined ? '' : url)
      .match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
    return m ? m[1] : '';
  }

  // Está publicado? Sem o campo conta como publicado, para não esconder o que
  // já esteja lá. Vale para fotografias, vídeos, marcos históricos e títulos
  // do palmarés, e por isso vive num sítio só. Réplica exacta do jsc_ativo()
  // do api/conteudo.php.
  function jscAtivo(valor) {
    return valor !== false;
  }

  // O nome que os blocos do Bloco 7 usam. Delega, em vez de repetir a regra.
  // Réplica exacta do jsc_media_ativo() do api/conteudo.php.
  function jscMediaAtivo(valor) {
    return jscAtivo(valor);
  }

  // O ano de um registo histórico, como número, ou 0 quando não há nenhum
  // utilizável. Um ano com texto ('mil novecentos') dá 0: não se adivinha.
  // Réplica exacta do jsc_ano_historico() do api/conteudo.php.
  function jscAnoHistorico(valor) {
    if (typeof valor === 'number' && isFinite(valor) && Math.floor(valor) === valor) return valor;
    var s = String(valor === null || valor === undefined ? '' : valor).trim();
    if (s === '' || !/^-?\d+$/.test(s)) return 0;
    return parseInt(s, 10);
  }

  // Ordenação estável por ano. O sort() do JavaScript é estável desde o
  // ES2019, mas o usort() do PHP só passou a ser no 8.0 — e o alojamento de
  // campinense.pt corre 7.4. Para os dois lados darem a MESMA ordem quando há
  // anos repetidos, ambos desempatam pelo índice de entrada. Sem isto, dois
  // títulos do mesmo ano podiam trocar de lugar entre o PHP e o JavaScript, e
  // a página gerada e a redesenhada deixavam de ser iguais.
  //
  // Réplica exacta do jsc_ordenar_por_ano() do api/conteudo.php.
  function jscOrdenarPorAno(lista, crescente) {
    return lista
      .map(function (item, i) { return { i: i, item: item }; })
      .sort(function (a, b) {
        var aa = a.item._ano || 0, bb = b.item._ano || 0;
        if (aa !== bb) return crescente ? (aa < bb ? -1 : 1) : (aa > bb ? -1 : 1);
        return a.i < b.i ? -1 : (a.i > b.i ? 1 : 0);
      })
      .map(function (e) { return e.item; });
  }

  // Uma modalidade está ativa? Uma modalidade sem o campo conta como ativa —
  // é a regra que o site já usa, e apertá-la esconderia modalidades que hoje
  // aparecem. Réplica exacta do jsc_modalidade_ativa() do api/conteudo.php.
  function jscModalidadeAtiva(valor) {
    return valor !== false;
  }

  // Um endereço que vai para uma PROPRIEDADE (el.href = ...), não para um
  // atributo de HTML escrito à mão. Aqui não se escapa nada — escapar
  // transformaria & em &amp; dentro do endereço — mas recusa-se o esquema.
  //
  // Sem isto, um "javascript:..." guardado no painel no endereço de um botão do
  // herói ou de uma rede social ficava no href e corria ao primeiro clique.
  // Foi medido a acontecer.
  //
  // Réplica exacta do jsc_href_seguro() do api/sanitizar.php: devolve '' onde o
  // PHP devolve null.
  function jscHrefSeguro(valor) {
    var v = String(valor === null || valor === undefined ? '' : valor).trim();
    if (v === '') return '';
    // Tira os caracteres de controlo que servem para disfarçar o esquema,
    // por exemplo "java\tscript:".
    var limpo = v.replace(/[\x00-\x20]+/g, '');
    if (/^[a-z0-9.+-]*script\s*:/i.test(limpo)) return '';
    if (/^(javascript|vbscript|data|blob|file|about)\s*:/i.test(limpo)) return '';
    if (/^(https?|mailto|tel)\s*:/i.test(limpo)) return v;   // esquema aceite
    if (/^[a-z][a-z0-9.+-]*:/i.test(limpo)) return '';        // qualquer outro
    return v;                                                 // relativo ou âncora
  }

  // Os textos institucionais curtos que entram como HTML — o título do herói e
  // a morada. O filtro a sério está no servidor (jsc_sanitizar_inline), antes de
  // gravar; este é a segunda linha, para o caso de o valor chegar ao browser por
  // outro caminho que não a publicação.
  //
  // Mesma lista de elementos do JSC_ELEMENTOS_INLINE do api/sanitizar.php, e
  // nenhum atributo.
  var JSC_INLINE = ['BR', 'SPAN', 'STRONG', 'EM', 'B', 'I'];
  var JSC_INLINE_FORA = ['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'APPLET',
                         'FORM', 'INPUT', 'BUTTON', 'SELECT', 'OPTION', 'TEXTAREA',
                         'LINK', 'META', 'BASE', 'SVG', 'MATH', 'TEMPLATE', 'NOSCRIPT'];
  function jscHtmlSeguro(valor) {
    var texto = String(valor === null || valor === undefined ? '' : valor);
    if (texto === '') return '';
    // O <template> não executa nada do que lá está dentro: nem script, nem
    // onerror de imagem. É por isso que a análise se faz aqui.
    var t = document.createElement('template');
    t.innerHTML = texto;
    limparInline(t.content);
    return t.innerHTML;
  }
  function limparInline(no) {
    for (var i = no.childNodes.length - 1; i >= 0; i--) {
      var f = no.childNodes[i];
      if (f.nodeType === 8) { no.removeChild(f); continue; }   // comentário
      if (f.nodeType === 3) continue;                          // texto fica
      if (f.nodeType !== 1) { no.removeChild(f); continue; }
      var nome = f.nodeName.toUpperCase();
      if (JSC_INLINE_FORA.indexOf(nome) !== -1) { no.removeChild(f); continue; }
      limparInline(f);
      if (JSC_INLINE.indexOf(nome) === -1) {
        // Não é permitido, mas o texto lá dentro é: desembrulha-se.
        while (f.firstChild) no.insertBefore(f.firstChild, f);
        no.removeChild(f);
        continue;
      }
      for (var j = f.attributes.length - 1; j >= 0; j--) {
        f.removeAttribute(f.attributes[j].name);
      }
    }
  }

  // Um valor de opacidade do painel, entre 0 e 1. Só isso: era um campo que
  // entrava cru dentro de rgba(), e com "0.5),rgb(0,0,255" acrescentava paradas
  // de cor ao gradiente do herói. Injecção de CSS medida e confirmada.
  function jscOpacidade(valor, omissao) {
    var n = parseFloat(String(valor === null || valor === undefined ? '' : valor).trim());
    if (!isFinite(n) || n < 0 || n > 1) return omissao;
    return String(n);
  }

  // Uma posição de fundo do painel. Aceita as palavras do CSS e pares de
  // percentagens ou pixéis; qualquer outra coisa dá o valor por omissão, em vez
  // de um valor inválido que o browser resolve para 0% 0%.
  function jscPosicaoFundo(valor, omissao) {
    var v = String(valor === null || valor === undefined ? '' : valor).trim();
    if (v === '') return omissao;
    if (/^(left|right|center|top|bottom)(\s+(left|right|center|top|bottom))?$/i.test(v)) return v;
    if (/^-?\d+(\.\d+)?(%|px)(\s+-?\d+(\.\d+)?(%|px))?$/.test(v)) return v;
    return omissao;
  }

  // O dia de hoje em AAAA-MM-DD, na hora local de quem visita.
  function jscHojeISO() {
    var d = new Date();
    return d.getFullYear() + '-'
      + String(d.getMonth() + 1).padStart(2, '0') + '-'
      + String(d.getDate()).padStart(2, '0');
  }

  // O bloco que o servidor escreveu neste contentor ainda serve?
  //
  // Três perguntas, e todas têm de dar sim:
  //   data-gerado  o que está guardado não é mais recente do que o gerado;
  //   data-itens   o gerador escreveu tantos itens quantos os que contamos
  //                agora (trata das notícias agendadas que venceram depois
  //                da publicação);
  //   data-desde   a lista foi gerada a contar do dia de hoje (trata da
  //                agenda, onde um evento passa a ser passado à meia-noite).
  //
  // Um atributo que não exista não é verificado: assim um bloco que não
  // precise de contagem ou de data continua a funcionar.
  function jscBlocoAtual(el, itens, desde) {
    if (!el) return false;
    var gerado = el.getAttribute('data-gerado') || '';
    if (!gerado) return false;
    var publicado = '';
    try { publicado = localStorage.getItem('jsc_publicado_em') || ''; } catch (_) {}
    if (publicado && publicado > gerado) return false;
    var n = el.getAttribute('data-itens');
    if (n !== null && itens !== undefined && Number(n) !== itens) return false;
    var d = el.getAttribute('data-desde');
    if (d !== null && desde !== undefined && d !== desde) return false;
    return true;
  }

  // As iniciais que aparecem quando não há logótipo. Réplica exacta do
  // jsc_iniciais() do api/conteudo.php, e tolerante: um nome ausente devolve
  // '' em vez de estourar. A versão que vivia dentro do patrocinadores.html
  // fazia nome.trim() sem guarda, e um registo sem nome lançava um TypeError
  // que deixava a página inteira em branco.
  function jscIniciais(nome) {
    return String(nome === null || nome === undefined ? '' : nome)
      .trim().split(/\s+/).slice(0, 2)
      .map(function (w) { return w.charAt(0); })
      .join('').toUpperCase();
  }

  // Um patrocinador está ativo? Réplica exacta do jsc_patrocinador_ativo() do
  // api/conteudo.php. As duas páginas discordavam: a inicial aceitava
  // qualquer valor verdadeiro, a de patrocinadores exigia exactamente true, e
  // um "ativo": 1 aparecia numa e não na outra.
  function jscPatrocinadorAtivo(valor) {
    if (valor === true) return true;
    if (typeof valor === 'number') return valor === 1;
    if (typeof valor === 'string') {
      var v = valor.trim().toLowerCase();
      return v === 'true' || v === '1';
    }
    return false;
  }

  // O endereço do site de um patrocinador. Só http e https — lista de
  // permitidos, não de proibidos. Sem esquema assume-se https. Réplica
  // exacta do jsc_patrocinador_url() do api/conteudo.php.
  function jscPatrocinadorUrl(website) {
    var s = String(website === null || website === undefined ? '' : website).trim();
    if (s === '') return '';
    if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = 'https://' + s.replace(/^\/+/, '');
    if (!/^https?:\/\/[^\s/?#]/i.test(s)) return '';
    return s;
  }

  // O sector. Um travessão é a marca de um campo não preenchido, não um
  // sector. Réplica exacta do jsc_patrocinador_sector().
  function jscPatrocinadorSector(valor) {
    var s = String(valor === null || valor === undefined ? '' : valor).trim();
    return (s === '-' || s === '\u2014' || s === '\u2013') ? '' : s;
  }

  // O ano de "Parceiro desde". Réplica exacta do jsc_patrocinador_desde().
  function jscPatrocinadorDesde(valor) {
    var m = String(valor === null || valor === undefined ? '' : valor).match(/(\d{4})/);
    if (!m) return '';
    var ano = parseInt(m[1], 10);
    return (ano >= 1900 && ano <= 2100) ? String(ano) : '';
  }

  // A posição da imagem no artigo de notícia. Réplica exacta do
  // jsc_noticia_imagem_pos() do api/conteudo.php: só os quatro valores que o
  // painel oferece, porque o valor vai para um nome de classe.
  function jscNoticiaImagemPos(valor) {
    var v = String(valor === null || valor === undefined ? '' : valor).trim().toLowerCase();
    return (v === 'top' || v === 'center' || v === 'left' || v === 'right') ? v : 'top';
  }

  // Um endereço absoluto, para o og:image e para os dados estruturados, que não
  // aceitam caminhos relativos. Réplica exacta do jsc_url_absoluta() do
  // api/conteudo.php — e, como lá, devolve '' quando não dá para absolutizar:
  // uma imagem embutida (data:) não tem endereço público, e um esquema que não
  // seja http(s) não se cita.
  //
  // O sítio é o endereço oficial, não o window.location: um og:image com o
  // endereço do servidor de testes é o que se publicaria a partir de lá.
  function jscUrlAbsoluta(valor, sitio) {
    var v = String(valor === null || valor === undefined ? '' : valor).trim();
    if (v === '') return '';
    if (v.indexOf('//') === 0) return '';
    if (/^https?:\/\//i.test(v)) return v;
    if (/^[a-z][a-z0-9.+-]*:/i.test(v)) return '';
    return String(sitio || '').replace(/\/+$/, '') + '/' + v.replace(/^\/+/, '');
  }

  global.jscNoticiaImagemPos = jscNoticiaImagemPos;
  global.jscUrlAbsoluta = jscUrlAbsoluta;
  global.jscEsc = jscEsc;
  global.jscEscUrl = jscEscUrl;
  global.jscUrlCss = jscUrlCss;
  global.jscEscUrlCss = jscEscUrlCss;
  global.jscVideoId = jscVideoId;
  global.jscMediaAtivo = jscMediaAtivo;
  global.jscModalidadeAtiva = jscModalidadeAtiva;
  // =====================================================================
  // O NOME QUE SE MOSTRA E O NOME QUE LIGA AS COISAS
  // =====================================================================
  // Cada escalão tem dois nomes: o 'nome' (Sub-11) e a 'designacao'
  // (Benjamins). Parecem alternativas e não são.
  //
  // O 'nome' É A CHAVE: é por ele que um atleta pertence a um escalão, que
  // um jogo entra num separador e que uma classificação se encontra
  // (fpf_class_Sub-11). Quem COMPARA usa sempre o nome, nunca isto.
  //
  // Esta função é só para MOSTRAR. Devolve a designação quando existe, e o
  // próprio nome quando não — um escalão sem designação continua a
  // aparecer, com o nome que tem, em vez de aparecer vazio.
  //
  // Gémea do jsc_escalao_rotulo() do api/conteudo.php. As duas têm de dar o
  // mesmo: uma pinta as páginas geradas no servidor, a outra o que o
  // JavaScript desenha por cima. Se divergirem, o visitante vê dois nomes
  // para o mesmo escalão na mesma página.
  var _escMapa = null;
  function jscEscalaoRotulo(nome) {
    var n = String(nome === null || nome === undefined ? '' : nome).trim();
    if (n === '') return '';
    if (_escMapa === null) {
      _escMapa = {};
      try {
        var lista = JSON.parse(localStorage.getItem('db_escaloes') || '[]');
        if (Array.isArray(lista)) {
          for (var i = 0; i < lista.length; i++) {
            var e = lista[i];
            if (!e || typeof e !== 'object') continue;
            var k = String(e.nome || '').trim();
            var d = String(e.designacao || '').trim();
            if (k !== '' && d !== '') _escMapa[k] = d;
          }
        }
      } catch (_) { _escMapa = {}; }
    }
    return Object.prototype.hasOwnProperty.call(_escMapa, n) ? _escMapa[n] : n;
  }
  // O dicionário é lido uma vez e guardado. Quando a sincronização traz
  // escalões novos, esquece-se — senão uma designação alterada no painel só
  // aparecia depois de recarregar a página.
  try {
    document.addEventListener('jsc:synced', function () { _escMapa = null; });
    window.addEventListener('storage', function (e) {
      if (e && e.key === 'db_escaloes') _escMapa = null;
    });
  } catch (_) {}

  global.jscEscalaoRotulo = jscEscalaoRotulo;
  global.jscHojeISO = jscHojeISO;
  global.jscBlocoAtual = jscBlocoAtual;
  // =====================================================================
  // SUBMISSÃO AO SERVIDOR — o que conta como entregue
  // =====================================================================
  // Isto existe porque os dois formulários públicos — a inscrição de um
  // atleta e o contacto — faziam o envio assim:
  //
  //     fetch('/api/submit.php', { ... }).catch(() => {});
  //
  // Sem await, sem olhar para a resposta, com os erros engolidos. A seguir,
  // incondicionalmente, limpavam o formulário e mostravam o painel verde.
  //
  // O api/submit.php tem sete respostas de falha — entre elas
  // "bd nao configurada" e "erro ao guardar" — e nenhuma era lida. Medido
  // com o servidor a devolver cada uma delas: o visitante via sempre
  // "Inscrição enviada com sucesso" e a inscrição ficava apenas no
  // localStorage do browser dele, onde o clube nunca lhe chega.
  //
  // O QUE CONTA COMO SUBMISSÃO CONFIRMADA, e nada menos:
  //   1. o pedido chegou a ter resposta (não houve falha de rede);
  //   2. o código de estado é 2xx;
  //   3. o corpo é JSON válido;
  //   4. esse JSON tem ok === true.
  //
  // O id vem junto quando a linha foi escrita. Não se exige, de propósito:
  // o ok === true é o contrato do servidor, e a única resposta com ok:true
  // sem id é a do engodo (honeypot), que só é dada a quem preenche o campo
  // escondido — e esses nem chegam aqui, porque o formulário trava antes.
  //
  // Devolve sempre um objecto, nunca lança:
  //   { confirmado: true,  id }
  //   { confirmado: false, motivo: 'rede'|'servidor'|'resposta'|'recusado',
  //     estado, erro }
  //
  // 'rede' é o único caso ambíguo: o pedido pode ter chegado e sido gravado
  // antes de a ligação cair. Quem chama tem de o tratar à parte e NÃO deve
  // reenviar sozinho, para não duplicar a inscrição de uma criança.
  async function jscEnviarSubmissao(tipo, dados, opcoes) {
    var o = opcoes || {};
    var resposta;
    try {
      resposta = await fetch(o.url || '/api/submit.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tipo: tipo, dados: dados }),
      });
    } catch (e) {
      return { confirmado: false, motivo: 'rede', erro: (e && e.message) || String(e) };
    }
    var corpo = null;
    try { corpo = await resposta.json(); } catch (_) { /* fica null */ }
    if (!resposta.ok) {
      return { confirmado: false, motivo: 'servidor', estado: resposta.status,
               erro: (corpo && corpo.error) || ('HTTP ' + resposta.status) };
    }
    if (!corpo || typeof corpo !== 'object') {
      return { confirmado: false, motivo: 'resposta', estado: resposta.status,
               erro: 'o servidor respondeu sem JSON' };
    }
    if (corpo.ok !== true) {
      return { confirmado: false, motivo: 'recusado', estado: resposta.status,
               erro: corpo.error || 'o servidor recusou a submissão' };
    }
    return { confirmado: true, id: corpo.id };
  }

  // Assinatura de uma submissão, para não a enviar duas vezes.
  //
  // Guarda-se o número, nunca os campos: o que fica no sessionStorage do
  // visitante não pode ser o nome de uma criança nem o email do encarregado
  // de educação. Serve só para comparar com o envio seguinte — dois irmãos
  // inscritos do mesmo computador dão assinaturas diferentes e passam os
  // dois.
  function jscAssinatura(partes) {
    var t = (partes || []).join('\u0001');
    var h = 5381;
    for (var i = 0; i < t.length; i++) { h = ((h * 33) ^ t.charCodeAt(i)) >>> 0; }
    return 'a' + h.toString(36);
  }

  // =====================================================================
  // JOGOS COMO EVENTOS DE AGENDA
  // =====================================================================
  // A página inicial lia os jogos do db_agenda e nunca do db_jogos: para um
  // jogo aparecer na inicial era preciso escrevê-lo duas vezes, uma em
  // Resultados e Classificação e outra na Agenda. Passa a vir do db_jogos, e
  // as entradas de agenda do tipo Jogo saem para não aparecer duas vezes.
  //
  // Réplicas exactas do jsc_jogo_como_evento() e do jsc_jogo_por_jogar() do
  // api/conteudo.php. Têm de dar o mesmo, senão a contagem do data-itens
  // nunca bate com o bloco que o servidor escreveu e ele é redesenhado em
  // todas as visitas.
  function jscJogoComoEvento(j) {
    var casa = String((j && j.casa) || '').trim();
    var fora = String((j && j.fora) || '').trim();
    return {
      id:      String((j && j.id) || ''),
      titulo:  (casa && fora) ? (casa + ' vs ' + fora) : (casa + fora),
      tipo:    'Jogo',
      data:    String((j && j.data) || ''),
      hora:    String((j && j.hora) || '').trim(),
      local:   String((j && j.local) || '').trim(),
      escalao: String((j && j.escalao) || '').trim(),
      estado:  String((j && j.estado) || '').trim(),
    };
  }

  //   Realizado  já aconteceu: não é "próximo", mesmo que seja hoje.
  //   Cancelado  não se anuncia um jogo que não se vai disputar.
  //   Adiado     anuncia-se, com a etiqueta — a data que lá está é a que há.
  // Sem maiúsculas porque as colagens do ZeroZero trazem "agendado" e
  // "realizado" em minúsculas e o painel escreve-os com inicial maiúscula.
  function jscJogoPorJogar(estado) {
    var e = String(estado === null || estado === undefined ? '' : estado).trim().toLowerCase();
    return e !== 'realizado' && e !== 'cancelado';
  }

  // Há no db_jogos um jogo que corresponde a esta entrada de agenda?
  // Mesmo dia, e o mesmo escalão — ou a entrada sem escalão, ou "Todos", que
  // não diz qual é. Réplica exacta do jsc_jogo_equivalente() do
  // api/conteudo.php.
  function jscJogoEquivalente(jogos, data, escalao) {
    var esc = String(escalao === null || escalao === undefined ? '' : escalao).trim();
    return (Array.isArray(jogos) ? jogos : []).some(function (j) {
      if (!j || String(j.data || '') !== String(data)) return false;
      if (esc === '' || esc.toLowerCase() === 'todos') return true;
      return String(j.escalao || '').trim().toLowerCase() === esc.toLowerCase();
    });
  }

  // A lista do que vem aí, para a página inicial: eventos de agenda que não
  // sejam jogos, mais os jogos a sério. Ordenada por data, cortada no limite.
  //
  // Uma entrada de agenda do tipo Jogo só sai quando há mesmo um jogo a
  // substituí-la. Sem jogo correspondente fica: tirá-la apagaria informação
  // que alguém escreveu e que não está em mais lado nenhum.
  function jscProximosComJogos(agenda, jogos, hojeISO, limite) {
    var hoje = String(hojeISO || '');
    var lista = [];
    (Array.isArray(agenda) ? agenda : []).forEach(function (e) {
      if (!e || typeof e !== 'object') return;
      var data = String(e.data || '');
      if (!data || data < hoje) return;
      if (e.estado === 'Cancelado') return;
      if (String(e.tipo || '').trim().toLowerCase() === 'jogo'
          && jscJogoEquivalente(jogos, data, e.escalao)) return;
      lista.push(e);
    });
    (Array.isArray(jogos) ? jogos : []).forEach(function (j) {
      if (!j || typeof j !== 'object') return;
      var data = String(j.data || '');
      if (!data || data < hoje) return;
      if (!jscJogoPorJogar(j.estado)) return;
      lista.push(jscJogoComoEvento(j));
    });
    lista.sort(function (a, b) {
      var da = String(a.data || ''), db = String(b.data || '');
      if (da !== db) return da < db ? -1 : 1;
      return String(a.hora || '').localeCompare(String(b.hora || ''));
    });
    return (limite === null || limite === undefined) ? lista : lista.slice(0, limite);
  }

  global.jscJogoEquivalente = jscJogoEquivalente;
  global.jscJogoComoEvento = jscJogoComoEvento;
  global.jscJogoPorJogar = jscJogoPorJogar;
  global.jscProximosComJogos = jscProximosComJogos;

  global.jscEnviarSubmissao = jscEnviarSubmissao;
  global.jscAssinatura = jscAssinatura;

  global.jscIniciais = jscIniciais;
  global.jscPatrocinadorAtivo = jscPatrocinadorAtivo;
  global.jscPatrocinadorUrl = jscPatrocinadorUrl;
  global.jscPatrocinadorSector = jscPatrocinadorSector;
  global.jscPatrocinadorDesde = jscPatrocinadorDesde;
  global.jscAtivo = jscAtivo;
  global.jscAnoHistorico = jscAnoHistorico;
  global.jscOrdenarPorAno = jscOrdenarPorAno;
  global.jscHrefSeguro = jscHrefSeguro;
  global.jscHtmlSeguro = jscHtmlSeguro;
  global.jscOpacidade = jscOpacidade;
  global.jscPosicaoFundo = jscPosicaoFundo;
})(typeof window !== 'undefined' ? window : this);

// =====================================================
// ATIVAR COM O TECLADO
// =====================================================
// Há cartões que são clicáveis sem serem um botão nem uma ligação: um
// <div onclick>. Ao rato respondem, ao teclado não — não recebem foco e
// não têm tecla que os acione.
//
// Estes cartões passam a levar role="button" e tabindex="0", e é aqui que
// se lhes dá a tecla: Enter e barra de espaço, como num botão a sério.
// Fica neste ficheiro por ser o único que todas as páginas carregam.
document.addEventListener('keydown', function (e) {
  if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar') return;
  var el = document.activeElement;
  if (!el || !el.hasAttribute || !el.hasAttribute('data-tecla')) return;
  e.preventDefault();
  el.click();
});
