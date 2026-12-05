// =============================================
// EMAIL.JS — envio de email (EmailJS ou servidor PHP)
// Carregado em index.html e inscricao.html
// Configurado no painel admin → Configurações → Email
// =============================================

(function() {
  'use strict';

  function getCfg() {
    try { return JSON.parse(localStorage.getItem('email_config') || '{}'); } catch { return {}; }
  }

  // ---- Envio via servidor PHP (mail.php) ------------------
  // A sendViaServer() foi removida: nada a chamava depois de o modo
  // servidor deixar de enviar daqui. Codigo morto que envia email a partir
  // do browser e precisamente o que nao deve ficar a espera de ser religado.

  function loadSDK(publicKey) {
    return new Promise((resolve, reject) => {
      if (window.emailjs) {
        try { window.emailjs.init({ publicKey }); } catch(_) {}
        resolve(); return;
      }
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/@emailjs/browser@4/dist/email.min.js';
      s.onload = () => {
        try { window.emailjs.init({ publicKey }); resolve(); }
        catch(e) { reject(e); }
      };
      s.onerror = () => reject(new Error('Falha ao carregar EmailJS'));
      document.head.appendChild(s);
    });
  }

  async function sendViaEmailJS(cfg, templateKey, params) {
    const templateId = cfg[templateKey];
    if (!templateId) return false;
    await loadSDK(cfg.publicKey);
    await window.emailjs.send(cfg.serviceId, templateId, {
      ...params,
      to_email: cfg.dest || params.email || '',
    });
    return true;
  }

  // ---- API pública ----------------------------------------

  /**
   * sendEmail(templateKey, params)
   *   templateKey: 'tplContacto' | 'tplInscricao'
   *   params: objecto com os campos do formulário
   *   returns: Promise<boolean> — true se enviado
   */
  window.sendEmail = async function(templateKey, params) {
    const cfg = getCfg();
    try {
      // MODO SERVIDOR: QUEM ENVIA E O api/submit.php, E DAQUI NAO SAI NADA.
      //
      // Sem condicoes. A primeira versao disto tinha o comentario certo e o
      // codigo errado: deixava passar quando havia serverUrl, e so travava a
      // queda para o EmailJS. Como o serverUrl nao e publicado aos
      // visitantes, parecia resolvido — mas quem usa o PAINEL tem-no
      // guardado no localStorage do seu proprio browser, e esse browser
      // continuava a enviar por cima do que o servidor ja tinha enviado.
      // Dois avisos por cada inscricao, e so para quem testa.
      //
      // O envio pelo browser deixou de ter lugar neste modo: e o
      // api/submit.php que envia, depois de gravar, com credenciais que o
      // browser nunca ve. Nao ha aqui nada a decidir.
      if (cfg.mode === 'server') return false;
      if (cfg.publicKey && cfg.serviceId) {
        return await sendViaEmailJS(cfg, templateKey, params);
      }
    } catch(err) {
      console.warn('[email.js]', err?.message || err);
    }
    return false;
  };

  window.emailConfigured = function() {
    const cfg = getCfg();
    // O !cfg.mode da segunda linha estava errado: exigia que o modo estivesse
    // AUSENTE, e o painel grava sempre mode:'emailjs'. A funcao dizia que o
    // email nao estava configurado mesmo quando estava. Nao impedia o envio —
    // o sendEmail() tem a sua propria condicao — mas mentia a quem a lesse.
    //
    // Em modo 'server' o envio deixou de ser daqui: quem envia e o
    // api/submit.php, no servidor, e o browser nao ve nem precisa de ver
    // credencial nenhuma. Por isso este modo devolve false de proposito —
    // nao ha email a enviar a partir daqui.
    if (cfg.mode === 'server') return false;
    return !!cfg.publicKey && !!cfg.serviceId;
  };

  // Expor loadEmailJS para o admin usar no botão de teste
  window.loadEmailJS = loadSDK;
})();
