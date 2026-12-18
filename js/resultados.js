// =============================================
// RESULTADOS & CLASSIFICAÇÃO — JS
// =============================================

// Estavam aqui classificações completas de cinco escalões e vinte e um
// jogos com resultados inventados, a nomear doze clubes reais. Saíram: um
// resultado desportivo que não aconteceu não pode ser publicado, e muito
// menos em nome de outros clubes.
//
// A página lê agora só o que for importado ou publicado pelo painel. Sem
// isso, mostra "Sem resultados registados".
const DADOS = {};

// ---- HELPERS ---- //
const MESES = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];

function fmtData(str) {
  const d = new Date(str);
  return { day: String(d.getDate()).padStart(2,'0'), mes: MESES[d.getMonth()], full: str };
}

function calcPts(v, e) { return v * 3 + e; }

// O String(forma || '') não é defensivo por gosto: com a chave forma ausente
// — uma linha vinda de um db.json mais antigo, de uma reposição de backup ou de
// outra importação — o forma.split() lançava, o map inteiro do tbody morria e a
// classificação pública ficava sem NENHUMA linha. Medido: 0 linhas no DOM e
// "Cannot read properties of undefined (reading 'split')" na consola. Agora
// uma linha sem forma dá uma célula vazia e as outras desenham-se.
function formaHTML(forma) {
  return String(forma || '').split('').map(f => {
    const cls = f==='V'?'v':f==='E'?'e':'d';
    return `<span class="forma-dot forma-dot--${jscEsc(cls)}">${jscEsc(f)}</span>`;
  }).join('');
}

function isSC(name) {
  return /sport campinense|js campinense|campinense/i.test(name || '');
}

// Emblema do próprio clube. O escudo do Campinense não tem de vir de uma
// recolha de terceiros: é o que o painel configurar em dados_clube.logo, com o
// ficheiro local como recurso. Mesmo padrão do js/site-config.js, que já troca
// os .logo__img pelo logótipo configurado e volta ao images/logo.svg se falhar.
function logoDoClube() {
  try {
    const clube = JSON.parse(localStorage.getItem('dados_clube') || '{}');
    if (clube.logo && clube.logo.length > 10) return clube.logo;
  } catch (e) {}
  return 'images/logo.svg';
}

// Bloco de equipas de um jogo: para jogos do Campinense mostra só o
// adversário com etiqueta Casa/Fora; caso contrário mostra as duas equipas
// A marca (C)/(F) que o AF Algarve e o ZeroZero põem ao lado do nome nunca é
// para ver: é informação de lado. Tira-se do que se mostra, e serve para
// decidir o lado quando o nome do clube se perdeu e só ela ficou.
const JSC_MARCA_LADO_VIS = /\(\s*[CF]\s*\)/ig;
function semMarca(nome) {
  return String(nome == null ? '' : nome).replace(JSC_MARCA_LADO_VIS, '').replace(/\s{2,}/g, ' ').trim();
}
function marcaDe(nome) {
  const m = String(nome == null ? '' : nome).match(/\(\s*([CF])\s*\)/i);
  return m ? m[1].toUpperCase() : '';
}

// Texto que nunca é uma equipa. O "h2h" é o rótulo da ligação "frente a
// frente" do ZeroZero: entrou como nome numa colagem antiga e desenhava um
// cartão ao lado do jogo verdadeiro — as linhas duplicadas que se viam em
// Próximos Jogos. Medido com oito formas de registo: um h2h em cada lado do
// jogo desenhava dois cartões a mais.
const JSC_NAO_E_EQUIPA = /^(h2h|vs|realizado|agendado|adiado|adi|anulado|anu|cancelado|can|int|interrompido|encerrado|advers[áa]rio por identificar)$/i;

// Um registo só se desenha se tiver dois nomes de equipa a sério. Em dúvida
// não se mostra: um cartão a menos é melhor do que um cartão com "h2h" ou com
// "(C)" no lugar de um clube, que é o que o visitante lia.
function jogoRenderavel(j) {
  if (!j) return false;
  const casa = semMarca(j.casa), fora = semMarca(j.fora);
  // Um dos lados pode ser o clube cujo nome se perdeu, e aí a marca identifica-o.
  const casaOk = casa.length >= 3 || (!casa && marcaDe(j.casa));
  const foraOk = fora.length >= 3 || (!fora && marcaDe(j.fora));
  if (!casaOk || !foraOk) return false;
  if (JSC_NAO_E_EQUIPA.test(casa) || JSC_NAO_E_EQUIPA.test(fora)) return false;
  if (casa && fora && casa.toLowerCase() === fora.toLowerCase()) return false;
  return true;
}

