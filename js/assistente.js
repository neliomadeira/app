// =====================================================================
// ASSISTENTE DO CLUBE — respostas exactas, sem inventar nada
// =====================================================================
// Uma caixa onde se escreve uma pergunta e sai uma resposta, construída a
// partir do que está publicado no site e de mais nada. Não há modelo de
// linguagem nenhum aqui dentro: são regras.
//
// A REGRA QUE MANDA EM TUDO: nunca inventar. Um horário de treino errado é
// pior do que não haver resposta nenhuma — o pai aparece no campo à hora
// errada e a culpa é do site. Por isso, quando o campo que responderia está
// vazio, a resposta diz que ainda não está publicado e dá o contacto do
// clube, em vez de arranjar alguma coisa parecida.
//
// Quando nenhuma regra reconhece a pergunta, esta função devolve null e a
// pesquisa.html faz o que sempre fez: mostra os resultados da pesquisa. O
// assistente acrescenta, nunca substitui.
//
// As fontes são as mesmas do resto do site — db_escaloes, db_jogos,
// db_agenda, site_config, dados_clube — pelo que uma alteração no painel
// aparece aqui sem se tocar neste ficheiro.
(function (global) {
  'use strict';

  function ler(chave, omissao) {
    try {
      var raw = localStorage.getItem(chave);
      if (!raw) return omissao;
      var v = JSON.parse(raw);
      return (v === null || v === undefined) ? omissao : v;
    } catch (_) { return omissao; }
  }

  function esc(s) {
    return (global.jscEsc ? global.jscEsc(s) : String(s == null ? '' : s));
  }

  function rotulo(nome) {
    return global.jscEscalaoRotulo ? global.jscEscalaoRotulo(nome) : String(nome || '');
  }

  function texto(v) { return String(v == null ? '' : v).trim(); }

  function ligacaoEscalao(nome) {
    return 'escalao.html?escalao=' + encodeURIComponent(nome);
  }

  // ---- A época desportiva ---------------------------------------------
  // De Julho a Dezembro estamos na época que COMEÇA nesse ano: em Dezembro
  // de 2026 estamos na época 2026/27. De Janeiro a Junho continuamos na que
  // começou no ano anterior.
  //
  // É isto que faz a tabela dos anos de nascimento mudar sozinha em Julho,
  // sem ninguém ter de lá ir ao painel uma vez por ano — e sem ficar errada
  // em silêncio se se esquecerem.
  function epocaDe(d) {
    d = d || new Date();
    return d.getMonth() >= 6 ? d.getFullYear() : d.getFullYear() - 1;
  }

  // ---- Os anos de nascimento de um escalão ----------------------------
  // A FPF publica a correspondência por ANO DE NASCIMENTO, não por idade, e
  // é por isso que ela é a resposta fiável: a idade de uma criança muda a
  // meio da época e o ano de nascimento não.
  //
  // Cada escalão cobre dois sub-escalões consecutivos e a chave é o de cima:
  // os Benjamins são Sub-10 e Sub-11, e a chave é 'Sub-11'. Daí a conta:
  // para Sub-N, o ano de cima é época − (N − 1), e o de baixo é mais um.
  //
  // Os Pré-Petizes (Sub-5) são a excepção: um ano só.
  //
  // Verificado contra a tabela da FPF para 2026/27, oito em oito escalões.
  // Um escalão cuja chave não seja Sub-N — 'Futsal Feminino', 'Seniores' —
  // não entra nesta conta e devolve null, de propósito.
  function anosDe(chave, epoca) {
    var m = /^Sub-(\d+)$/.exec(texto(chave));
    if (!m) return null;
    var n = parseInt(m[1], 10);
    if (!(n > 0)) return null;
    var deCima = epoca - (n - 1);
    return n <= 5 ? [deCima] : [deCima + 1, deCima];
  }

  function escaloes() {
    var l = ler('db_escaloes', []);
    return Array.isArray(l) ? l.filter(function (e) {
      return e && typeof e === 'object' && texto(e.nome) !== '';
    }) : [];
  }

  function porAnoDeNascimento(ano, epoca) {
    var lista = escaloes();
    for (var i = 0; i < lista.length; i++) {
      var anos = anosDe(lista[i].nome, epoca);
      if (anos && anos.indexOf(ano) !== -1) return lista[i];
    }
    return null;
  }

  // ---- Perguntas ------------------------------------------------------
  // Cada regra devolve { titulo, html } ou null. A primeira que reconhecer a
  // pergunta responde; a ordem conta.

  function normalizar(s) {
    return String(s || '').toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }

  var CONTACTO_FINAL =
    '<p class="asst-nota">A palavra final é do clube: confirme no '
    + '<a href="contacto.html">contacto</a> antes de contar com isto.</p>';

  function blocoContacto() {
    var cfg = ler('site_config', {});
    var tel = texto(cfg.contactPhone);
    var mail = texto(cfg.contactEmail);
    var linhas = [];
    if (tel)  linhas.push('&#128222; <a href="tel:' + esc(tel.replace(/\s+/g, '')) + '">' + esc(tel) + '</a>');
    if (mail) linhas.push('&#9993; <a href="mailto:' + esc(mail) + '">' + esc(mail) + '</a>');
    return linhas.length ? '<p class="asst-contacto">' + linhas.join(' &middot; ') + '</p>' : '';
  }

  // 1. «nasceu em 2016», «tem 10 anos» -> o escalão
  function regraEscalaoPorIdade(p) {
    var n = normalizar(p);
    var epoca = epocaDe();

    // Um ano sozinho não chega. «Quem ganhou o campeonato em 2017» tem um
    // ano que cai na escada dos escalões e não é data de nascimento nenhuma
    // — foi medido a falhar exactamente assim.
    //
    // Por isso exige-se uma das duas coisas: ou a pergunta é só o ano, ou
    // traz uma pista de que se está a falar de uma criança. Sem isso, a
    // pergunta segue para a pesquisa, que é onde ela tem resposta.
    var PISTA = /nasc|filh|menin|crianc|idade|\banos?\b|escalao|entra|inscri|petiz|traquin|benjamin|infanti|iniciad|juveni|junior/;
    var soOAno = /^\s*(19|20)\d{2}\s*$/.test(n);
    var anoM = (soOAno || PISTA.test(n)) ? n.match(/\b(19|20)\d{2}\b/) : null;
    var ano = anoM ? parseInt(anoM[0], 10) : null;
    var esc1 = ano !== null ? porAnoDeNascimento(ano, epoca) : null;

    // «tem 10 anos» — a idade é menos fiável do que o ano de nascimento,
    // porque muda a meio da época. Converte-se em ano e diz-se qual se usou.
    var porIdade = null, idade = null;
    if (!esc1) {
      var idadeM = n.match(/\b(\d{1,2})\s*anos?\b/);
      if (idadeM) {
        idade = parseInt(idadeM[1], 10);
        if (idade >= 3 && idade <= 25) porIdade = porAnoDeNascimento(epoca - idade, epoca);
      }
    }

    var alvo = esc1 || porIdade;
    if (!alvo) {
      // Um ano ou uma idade fora da escada: não há escalão, e dizê-lo é a
      // resposta certa. Inventar o mais próximo mandava a criança ao sítio
      // errado.
      if (ano !== null && ano >= epoca - 25 && ano <= epoca) {
        return {
          titulo: 'Nascido em ' + ano,
          html: '<p>Não há nenhum escalão de formação para quem nasceu em <strong>'
              + esc(ano) + '</strong> na época ' + esc(epoca) + '/' + esc(String(epoca + 1).slice(-2))
              + '.</p>' + blocoContacto() + CONTACTO_FINAL,
        };
      }
      return null;
    }

    var anos = anosDe(alvo.nome, epoca) || [];
    var r = rotulo(alvo.nome);
    var h = '<p>Quem nasceu em <strong>' + esc(ano !== null ? ano : (epoca - idade))
          + '</strong> entra nos <strong>' + esc(r) + '</strong>'
          + ' na época ' + esc(epoca) + '/' + esc(String(epoca + 1).slice(-2)) + '.</p>';
    if (idade !== null && ano === null) {
      h += '<p class="asst-nota">Contei a partir de ' + esc(idade)
         + ' anos. O escalão vai pelo <strong>ano de nascimento</strong>, não pela idade do dia — '
         + 'se souber o ano, escreva-o e a resposta é exacta.</p>';
    }
    h += '<ul class="asst-lista">';
    h += '<li>Anos de nascimento deste escalão: <strong>' + esc(anos.join(' e ')) + '</strong></li>';
    if (texto(alvo.faixa))     h += '<li>' + esc(texto(alvo.faixa)) + '</li>';
    if (texto(alvo.treinos))   h += '<li>Treinos: ' + esc(texto(alvo.treinos)) + '</li>';
    if (texto(alvo.treinador)) h += '<li>Treinador: ' + esc(texto(alvo.treinador)) + '</li>';
    h += '</ul>';
    h += '<p><a class="asst-btn" href="' + esc(ligacaoEscalao(alvo.nome)) + '">Ver ' + esc(r) + ' &rarr;</a> '
       + '<a class="asst-btn asst-btn--alt" href="inscricao.html">Inscrever &rarr;</a></p>';
    h += CONTACTO_FINAL;
    return { titulo: 'Escalão por ano de nascimento', html: h };
  }

  // 2. «quando treinam os benjamins», «horário dos sub-11»
  function regraTreinos(p) {
    var n = normalizar(p);
    if (!/trein|horario|hora dos|a que horas/.test(n)) return null;

    var lista = escaloes();
    // O escalão pode ser nomeado pela designação (Benjamins) ou pela chave
    // (Sub-11): o visitante lê uma e pode ter ouvido a outra.
    var alvo = null;
    for (var i = 0; i < lista.length; i++) {
      var chave = normalizar(lista[i].nome);
      var des   = normalizar(rotulo(lista[i].nome));
      if ((chave && n.indexOf(chave) !== -1) || (des && n.indexOf(des) !== -1)) { alvo = lista[i]; break; }
    }

    if (alvo) {
      var r = rotulo(alvo.nome);
      var h;
      if (texto(alvo.treinos)) {
        h = '<p>Os <strong>' + esc(r) + '</strong> treinam: <strong>'
          + esc(texto(alvo.treinos)) + '</strong>.</p>';
        if (texto(alvo.local)) h += '<p>Local: ' + esc(texto(alvo.local)) + '</p>';
        if (texto(alvo.treinador)) h += '<p>Treinador: ' + esc(texto(alvo.treinador)) + '</p>';
      } else {
        // O campo está vazio. Dizê-lo é a resposta certa.
        h = '<p>O horário de treinos dos <strong>' + esc(r)
          + '</strong> ainda não está publicado no site.</p>' + blocoContacto();
      }
      h += '<p><a class="asst-btn" href="' + esc(ligacaoEscalao(alvo.nome)) + '">Ver ' + esc(r) + ' &rarr;</a></p>';
      h += CONTACTO_FINAL;
      return { titulo: 'Treinos', html: h };
    }

    // Sem escalão nomeado: os que têm horário publicado.
    var comHorario = lista.filter(function (e) { return texto(e.treinos) !== ''; });
    if (!comHorario.length) {
      return { titulo: 'Treinos', html:
        '<p>Os horários de treino ainda não estão publicados no site.</p>'
        + blocoContacto() + CONTACTO_FINAL };
    }
    var itens = comHorario.map(function (e) {
      return '<li><a href="' + esc(ligacaoEscalao(e.nome)) + '"><strong>' + esc(rotulo(e.nome))
           + '</strong></a>: ' + esc(texto(e.treinos)) + '</li>';
    }).join('');
    return { titulo: 'Horários de treino', html:
      '<ul class="asst-lista">' + itens + '</ul>'
      + '<p class="asst-nota">Os escalões que não aparecem aqui ainda não têm horário publicado.</p>'
      + CONTACTO_FINAL };
  }

  // 3. «como inscrevo o meu filho»
  function regraInscricao(p) {
    var n = normalizar(p);
    if (!/inscri|inscrev|matricul/.test(n)) return null;
    // Os campos são os que o formulário exige de facto — não uma lista
    // escrita de cabeça. Se o formulário mudar, esta lista fica a dever, e é
    // por isso que ela é curta e não promete ser exaustiva.
    var h = '<p>A inscrição faz-se no site, no formulário de inscrição.</p>'
          + '<ul class="asst-lista">'
          + '<li>Nome do atleta e data de nascimento</li>'
          + '<li>Telefone do encarregado de educação</li>'
          + '<li>Morada e código postal</li>'
          + '<li>Autorização do encarregado de educação</li>'
          + '</ul>'
          + '<p><a class="asst-btn" href="inscricao.html">Ir para a inscrição &rarr;</a></p>'
          + blocoContacto() + CONTACTO_FINAL;
    return { titulo: 'Como inscrever', html: h };
  }

  // 4. «quando é o próximo jogo»
  function regraProximoJogo(p) {
    var n = normalizar(p);
    if (!/jogo|jogos|proximo|agenda|calendario|quando joga/.test(n)) return null;

    var hoje = new Date(); hoje.setHours(0, 0, 0, 0);
    var candidatos = [];
    var jogos = ler('db_jogos', []);
    if (Array.isArray(jogos)) jogos.forEach(function (j) {
      if (!j || !texto(j.data)) return;
      var d = new Date(texto(j.data) + 'T00:00:00');
      if (isNaN(d) || d < hoje) return;
      candidatos.push({ d: d, data: texto(j.data), hora: texto(j.hora),
        titulo: texto(j.casa) + ' &ndash; ' + texto(j.fora),
        escalao: texto(j.escalao), local: texto(j.local) });
    });
    var agenda = ler('db_agenda', []);
    if (Array.isArray(agenda)) agenda.forEach(function (e) {
      if (!e || !texto(e.data) || normalizar(e.tipo) !== 'jogo') return;
      var d = new Date(texto(e.data) + 'T00:00:00');
      if (isNaN(d) || d < hoje) return;
      candidatos.push({ d: d, data: texto(e.data), hora: texto(e.hora),
        titulo: texto(e.titulo), escalao: texto(e.escalao), local: texto(e.local) });
    });

    if (!candidatos.length) {
      return { titulo: 'Próximo jogo', html:
        '<p>Não há nenhum jogo publicado para os próximos dias.</p>'
        + '<p><a class="asst-btn" href="agenda.html">Ver a agenda &rarr;</a></p>' + CONTACTO_FINAL };
    }
    candidatos.sort(function (a, b) { return a.d - b.d; });
    var j = candidatos[0];
    var h = '<p><strong>' + j.titulo + '</strong></p><ul class="asst-lista">';
    h += '<li>' + esc(j.d.toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' }))
       + (j.hora ? ', às ' + esc(j.hora) : '') + '</li>';
    if (j.escalao && j.escalao !== 'Todos') h += '<li>' + esc(rotulo(j.escalao)) + '</li>';
    if (j.local) h += '<li>' + esc(j.local) + '</li>';
    h += '</ul><p><a class="asst-btn" href="agenda.html">Ver a agenda &rarr;</a></p>' + CONTACTO_FINAL;
    return { titulo: 'Próximo jogo', html: h };
  }

  // 5. «onde fica o campo», «qual o telefone»
  function regraContactos(p) {
    var n = normalizar(p);
    if (!/contact|telefone|telemovel|email|e-mail|morada|onde fica|onde e|onde sao|campo|estadio|direcao|moradas/.test(n)) return null;
    var cfg = ler('site_config', {});
    var clube = ler('dados_clube', {});
    var h = '';
    var morada = texto(cfg.contactAddress);
    if (morada) h += '<p>' + esc(morada.replace(/<br\s*\/?>/gi, ', ')) + '</p>';
    if (texto(clube.estadio)) h += '<p>Campo: ' + esc(texto(clube.estadio)) + '</p>';
    var c = blocoContacto();
    if (c) h += c;
    if (!h) {
      return { titulo: 'Contactos', html:
        '<p>Os contactos ainda não estão publicados no site.</p>'
        + '<p><a class="asst-btn" href="contacto.html">Página de contacto &rarr;</a></p>' };
    }
    h += '<p><a class="asst-btn" href="contacto.html">Página de contacto &rarr;</a></p>';
    return { titulo: 'Contactos', html: h };
  }

  var REGRAS = [regraEscalaoPorIdade, regraTreinos, regraInscricao, regraProximoJogo, regraContactos];

  // A pergunta entra aqui e sai uma resposta, ou null quando nenhuma regra a
  // reconhece — e aí quem manda é a pesquisa.
  function responder(pergunta) {
    var p = String(pergunta == null ? '' : pergunta).trim();
    if (p.length < 3) return null;
    for (var i = 0; i < REGRAS.length; i++) {
      var r;
      // Uma regra que rebente não pode levar a pesquisa atrás: o visitante
      // fica sem resposta mas não fica sem página.
      try { r = REGRAS[i](p); } catch (_) { r = null; }
      if (r && r.html) return r;
    }
    return null;
  }

  global.jscAssistente = responder;
  // Expostas para a bateria poder medi-las sem passar pela página.
  global.jscAssistenteEpoca = epocaDe;
  global.jscAssistenteAnos  = anosDe;
})(window);
