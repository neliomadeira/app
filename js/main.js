// =============================================
// JUVENTUDE SPORT CAMPINENSE — MAIN JS
// =============================================

// ---- STAT COUNTER ANIMATION ----
(function () {
  if (!window.IntersectionObserver) return;
  const stats = document.querySelectorAll('.stat__num');
  if (!stats.length) return;
  const obs = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      obs.unobserve(entry.target);
      const el = entry.target;
      const raw = el.textContent.trim();
      const suffix = raw.replace(/[\d,]/g, '');
      const target = parseInt(raw.replace(/\D/g, ''), 10);
      if (!target) return;
      el.closest('.stat')?.classList.add('stat--animated');
      const duration = 900;
      const start = performance.now();
      function step(now) {
        const p = Math.min((now - start) / duration, 1);
        const ease = 1 - Math.pow(1 - p, 3);
        el.textContent = Math.round(ease * target) + suffix;
        if (p < 1) requestAnimationFrame(step);
      }
      requestAnimationFrame(step);
    });
  }, { threshold: 0.6 });
  stats.forEach(s => obs.observe(s));
})();

// ---- BUTTON RIPPLE ----
document.addEventListener('click', function (e) {
  const btn = e.target.closest('.btn');
  if (!btn) return;
  const r = document.createElement('span');
  r.className = 'btn__ripple';
  const rect = btn.getBoundingClientRect();
  const size = Math.max(rect.width, rect.height);
  r.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX - rect.left - size/2}px;top:${e.clientY - rect.top - size/2}px`;
  btn.appendChild(r);
  r.addEventListener('animationend', () => r.remove(), { once: true });
}, true);

document.addEventListener('DOMContentLoaded', () => {

  // Nav (hamburger, dropdowns, active indicators) is handled by nav.js

  // ---- CONTACT FORM ----
  const form = document.getElementById('contactForm');
  const formSuccess = document.getElementById('formSuccess');

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    // Honeypot: se preenchido, é um bot — simular sucesso sem enviar nada
    if (document.getElementById('hp_website')?.value) { form.reset(); return; }
    const btn = form.querySelector('button[type="submit"]');
    btn.textContent = 'Enviando...';
    btn.disabled = true;

    const params = {
      nome:     document.getElementById('nome')?.value || '',
      email:    document.getElementById('email')?.value || '',
      telefone: document.getElementById('telefone')?.value || '',
      assunto:  document.getElementById('assunto')?.value || '',
      mensagem: document.getElementById('mensagem')?.value || '',
    };

    // O emailOk/sent saiu com o modo EmailJS: ver a nota no js/inscricao.js.
    // O browser ja nao envia email nenhum — quem envia e o api/submit.php,
    // no servidor, depois de gravar.
    const msgObj = { ...params, data: new Date().toISOString().slice(0,10), estado: 'Não lida' };

    // Duas mensagens iguais seguidas, enviadas por engano ou por se ter
    // carregado duas vezes, não valem duas linhas na caixa do clube.
    const assinatura = jscAssinatura([params.nome, params.email, params.mensagem]);
    const jaFoi = () => { try { const v = JSON.parse(sessionStorage.getItem('jsc_contactos_enviados') || '[]');
      return Array.isArray(v) ? v : []; } catch (_) { return []; } };
    if (jaFoi().indexOf(assinatura) !== -1) {
      btn.textContent = 'Enviar mensagem'; btn.disabled = false;
      mostrarResposta('aviso', 'Esta mensagem já foi enviada. Aguarde o nosso contacto.');
      return;
    }

    // ---- 1. a base de dados, que é onde o clube vê a mensagem ----
    // Isto era fetch(...).catch(() => {}): sem await, sem ler a resposta, e a
    // seguir dizia-se sempre "Mensagem recebida". Medido com o servidor a
    // devolver "bd nao configurada", um 500 e nada (servidor em baixo): o
    // visitante via sempre o painel verde e a mensagem não chegava a lado
    // nenhum.
    const r = await jscEnviarSubmissao('contacto', msgObj);


    btn.textContent = 'Enviar mensagem';
    btn.disabled = false;

    // ---- 3. dizer a verdade ----
    if (r.confirmado) {
      try { const v = jaFoi(); v.push(assinatura);
        sessionStorage.setItem('jsc_contactos_enviados', JSON.stringify(v.slice(-20))); } catch (_) {}
      form.reset();
      mostrarResposta('sucesso', '\u2713 Mensagem recebida! Entraremos em contacto em breve.');
      return;
    }

    // Nada foi registado. O formulário NÃO é limpo.
    if (r.motivo === 'rede') {
      mostrarResposta('aviso', 'A liga\u00e7\u00e3o falhou e n\u00e3o conseguimos confirmar o envio. '
        + 'A sua mensagem continua escrita \u2014 tente novamente dentro de momentos.');
    } else {
      mostrarResposta('erro', 'N\u00e3o foi poss\u00edvel enviar a mensagem. O que escreveu continua '
        + 'aqui \u2014 tente novamente ou use o telefone ou o email indicados nesta p\u00e1gina.');
    }
    try { console.warn('[contacto] não confirmado —', r.motivo, r.erro || ''); } catch (_) {}
  });

  // Reaproveita o elemento de sucesso que já existe, mudando texto e cores:
  // assim não é preciso tocar no HTML de nenhuma das páginas que têm o
  // formulário, e não há passo de Publicar.
  function mostrarResposta(tipo, texto) {
    if (!formSuccess) { if (tipo !== 'sucesso') alert(texto); return; }
    const cores = { sucesso: ['#e8f5e9', '#2e7d32'], aviso: ['#fff4e5', '#8a4b00'], erro: ['#fdecea', '#a32018'] };
    const c = cores[tipo] || cores.sucesso;
    formSuccess.textContent = texto;
    formSuccess.style.background = c[0];
    formSuccess.style.color = c[1];
    formSuccess.setAttribute('role', tipo === 'sucesso' ? 'status' : 'alert');
    formSuccess.style.display = 'block';
    if (tipo === 'sucesso') setTimeout(() => { formSuccess.style.display = 'none'; }, 5000);
  }

  // ---- PHONE MASK (Portuguese: 9XX XXX XXX or +351 9XX XXX XXX) ----
  const telefone = document.getElementById('telefone');
  if (telefone) {
    telefone.addEventListener('input', (e) => {
      let v = e.target.value;
      const hasPrefix = v.startsWith('+351') || v.startsWith('00351');
      let digits = v.replace(/\D/g, '');
      if (digits.startsWith('351')) digits = digits.slice(3);
      digits = digits.slice(0, 9);
      let formatted = digits.replace(/^(\d{3})(\d{0,3})(\d{0,3})/, (_, a, b, c) =>
        b ? (c ? `${a} ${b} ${c}` : `${a} ${b}`) : a
      );
      e.target.value = hasPrefix ? '+351 ' + formatted : formatted;
    });
  }

  // ---- SCROLL REVEAL ANIMATION ----
  // O esconder só acontece se houver mesmo quem volte a mostrar. Antes era
  // sempre: punha-se opacity:0 em cada cartão, e se o IntersectionObserver
  // não existisse, ou se a página fosse impressa antes de o visitante lá
  // chegar, os cartões ficavam invisíveis para sempre.
  //
  // O estado invisível passou a viver no CSS, sob a marca .jsc-anima, para
  // que a impressão e a preferência por movimento reduzido o possam
  // desfazer — com estilos em linha não conseguiam.
  const revealElements = document.querySelectorAll(
    '.category-card, .news-card, .about__text, .about__visual, .contact__info, .contact__form, .gallery__item, .stat'
  );
  const semMovimento = window.matchMedia
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (revealElements.length && window.IntersectionObserver && !semMovimento) {
    document.documentElement.classList.add('jsc-anima');

    const revealObserver = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('revealed');
          revealObserver.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12 });

    revealElements.forEach((el, i) => {
      el.classList.add('jsc-revelar');
      el.style.transitionDelay = `${i * 0.07}s`;
      revealObserver.observe(el);
    });
  }

  document.head.insertAdjacentHTML('beforeend', `
    <style>
      .revealed { opacity: 1 !important; transform: translateY(0) !important; }
      .header--scrolled { background: rgba(13,13,13,0.98) !important; }
      .nav__link.active { color: var(--white); }
      .nav__link.active::after { transform: scaleX(1); }
    </style>
  `);

  // ---- SMOOTH SCROLL for older browsers ----
  document.querySelectorAll('a[href^="#"]').forEach(anchor => {
    anchor.addEventListener('click', (e) => {
      const href = anchor.getAttribute('href') || '';
      // Há ligações com href="#" à espera de endereço. '#' não é um
      // seletor válido e o querySelector rebentava a cada clique nelas.
      if (href === '#' || href === '#!') return;
      let alvo = null;
      try { alvo = document.querySelector(href); } catch (_) { return; }
      if (!alvo) return;
      e.preventDefault();
      const semMovimento = window.matchMedia
        && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      alvo.scrollIntoView({ behavior: semMovimento ? 'auto' : 'smooth', block: 'start' });
      // O preventDefault acima cancelava também o salto de foco do browser.
      // Era por isso que o atalho "saltar para o conteúdo" deslocava a
      // página mas deixava o foco no cabeçalho: o Tab seguinte recomeçava
      // do princípio, e o atalho não servia para nada a quem usa teclado.
      if (alvo.hasAttribute('tabindex') || /^(a|button|input|select|textarea)$/i.test(alvo.tagName)) {
        alvo.focus({ preventScroll: true });
      }
    });
  });

  // ---- CONTEÚDO DINÂMICO DO ADMIN ----
  const MESES = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
  function ptDate(str) {
    if (!str) return '';
    const d = new Date(str + 'T00:00:00');
    return `${d.getDate()} de ${MESES[d.getMonth()]}, ${d.getFullYear()}`;
  }

  const MESES_CURTOS = ['JAN','FEV','MAR','ABR','MAI','JUN','JUL','AGO','SET','OUT','NOV','DEZ'];

  // O atributo de estilo é construído com cada pedaço escapado à parte.
  // Escapar a string toda, como se fazia antes, transformava o atributo em
  // texto dentro da etiqueta e a imagem nunca aparecia.
  //
  // O jscEscUrlCss() vive no js/html.js, partilhado por todas as páginas, e
  // dá exatamente o mesmo resultado que o jsc_esc_url_css() do
  // api/conteudo.php: o cartão gerado no servidor e o cartão desenhado aqui
  // são o mesmo cartão.
  function newsCardImg(n) {
    if (!n.imagem) return '';
    const url = jscEscUrlCss(n.imagem);
    if (!url) return '';
    const size = jscEsc((n.imagemSize || 'cover').replace('auto ', ''));
    return ` style="background-image:url('${url}');background-size:${size};background-position:center;background-repeat:no-repeat"`;
  }

  function renderNoticias() {
    try {
      // O bloco das notícias pode já vir escrito no HTML pelo servidor
      // (api/gerar.php). Quando vem e está atual, não se toca: o visitante
      // já o está a ver, e reescrevê-lo só arriscava mostrar uma versão mais
      // antiga. O jscBlocoAtual() vive no js/html.js.
      if (jscBlocoAtual(document.getElementById('newsGrid'))) return;
      const raw = localStorage.getItem('jsc_noticias');
      if (!raw) return;
      const lista = JSON.parse(raw).filter(n => n.publicada)
                      .sort((a,b) => (b.data||'').localeCompare(a.data||''));
      const grid = document.getElementById('newsGrid');
      if (!grid) return;
      if (!lista.length) {
        // Sem artigos publicados — mantém HTML estático como fallback
        const btn = document.getElementById('btnVerTodasNoticias');
        if (btn) btn.style.display = 'none';
        return;
      }
      const cfg = JSON.parse(localStorage.getItem('site_config') || '{}');
      const newsCount = parseInt(cfg.homepageNewsCount) || 3;
      grid.innerHTML = lista.slice(0, newsCount).map((n, i) => `
        <article class="news-card${jscEsc(i === 0 ? ' news-card--featured' : '')}" style="cursor:pointer" onclick="window.location='noticias.html?id=${n.id}'">
          <div class="news-card__img${n.imagem ? '' : ` news-card__img--${jscEsc((i % 3) + 1)}`}"${newsCardImg(n)}>
            <span class="news-card__cat">${jscEsc(n.categoria || '')}</span>
          </div>
          <div class="news-card__body">
            <time class="news-card__date">${jscEsc(ptDate(n.data))}</time>
            <h3 class="news-card__title">${jscEsc(n.titulo)}</h3>
            ${n.resumo ? `<p class="news-card__excerpt">${jscEsc(n.resumo.replace(/<[^>]+>/g,'').slice(0,160))}</p>` : ''}
            <a class="news-card__link" href="noticias.html?id=${n.id}">Ler mais &rarr;</a>
          </div>
        </article>`).join('');

      const btn = document.getElementById('btnVerTodasNoticias');
      if (btn) btn.style.display = lista.length > newsCount ? '' : 'none';
    } catch(e) {
      // Erro ao renderizar noticias — mantém HTML estático
    }
  }

  // ---- News archive overlay ----
  function getNoticiasLista() {
    try {
      const raw = localStorage.getItem('jsc_noticias');
      return raw ? JSON.parse(raw).filter(n => n.publicada)
                    .sort((a,b) => (b.data||'').localeCompare(a.data||'')) : [];
    } catch(e) { return []; }
  }

  function archiveDateBox(data) {
    if (!data) return '<div class="news-archive__date-box"></div>';
    const d = new Date(data + 'T00:00:00');
    return `<div class="news-archive__date-box">
      <span class="news-archive__day">${jscEsc(d.getDate())}</span>
      <span class="news-archive__month">${jscEsc(MESES_CURTOS[d.getMonth()])}</span>
    </div>`;
  }

  function showArchiveList() {
    const lista = getNoticiasLista();
    const body  = document.getElementById('newsArchiveBody');
    document.getElementById('newsArchiveTitle').textContent = 'Todas as Notícias';
    body.innerHTML = `<div class="news-archive__list">${
      lista.map((n, i) => `
        <div class="news-archive__item" role="button" tabindex="0" data-tecla onclick="openNewsArticle(${n.id})">
          ${archiveDateBox(n.data)}
          <div class="news-archive__img${n.imagem ? '' : ` news-card__img--${jscEsc((i % 3) + 1)}`}"
               ${n.imagem ? `style="background-image:url('${jscEscUrlCss(n.imagem)}');background-size:cover;background-position:center;background-repeat:no-repeat"` : ''}></div>
          <div class="news-archive__info">
            <span class="news-archive__cat">${jscEsc(n.categoria || '')}</span>
            <div class="news-archive__heading">${jscEsc(n.titulo)}</div>
            ${n.resumo ? `<p class="news-archive__excerpt">${jscEsc(n.resumo.replace(/<[^>]+>/g, ''))}</p>` : ''}
          </div>
        </div>`).join('')
    }</div>`;
  }

  window.showArchiveList = showArchiveList;

  window.openNewsArchive = function() {
    showArchiveList();
    document.getElementById('newsArchive').classList.add('open');
    document.body.style.overflow = 'hidden';
  };

  window.openNewsArticle = function(id) {
    const lista = getNoticiasLista();
    const n = lista.find(x => x.id == id);
    if (!n) return;

    const archive = document.getElementById('newsArchive');
    const body    = document.getElementById('newsArchiveBody');
    document.getElementById('newsArchiveTitle').textContent = n.categoria || 'Notícia';

    const imgPos  = n.imagemPos  || 'top';
    const imgSize = (n.imagemSize || 'cover').replace('auto ', '');
    const imgStyle = n.imagem
      ? `background-image:url('${jscEscUrlCss(n.imagem)}');background-size:${jscEsc(imgSize)};background-position:center;background-repeat:no-repeat`
      : '';
    const imgHtml = n.imagem
      ? `<div class="news-article__img news-article__img--${jscEsc(imgPos)}" style="${imgStyle}"></div>`
      : '';
    const topImg  = imgHtml && (imgPos === 'top'  )  ? imgHtml : '';
    const midImg  = imgHtml && (imgPos === 'center') ? imgHtml : '';
    const bodyImg = imgHtml && (imgPos === 'left' || imgPos === 'right') ? imgHtml : '';

    body.innerHTML = `
      <button class="news-archive__back" onclick="showArchiveList();document.getElementById('newsArchiveTitle').textContent='Todas as Notícias'">
        &#8592; Voltar à lista
      </button>
      <div class="news-article">
        ${topImg}
        <h2 class="news-article__title">${jscEsc(n.titulo)}</h2>
        <div class="news-article__meta">
          <span class="news-article__cat-badge">${jscEsc(n.categoria || '')}</span>
          <time>${jscEsc(ptDate(n.data))}</time>
        </div>
        ${midImg}
        <div class="news-article__body">
          ${bodyImg}${n.resumo || '<em style="color:#aaa">Sem texto disponível.</em>'}
        </div>
        <div style="clear:both"></div>
      </div>`;

    archive.classList.add('open');
    document.body.style.overflow = 'hidden';
    body.scrollTop = 0;
  };

  // Close archive
  function closeNewsArchive() {
    document.getElementById('newsArchive').classList.remove('open');
    document.body.style.overflow = '';
  }
  document.getElementById('newsArchiveClose')?.addEventListener('click', closeNewsArchive);
  document.getElementById('newsArchive')?.addEventListener('click', (e) => {
    if (e.target === document.getElementById('newsArchive')) closeNewsArchive();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeNewsArchive();
  });

  renderNoticias();
  renderAniversarios();

  // Re-render when admin saves in another tab
  window.addEventListener('storage', (e) => {
    if (e.key === 'jsc_noticias') renderNoticias();
    if (e.key === 'db_atletas')   renderAniversarios();
  });
  window.addEventListener('storage', (e) => {
    if (e.key === 'site_aviso') location.reload();
  });

  // Re-render após sincronização com o servidor
  document.addEventListener('jsc:synced', () => {
    renderNoticias();
    renderAniversarios();
  });

  // ====================================================================
  // ANIVERSARIANTES DO MÊS
  // ====================================================================
  // Este bloco já esteve aqui, saiu, e voltou com outra base. Vale a pena
  // saber-se porquê, porque a diferença não se vê no ecrã.
  //
  // A VERSÃO ANTIGA LIA O dataNascimento. Esse campo nunca foi publicado —
  // a projecção pública não o inclui, e a bateria verifica isso a cada
  // corrida. Logo o bloco não tinha com que se encher num visitante; enchia-se
  // só em quem já tinha usado o painel nesse browser, com uma cópia antiga
  // congelada no localStorage. Medido e reportado: o painel mostrava uma data
  // e a página mostrava outra, com os dígitos trocados, e publicar não
  // corrigia nada.
  //
  // A VERSÃO DE AGORA LÊ CAMPOS DERIVADOS que o servidor publica: o
  // 'aniversario' ("MM-DD") e o 'anoNasc' ("YYYY"). O dataNascimento em si
  // continua fora da projecção pública, e com ele o resto da ficha.
  //
  // Juntos, os dois dão a data de nascimento completa, e isso é deliberado:
  // decisão do Nelio, com o argumento de que estes dados já são públicos na
  // FPF e no zerozero. Fica escrito aqui para quem leia mais tarde não julgar
  // que foi descuido — e para quem um dia quiser voltar atrás saber que basta
  // tirar o 'anoNasc' da allowlist e a idade destes cartões.
  //
  // A idade calcula-se aqui, no dia em que se mostra, e não na publicação:
  // uma idade publicada em Janeiro estaria errada em Dezembro.
  //
  // Quem é inactivo não entra. Um 'aniversario' vazio ou mal formado também
  // não: o servidor devolve '' quando a data guardada não é uma data.
  // DUAS FORMAS DE DADOS, E AS DUAS TEM DE FUNCIONAR.
  //
  // O mesmo db_atletas do localStorage e escrito por dois sitios diferentes,
  // e com formas diferentes:
  //
  //   o js/sync.js escreve a PROJECCAO PUBLICA — aniversario "MM-DD" e
  //   anoNasc "YYYY", sem o dataNascimento;
  //
  //   o painel escreve os REGISTOS INTEIROS, com dataNascimento e sem os
  //   campos derivados, porque sao derivados na publicacao.
  //
  // O painel vive no mesmo endereco do site, logo partilha este localStorage.
  // A primeira versao disto lia so o campo publicado, e o resultado foi
  // medido: em quem usa o painel, a seccao nao aparecia de todo — zero
  // cartoes. Foi assim que o Nelio a viu.
  //
  // A ordem importa e nao e simetrica: o campo PUBLICADO ganha sempre, e o
  // registo do painel e so o recurso. Numa copia antiga, guardada antes de
  // haver campos derivados, o recurso usa a data que la estiver — mas essa
  // copia e substituida na primeira sincronizacao, que traz ja a forma nova.
  function jscAniversario(a) {
    const m = /^(\d{2})-(\d{2})$/.exec(String(a.aniversario || ''));
    if (m) {
      const ano = /^\d{4}$/.test(String(a.anoNasc || '')) ? Number(a.anoNasc) : null;
      return { mes: Number(m[1]), dia: Number(m[2]), ano: ano };
    }
    const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(a.dataNascimento || ''));
    if (d) return { mes: Number(d[2]), dia: Number(d[3]), ano: Number(d[1]) };
    return null;
  }

  function renderAniversarios() {
    try {
      const atletas = JSON.parse(localStorage.getItem('db_atletas') || '[]');
      const hoje    = new Date();
      const dia     = hoje.getDate();
      const mes     = hoje.getMonth() + 1; // 1-12, como o 'aniversario'
      const MESES_PT = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho',
                        'Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];

      const lista = atletas
        .map(a => ({ a: a, n: jscAniversario(a) }))
        .filter(x => x.n !== null && x.n.mes === mes && x.a.estado !== 'Inactivo')
        .map(({ a, n }) => {
          // A idade que a pessoa FAZ ESTE ANO: a que já fez se o dia passou,
          // a que vai fazer se ainda não. É a conta certa para as três frases
          // lá em baixo. Sem ano, o cartão sai sem idade em vez de sair com
          // um número inventado.
          const idade = n.ano === null ? null : hoje.getFullYear() - n.ano;
          return { ...a, _dia: n.dia, _hoje: n.dia === dia, _passou: n.dia < dia,
                   _idade: (idade !== null && idade >= 0 && idade < 120) ? idade : null };
        })
        .sort((a, b) => (b._hoje - a._hoje) || (a._dia - b._dia));

      const section = document.getElementById('aniversariosSection');
      if (!section) return;

      if (!lista.length) { section.style.display = 'none'; return; }

      const tag   = section.querySelector('.section__tag');
      const title = section.querySelector('.section__title');
      if (tag)   tag.textContent   = MESES_PT[mes - 1];
      if (title) title.textContent = 'Aniversariantes do Mês';

      section.style.display = '';
      document.getElementById('aniversariosLista').innerHTML = lista.map(a => {
        // Três formas, e não duas: o aniversário que já passou dizia "faz",
        // como se estivesse para vir. Foi reportado a 15 de Dezembro sobre um
        // atleta que fizera anos a 13.
        const anos = a._idade === null ? '' : ` ${jscEsc(a._idade)} anos`;
        const detalhe = a._hoje
          ? `faz${anos || ' anos'} <strong>hoje</strong> 🎉`
          : a._passou
            ? `dia ${jscEsc(a._dia)} &middot; fez${anos || ' anos'}`
            : `dia ${jscEsc(a._dia)} &middot; faz${anos || ' anos'}`;
        const avatar = a.foto
          ? `<img src="${jscEscUrl(a.foto)}" alt="" class="birthday__foto" loading="lazy"
               onerror="this.outerHTML='<div class=&quot;birthday__icon&quot;>🎂</div>'">`
          : `<div class="birthday__icon">🎂</div>`;
        return `
          <div class="birthday__card${jscEsc(a._hoje ? ' birthday__card--today' : '')}">
            ${avatar}
            <div class="birthday__info">
              <strong class="birthday__nome">${jscEsc(a.nome)}</strong>
              ${a.escalao ? `<span class="birthday__escalao">${jscEsc(jscEscalaoRotulo(a.escalao))}</span>` : ''}
              <span class="birthday__detalhe">${detalhe}</span>
            </div>
          </div>`;
      }).join('');
    } catch(e) {}
  }


  // Escalões
  //
  // Mesmo cartão que o modelos/escaloes.php gera. Um escalão sem nome não
  // produz cartão: sem nome não há ligação nem título.
  //
  // Quantos atletas mostrar. Só um inteiro acima de zero conta. Antes bastava
  // "if (e.atletas)": com o número 0 acertava, mas com a string "0" — que é o
  // que chega de um JSON editado à mão ou de uma importação — a página
  // escrevia "0 atletas inscritos", que não diz que o escalão está vazio, diz
  // que ninguém preencheu o campo. Mesma regra do jsc_escalao_atletas().
  function escalaoAtletas(valor) {
    if (typeof valor === 'boolean' || valor === null || valor === undefined) return null;
    if (typeof valor === 'string') {
      valor = valor.trim();
      if (!/^-?\d+$/.test(valor)) return null;
    }
    const n = parseInt(valor, 10);
    return (isNaN(n) || n <= 0) ? null : n;
  }

  try {
    const raw = localStorage.getItem('db_escaloes');
    const grid = document.getElementById('categoriesGrid');
    if (grid && raw) {
      // Gémeo do jsc_escalao_na_formacao() do api/conteudo.php: uma equipa
      // com formacao === false não tem cartão aqui. Ausente quer dizer sim,
      // para nenhum escalão que já existe desaparecer. Se os dois divergirem,
      // a grelha desenhada pelo browser fica diferente da que o servidor
      // escreveu — e a bateria compara-as cartão a cartão.
      const lista = JSON.parse(raw)
        .filter(e => e && (e.nome || '').toString().trim() !== '')
        .filter(e => e.formacao !== false && e.formacao !== 0 && e.formacao !== '0'
                  && e.formacao !== '' && e.formacao !== 'false');

      // Se o servidor já escreveu esta grelha e ela continua a servir, não se
      // lhe toca: o visitante já a está a ver, sem JavaScript nenhum.
      if (!jscBlocoAtual(grid, lista.length)) {
        if (!lista.length) {
          grid.innerHTML = '\n        <p class="jsc-vazio">Escalões a atualizar.</p>\n      ';
        } else {
          grid.innerHTML = lista.map(e => {
            const nome       = (e.nome || '').toString().trim();
            const designacao = (e.designacao || '').toString().trim();
            const faixa      = (e.faixa || '').toString().trim();
            const descricao  = (e.descricao || '').toString().trim();
            // Os itens da lista, pela mesma ordem do modelo. Campo vazio não
            // produz <li>, e sem nenhum item não há <ul> — em vez de ficar uma
            // lista vazia no cartão.
            const itens = [];
            const treinos = (e.treinos || '').toString().trim();
            if (treinos) itens.push(treinos);
            const treinador = (e.treinador || '').toString().trim();
            if (treinador) itens.push('Treinador: ' + treinador);
            // competicao e local são administráveis na secção Futebol Formação
            // do painel e até agora não apareciam em sítio nenhum do site.
            const competicao = (e.competicao || '').toString().trim();
            if (competicao) itens.push(competicao);
            const local = (e.local || '').toString().trim();
            if (local) itens.push(local);
            const atletas = escalaoAtletas(e.atletas);
            if (atletas !== null) itens.push(atletas + ' atletas inscritos');

            // A DESIGNAÇÃO SUBSTITUI O Sub-X, não o acompanha — o mesmo que o
            // modelos/escaloes.php faz. O cartão mostrava os dois: "Sub-11"
            // em cima, pequeno, e "Benjamins" como título. Passa a mostrar só
            // o nome por que o clube trata o escalão; sem designação mostra-se
            // o nome, que é melhor do que um cartão sem título.
            //
            // Aqui não se chama o jscEscalaoRotulo(): o escalão que se está a
            // desenhar JÁ TEM a designação à mão. Aquela função é para quem só
            // tem o nome (um jogo, um atleta) e precisa de ir procurar.
            return `
            <div class="category-card${e.destaque ? ' category-card--featured' : ''}">
              ${e.destaque ? '<div class="category-card__badge">Destaque</div>' : ''}
              <h3 class="category-card__name">${jscEsc(designacao || nome)}</h3>
              ${faixa ? `<p class="category-card__age-range">${jscEsc(faixa)}</p>` : ''}
              ${descricao ? `<p class="category-card__desc">${jscEsc(descricao)}</p>` : ''}
              ${itens.length ? `<ul class="category-card__list">
                ${itens.map(i => `<li>${jscEsc(i)}</li>`).join('\n                ')}
              </ul>` : ''}
              <a href="escalao.html?escalao=${jscEsc(encodeURIComponent(nome))}" class="esc-link">Ver plantel →</a>
            </div>`;
          }).join('');
        }
      }
    }
  } catch(e) {}

  // Agenda pública
  try {
    const grid = document.getElementById('agendaPublicGrid');
    if (grid) {
      const raw = localStorage.getItem('db_agenda');
      const TIPO_CLS = { Jogo:'jogo', Torneio:'torneio', Treino:'treino', 'Reunião':'reuniao', Outro:'outro' };
      // Os jogos desportivos vêm agora do db_jogos, e as entradas de agenda
      // do tipo Jogo saem para o mesmo jogo não aparecer duas vezes. Os
      // treinos, torneios, reuniões e tudo o resto ficam como estavam.
      // Mesma regra do jsc_agenda_proximos($conteudo, ..., true) do
      // api/conteudo.php — se as duas discordarem, a contagem do data-itens
      // nunca bate e o bloco é redesenhado em todas as visitas.
      let agendaRaw = [], jogosRaw = [];
      try { agendaRaw = raw ? JSON.parse(raw) : []; } catch (_) {}
      try { jogosRaw = JSON.parse(localStorage.getItem('db_jogos') || '[]'); } catch (_) {}
      const lista = jscProximosComJogos(agendaRaw, jogosRaw, jscHojeISO(), 6);

      // Se o servidor já escreveu esta grelha e ela continua a servir — a
      // contagem bate e foi gerada hoje —, não se mexe. Ao virar da
      // meia-noite o data-desde deixa de bater e o bloco é redesenhado, para
      // um evento que passou não ficar na lista.
      if (!jscBlocoAtual(grid, lista.length, jscHojeISO())) {
        if (lista.length) {
          grid.innerHTML = lista.map(e => {
            const d = new Date(e.data + 'T00:00:00');
            const cls = TIPO_CLS[e.tipo] || 'outro';
            // Campo vazio não produz elemento: sem hora e sem local não há
            // linha nenhuma, em vez de dois ícones sem nada ao lado.
            const hora  = (e.hora  || '').trim();
            const local = (e.local || '').trim();
            const meta  = [
              hora  ? `&#128337; ${jscEsc(hora)}`  : '',
              local ? `&#128205; ${jscEsc(local)}` : '',
            ].filter(Boolean).join(' &nbsp;·&nbsp; ');
            return `<div class="agenda-card">
              <div class="agenda-card__date-box">
                <span class="agenda-card__day">${jscEsc(d.getDate())}</span>
                <span class="agenda-card__month">${jscEsc(MESES_CURTOS[d.getMonth()])}</span>
              </div>
              <div class="agenda-card__body">
                ${e.tipo ? `<span class="agenda-card__tipo agenda-card__tipo--${jscEsc(cls)}">${jscEsc(e.tipo)}</span>` : ''}
                <h3 class="agenda-card__title">${jscEsc(e.titulo)}</h3>
                ${meta ? `<p class="agenda-card__meta">${meta}</p>` : ''}
                ${e.escalao && e.escalao !== 'Todos' ? `<p class="agenda-card__meta">&#127942; ${jscEsc(jscEscalaoRotulo(e.escalao))}</p>` : ''}
              </div>
            </div>`;
          }).join('');
        } else if (grid.getAttribute('data-gerado')) {
          // Havia eventos gerados e já não há nenhum por vir: a grelha volta
          // à mensagem de lista vazia em vez de manter cartões passados.
          grid.innerHTML = '<p class="jsc-vazio">Ainda não existem eventos agendados.</p>';
        }
      }
    }
  } catch(e) {}

  // Jogo em destaque
  try {
    const cfgJogo = JSON.parse(localStorage.getItem('site_config') || '{}');
    if (cfgJogo.jogoDestaqueAtivo) {
      // O destaque lia os jogos do db_agenda, onde era preciso escrevê-los à
      // mão uma segunda vez. Passa a sair da MESMA lista que a grelha aqui em
      // cima — jogos do db_jogos, mais as entradas de agenda do tipo Jogo que
      // não tenham jogo a substituí-las.
      //
      // É de propósito que não lê só o db_jogos: um jogo que exista apenas na
      // agenda — um particular, uma apresentação — deixaria de ter destaque
      // de um dia para o outro, sem nada no lugar. Uma regra só, para a
      // grelha e para o destaque, e nada se perde pelo caminho.
      let agendaD = [], jogosD = [];
      try { agendaD = JSON.parse(localStorage.getItem('db_agenda') || '[]'); } catch (_) {}
      try { jogosD  = JSON.parse(localStorage.getItem('db_jogos')  || '[]'); } catch (_) {}
      const jogos = jscProximosComJogos(agendaD, jogosD, jscHojeISO(), null)
        .filter(e => String(e.tipo || '').trim().toLowerCase() === 'jogo');
      const jogo = jogos[0];
      const section = document.getElementById('jogoDestaqueSection');
      const widget  = document.getElementById('jogoDestaqueWidget');
      if (jogo && section && widget) {
        const d = new Date(jogo.data + 'T00:00:00');
        const MESES_PT = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
        const alvo = new Date(jogo.data + 'T' + (jogo.hora || '00:00'));
        const cdBox = (id, label) => `
          <div style="display:flex;flex-direction:column;align-items:center;min-width:52px;background:rgba(255,255,255,0.06);border-radius:8px;padding:8px 6px">
            <span id="${jscEsc(id)}" style="font-size:1.7rem;font-weight:900;color:#FFD700;font-family:'Bebas Neue',sans-serif;line-height:1">--</span>
            <span style="color:rgba(255,255,255,0.5);font-size:0.62rem;letter-spacing:1px;text-transform:uppercase">${jscEsc(label)}</span>
          </div>`;
        widget.innerHTML = `
          <div style="color:rgba(255,255,255,0.55);font-size:0.78rem;letter-spacing:1px;text-transform:uppercase;font-weight:700">Próximo Jogo</div>
          <div style="display:flex;align-items:center;gap:24px;flex-wrap:wrap;justify-content:center">
            <div style="color:#fff;font-size:1.1rem;font-weight:700;max-width:220px">${jscEsc(jogo.titulo)}</div>
            <div style="display:flex;flex-direction:column;align-items:center;gap:2px">
              <span style="font-size:2rem;font-weight:900;color:#FFD700;font-family:'Bebas Neue',sans-serif;letter-spacing:1px">${jscEsc(d.getDate())} ${jscEsc(MESES_PT[d.getMonth()])}</span>
              <span style="color:rgba(255,255,255,0.6);font-size:0.82rem">${jscEsc(jogo.hora || '')} &nbsp;·&nbsp; ${jscEsc(jogo.local || '')}</span>
            </div>
            <div style="display:flex;gap:8px" aria-label="Contagem decrescente para o jogo">
              <!-- O cdBox() devolve markup e entra directamente. Envolvido em
                   jscEsc() — e estava — as quatro caixas apareciam como texto
                   HTML, e havia mais: os <span id="jdDias"> nunca chegavam a
                   existir, pelo que o setN() do cdTick não encontrava nada e a
                   contagem nunca contava. Em silêncio, porque o setN tem um
                   if (el). O id e a etiqueta já vão escapados dentro do helper. -->
              ${cdBox('jdDias','Dias')}${cdBox('jdHoras','Horas')}${cdBox('jdMin','Min')}${cdBox('jdSeg','Seg')}
            </div>
            ${jogo.escalao && jogo.escalao !== 'Todos' ? `<span style="background:rgba(255,215,0,0.15);color:#FFD700;padding:4px 12px;border-radius:20px;font-size:0.78rem;font-weight:700">${jscEsc(jscEscalaoRotulo(jogo.escalao))}</span>` : ''}
            <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center">
              <button id="jdIcsBtn" style="background:transparent;color:#FFD700;border:1px solid rgba(255,215,0,0.5);padding:8px 14px;border-radius:6px;font-size:0.82rem;font-weight:700;cursor:pointer">&#128197; Calendário</button>
              <a href="agenda.html" style="background:#FFD700;color:#001f4d;padding:8px 18px;border-radius:6px;font-size:0.82rem;font-weight:700;text-decoration:none">Ver agenda →</a>
            </div>
          </div>`;
        section.style.display = '';

        // Contagem decrescente ao segundo
        const cdTick = () => {
          let diff = alvo - new Date();
          if (diff < 0) diff = 0;
          const dias  = Math.floor(diff / 86400000);
          const horas = Math.floor(diff % 86400000 / 3600000);
          const min   = Math.floor(diff % 3600000 / 60000);
          const seg   = Math.floor(diff % 60000 / 1000);
          const setN = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = String(v).padStart(2, '0'); };
          setN('jdDias', dias); setN('jdHoras', horas); setN('jdMin', min); setN('jdSeg', seg);
          if (diff === 0) clearInterval(cdTimer);
        };
        const cdTimer = setInterval(cdTick, 1000);
        cdTick();

        document.getElementById('jdIcsBtn')?.addEventListener('click', () => {
          if (window.JSC_ICS) window.JSC_ICS.download({
            titulo: jogo.titulo, data: jogo.data, hora: jogo.hora,
            local: jogo.local, descricao: jogo.descricao, tipo: 'Jogo',
          });
        });
      }
    }
  } catch(e) {}

  // Equipa Sénior
  try {
    const rawInfo = localStorage.getItem('db_seniores_info');
    if (rawInfo) {
      const info = JSON.parse(rawInfo);
      // Cada campo aparece se tiver valor e desaparece se for apagado no
      // painel. Antes, apagar um campo deixava ficar o que estivesse
      // escrito no HTML — e o site continuava a mostrar o valor antigo.
      // Os quatro campos da barra, na ordem da página.
      const campos = [
        { chave: 'liga',      icone: '&#127942;', rotulo: 'Competição', id: 'seniorLiga' },
        { chave: 'temporada', icone: '&#128197;', rotulo: 'Temporada',  id: 'seniorTemporada' },
        { chave: 'treinos',   icone: '&#128337;', rotulo: 'Treinos',    id: 'seniorTreinos' },
        { chave: 'estadio',   icone: '&#128205;', rotulo: 'Local',      id: 'seniorEstadio' },
      ];
      const preenchidos = campos.filter(c => (info[c.chave] || '').toString().trim() !== '');
      const barra = document.getElementById('seniorInfoBar');
      // Se o servidor já escreveu esta barra com estes campos, não se lhe
      // toca. Quando é preciso desenhar, desenha-se a barra toda: o bloco
      // gerado só escreve os campos preenchidos, e um item que não exista
      // não se pode preencher.
      if (barra && !jscBlocoAtual(barra, preenchidos.length)) {
        barra.innerHTML = preenchidos.map(c => `
        <div class="senior-info__item">
          <span class="senior-info__icon">${c.icone}</span>
          <div>
            <span class="senior-info__label">${jscEsc(c.rotulo)}</span>
            <span class="senior-info__val" id="${jscEsc(c.id)}">${jscEsc((info[c.chave] || '').toString().trim())}</span>
          </div>
        </div>`).join('');
        // Com os quatro campos vazios a barra inteira sai, em vez de ficar
        // uma caixa vazia na página.
        barra.hidden = preenchidos.length === 0;
      }
    }
    // O plantel pode já vir escrito no HTML pelo servidor. Quando vem e a
    // contagem bate, não se mexe: o visitante já o está a ver, sem
    // JavaScript nenhum.
    //
    // Quando é preciso desenhar, desenha-se o bloco todo — grupos incluídos —
    // e não só o interior de cada grelha. Antes, isto contava com os quatro
    // grupos já existirem no HTML; o bloco gerado só escreve os que têm
    // jogadores, e um grupo que não exista não se pode preencher.
    const caixaPlantel = document.getElementById('seniorPlantel');
    const rawPlantel = localStorage.getItem('db_seniores');
    if (caixaPlantel && rawPlantel) {
      const plantel = JSON.parse(rawPlantel).filter(j => j.ativo !== false);
      if (!jscBlocoAtual(caixaPlantel, plantel.length)) {
        // Os rótulos são os que a página mostra: no plural, como nos
        // cabeçalhos. A grelha dos guarda-redes tem a sua variante.
        const grupos = [
          { pos: 'GR',  label: 'Guarda-redes', grelha: 'squad-grid squad-grid--gr' },
          { pos: 'DEF', label: 'Defesas',      grelha: 'squad-grid' },
          { pos: 'MEI', label: 'Médios',       grelha: 'squad-grid' },
          { pos: 'AVA', label: 'Avançados',    grelha: 'squad-grid' },
        ];
        const initStr = j => (j.nome || '').split(' ').slice(0, 2).map(p => p[0]).join('').toUpperCase();
        // O endereço da foto entrava no atributo sem tratamento nenhum: um
        // apóstrofo no nome do ficheiro fechava o url(...) do CSS. O
        // jscEscUrlCss() vive no js/html.js e dá exatamente o mesmo
        // resultado que o jsc_esc_url_css() do api/conteudo.php.
        const avatarStyle = j => j.foto
          ? ` style="background-image:url('${jscEscUrlCss(j.foto)}');background-size:cover;background-position:center;font-size:0"`
          : '';
        const html = grupos.map(g => {
          const jogadores = plantel.filter(j => j.posicao === g.pos);
          // Grupo sem jogadores não aparece.
          if (!jogadores.length) return '';
          return `
        <div class="squad-group">
          <h2 class="squad-group__title"><span class="squad-pos-badge squad-pos-badge--${jscEsc(g.pos.toLowerCase())}">${jscEsc(g.pos)}</span> ${jscEsc(g.label)}</h2>
          <div class="${jscEsc(g.grelha)}" id="sg${jscEsc(g.pos)}">