// Duas coisas diferentes, e confundi-las desenhava um cartão sem adversário:
// o CAMPO onde o clube está e o LADO em que joga. Num registo são são o mesmo
// — o clube está em casa porque está no campo casa —, mas num registo em que
// o nome do clube se perdeu e ficou só a marca, o campo é um e o lado é o que
// a marca diz: com casa="(F)" o clube está no campo casa e joga fora, e o
// adversário é o do campo fora. Medido: o cartão saía "13 Jan Fora 16:00",
// sem nome nenhum, porque fui buscar o adversário ao campo do clube.
//
// Devolve null quando o clube não está no jogo — aí são dois terceiros e o
// "vs" é a única apresentação possível.
function clubeNoJogo(j) {
  if (isSC(j.casa)) return { campo: 'casa', emCasa: true };
  if (isSC(j.fora)) return { campo: 'fora', emCasa: false };
  const mCasa = marcaDe(j.casa), mFora = marcaDe(j.fora);
  if (!semMarca(j.casa) && mCasa) return { campo: 'casa', emCasa: mCasa === 'C' };
  if (!semMarca(j.fora) && mFora) return { campo: 'fora', emCasa: mFora !== 'C' };
  return null;
}

function jogoEquipasHtml(j) {
  // Um só formato para todos os escalões e séries: com o clube no jogo mostra-se
  // o adversário, o logótipo dele e a etiqueta do lado. O "vs" fica reservado
  // aos jogos entre terceiros, onde é a única forma de dizer quem é quem.
  const clube = clubeNoJogo(j);
  if (clube) {
    const emCasa     = clube.emCasa;
    const noCampoCasa = clube.campo === 'casa';
    const adversario = semMarca(noCampoCasa ? j.fora : j.casa);
    const advLogo    = noCampoCasa ? j.logoFora : j.logoCasa;
    return `
      <div class="jogo-equipas">
        <span class="jogo-equipa">${jogoLogo(advLogo, adversario)}${jscEsc(adversario)}</span>
        <span class="jogo-lado jogo-lado--${jscEsc(emCasa ? 'casa' : 'fora')}">${jscEsc(emCasa ? 'Casa' : 'Fora')}</span>
      </div>`;
  }
  // O jogoLogo() devolve markup e entra directamente, como no ramo de cima.
  // Envolvido em jscEsc() — e estava — os < e os > ficavam escapados e a tag
  // aparecia como texto na página: nos Próximos Jogos e nos Últimos Resultados,
  // em toda a linha onde nenhuma das equipas é o Campinense. O ramo do
  // Campinense sempre esteve certo, e a classificação também, logo abaixo: o
  // defeito era só aqui. O nome da equipa continua escapado como texto, e o
  // endereço do logótipo continua a passar pelo jscEscUrl() dentro do helper.
  return `
      <div class="jogo-equipas">
        <span class="jogo-equipa">${jogoLogo(j.logoCasa, semMarca(j.casa))}${jscEsc(semMarca(j.casa))}</span>
        <div class="jogo-equipa-row">
          <span class="vs">vs</span>
          <span class="jogo-equipa">${jogoLogo(j.logoFora, semMarca(j.fora))}${jscEsc(semMarca(j.fora))}</span>
        </div>
      </div>`;
}

// Logo da equipa num jogo: guardado no próprio jogo ou via mapa db_logos
function jogoLogo(url, nome) {
  let resolved = url;
  if (!resolved) {
    try {
      const logos = JSON.parse(localStorage.getItem('db_logos') || '{}');
      resolved = logos[(nome || '').toLowerCase()] || '';
    } catch(e) {}
  }
  return resolved
    ? `<img src="${jscEscUrl(resolved)}" alt="" class="jogo-team-logo" loading="lazy" onerror="this.style.display='none'">`
    : '';
}

// O local do jogo, no rodapé do cartão. Só se mostra se for um local.
//
// As duas condições de sempre: menos de três caracteres não é um recinto, e uma
// sigla de duas a quatro maiúsculas é um código, não um nome. A terceira é
// nova: quando o local é o nome de uma das equipas do jogo, o cartão mostrava o
// nome duas vezes — "Silves … Silves", "Portimonense B … Portimonense B" —, com
// o nome a vir do jogoEquipasHtml() e o local a repeti-lo logo abaixo. Vem do
// parseMultiLineJogos(), que toma a linha seguinte à equipa visitante como
// recinto quando não consegue provar que ela é do jogo seguinte, e numa
// listagem do ZeroZero ou do AF Algarve essa linha é muitas vezes uma equipa.
//
// A comparação é de igualdade, sobre o texto aparado e sem olhar a maiúsculas.
// Nada de contenção: um "Estádio Municipal de Silves" num jogo contra o Silves
// é um local a sério e continua a aparecer. Isto é só apresentação — o campo
// local fica no db_jogos tal como está, e o parser não é tocado.
function jogoLocalHtml(j) {
  const local = (j.local || '').trim();
  if (local.length <= 2 || /^[A-Z]{2,4}$/.test(local)) return '';
  const igual = (outro) => (outro || '').trim().toLowerCase() === local.toLowerCase();
  if (igual(j.casa) || igual(j.fora)) return '';
  return `<div class="jogo-meta">${jscEsc(local)}</div>`;
}

function scClass(name) {
  return isSC(name) ? ' jogo-equipa--sc' : '';
}

function resultadoSC(jogo) {
  if (jogo.estado !== 'Realizado') return null;
  const scCasa = isSC(jogo.casa);
  const gcSC  = scCasa ? jogo.gcasa : jogo.gfora;
  const gcAdv = scCasa ? jogo.gfora : jogo.gcasa;
  if (gcSC > gcAdv) return 'v';
  if (gcSC === gcAdv) return 'e';
  return 'd';
}

// ---- MULTI-EQUIPA: ler equipas configuradas por escalão ---- //
function getTeams(escalao) {
  try {
    const cfg   = JSON.parse(localStorage.getItem('fpf_sync_config') || '{}');
    const teams = (cfg[escalao] || {}).teams || {};
    return Object.entries(teams).map(([key, t]) => ({ key, nome: t.nome || key }));
  } catch(e) { return []; }
}

// ---- JOGOS GERIDOS NO ADMIN (db_jogos) ---- //
// A página Jogos do admin (adicionar, editar, registar resultado, apagar)
// é a fonte principal — as importações também são fundidas lá.
function getAdminJogos(escalao, teamKey) {
  try {
    let jgs = JSON.parse(localStorage.getItem('db_jogos') || '[]')
      .filter(j => j.escalao === escalao);
    if (teamKey) {
      const cfg  = JSON.parse(localStorage.getItem('fpf_sync_config') || '{}');
      const nome = cfg[escalao]?.teams?.[teamKey]?.nome || teamKey;
      jgs = jgs.filter(j => !j.equipa || j.equipa === nome);
    }
    return jgs;
  } catch(e) { return []; }
}

// ---- CARREGAR DADOS (admin > FPF importado > estáticos) ---- //
function getDados(escalao, teamKey) {
  // Sem dados para este escalão, o nome da competição que se mostra é a
  // designação do escalão — é o que o visitante lê em todo o lado.
  const base    = DADOS[escalao] || { competicao: jscEscalaoRotulo(escalao), classificacao: [], jogos: [] };
  const clsKey  = teamKey ? `fpf_class_${escalao}__${teamKey}` : `fpf_class_${escalao}`;
  const jgsKey  = teamKey ? `fpf_jogos_${escalao}__${teamKey}` : `fpf_jogos_${escalao}`;
  const adminJogos = getAdminJogos(escalao, teamKey);
  try {
    const cls = localStorage.getItem(clsKey);
    const jgs = localStorage.getItem(jgsKey);
    if (cls || jgs || adminJogos.length) {
      const importados = jgs ? JSON.parse(jgs) : (teamKey || cls ? [] : base.jogos);
      return {
        competicao:    nomeDaCompeticao(escalao),
        classificacao: cls ? JSON.parse(cls) : (teamKey ? [] : base.classificacao),
        jogos:         adminJogos.length ? adminJogos : importados,
        fromFPF:       true,
      };
    }
  } catch(e) {}
  return teamKey ? { competicao: nomeDaCompeticao(escalao), classificacao: [], jogos: [] } : base;
}

// O nome da competição do escalão activo, para não se olhar para uma
// classificação sem saber de que prova é.
//
// Seniores  vem do db_seniores_info (liga e temporada), que é o mesmo que a
//           Equipa Principal já mostra.
// Formação  vem do campo competicao do próprio escalão, em db_escaloes, que
//           é onde o painel o escreve.
// Sem nada escrito fica o nome do escalão, como ficava antes.
function nomeDaCompeticao(escalao) {
  try {
    if (escalao === 'Seniores') {
      const info = JSON.parse(localStorage.getItem('db_seniores_info') || '{}') || {};
      const partes = [info.liga, info.temporada]
        .map(v => String(v == null ? '' : v).trim()).filter(Boolean);
      if (partes.length) return partes.join(' · ');
    } else {
      const escs = JSON.parse(localStorage.getItem('db_escaloes') || '[]');
      const e = Array.isArray(escs) ? escs.find(x => x && x.nome === escalao) : null;
      const c = e && String(e.competicao || '').trim();
      if (c) return c;
    }
  } catch (_) {}
  return escalao;
}