${jogadores.map(j => `            <div class="player-card">
              <span class="player-card__num">${jscEsc(j.numero || '—')}</span>
              <div class="player-card__avatar"${avatarStyle(j)}>${jscEsc(j.foto ? '' : initStr(j))}</div>
              <span class="player-card__name">${jscEsc(j.nome)}</span>
              <span class="player-card__pos player-card__pos--${jscEsc(j.posicao)}">${jscEsc(j.posicaoFull || j.posicao)}</span>
            </div>`).join('\n')}
          </div>
        </div>`;
        }).join('');
        caixaPlantel.innerHTML = html
          || '\n        <p class="jsc-vazio" id="plantelVazio">Plantel a atualizar.</p>\n      ';
      }
    }
  } catch(e) {}

  // Treinadores públicos
  try {
    const raw = localStorage.getItem('db_treinadores');
    if (raw) {
      const lista = JSON.parse(raw).filter(t => t.ativo !== false);
      if (lista.length) {
        const grid = document.getElementById('treinadoresPublicGrid');
        if (grid) {
          grid.innerHTML = lista.map(t => {
            const initials = t.nome.split(' ').slice(0,2).map(p => p[0]).join('').toUpperCase();
            const bgStyle = t.foto ? `style="background-image:url('${jscEscUrl(t.foto)}');background-size:cover;background-position:center;font-size:0"` : '';
            return `<div class="staff-card">
              <div class="staff-card__avatar" ${bgStyle}>${jscEsc(t.foto ? '' : initials)}</div>
              <div class="staff-card__body">
                <h3 class="staff-card__name">${jscEsc(t.nome)}</h3>
                <span class="staff-card__role">${jscEsc(t.cargo)}</span>
                <span class="staff-card__team">${jscEsc(jscEscalaoRotulo(t.escalao))}</span>
              </div>
            </div>`;
          }).join('');
        }
      }
    }
  } catch(e) {}

  // Patrocinadores
  //
  // Zona única: todos os ativos numa grelha só, pela ordem do array. Havia uma
  // divisão por três níveis, e com ela três filas separadas: uma fila sem
  // ninguém mantinha os cartões escritos à mão que estavam no HTML.
  //
  // O campo tier continua nos dados já guardados, por compatibilidade
  // histórica, e é aqui completamente ignorado. Mesmo cartão que o
  // modelos/patrocinadores-inicio.php gera.
  try {
    const raw = localStorage.getItem('db_patrocinadores');
    const grelha = document.getElementById('sponsorsGrid');
    if (grelha && raw) {
      const lista = JSON.parse(raw)
        .filter(p => p && jscPatrocinadorAtivo(p.ativo))
        .filter(p => (p.nome || '').toString().trim() !== '');

      // Se o servidor já escreveu esta grelha e ela continua a servir, não se
      // lhe toca: o visitante já a está a ver, sem JavaScript nenhum.
      if (!jscBlocoAtual(grelha, lista.length)) {
        if (!lista.length) {
          grelha.innerHTML = '\n        <p class="jsc-vazio">Patrocinadores a atualizar.</p>\n      ';
        } else {
          grelha.innerHTML = lista.map(p => {
            const nome   = (p.nome || '').toString().trim();
            const sector = jscPatrocinadorSector(p.sector);
            const logo   = (p.logo || '').toString().trim();
            const url    = jscPatrocinadorUrl(p.website);
            // Sem website não se escreve <a>: um <a> sem href não recebe foco
            // nem é anunciado como ligação, e era o que a página fazia antes.
            const et = url ? 'a' : 'div';
            const atributos = url
              ? ` href="${jscEsc(url)}" target="_blank" rel="noopener noreferrer"`
              : '';
            // <img> com alt, e não uma imagem de fundo: um fundo não tem texto
            // alternativo, e o cartão ficava sem nome acessível nenhum.
            const cabeca = logo
              ? `<img src="${jscEscUrl(logo)}" alt="${jscEsc(nome)}" class="sponsor-card__img" loading="lazy" />
              <span class="sponsor-card__title">${jscEsc(nome)}</span>`
              : `<div class="sponsor-card__logo">${jscEsc(nome)}</div>`;
            return `
            <${et} class="sponsor-card"${atributos}>
              ${cabeca}
              ${sector ? `<span class="sponsor-card__name">${jscEsc(sector)}</span>` : ''}
            </${et}>`;
          }).join('');
        }
      }
    }
  } catch(e) {}

  // Modalidades
  //
  // Mesmo cartão que o modelos/modalidades.php gera. Inativa não aparece, e
  // sem nome é descartada: sem nome não há título nem identificação nenhuma.
  //
  // Três correcções em relação à versão anterior: o ícone passa a ser
  // escapado (era o único campo desta zona que entrava em innerHTML sem
  // escape); a imagem passa pelo jscEscUrlCss(), e não pelo jscEscUrl(), que
  // não percent-encode e deixava um apóstrofo fechar o url(...); e o id da
  // ligação vai percent-encoded, porque vai no valor de um parâmetro.
  try {
    const raw = localStorage.getItem('db_modalidades');
    const grelha = document.getElementById('modalidadesGrid');
    if (grelha && raw) {
      const lista = JSON.parse(raw)
        .filter(m => m && jscModalidadeAtiva(m.ativo))
        .filter(m => (m.nome || '').toString().trim() !== '');

      // Se o servidor já escreveu esta grelha e ela continua a servir, não se
      // lhe toca: o visitante já a está a ver, sem JavaScript nenhum.
      if (!jscBlocoAtual(grelha, lista.length)) {
        if (!lista.length) {
          grelha.innerHTML = '\n        <p class="jsc-vazio">Modalidades a atualizar.</p>\n      ';
        } else {
          grelha.innerHTML = lista.map(m => {
            const nome      = (m.nome || '').toString().trim();
            const icone     = (m.icone || '').toString().trim() || '🏅';
            const descricao = (m.descricao || '').toString().trim();
            const imagem    = (m.imagem || '').toString().trim();
            const imagemPos = (m.imagemPos || '').toString().trim() || 'center';
            // Os itens da caixa, pela ordem em que aparecem. Sem nenhum, não
            // há caixa: vazia, desenha um traço e 14px de espaço por nada.
            const itens = [
              { icone: '&#128337;', valor: (m.treinos || '').toString().trim() },
              { icone: '&#128205;', valor: (m.local || '').toString().trim() },
              { icone: '&#128100;', valor: (m.responsavel || '').toString().trim() },
            ].filter(i => i.valor !== '');
            const fundo = imagem
              ? ` style="background-image:url('${jscEscUrlCss(imagem)}');background-size:cover;background-position:${jscEsc(imagemPos)}"`
              : '';
            return `
        <div class="modality-card">
          <div class="modality-card__icon-wrap"${fundo}>
            <span class="modality-card__icon" aria-hidden="true">${jscEsc(icone)}</span>
          </div>
          <div class="modality-card__body">
            <h3 class="modality-card__name">${jscEsc(nome)}</h3>
            ${descricao ? `<p class="modality-card__desc">${jscEsc(descricao)}</p>` : ''}
            ${itens.length ? `<div class="modality-card__info">
              ${itens.map(i => `<span class="modality-card__info-item">${i.icone} ${jscEsc(i.valor)}</span>`).join('\n              ')}
            </div>` : ''}
            <a href="modalidade.html?id=${jscEsc(encodeURIComponent(m.id === undefined || m.id === null ? '' : m.id))}" class="modality-card__link">Ver mais &rarr;</a>
          </div>
        </div>`;
          }).join('');
        }
      }
    }
  } catch(e) {}

  // Galeria
  //
  // Antes só corria se houvesse dados e se as fotografias tivessem endereço —
  // e por isso as cinco fotografias escritas à mão no HTML ficavam na página
  // quando a base estava vazia. Agora corre sempre: a secção inteira é gerada,
  // e sem fotografias não existe.
  try {
    initGaleria(lerGaleria());
  } catch(e) {}

});

// ---- GALERIA PÚBLICA + LIGHTBOX ---- //
//
// A secção da galeria da página inicial é escrita pela geração
// (modelos/galeria-inicio.php). Este bloco só a redesenha quando o que está na
// página deixou de servir, e trata da lightbox.
//
// Correcções em relação à versão anterior:
//   — o endereço da imagem passa pelo jscEscUrlCss(), e não pelo jscEscUrl(),
//     que não percent-encode e deixava um apóstrofo fechar o url(...);
//   — o src da lightbox passa pelo jscEscUrl(), e era atribuído cru;
//   — a variável global implícita _allFotos, que nunca era lida, desapareceu;
//   — a lightbox devolve o foco a quem a abriu e retém-no enquanto está aberta;
//   — o espaço deixa de fazer scroll ao abrir uma fotografia;
//   — uma fotografia sem endereço deixa de ser descartada: leva o cartão de
//     categoria, como na página completa.
(function() {
  let _fotos = [];      // o que o filtro actual mostra
  let _todas = [];      // tudo o que é publicável
  let _curIdx = 0;
  let _expanded = false;
  let _veioDe = null;
  const PREVIEW = 6;

  const ICONES = {
    Jogo:      '&#9917;',
    Treino:    '&#127939;',
    Conquista: '&#127942;',
    Evento:    '&#127881;',
  };
  const icone = (c) => ICONES[c] || '&#128247;';

  // Réplica exacta do jsc_media_slug() do api/conteudo.php.
  function slug(categoria) {
    let s = String(categoria || '').toLowerCase().trim();
    const de = 'áàãâéêíóôõúç', para = 'aaaaeeiooouc';
    s = s.replace(/./g, (c) => { const i = de.indexOf(c); return i === -1 ? c : para.charAt(i); });
    s = s.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return s !== '' ? s : 'outro';
  }

  // Lê e normaliza, com as mesmas regras do jsc_galeria() do PHP.
  function lerGaleria() {
    let lista = [];
    try { lista = JSON.parse(localStorage.getItem('db_galeria') || '[]'); } catch (e) { lista = []; }
    if (!Array.isArray(lista)) lista = [];
    return lista
      .filter(f => f && jscMediaAtivo(f.ativo))
      .filter(f => String(f.titulo || '').trim() !== '')
      .map(f => {
        const url = String(f.url || '').trim();
        return {
          titulo:    String(f.titulo).trim(),
          categoria: String(f.categoria || '').trim(),
          data:      String(f.data || '').trim(),
          url:       jscEscUrl(url) !== '' ? url : '',
          imgPos:    String(f.imgPos || '').trim() || 'center',
          imgSize:   String(f.imgSize || '').trim() || 'cover',
          descricao: String(f.descricao || '').trim(),
        };
      });
  }
  window.lerGaleria = lerGaleria;

  function categorias(lista) {
    const fora = [];
    lista.forEach(f => { if (f.categoria && fora.indexOf(f.categoria) === -1) fora.push(f.categoria); });
    return fora;
  }

  function initGaleria(lista) {
    _todas = lista;
    const secao = document.getElementById('galeria');
    const grid  = document.getElementById('galleryGrid');

    // Sem fotografias publicáveis a secção inteira sai da página, em vez de
    // ficar um cabeçalho "Galeria" com uma caixa a dizer que não há nada.
    if (!lista.length) {
      if (secao) secao.remove();
      return;
    }
    if (!grid) return;

    // Se o servidor já escreveu esta grelha e ela continua a servir, não se
    // lhe toca: o visitante já a está a ver, sem JavaScript.
    if (!jscBlocoAtual(grid, lista.length)) {
      desenharFiltros();
      renderGrid('');
    }
    ligarFiltros();
    ligarBotaoMais();
    ligarGrelha();
  }
  window.initGaleria = initGaleria;

  function desenharFiltros() {
    const filters = document.getElementById('galleryFilters');
    if (!filters) return;
    const cats = categorias(_todas);
    if (cats.length > 1) {
      filters.innerHTML = '<button class="gallery__filter-btn active" data-cat="">Todas</button>'
        + cats.map(c => `<button class="gallery__filter-btn" data-cat="${jscEsc(c)}">${jscEsc(c)}</button>`).join('');
    } else {
      filters.innerHTML = '';
    }
  }

  function ligarFiltros() {
    const filters = document.getElementById('galleryFilters');
    if (!filters || filters.dataset.ligado) return;
    filters.dataset.ligado = '1';
    filters.addEventListener('click', e => {
      const btn = e.target.closest('.gallery__filter-btn');
      if (!btn) return;
      filters.querySelectorAll('.gallery__filter-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      _expanded = false;
      renderGrid(btn.dataset.cat);
    });
  }

  function ligarBotaoMais() {
    const moreBtn = document.getElementById('galleryMoreBtn');
    if (!moreBtn || moreBtn.dataset.ligado) return;
    moreBtn.dataset.ligado = '1';
    moreBtn.addEventListener('click', () => {
      _expanded = true;
      const filters = document.getElementById('galleryFilters');
      renderGrid(filters?.querySelector('.active')?.dataset.cat || '');
    });
  }

  function renderGrid(cat) {
    const grid = document.getElementById('galleryGrid');
    if (!grid) return;
    _fotos = cat ? _todas.filter(f => f.categoria === cat) : _todas;
    const shown = _expanded ? _fotos : _fotos.slice(0, PREVIEW);

    grid.className = `gallery__grid${_expanded ? ' gallery__grid--expanded' : ''}`;
    grid.innerHTML = shown.map((f, i) => {
      let classe = 'gallery__item--img';
      if (i === 0) classe += ' gallery__item--tall';
      if (!_expanded && i === shown.length - 1 && shown.length >= 4) classe += ' gallery__item--wide';
      const fundo = f.url !== ''
        ? ` style="background-image:url('${jscEscUrlCss(f.url)}');background-size:${jscEsc(f.imgSize)};background-position:${jscEsc(f.imgPos)}"`
        : '';
      return `
        <div class="${classe}" data-idx="${i}"${fundo}
             tabindex="0" role="button" aria-label="Abrir foto: ${jscEsc(f.titulo)}">
          ${f.url === '' ? `<span class="gallery__icon" aria-hidden="true">${icone(f.categoria)}</span>` : ''}
          <span class="gallery__caption">${jscEsc(f.titulo)}</span>
        </div>`;
    }).join('');

    const moreWrap = document.getElementById('galleryMore');
    const moreBtn  = document.getElementById('galleryMoreBtn');
    if (moreWrap) {
      moreWrap.hidden = _expanded || _fotos.length <= PREVIEW;
      if (moreBtn) moreBtn.textContent = `Ver mais fotos (${_fotos.length - shown.length} restantes)`;
    }
  }

  function ligarGrelha() {
    const grid = document.getElementById('galleryGrid');
    if (!grid || grid.dataset.ligado) return;
    grid.dataset.ligado = '1';
    // Ouvido no contentor: funciona igual sobre a grelha gerada e sobre a
    // desenhada aqui.
    grid.addEventListener('click', e => {
      const el = e.target.closest('[data-idx]');
      if (el) openLightbox(parseInt(el.dataset.idx), el);
    });
    grid.addEventListener('keydown', e => {
      if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar') return;
      const el = e.target.closest('[data-idx]');
      if (!el) return;
      // preventDefault também no espaço: sem isto a página fazia scroll ao
      // mesmo tempo que a caixa abria.
      e.preventDefault();
      openLightbox(parseInt(el.dataset.idx), el);
    });
  }

  // Lightbox
  //
  // Só a da página inicial. A galeria.html tem uma lightbox própria, com o
  // mesmo id e o js/galeria.js a tratá-la — e este ficheiro é carregado lá
  // também. Sem esta guarda, o Escape desta versão fechava a caixa da galeria
  // antes de a versão de lá poder devolver o foco ao cartão.
  const daInicial = !!document.getElementById('galleryGrid');
  const lb      = daInicial ? document.getElementById('lightbox') : null;
  const lbImg   = daInicial ? document.getElementById('lightboxImg') : null;
  const lbTitle = document.getElementById('lightboxTitle');
  const lbDesc  = document.getElementById('lightboxDesc');
  const lbCat   = document.getElementById('lightboxCat');
  const lbCount = document.getElementById('lightboxCounter');
  const lbClose = document.getElementById('lightboxClose');
  const lbPrev  = document.getElementById('lightboxPrev');
  const lbNext  = document.getElementById('lightboxNext');

  const aberta = () => !!lb && !lb.hasAttribute('hidden');

  function openLightbox(idx, quemAbriu) {
    const lista = _fotos.length ? _fotos : _todas;
    if (!lb || !lista[idx]) return;
    _fotos = lista;
    _curIdx = idx;
    _veioDe = quemAbriu || document.activeElement;
    showSlide(_curIdx);
    lb.removeAttribute('hidden');
    document.body.style.overflow = 'hidden';
    if (lbClose) lbClose.focus();
  }

  function closeLightbox() {
    if (!lb) return;
    lb.setAttribute('hidden', '');
    document.body.style.overflow = '';
    // O foco volta ao cartão que a abriu.
    if (_veioDe && _veioDe.focus) _veioDe.focus();
    _veioDe = null;
  }

  function showSlide(idx) {
    const f = _fotos[idx];
    if (!f) return;
    if (lbImg) {
      // jscEscUrl(): era atribuído cru, e é o único sítio do projeto onde um
      // endereço do painel entrava no DOM sem passar pela política de URL.
      lbImg.src = jscEscUrl(f.url);
      lbImg.alt = f.titulo || '';
      lbImg.hidden = f.url === '';
    }
    if (lbTitle) lbTitle.textContent = f.titulo || '';
    if (lbDesc)  lbDesc.textContent  = f.descricao || '';
    if (lbCat)   { lbCat.textContent = f.categoria || ''; lbCat.hidden = !f.categoria; }
    if (lbCount) lbCount.textContent = `${idx + 1} / ${_fotos.length}`;
    if (lbPrev)  lbPrev.hidden = _fotos.length <= 1;
    if (lbNext)  lbNext.hidden = _fotos.length <= 1;
  }

  const anda = (passo) => {
    if (!_fotos.length) return;
    _curIdx = (_curIdx + passo + _fotos.length) % _fotos.length;
    showSlide(_curIdx);
  };

  if (lbClose) lbClose.addEventListener('click', closeLightbox);
  if (lb) lb.addEventListener('click', e => { if (e.target === lb) closeLightbox(); });
  if (lbPrev) lbPrev.addEventListener('click', () => anda(-1));
  if (lbNext) lbNext.addEventListener('click', () => anda(1));

  document.addEventListener('keydown', e => {
    if (!daInicial || !aberta()) return;
    if (e.key === 'Escape')     { closeLightbox(); return; }
    if (e.key === 'ArrowLeft')  anda(-1);
    if (e.key === 'ArrowRight') anda(1);
    // O foco não sai da caixa enquanto ela está aberta.
    if (e.key === 'Tab') {
      const focaveis = Array.from(lb.querySelectorAll('button:not([hidden]), a[href]'))
        .filter(el => el.offsetParent !== null);
      if (!focaveis.length) return;
      const primeiro = focaveis[0], ultimo = focaveis[focaveis.length - 1];
      if (e.shiftKey && document.activeElement === primeiro) { e.preventDefault(); ultimo.focus(); }
      else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primeiro.focus(); }
    }
  });

  // Touch swipe on lightbox
  let _touchX = null;
  if (lb) {
    lb.addEventListener('touchstart', e => { _touchX = e.touches[0].clientX; }, { passive: true });
    lb.addEventListener('touchend', e => {
      if (_touchX === null) return;
      const dx = e.changedTouches[0].clientX - _touchX;
      _touchX = null;
      if (Math.abs(dx) < 40) return;
      anda(dx < 0 ? 1 : -1);
    }, { passive: true });
  }

  // Quando os dados do servidor chegam (sync.js) ou o painel grava noutro
  // separador.
  document.addEventListener('jsc:synced', () => { try { initGaleria(lerGaleria()); } catch (e) {} });
  window.addEventListener('storage', (e) => {
    if (e.key === 'db_galeria') { try { initGaleria(lerGaleria()); } catch (_) {} }
  });
})();

// ---- HERO SLIDESHOW ----
(function() {
  try {
    const cfg  = JSON.parse(localStorage.getItem('site_config') || '{}');
    if (!cfg.heroSlideshow) return;

    const noticias = JSON.parse(localStorage.getItem('jsc_noticias') || '[]')
      .filter(n => n.publicada && n.imagem);
    if (noticias.length < 1) return;

    const hero    = document.querySelector('.hero');
    const slideBg = document.getElementById('heroSlideBg');
    if (!hero || !slideBg) return;

    // Mesmo tratamento do js/site-config.js: a opacidade é um número entre 0 e
    // 1, e a imagem passa pelo jscUrlCss(). Entravam as duas cruas numa
    // declaração de CSS.
    const overlay = jscOpacidade(cfg.heroOverlay, '0.65');
    const speed   = parseInt(cfg.heroSlideSpeed) || 6000;
    let   idx     = 0;

    function applySlide(n) {
      const imagem = jscUrlCss(n.imagem);
      if (!imagem) return;   // endereço recusado: fica o slide anterior
      slideBg.style.backgroundImage = `linear-gradient(rgba(0,27,77,${overlay}),rgba(0,27,77,${overlay})),url('${imagem}')`;
      slideBg.style.backgroundPosition = jscPosicaoFundo(n.imagemPos, 'center');
    }

    function showSlide(n) {
      slideBg.classList.remove('visible');
      setTimeout(() => {
        applySlide(n);
        slideBg.classList.add('visible');
      }, 400);
    }

    // Aplicar primeiro slide imediatamente
    applySlide(noticias[0]);
    slideBg.classList.add('visible');

    if (noticias.length > 1) {
      setInterval(() => {
        idx = (idx + 1) % noticias.length;
        showSlide(noticias[idx]);
      }, speed);
    }
  } catch(e) {}
})();