function syncBadge(escalao, teamKey) {
  const cfg   = JSON.parse(localStorage.getItem('fpf_sync_config') || '{}');
  const tCfg  = teamKey ? (cfg[escalao]?.teams?.[teamKey] || {}) : (cfg[escalao] || {});
  const t     = tCfg.lastSync || tCfg.lastJogos;
  const el    = document.getElementById('resSyncBadge');
  if (!el) return;
  el.textContent = t
    ? `${new Date(t).toLocaleDateString('pt-PT', { day:'2-digit', month:'short' })}`
    : 'Dados locais';
  el.title = t ? `Última actualização: ${new Date(t).toLocaleString('pt-PT')}` : '';
}

// ---- RENDER CLASSIFICAÇÃO ---- //
function renderClass(escalao) {
  const dados = getDados(escalao, teamActivo);
  syncBadge(escalao, teamActivo);

  document.getElementById('resCompeticao').textContent = dados.competicao;

  // Load logo map (team name → url), built by admin when importing
  let logosMap = {};
  try { logosMap = JSON.parse(localStorage.getItem('db_logos') || '{}'); } catch(e) {}

  const sorted = [...dados.classificacao].map(t => {
    // Use stored pts (includes Phase 1 carry-over from ZeroZero) when available.
    // If pts1fase is set, add it to the Phase 2 calculated pts.
    const fase2Pts  = calcPts(t.v, t.e);
    const totalPts  = t.pts != null && t.pts > fase2Pts
      ? t.pts                          // stored value already includes Phase 1
      : fase2Pts + (t.pts1fase || 0);  // add Phase 1 carry-over if entered separately
    // Resolve logo: stored per-row, or from global db_logos lookup
    let logo = t.logo || logosMap[(t.equipa || '').toLowerCase()] || '';
    // A linha do clube não tinha por onde resolver: o db_logos só guarda as
    // chaves com a grafia que o ZeroZero escreveu na colagem, e o nome do clube
    // é justamente o que se renomeia no painel — "J.S. Campinense" não bate com
    // a chave "js campinense". Sem logótipo, aparecia o escudo amarelo "JC" em
    // vez do emblema. A procura por nome fica como está: isto é só o recurso
    // final, e só para a linha do clube, que o markSCRows()/isSC() já marcou.
    if (!logo && t.sc === true) logo = logoDoClube();
    return { ...t, pts: totalPts, dg: t.gm - t.gs, logo };
  }).sort((a,b) => b.pts - a.pts || b.dg - a.dg || b.gm - a.gm);

  const tbody = document.getElementById('classTable');
  tbody.innerHTML = sorted.map((t, i) => {
    const pos = i + 1;
    const posBadge = pos <= 3
      ? `<span class="pos-badge pos-badge--${jscEsc(pos)}">${jscEsc(pos)}</span>`
      : `<span>${jscEsc(pos)}</span>`;
    const badgeClass = t.sc ? 'team-badge--sc' : 'team-badge--other';
    const logoEl = t.logo
      ? `<img src="${jscEscUrl(t.logo)}" alt="${jscEsc(t.abrev)}" class="team-logo" loading="lazy"
             onerror="this.style.display='none';this.nextElementSibling.style.display='inline-flex'">`
        + `<span class="team-badge ${badgeClass}" style="display:none">${jscEsc(t.abrev)}</span>`
      : `<span class="team-badge ${badgeClass}">${jscEsc(t.abrev)}</span>`;
    return `
      <tr class="${jscEsc(t.sc ? 'sc-row' : '')}">
        <td class="pos-cell">${posBadge}</td>
        <td>
          <div class="team-cell">
            ${logoEl}
            <span>${jscEsc(t.equipa)}${jscEsc(t.sc ? ' ★' : '')}</span>
          </div>
        </td>
        <td>${jscEsc(t.j)}</td>
        <td>${jscEsc(t.v)}</td>
        <td>${jscEsc(t.e)}</td>
        <td>${jscEsc(t.d)}</td>
        <td>${jscEsc(t.gm)}</td>
        <td>${jscEsc(t.gs)}</td>
        <td>${jscEsc(t.dg > 0 ? '+' : '')}${jscEsc(t.dg)}</td>
        <td class="pts-cell">${jscEsc(t.pts)}</td>
        <td><div class="forma">${formaHTML(t.forma)}</div></td>
      </tr>`;
  }).join('');
}

// ---- RENDER JOGOS ---- //
function renderJogos(escalao) {
  const dados = getDados(escalao, teamActivo);
  if (!dados) return;

  // O mesmo guarda nas duas listas: um cartão por jogo, e nada que não seja um
  // jogo. Sem isto, Próximos Jogos mostrava linhas "h2h" ao lado do jogo
  // verdadeiro, e Últimos Resultados fazia o mesmo.
  const jogos = dados.jogos.filter(jogoRenderavel);
  const realizados = jogos.filter(j => j.estado === 'Realizado')
    .sort((a,b) => b.data.localeCompare(a.data));
  const agendados = jogos.filter(j => j.estado === 'Agendado')
    .sort((a,b) => a.data.localeCompare(b.data));

  // Resultados
  const resEl = document.getElementById('resultadosJogos');
  if (!realizados.length) {
    resEl.innerHTML = '<p class="jogo-empty">Sem resultados registados.</p>';
  } else {
    resEl.innerHTML = realizados.map(j => {
      const d        = fmtData(j.data);
      const res      = resultadoSC(j);
      const resLabel = res === 'v' ? 'Vitória' : res === 'e' ? 'Empate' : 'Derrota';
      const jData    = encodeURIComponent(JSON.stringify({ ...j, escalao: escalaoActivo }));
      return `
        <div class="jogo-item">
          <div class="jogo-data">
            <div class="jogo-data__day">${jscEsc(d.day)}</div>
            <div class="jogo-data__mes">${jscEsc(d.mes)}</div>
          </div>
          <div class="jogo-divider"></div>
          <div class="jogo-info">
            ${jogoEquipasHtml(j)}
            ${jogoLocalHtml(j)}
          </div>
          <div class="jogo-resultado">
            <div class="resultado-placar">${jscEsc(j.gcasa)}–${jscEsc(j.gfora)}</div>
            ${res ? `<div class="resultado-badge resultado-badge--${jscEsc(res)}">${jscEsc(resLabel)}</div>` : ''}
          </div>
          <button class="jogo-share-btn" data-jogo="${jscEsc(jData)}" aria-label="Partilhar resultado" title="Partilhar resultado"><span aria-hidden="true">&#8679;</span></button>
        </div>`;
    }).join('');

    resEl.addEventListener('click', e => {
      const btn = e.target.closest('.jogo-share-btn');
      if (!btn) return;
      try { openShareModal(JSON.parse(decodeURIComponent(btn.dataset.jogo))); } catch(_) {}
    });
  }

  // Próximos
  const proxEl = document.getElementById('proximosJogos');
  if (!agendados.length) {
    proxEl.innerHTML = '<p class="jogo-empty">Sem jogos agendados.</p>';
  } else {
    proxEl.innerHTML = agendados.map(j => {
      const d = fmtData(j.data);
      return `
        <div class="jogo-item">
          <div class="jogo-data">
            <div class="jogo-data__day">${jscEsc(d.day)}</div>
            <div class="jogo-data__mes">${jscEsc(d.mes)}</div>
          </div>
          <div class="jogo-divider"></div>
          <div class="jogo-info">
            ${jogoEquipasHtml(j)}
            ${jogoLocalHtml(j)}
          </div>
          <div class="jogo-agendado">
            <div class="jogo-hora">${jscEsc(j.hora)}</div>
            <div class="jogo-badge-prox">Agendado</div>
          </div>
        </div>`;
    }).join('');
  }
}

// ---- TEAM SELECTOR ---- //
let teamActivo = '';

function renderTeamSelector(escalao) {
  const teams = getTeams(escalao);
  const bar   = document.getElementById('teamsBar');
  const inner = document.getElementById('teamsInner');
  if (!bar || !inner) return;

  if (teams.length <= 1) {
    bar.style.display = 'none';
    teamActivo = teams[0]?.key || '';
    return;
  }

  // Keep previous selection if valid, else default to first
  if (!teams.find(t => t.key === teamActivo)) teamActivo = teams[0].key;

  bar.style.display = 'block';
  inner.innerHTML = teams.map(t =>
    `<button class="team-tab${jscEsc(t.key === teamActivo ? ' active' : '')}" data-team="${jscEsc(t.key)}">${jscEsc(t.nome)}</button>`
  ).join('');

  inner.querySelectorAll('.team-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      teamActivo = btn.dataset.team;
      inner.querySelectorAll('.team-tab').forEach(b => b.classList.toggle('active', b === btn));
      renderClass(escalaoActivo);
      renderJogos(escalaoActivo);
    });
  });
}

// ---- TABS ---- //
//
// Os separadores estavam escritos à mão no resultados.html: Sub-19, Sub-17,
// Sub-15, Sub-13 e Sub-11, e mais nenhum. O clube anuncia Sub-5 a Sub-19 e
// tem equipa sénior — um resultado de Sub-9 ou dos Seniores era gravado,
// publicado, e não havia separador que o mostrasse. A página chamada
// "Resultados e Classificação" não continha a equipa principal.
//
// Passam a ser construídos a partir do que existe: os escalões activos do
// db_escaloes, mais os Seniores, e só os que têm alguma coisa para mostrar.
let escalaoActivo = 'Sub-17';

// Este escalão tem classificação ou jogos?
function escalaoTemDados(escalao) {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k) continue;
      if (k === 'fpf_class_' + escalao || k === 'fpf_jogos_' + escalao
          || k.indexOf('fpf_class_' + escalao + '__') === 0
          || k.indexOf('fpf_jogos_' + escalao + '__') === 0) {
        const v = localStorage.getItem(k);
        if (v && v !== '[]' && v !== '{}') return true;
      }
    }
    const jogos = JSON.parse(localStorage.getItem('db_jogos') || '[]');
    if (Array.isArray(jogos) && jogos.some(j => j && j.escalao === escalao)) return true;
  } catch (_) {}
  return false;
}

// Seniores primeiro — é a equipa principal, e é essa a ordem do menu do site.
// Depois os Sub-NN do mais velho para o mais novo, como já estavam. O que não
// encaixar em nenhum dos dois vai para o fim, por ordem alfabética.
function ordenarEscaloes(nomes) {
  const n = x => { const m = /^Sub-(\d+)$/.exec(x); return m ? parseInt(m[1], 10) : null; };
  return nomes.slice().sort((a, b) => {
    if (a === 'Seniores') return -1;
    if (b === 'Seniores') return 1;
    const na = n(a), nb = n(b);
    if (na !== null && nb !== null) return nb - na;
    if (na !== null) return -1;
    if (nb !== null) return 1;
    return a.localeCompare(b, 'pt');
  });
}

function escaloesParaMostrar() {
  let nomes = [];
  try {
    const escs = JSON.parse(localStorage.getItem('db_escaloes') || '[]');
    if (Array.isArray(escs)) {
      nomes = escs.filter(e => e && e.nome && jscAtivo(e.ativo)).map(e => String(e.nome));
    }
  } catch (_) {}
  if (nomes.indexOf('Seniores') === -1) nomes.push('Seniores');
  return ordenarEscaloes(nomes.filter(escalaoTemDados));
}

function desenharSeparadores() {
  const barra = document.querySelector('.tabs-inner');
  if (!barra) return;
  const nomes = escaloesParaMostrar();
  // Sem dados nenhuns — a primeira visita, antes de a sincronização
  // terminar — não se mexe: os separadores que estão no ficheiro ficam, e a
  // página não pisca para vazio. Assim que houver dados, mandam eles.
  if (!nomes.length) return;
  // O data-escalao leva a CHAVE (Sub-17), porque é por ela que se vai buscar
  // a classificação; o que se lê no separador é a designação (Juvenis). O
  // 'Seniores' não está no dicionário dos escalões e fica como está.
  barra.innerHTML = nomes.map(nome =>
    `<button class="tab${nome === escalaoActivo ? ' active' : ''}" data-escalao="${jscEsc(nome)}">${jscEsc(jscEscalaoRotulo(nome))}</button>`
  ).join('');
  if (nomes.indexOf(escalaoActivo) === -1) {
    escalaoActivo = nomes[0];
    teamActivo = '';
    barra.querySelector('.tab').classList.add('active');
  }
}

// Delegação: a barra é redesenhada, e um ouvinte por botão perdia-se a cada
// redesenho.
document.querySelector('.tabs-bar')?.addEventListener('click', (ev) => {
  const btn = ev.target.closest('.tab');
  if (!btn || !btn.dataset.escalao) return;
  document.querySelectorAll('.tab').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  escalaoActivo = btn.dataset.escalao;
  teamActivo    = '';
  renderTeamSelector(escalaoActivo);
  renderClass(escalaoActivo);
  renderJogos(escalaoActivo);
});

function desenharTudo() {
  desenharSeparadores();
  renderTeamSelector(escalaoActivo);
  renderClass(escalaoActivo);
  renderJogos(escalaoActivo);
}

// ---- INIT ---- //
desenharTudo();

// Quando a sincronização traz conteúdo novo, os separadores podem mudar: um
// escalão que passou a ter classificação, outro que deixou de a ter.
document.addEventListener('jsc:synced', () => { try { desenharTudo(); } catch (_) {} });

// =============================================
// PARTILHA DE RESULTADOS
// =============================================
// Polyfill roundRect for Safari < 15.4
if (!CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function(x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    this.beginPath();
    this.moveTo(x + r, y);
    this.arcTo(x + w, y, x + w, y + h, r);
    this.arcTo(x + w, y + h, x, y + h, r);
    this.arcTo(x, y + h, x, y, r);
    this.arcTo(x, y, x + w, y, r);
    this.closePath();
  };
}

const MESES_FULL = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho',
                    'Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];

function ptDateFull(str) {
  const d = new Date(str + 'T00:00:00');
  return `${d.getDate()} de ${MESES_FULL[d.getMonth()]}, ${d.getFullYear()}`;
}

function shareText(jogo) {
  const res = resultadoSC(jogo);
  const emoji = res === 'v' ? '🏆' : res === 'e' ? '🤝' : '💪';
  const label = res === 'v' ? 'VITÓRIA' : res === 'e' ? 'EMPATE' : 'DERROTA';
  const date  = ptDateFull(jogo.data);
  const lines = [
    `⚽ ${jscEscalaoRotulo(jogo.escalao || '')} | RESULTADO`,
    `${emoji} ${jogo.casa} ${jogo.gcasa} – ${jogo.gfora} ${jogo.fora}`,
    `📅 ${date}`,
    jogo.local ? `📍 ${jogo.local}` : '',
    '',
    `${label} 🟡`,
    '#JSCampinense #Formação #Algarve',
  ].filter(l => l !== null && (l !== '' || true));
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

function drawShareCard(canvas, jogo, logoImg) {
  const ctx = canvas.getContext('2d');
  const W = 1080, H = 1080;
  canvas.width = W; canvas.height = H;

  const res = resultadoSC(jogo);
  const resColor = res === 'v' ? '#22c55e' : res === 'e' ? '#f59e0b' : '#ef4444';
  const resLabel = res === 'v' ? 'VITÓRIA' : res === 'e' ? 'EMPATE' : 'DERROTA';

  // Background gradient
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#001133');
  bg.addColorStop(0.6, '#003B8E');
  bg.addColorStop(1, '#001f4d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle diagonal lines pattern
  ctx.strokeStyle = 'rgba(255,255,255,0.03)';
  ctx.lineWidth = 1;
  for (let i = -H; i < W + H; i += 40) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + H, H); ctx.stroke();
  }

  // Top yellow accent bar
  ctx.fillStyle = '#FFD100';
  ctx.fillRect(0, 0, W, 10);

  // Bottom yellow bar
  ctx.fillStyle = '#FFD100';
  ctx.fillRect(0, H - 80, W, 80);

  // Bottom bar text
  ctx.fillStyle = '#003B8E';
  ctx.font = 'bold 28px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('JUVENTUDE SPORT CAMPINENSE', W / 2, H - 42);
  ctx.font = '22px Arial, sans-serif';
  ctx.fillText('campinense.pt', W / 2, H - 14);

  // Logo
  let logoY = 60;
  if (logoImg && logoImg.complete && logoImg.naturalWidth > 0) {
    const lSize = 120;
    const lX = (W - lSize) / 2;
    ctx.save();
    ctx.beginPath();
    ctx.arc(lX + lSize / 2, logoY + lSize / 2, lSize / 2, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(logoImg, lX, logoY, lSize, lSize);
    ctx.restore();
    logoY += lSize + 24;
  } else {
    logoY += 30;
  }

  // Escalão tag — a designação, como no texto de partilha da linha de cima.
  // A imagem e o texto saem juntos para as redes sociais: se um dissesse
  // "SUB-11" e o outro "Benjamins", era o mesmo jogo com dois nomes.
  const tag = jscEscalaoRotulo(jogo.escalao || '').toUpperCase();
  ctx.font = 'bold 26px Arial, sans-serif';
  const tagW = ctx.measureText(tag).width + 40;
  const tagX = (W - tagW) / 2;
  ctx.fillStyle = '#FFD100';
  ctx.beginPath();
  ctx.roundRect(tagX, logoY, tagW, 42, 21);
  ctx.fill();
  ctx.fillStyle = '#001133';
  ctx.textAlign = 'center';
  ctx.fillText(tag, W / 2, logoY + 29);
  logoY += 66;

  // Score — very large
  const score = `${jogo.gcasa}  –  ${jogo.gfora}`;
  ctx.font = `bold 220px 'Bebas Neue', Arial, sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.fillText(score, W / 2, logoY + 210);
  logoY += 240;

  // Team names
  ctx.font = 'bold 42px Arial, sans-serif';
  ctx.fillStyle = isSC(jogo.casa) ? '#FFD100' : 'rgba(255,255,255,0.85)';
  ctx.textAlign = 'left';
  const casaX = 60;
  _wrapText(ctx, jogo.casa, casaX, logoY, 420, 48);

  ctx.fillStyle = isSC(jogo.fora) ? '#FFD100' : 'rgba(255,255,255,0.85)';
  ctx.textAlign = 'right';
  _wrapText(ctx, jogo.fora, W - 60, logoY, 420, 48);
  logoY += 100;

  // Result badge
  ctx.fillStyle = resColor;
  const badgeW = 340, badgeH = 64;
  ctx.beginPath();
  ctx.roundRect((W - badgeW) / 2, logoY, badgeW, badgeH, 32);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 34px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(resLabel, W / 2, logoY + 43);
  logoY += 88;

  // Date
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = '28px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(ptDateFull(jogo.data), W / 2, logoY + 10);
  if (jogo.local) {
    ctx.font = '22px Arial, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.fillText(jogo.local, W / 2, logoY + 46);
  }
}

function _wrapText(ctx, text, x, y, maxW, lineH) {
  const words = text.split(' ');
  let line = '';
  let lineY = y;
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, lineY);
      line = w;
      lineY += lineH;
    } else {
      line = test;
    }
  }
  ctx.fillText(line, x, lineY);
}

function openShareModal(jogo) {
  const modal   = document.getElementById('shareModal');
  const canvas  = document.getElementById('shareCanvas');
  const copiedMsg = document.getElementById('shareCopiedMsg');
  if (!modal || !canvas) return;
  if (copiedMsg) copiedMsg.style.display = 'none';

  // Draw card (logo async)
  const logo = new Image();
  logo.onload = () => drawShareCard(canvas, jogo, logo);
  logo.onerror = () => drawShareCard(canvas, jogo, null);
  logo.src = 'images/logo.svg';

  // WhatsApp
  document.getElementById('shareBtnWa').onclick = () => {
    window.open('https://wa.me/?text=' + encodeURIComponent(shareText(jogo)), '_blank');
  };

  // Twitter/X
  document.getElementById('shareBtnTw').onclick = () => {
    const t = shareText(jogo).slice(0, 280);
    window.open('https://twitter.com/intent/tweet?text=' + encodeURIComponent(t), '_blank');
  };

  // Facebook (shares page URL — no deep text without Open Graph)
  document.getElementById('shareBtnFb').onclick = () => {
    const url = encodeURIComponent(window.location.href);
    window.open(`https://www.facebook.com/sharer/sharer.php?u=${url}`, '_blank');
  };

  // Download image
  document.getElementById('shareBtnDl').onclick = () => {
    const a = document.createElement('a');
    a.download = `resultado-${jogo.casa.replace(/\s+/g,'-')}-${jogo.gcasa}-${jogo.gfora}-${jogo.fora.replace(/\s+/g,'-')}.png`;
    a.href = canvas.toDataURL('image/png');
    a.click();
  };

  // Copy text
  document.getElementById('shareBtnCp').onclick = () => {
    navigator.clipboard?.writeText(shareText(jogo)).then(() => {
      if (copiedMsg) { copiedMsg.style.display = ''; setTimeout(() => { copiedMsg.style.display = 'none'; }, 2000); }
    }).catch(() => {
      const ta = document.createElement('textarea');
      ta.value = shareText(jogo);
      document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
      if (copiedMsg) { copiedMsg.style.display = ''; setTimeout(() => { copiedMsg.style.display = 'none'; }, 2000); }
    });
  };

  // Web Share API
  const webBtn = document.getElementById('shareBtnWeb');
  if (navigator.share && navigator.canShare) {
    webBtn.style.display = '';
    webBtn.onclick = async () => {
      try {
        const blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
        const file = new File([blob], 'resultado.png', { type: 'image/png' });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({ title: 'Resultado', text: shareText(jogo), files: [file] });
        } else {
          await navigator.share({ title: 'Resultado', text: shareText(jogo) });
        }
      } catch(e) {}
    };
  } else {
    webBtn.style.display = 'none';
  }

  modal.style.display = 'flex';
  document.body.style.overflow = 'hidden';
}

document.getElementById('shareClose')?.addEventListener('click', closeShareModal);
document.getElementById('shareModal')?.addEventListener('click', e => {
  if (e.target === document.getElementById('shareModal')) closeShareModal();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeShareModal();
});

function closeShareModal() {
  const modal = document.getElementById('shareModal');
  if (modal) modal.style.display = 'none';
  document.body.style.overflow = '';
}
