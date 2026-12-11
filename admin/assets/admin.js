import { SUPABASE_URL, SUPABASE_KEY, ADMIN_DOMINIO, SITE_CLIENTES } from './config.js';
import {
  $, $$, esc, brl, hhmm, duracaoTxt, hojeISO, addDias, parseISO, toISO, dataLonga, dataCurta,
  DIAS, DIAS_CURTO, MESES, soDigitos, mascaraTelefone, linkWhats, toast, erroMsg, aplicarLogo, logoGuardada, verFoto, agoraLocal, expiraProposta, propostaValida, momentoLocal
} from './util.js';

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
aplicarLogo(logoGuardada());
sb.from('en_config').select('logo_url').eq('id', 1).single().then(({ data }) => { if (data) aplicarLogo(data.logo_url || ''); });

// ---------- Imagens (fotos de serviço e logo) ----------
const BUCKET = 'emilly-nails';
async function carregarBitmap(file) {
  try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch {
    return await new Promise((ok, erro) => {
      const img = new Image();
      img.onload = () => ok(img);
      img.onerror = () => erro(new Error('Não foi possível ler essa imagem. Tente uma foto em JPG ou PNG.'));
      img.src = URL.createObjectURL(file);
    });
  }
}
// Reduz o tamanho no próprio celular antes de enviar (fotos grandes ficam leves)
async function comprimir(file, max, tipo) {
  const img = await carregarBitmap(file);
  const w = img.width, h = img.height, k = Math.min(1, max / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  const ctx = c.getContext('2d');
  if (tipo === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); }
  ctx.drawImage(img, 0, 0, c.width, c.height);
  const blob = await new Promise(r => c.toBlob(r, tipo, 0.85));
  if (!blob) throw new Error('Falha ao preparar a imagem.');
  return blob;
}
async function enviarImagem(file, pasta, { max = 1200, tipo = 'image/jpeg' } = {}) {
  if (!file.type.startsWith('image/')) throw new Error('Escolha um arquivo de imagem.');
  const blob = await comprimir(file, max, tipo);
  const ext = blob.type === 'image/png' ? 'png' : blob.type === 'image/webp' ? 'webp' : 'jpg';
  const caminho = `${pasta}/${crypto.randomUUID ? crypto.randomUUID() : Date.now()}.${ext}`;
  const { error } = await sb.storage.from(BUCKET).upload(caminho, blob, { contentType: blob.type, cacheControl: '31536000', upsert: false });
  if (error) throw error;
  return sb.storage.from(BUCKET).getPublicUrl(caminho).data.publicUrl;
}
async function apagarImagem(url) {
  const caminho = url && url.split(`/${BUCKET}/`)[1];
  if (caminho) await sb.storage.from(BUCKET).remove([decodeURIComponent(caminho)]).catch(() => {});
}
function escolherImagem() {
  return new Promise(res => {
    const i = document.createElement('input');
    i.type = 'file'; i.accept = 'image/*';
    i.onchange = () => res(i.files[0] || null);
    i.click();
  });
}

const S = {
  aba: 'agenda',
  dia: hojeISO(),
  cfg: null,
  semana: [],      // en_horarios_semana
  servicos: [],
  clientes: null,
  propostas: [],
  busca: '',
  canal: null,
  pendentes: [],   // confirmados cujo horário já terminou (falta marcar concluído/faltou)
};

const ICON = {
  chev: '<svg class="chev" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M9 6l6 6-6 6"/></svg>',
  esq: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
  dir: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>',
  mais: '<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>',
  x: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  cal: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/></svg>',
};

// =========================================================
// Sessão
// =========================================================
async function iniciar() {
  const { data: { session } } = await sb.auth.getSession();
  if (session && await ehAdmin()) entrarApp();
  else mostrarLogin();
}
async function ehAdmin() {
  const { data, error } = await sb.rpc('en_is_admin');
  return !error && data === true;
}
function mostrarLogin() {
  $('#carregando').hidden = true;
  $('#tela-app').hidden = true;
  $('#tela-login').hidden = false;
}
$('#login-usuario').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('#login-senha').focus(); } });
$('#form-login').addEventListener('submit', async e => {
  e.preventDefault();
  const u = $('#login-usuario').value.trim().toLowerCase();
  const senha = $('#login-senha').value;
  if (!u || !senha) return;
  const email = u.includes('@') ? u : `${u}@${ADMIN_DOMINIO}`;
  const btn = $('#btn-entrar');
  btn.disabled = true; btn.textContent = 'Entrando…'; $('#login-erro').textContent = '';
  const { error } = await sb.auth.signInWithPassword({ email, password: senha });
  if (!error && await ehAdmin()) { $('#login-senha').value = ''; entrarApp(); }
  else {
    if (!error) await sb.auth.signOut();
    $('#login-erro').textContent = error ? erroMsg(error) : 'Este usuário não tem acesso ao painel.';
  }
  btn.disabled = false; btn.textContent = 'Entrar';
});

async function entrarApp() {
  $('#carregando').hidden = true;
  $('#tela-login').hidden = true;
  $('#tela-app').hidden = false;
  await carregarBase();
  const [hp, hs] = location.hash.slice(1).split('/');
  const validas = ['agenda', 'clientes', 'relatorio', 'config', 'servicos', 'horarios', 'ajustes', 'ultimos'];
  if (validas.includes(hp)) trocarAba(hp, GRUPOS[hp]?.some(([k]) => k === hs) ? hs : null); else trocarAba('agenda');
  ouvirNovos();
  await atualizarPendentes();
  if (hp === 'pendentes') abrirPendentes();
  setInterval(() => { if (document.visibilityState === 'visible') atualizarPendentes(); }, 120000);
  // tocar na notificação com o painel já aberto só troca o endereço para #pendentes
  window.addEventListener('hashchange', () => {
    if (location.hash !== '#pendentes') return;
    if (S.aba !== 'agenda') trocarAba('agenda'); else history.replaceState(history.state, '', '#agenda');
    atualizarPendentes().then(() => abrirPendentes());
  });
}

async function carregarBase() {
  const [c, s, sv] = await Promise.all([
    sb.from('en_config').select('*').eq('id', 1).single(),
    sb.from('en_horarios_semana').select('*').order('dia_semana'),
    sb.from('en_servicos').select('*').order('ordem').order('nome'),
  ]);
  if (c.error || s.error || sv.error) toast(erroMsg(c.error || s.error || sv.error), 'erro');
  S.cfg = c.data; S.semana = s.data || []; S.servicos = sv.data || [];
}

// Avisa quando uma cliente agenda pelo site
function ouvirNovos() {
  if (S.canal) return;
  S.canal = sb.channel('en-agendamentos')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'en_agendamentos' }, p => {
      const a = p.new;
      toast(`Novo agendamento: ${a.servico_nome} · ${dataCurta(a.data)} ${hhmm(a.inicio)}`);
      navigator.vibrate?.([30, 60, 30]);
      S.clientes = null;
      if (S.aba === 'agenda') renderAgenda();
      else if (S.aba === 'ultimos' && !pilha.length) renderUltimos();
    })
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'en_agendamentos' }, p => {
      const a = p.new;
      if (a.status === 'cancelado' && a.cancelado_pela_cliente) {
        toast(`Cancelado pela cliente: ${a.servico_nome} · ${dataCurta(a.data)} ${hhmm(a.inicio)}`);
        navigator.vibrate?.([30, 60, 30]);
      }
      if (S.aba === 'agenda' && !pilha.length) renderAgenda();
      else atualizarPendentes();
    })
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'en_propostas' }, p => {
      if (p.new.status === 'aceita') { toast('A cliente aceitou adiantar ⏩'); navigator.vibrate?.([30, 60, 30]); }
      if (p.new.status === 'recusada') toast('A cliente preferiu manter o horário');
      if (S.aba === 'agenda' && !pilha.length) renderAgenda();
    })
    .subscribe();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (S.aba === 'agenda' && !pilha.length) renderAgenda(); else atualizarPendentes();
  });
}

// =========================================================
// Abas
// =========================================================
$('#abas').addEventListener('click', e => {
  const b = e.target.closest('.aba');
  if (b) trocarAba(b.dataset.aba);
});
// Abas principais: Agenda · Clientes · Relatório · Configurações — Clientes e Configurações têm abas internas
const GRUPOS = {
  clientes: [['clientes', 'Clientes'], ['ultimos', 'Últimos agendamentos']],
  config: [['servicos', 'Serviços'], ['horarios', 'Horários'], ['ajustes', 'Ajustes']],
};
const grupoDe = aba => Object.keys(GRUPOS).find(g => g !== aba && GRUPOS[g].some(([k]) => k === aba));
function trocarAba(aba, sub = null) {
  let principal = aba;
  const g = grupoDe(aba);
  if (g) { principal = g; sub = aba; }
  if (GRUPOS[principal]) sub = sub || (S.subs || {})[principal] || GRUPOS[principal][0][0];
  S.subs = S.subs || {};
  if (sub) S.subs[principal] = sub;
  S.aba = sub || aba;
  S.principal = principal;
  history.replaceState(history.state, '', '#' + (sub ? `${principal}/${sub}` : aba));
  $$('.aba').forEach(b => b.classList.toggle('ativa', b.dataset.aba === principal));
  $('#topo-acoes').innerHTML = '';
  $('#topo-sub').textContent = '';
  $('#fab').hidden = true;
  $('#fab').onclick = null;
  window.scrollTo(0, 0);
  const base = $('#conteudo');
  base.onclick = null;
  if (sub) {
    const abas = GRUPOS[principal];
    base.innerHTML = `<div class="subabas" role="tablist" style="grid-template-columns:repeat(${abas.length},1fr)">${abas.map(([k, r]) => `<button role="tab" class="${k === sub ? 'sel' : ''}" data-sub="${k}">${r}</button>`).join('')}</div><div id="sub-conteudo"></div>`;
    base.querySelector('.subabas').onclick = e => { const b = e.target.closest('[data-sub]'); if (b && b.dataset.sub !== S.aba) trocarAba(principal, b.dataset.sub); };
  } else base.innerHTML = '';
  ({ agenda: renderAgenda, clientes: renderClientes, ultimos: renderUltimos, relatorio: renderRelatorio, servicos: renderServicos, horarios: renderHorarios, ajustes: renderAjustes })[S.aba]();
}
function titulo(t, sub = '') {
  $('#topo-titulo').firstChild.textContent = t;
  $('#topo-sub').textContent = sub;
}
const conteudo = () => $('#sub-conteudo') || $('#conteudo');

// =========================================================
// Bottom sheet (com botão voltar do celular)
// =========================================================
const pilha = [];
function abrirSheet({ titulo: t, corpo, base = '', aoAbrir }) {
  const fundo = document.createElement('div');
  fundo.className = 'sheet-fundo';
  const el = document.createElement('div');
  el.className = 'sheet';
  el.setAttribute('role', 'dialog');
  el.innerHTML = `<div class="sheet-alca"></div>
    <div class="sheet-topo"><h3>${esc(t)}</h3><button class="btn-icone" data-fechar aria-label="Fechar">${ICON.x}</button></div>
    <div class="sheet-corpo">${corpo}</div>${base ? `<div class="sheet-base">${base}</div>` : ''}`;
  document.body.append(fundo, el);
  document.body.style.overflow = 'hidden';
  const item = { el, fundo };
  pilha.push(item);
  history.pushState({ sheet: pilha.length }, '');
  fundo.onclick = () => history.back();
  el.querySelector('[data-fechar]').onclick = () => history.back();
  // arrastar a alça para baixo fecha
  let y0 = null;
  el.querySelector('.sheet-alca').parentElement.addEventListener('touchstart', e => { if (e.target.closest('.sheet-corpo')) return; y0 = e.touches[0].clientY; }, { passive: true });
  el.addEventListener('touchmove', e => { if (y0 === null) return; const dy = e.touches[0].clientY - y0; if (dy > 0) el.style.transform = `translateY(${dy}px)`; }, { passive: true });
  el.addEventListener('touchend', e => {
    if (y0 === null) return;
    const dy = e.changedTouches[0].clientY - y0; y0 = null;
    if (dy > 110) history.back(); else el.style.transform = '';
  });
  el.addEventListener('focusin', e => { if (e.target.matches('input,textarea,select')) setTimeout(() => e.target.scrollIntoView({ block: 'center', behavior: 'smooth' }), 300); });
  aoAbrir?.(el);
  return el;
}
function removerTopo() {
  const it = pilha.pop();
  if (!it) return;
  it.el.remove(); it.fundo.remove();
  if (!pilha.length) document.body.style.overflow = '';
}
// history.go(-n) dispara um único popstate: fecha até sobrar o nível guardado no histórico
window.addEventListener('popstate', e => {
  const nivel = Math.max(0, e.state?.sheet || 0);
  while (pilha.length > nivel) removerTopo();
});
function fecharSheet() { if (pilha.length) history.back(); }
function fecharTodas() { const n = pilha.length; if (n) history.go(-n); }
function aposFechar(fn, tentativas = 40) {
  if (!pilha.length) return fn();
  if (tentativas > 0) setTimeout(() => aposFechar(fn, tentativas - 1), 25);
}

function confirmar(msg, { ok = 'Confirmar', perigo = false } = {}) {
  return new Promise(res => {
    let resp = false;
    const el = abrirSheet({
      titulo: 'Confirmar',
      corpo: `<p style="font-size:16px;margin:4px 0 8px">${msg}</p>`,
      base: `<button class="btn btn-secundario" data-n>Voltar</button><button class="btn ${perigo ? 'btn-perigo' : 'btn-primario'}" data-s>${esc(ok)}</button>`,
    });
    el.querySelector('[data-n]').onclick = () => history.back();
    el.querySelector('[data-s]').onclick = () => { resp = true; history.back(); };
    const obs = new MutationObserver(() => { if (!el.isConnected) { obs.disconnect(); res(resp); } });
    obs.observe(document.body, { childList: true });
  });
}

// =========================================================
// AGENDA
// =========================================================
function inicioSemana(iso) { const d = parseISO(iso); return addDias(iso, -d.getDay()); }

function horarioDoDia(iso, excecao) {
  if (excecao) return excecao.fechado ? null : { abre: hhmm(excecao.abre), fecha: hhmm(excecao.fecha), especial: true };
  const w = S.semana.find(x => x.dia_semana === parseISO(iso).getDay());
  if (!w || !w.ativo) return null;
  return { abre: hhmm(w.abre), fecha: hhmm(w.fecha), pausa: w.pausa_inicio && w.pausa_fim ? [hhmm(w.pausa_inicio), hhmm(w.pausa_fim)] : null };
}

async function renderAgenda() {
  titulo('Agenda', '');
  $('#topo-acoes').innerHTML = `<button class="btn-icone" id="ir-hoje" aria-label="Hoje">${ICON.cal}</button><button class="btn-icone" id="menu-dia" aria-label="Opções do dia">${ICON.mais}</button>`;
  $('#ir-hoje').onclick = () => { S.dia = hojeISO(); renderAgenda(); };
  $('#menu-dia').onclick = () => menuDia();
  $('#fab').hidden = false;
  $('#fab').onclick = () => formAgendamento({ data: S.dia });

  const ini = inicioSemana(S.dia), fim = addDias(ini, 6);
  const hoje = hojeISO();
  const mesIni = S.dia.slice(0, 8) + '01';
  const mesFim = toISO(new Date(parseISO(mesIni).getFullYear(), parseISO(mesIni).getMonth() + 1, 0, 12));

  if (!conteudo().querySelector('#agenda-wrap')) {
    conteudo().innerHTML = `<div id="agenda-wrap"><div class="stats">${'<div class="stat skeleton" style="height:62px"></div>'.repeat(3)}</div><div class="skeleton" style="height:56px;margin-bottom:12px"></div><div class="skeleton" style="height:90px;margin-bottom:10px"></div><div class="skeleton" style="height:90px"></div></div>`;
  }

  const [ag, ex, bl, mes, hj, pr] = await Promise.all([
    sb.from('en_agendamentos').select('*, cliente:en_clientes(id,nome,telefone,origem)').gte('data', ini).lte('data', fim).order('inicio'),
    sb.from('en_excecoes').select('*').gte('data', ini).lte('data', fim),
    sb.from('en_bloqueios').select('*').gte('data', ini).lte('data', fim).order('inicio'),
    sb.from('en_agendamentos').select('preco,status').gte('data', mesIni).lte('data', mesFim).in('status', ['confirmado', 'concluido']),
    sb.from('en_agendamentos').select('id', { count: 'exact', head: true }).eq('data', hoje).in('status', ['confirmado', 'concluido']),
    sb.from('en_propostas').select('*, agendamento:en_agendamentos(id,data,inicio,cliente:en_clientes(nome))').eq('status', 'pendente').gte('data', hoje),
  ]);
  S.propostas = (pr.data || []).filter(propostaValida);
  const erro = ag.error || ex.error || bl.error || mes.error;
  if (erro) { conteudo().innerHTML = `<div class="vazio"><b>Erro ao carregar</b>${esc(erroMsg(erro))}</div>`; return; }
  if (S.aba !== 'agenda') return;

  const ativos = ag.data.filter(a => a.status !== 'cancelado');
  const doDia = ag.data.filter(a => a.data === S.dia);
  const excDia = ex.data.find(e => e.data === S.dia);
  const blDia = bl.data.filter(b => b.data === S.dia);
  const hor = horarioDoDia(S.dia, excDia);
  const totalMes = mes.data.reduce((s, a) => s + Number(a.preco), 0);
  const recDia = doDia.filter(a => a.status !== 'cancelado' && a.status !== 'faltou').reduce((s, a) => s + Number(a.preco), 0);

  const dSel = parseISO(S.dia);
  titulo('Agenda', `${MESES[dSel.getMonth()]} ${dSel.getFullYear()}`);

  const semanaHtml = Array.from({ length: 7 }, (_, i) => {
    const d = addDias(ini, i), dt = parseISO(d);
    const tem = ativos.some(a => a.data === d);
    return `<button class="${d === S.dia ? 'sel' : ''} ${d === hoje ? 'hoje' : ''} ${tem ? 'tem' : ''}" data-d="${d}">${DIAS_CURTO[i]}<b>${dt.getDate()}</b><span class="pontos"></span></button>`;
  }).join('');

  conteudo().innerHTML = `<div id="agenda-wrap">
    <div id="pend-aviso">${avisoPendentesHtml()}</div>
    <div class="stats stats-4">
      <div class="stat"><small>Hoje</small><b>${hj.count ?? 0}</b></div>
      <div class="stat"><small>Semana</small><b>${ativos.length}</b></div>
      <div class="stat"><small>Mês</small><b>${mes.data.length}</b></div>
      <div class="stat"><small>R$ mês</small><b>${brl(totalMes).replace(',00', '')}</b></div>
    </div>
    <div class="dia-nav">
      <button class="btn-icone" data-nav="-7" aria-label="Semana anterior">${ICON.esq}</button>
      <div class="meio-janela"><label class="meio" style="position:relative;cursor:pointer;display:block">
        <b>${S.dia === hoje ? 'Hoje, ' : ''}${dataLonga(S.dia)}</b>
        <small>${doDia.filter(a => a.status !== 'cancelado').length} agendamento(s)${recDia ? ' · ' + brl(recDia) : ''}</small>
        <input type="date" id="pick-dia" value="${S.dia}">
      </label></div>
      <button class="btn-icone" data-nav="7" aria-label="Próxima semana">${ICON.dir}</button>
    </div>
    <div class="semana" id="semana">${semanaHtml}</div>
    ${seletorTurno(S.dia, excDia)}
    <div id="lista-dia">${listaDia(doDia, hor, blDia, excDia, S.propostas.filter(p => p.data === S.dia))}</div>
  </div>`;

  atualizarPendentes();
  $('#turnos').onclick = e => {
    const b = e.target.closest('[data-turno]');
    if (b && !b.classList.contains('sel')) mudarTurno(S.dia, b.dataset.turno, doDia, excDia);
  };

  $$('[data-nav]').forEach(b => b.onclick = () => trocarDiaAnimado(+b.dataset.nav > 0 ? 7 : -7));
  $('#semana').onclick = e => { const b = e.target.closest('[data-d]'); if (b) { S.dia = b.dataset.d; renderAgenda(); } };
  const pick = $('#pick-dia');
  pick.closest('label').onclick = e => {
    e.preventDefault();
    if (S.acabouDeArrastar) return; // um arraste não abre o calendário
    try { pick.showPicker(); } catch { pick.focus(); pick.click(); }
  };
  arrastarDia($('.dia-nav'));
  pick.onchange = () => { if (pick.value) { S.dia = pick.value; renderAgenda(); } };

  $('#lista-dia').onclick = e => {
    const c = e.target.closest('[data-ag]');
    if (c) return detalheAgendamento(doDia.find(a => a.id === c.dataset.ag));
    const l = e.target.closest('[data-livre]');
    if (l) return formAgendamento({ data: S.dia, inicio: l.dataset.livre });
    const b = e.target.closest('[data-bl]');
    if (b) return removerBloqueio(blDia.find(x => x.id === b.dataset.bl));
    const pp = e.target.closest('[data-prop]');
    if (pp) return detalheProposta(S.propostas.find(x => x.id === pp.dataset.prop));
  };

  // deslizar na lista também passa a semana (o cartão da data tem o próprio arraste)
  const lista = $('#lista-dia');
  let t0 = null;
  lista.addEventListener('touchstart', e => { t0 = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }, { passive: true });
  lista.addEventListener('touchend', e => {
    if (!t0) return;
    const dx = e.changedTouches[0].clientX - t0.x, dy = e.changedTouches[0].clientY - t0.y; t0 = null;
    if (Math.abs(dx) > 70 && Math.abs(dy) < 45) trocarDiaAnimado(dx < 0 ? 7 : -7);
  }, { passive: true });
}

// ---------- Cartão da data: arrasta acompanhando o dedo ----------
function arrastarDia(nav) {
  if (!nav) return;
  const meio = nav.querySelector('.meio');
  let x0 = 0, y0 = 0, dx = 0, t0 = 0, modo = null; // modo: null (decidindo) | 'h' | 'v'
  nav.addEventListener('touchstart', e => {
    if (e.target.closest('[data-nav]')) { modo = 'v'; return; } // setas continuam sendo toque
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; dx = 0; t0 = Date.now(); modo = null;
    meio.style.transition = 'none';
  }, { passive: true });
  nav.addEventListener('touchmove', e => {
    if (modo === 'v') return;
    const mx = e.touches[0].clientX - x0, my = e.touches[0].clientY - y0;
    if (!modo) {
      if (Math.abs(mx) < 6 && Math.abs(my) < 6) return;
      modo = Math.abs(mx) > Math.abs(my) ? 'h' : 'v';
      if (modo === 'v') return;
    }
    e.preventDefault(); // é arraste para o lado: não rola a página
    dx = mx;
    const largura = nav.offsetWidth;
    // segue o dedo, com leve resistência perto das bordas
    const pos = dx / (1 + Math.abs(dx) / (largura * 1.2));
    meio.style.transform = `translateX(${pos}px)`;
    meio.style.opacity = String(1 - Math.min(Math.abs(pos) / largura, 0.7));
    nav.classList.toggle('puxando-esq', dx > 0);
    nav.classList.toggle('puxando-dir', dx < 0);
  }, { passive: false });
  const soltar = () => {
    if (modo !== 'h') { modo = null; return; }
    modo = null;
    nav.classList.remove('puxando-esq', 'puxando-dir');
    S.acabouDeArrastar = true; setTimeout(() => { S.acabouDeArrastar = false; }, 350);
    const rapido = Math.abs(dx) > 25 && Date.now() - t0 < 250; // "peteleco" rápido também troca
    if (Math.abs(dx) > nav.offsetWidth * 0.22 || rapido) trocarDiaAnimado(dx < 0 ? 7 : -7, true); // arrastar passa a semana
    else {
      meio.style.transition = 'transform .22s cubic-bezier(.2,.8,.2,1), opacity .22s';
      meio.style.transform = 'translateX(0)';
      meio.style.opacity = '1';
    }
  };
  nav.addEventListener('touchend', soltar);
  nav.addEventListener('touchcancel', soltar);
}

// Sai pelo lado arrastado, entra o novo dia pelo outro lado
function trocarDiaAnimado(dias, doArraste = false) {
  const meio = $('.dia-nav .meio');
  const novo = addDias(S.dia, dias);
  if (!meio || matchMedia('(prefers-reduced-motion: reduce)').matches) { S.dia = novo; renderAgenda(); return; }
  const dir = dias > 0 ? 1 : -1, largura = meio.offsetWidth || 240;
  meio.style.transition = `transform ${doArraste ? '.14s' : '.16s'} ease-in, opacity .14s`;
  meio.style.transform = `translateX(${-dir * largura * 0.7}px)`;
  meio.style.opacity = '0';
  navigator.vibrate?.(6);
  setTimeout(() => {
    S.dia = novo;
    const b = meio.querySelector('b'), sm = meio.querySelector('small');
    if (b) b.textContent = `${novo === hojeISO() ? 'Hoje, ' : ''}${dataLonga(novo)}`;
    if (sm) sm.textContent = 'Carregando…';
    $$('#semana [data-d]').forEach(x => x.classList.toggle('sel', x.dataset.d === novo));
    meio.style.transition = 'none';
    meio.style.transform = `translateX(${dir * largura * 0.7}px)`;
    void meio.offsetWidth; // aplica a posição inicial antes de animar
    meio.style.transition = 'transform .24s cubic-bezier(.2,.8,.2,1), opacity .2s';
    meio.style.transform = 'translateX(0)';
    meio.style.opacity = '1';
    renderAgenda();
  }, doArraste ? 140 : 160);
}

// ---------- Expediente do dia: normal, só manhã, só tarde, folga ----------
function periodosDoDia(iso) {
  const w = S.semana.find(x => x.dia_semana === parseISO(iso).getDay());
  const aberto = w && w.ativo;
  const abre = aberto ? hhmm(w.abre) : '08:00';
  const fecha = aberto ? hhmm(w.fecha) : '18:00';
  let pi = aberto && w.pausa_inicio ? hhmm(w.pausa_inicio) : '12:00';
  let pf = aberto && w.pausa_fim ? hhmm(w.pausa_fim) : (aberto ? '12:00' : '13:00');
  if (pi <= abre || pi >= fecha) pi = '12:00';
  if (pf <= abre || pf >= fecha) pf = pi;
  return { manha: [abre, pi], tarde: [pf, fecha], padraoAberto: !!aberto };
}
function turnoAtual(exc) {
  if (!exc) return 'normal';
  if (exc.fechado) return 'folga';
  return exc.turno || 'especial';
}
function seletorTurno(iso, exc) {
  const p = periodosDoDia(iso), atual = turnoAtual(exc);
  const opc = [
    ['normal', 'Normal', p.padraoAberto ? '' : 'fechado'],
    ['manha', 'Manhã', `${p.manha[0]}–${p.manha[1]}`],
    ['tarde', 'Tarde', `${p.tarde[0]}–${p.tarde[1]}`],
    ['folga', 'Folga', 'não atende'],
  ];
  return `<div class="turnos-wrap"><small>Expediente deste dia${atual === 'especial' ? ` · horário especial ${hhmm(exc.abre)}–${hhmm(exc.fecha)}` : ''}</small>
    <div class="turnos" id="turnos">${opc.map(([v, r, sub]) => `<button class="${v === atual ? 'sel' : ''} ${v}" data-turno="${v}">${r}${sub ? `<i>${sub}</i>` : ''}</button>`).join('')}</div></div>`;
}
async function mudarTurno(iso, turno, ags, exc) {
  const p = periodosDoDia(iso);
  const faixa = turno === 'manha' ? p.manha : turno === 'tarde' ? p.tarde : null;
  // agendamentos que ficariam fora do novo expediente
  const ativos = ags.filter(a => a.status === 'confirmado');
  const fora = turno === 'folga' ? ativos
    : faixa ? ativos.filter(a => hhmm(a.inicio) < faixa[0] || hhmm(a.fim) > faixa[1]) : [];
  if (fora.length) {
    const nomes = fora.slice(0, 4).map(a => `<b>${esc(a.cliente?.nome?.split(' ')[0] || 'Cliente')}</b> às ${hhmm(a.inicio)}`).join(', ');
    const ok = await confirmar(`${fora.length === 1 ? 'Há 1 agendamento' : `Há ${fora.length} agendamentos`} fora desse horário: ${nomes}${fora.length > 4 ? '…' : ''}.<br><br>Eles continuam marcados — lembre de avisar ou remarcar essas clientes.`, { ok: 'Mudar mesmo assim' });
    if (!ok) return;
  }
  let error;
  if (turno === 'normal') ({ error } = await sb.from('en_excecoes').delete().eq('data', iso));
  else ({ error } = await sb.from('en_excecoes').upsert({
    data: iso, fechado: turno === 'folga', turno: faixa ? turno : null,
    abre: faixa ? faixa[0] : null, fecha: faixa ? faixa[1] : null, motivo: exc?.motivo || '',
  }));
  if (error) return toast(erroMsg(error), 'erro');
  toast({ normal: 'Dia com horário normal', manha: 'Atendendo só de manhã', tarde: 'Atendendo só à tarde', folga: 'Dia marcado como folga' }[turno]);
  navigator.vibrate?.(10);
  renderAgenda();
}

function listaDia(ags, hor, bloqueios, exc, propostas = []) {
  let html = '';
  if (exc?.fechado) html += `<div class="aviso" style="margin:0 0 12px">🔒 Folga — as clientes não conseguem agendar neste dia${exc.motivo ? ' · ' + esc(exc.motivo) : ''}</div>`;
  else if (!hor) html += `<div class="aviso" style="margin:0 0 12px">Dia sem expediente (configurado em Horários).</div>`;

  // monta a linha do tempo: agendamentos, bloqueios, pausa e faixas livres
  const ocupados = [
    ...ags.filter(a => a.status !== 'cancelado').map(a => ({ ini: hhmm(a.inicio), fim: hhmm(a.fim), tipo: 'ag', a })),
    ...bloqueios.map(b => ({ ini: hhmm(b.inicio), fim: hhmm(b.fim), tipo: 'bl', b })),
    ...propostas.map(p => ({ ini: hhmm(p.inicio), fim: hhmm(p.fim), tipo: 'prop', p })),
  ];
  if (hor?.pausa) ocupados.push({ ini: hor.pausa[0], fim: hor.pausa[1], tipo: 'pausa' });
  ocupados.sort((x, y) => x.ini.localeCompare(y.ini));

  const itens = [];
  let cursor = hor?.abre || null;
  const minDur = Math.min(...S.servicos.filter(s => s.ativo).map(s => s.duracao_min), 999);
  const min = t => +t.slice(0, 2) * 60 + +t.slice(3, 5);
  for (const o of ocupados) {
    if (cursor && hor && min(o.ini) - min(cursor) >= minDur && o.ini <= hor.fecha) itens.push({ tipo: 'livre', ini: cursor, fim: o.ini });
    itens.push(o);
    if (!cursor || o.fim > cursor) cursor = o.fim;
  }
  if (hor && cursor && min(hor.fecha) - min(cursor) >= minDur) itens.push({ tipo: 'livre', ini: cursor, fim: hor.fecha });
  // cancelados ao final
  ags.filter(a => a.status === 'cancelado').forEach(a => itens.push({ tipo: 'ag', a }));

  if (!itens.length) html += `<div class="vazio"><b>Nenhum agendamento</b>Toque no + para adicionar.</div>`;
  for (const it of itens) {
    if (it.tipo === 'ag') {
      const a = it.a;
      html += `<button class="ag ${a.status}" data-ag="${a.id}">
        <div class="hora"><b>${hhmm(a.inicio)}</b><small>até ${hhmm(a.fim)}</small></div>
        <div class="info"><b>${esc(a.cliente?.nome || 'Cliente')}</b><span>${esc(a.servico_nome)} · ${brl(a.preco)}</span>
          ${a.obs ? `<span style="font-style:italic">“${esc(a.obs)}”</span>` : ''}
          ${(() => { const p = (S.propostas || []).find(x => x.agendamento_id === a.id); return p ? `<span class="tag proposta">⏩ Oferecido ${dataCurta(p.data)} ${hhmm(p.inicio)} · aguardando</span>` : ''; })()}
          ${ehPendente(a) ? `<span class="tag pendente">⏰ Já passou · marcar concluído?</span>` : ''}
          ${a.status !== 'confirmado' ? `<span class="tag ${a.status}">${a.cancelado_pela_cliente && a.status === 'cancelado' ? 'Cancelado pela cliente' : rotStatus(a.status)}${a.status === 'cancelado' && a.cancelado_em ? ' ' + momentoLocal(a.cancelado_em) : ''}</span>` : ''}</div>
        ${ICON.chev}</button>`;
    } else if (it.tipo === 'livre') {
      html += `<button class="livre-faixa" style="width:100%" data-livre="${it.ini}"><span>Livre · ${it.ini}–${it.fim}</span><b style="color:var(--rosa-escuro)">+ agendar</b></button>`;
    } else if (it.tipo === 'bl') {
      html += `<button class="livre-faixa faixa-bloq" style="width:100%" data-bl="${it.b.id}"><span>🚫 Bloqueado · ${it.ini}–${it.fim}${it.b.motivo ? ' · ' + esc(it.b.motivo) : ''}</span><b>remover</b></button>`;
    } else if (it.tipo === 'prop') {
      const p = it.p;
      html += `<button class="livre-faixa faixa-prop" style="width:100%" data-prop="${p.id}"><span>⏳ Reservado · ${it.ini}–${it.fim} · adiantar ${esc(p.agendamento?.cliente?.nome?.split(' ')[0] || 'cliente')}</span><b>ver</b></button>`;
    } else if (it.tipo === 'pausa') {
      html += `<div class="livre-faixa faixa-pausa"><span>☕ Pausa · ${it.ini}–${it.fim}</span></div>`;
    }
  }
  return html;
}
const rotStatus = s => ({ confirmado: 'Confirmado', concluido: 'Concluído', cancelado: 'Cancelado', faltou: 'Faltou' }[s]);

function detalheAgendamento(a) {
  const tel = a.cliente?.telefone || '';
  const nome1 = (a.cliente?.nome || '').split(' ')[0];
  const lembrete = `Olá, ${nome1}! Passando para confirmar seu horário na ${S.cfg?.nome || 'Emilly Nails'}: ${a.servico_nome}, ${dataLonga(a.data)} às ${hhmm(a.inicio)}. Posso confirmar? 💅`;
  const el = abrirSheet({
    titulo: a.cliente?.nome || 'Agendamento',
    corpo: `
      <div class="det">
        <div><span>Serviço</span><b>${esc(a.servico_nome)}</b></div>
        <div><span>Quando</span><b>${dataLonga(a.data)}<br>${hhmm(a.inicio)} – ${hhmm(a.fim)}</b></div>
        <div><span>Valor</span><b>${brl(a.preco)}</b></div>
        <div><span>Telefone</span><b>${esc(mascaraTelefone(tel))}</b></div>
        <div><span>Situação</span><b><span class="tag ${a.status}" style="margin:0">${a.cancelado_pela_cliente && a.status === 'cancelado' ? 'Cancelado pela cliente' : rotStatus(a.status)}</span>${a.status === 'cancelado' && a.cancelado_em ? `<br><small class="muted" style="font-weight:600">${momentoLocal(a.cancelado_em)}</small>` : ''}</b></div>
        <div><span>Agendado</span><b>${momentoLocal(a.criado_em)}${a.origem === 'site' ? '<br><small class="muted" style="font-weight:600">pela cliente, no site</small>' : a.origem === 'painel' ? '<br><small class="muted" style="font-weight:600">por você, no painel</small>' : ''}</b></div>
        ${a.obs ? `<div><span>Obs.</span><b>${esc(a.obs)}</b></div>` : ''}
      </div>
      <div class="acoes-grade">
        <a class="btn btn-whats" href="${linkWhats(tel, lembrete)}" target="_blank" rel="noopener">WhatsApp</a>
        <a class="btn btn-secundario" href="tel:+55${soDigitos(tel)}">Ligar</a>
        ${a.status !== 'concluido' ? `<button class="btn btn-secundario" data-st="concluido">✅ Concluído</button>` : ''}
        ${a.status !== 'faltou' ? `<button class="btn btn-secundario" data-st="faltou">⚠️ Faltou</button>` : ''}
        ${a.status !== 'confirmado' ? `<button class="btn btn-secundario" data-st="confirmado">↩️ Reativar</button>` : ''}
        ${a.status !== 'cancelado' ? `<button class="btn btn-perigo" data-st="cancelado">Cancelar</button>` : ''}
      </div>
      <div id="det-proposta"></div>
      ${a.status === 'confirmado' && `${a.data}T${hhmm(a.inicio)}` > agoraLocal() ? `<button class="btn btn-primario btn-bloco" data-adiantar style="margin-bottom:10px">⏩ Adiantar horário</button>` : ''}
      <button class="btn btn-secundario btn-bloco" data-editar>Editar / remarcar</button>
      <div class="center" style="margin-top:8px"><button class="link" style="color:var(--verm)" data-excluir>Excluir agendamento</button></div>`,
  });
  el.querySelectorAll('[data-st]').forEach(b => b.onclick = async () => {
    const st = b.dataset.st;
    if (st === 'cancelado' && !await confirmar('Cancelar este agendamento? O horário volta a ficar livre para as clientes.', { ok: 'Cancelar horário', perigo: true })) return;
    const { error } = await sb.from('en_agendamentos').update({ status: st }).eq('id', a.id);
    if (error) return toast(erroMsg(error), 'erro');
    toast(`Marcado como ${rotStatus(st).toLowerCase()}`);
    fecharTodas(); aposFechar(recarregarAtual); atualizarPendentes();
  });
  el.querySelector('[data-editar]').onclick = () => formAgendamento({ editar: a });
  el.querySelector('[data-adiantar]')?.addEventListener('click', () => formAdiantar(a));
  const pend = (S.propostas || []).find(x => x.agendamento_id === a.id);
  if (pend) {
    $('#det-proposta', el).innerHTML = `<div class="aviso" style="margin:0 0 10px">⏳ Proposta enviada: adiantar para <b>${dataCurta(pend.data)} às ${hhmm(pend.inicio)}</b>. Aguardando resposta (vale até ${dataCurta(pend.data)} ${expiraProposta(pend).slice(11)}).
      <div style="display:flex;gap:8px;margin-top:8px"><button class="btn btn-secundario btn-sm" data-ver-prop>Ver / reenviar</button></div></div>`;
    $('[data-ver-prop]', el).onclick = () => detalheProposta(pend);
    el.querySelector('[data-adiantar]')?.replaceChildren('⏩ Oferecer outro horário');
  }
  el.querySelector('[data-excluir]').onclick = async () => {
    if (!await confirmar('Excluir de vez este agendamento? Isso não pode ser desfeito. (Para liberar o horário mantendo o histórico, use “Cancelar”.)', { ok: 'Excluir', perigo: true })) return;
    const { error } = await sb.from('en_agendamentos').delete().eq('id', a.id);
    if (error) return toast(erroMsg(error), 'erro');
    toast('Agendamento excluído'); fecharTodas(); aposFechar(recarregarAtual);
  };
}

// =========================================================
// Atendimentos pendentes: horário já terminou e ainda está "confirmado"
// =========================================================
const ehPendente = a => a.status === 'confirmado' && `${a.data}T${hhmm(a.fim)}` <= agoraLocal();
const plural = (n, um, varios) => n === 1 ? um : varios;

function avisoPendentesHtml() {
  const n = S.pendentes.length;
  if (!n) return '';
  return `<button class="aviso-pend" data-pendentes>
    <span class="aviso-pend-ic" aria-hidden="true">⏰</span>
    <span class="aviso-pend-txt"><b>${n} ${plural(n, 'atendimento pendente', 'atendimentos pendentes')}</b>
      <small>${plural(n, 'O horário já passou. Marque se foi concluído.', 'Os horários já passaram. Marque se foram concluídos.')}</small></span>
    ${ICON.chev}</button>`;
}

async function atualizarPendentes() {
  const { data, error } = await sb.from('en_agendamentos')
    .select('*, cliente:en_clientes(id,nome,telefone,origem)')
    .eq('status', 'confirmado').lte('data', hojeISO())
    .order('data').order('inicio');
  if (error) return;
  S.pendentes = (data || []).filter(ehPendente);
  const n = S.pendentes.length;
  // bolinha com o número na aba Agenda e no ícone do app instalado
  const aba = $('.aba[data-aba="agenda"]');
  let bol = aba?.querySelector('.aba-badge');
  if (aba && n && !bol) { bol = document.createElement('span'); bol.className = 'aba-badge'; aba.append(bol); }
  if (bol) { if (n) { bol.textContent = n > 9 ? '9+' : n; bol.setAttribute('aria-label', `${n} pendentes`); } else bol.remove(); }
  try { n ? navigator.setAppBadge?.(n) : navigator.clearAppBadge?.(); } catch { }
  const box = $('#pend-aviso');
  if (box) {
    box.innerHTML = avisoPendentesHtml();
    box.onclick = e => { if (e.target.closest('[data-pendentes]')) abrirPendentes(); };
  }
  return S.pendentes;
}

function abrirPendentes() {
  if (!S.pendentes.length) return toast('Nenhum atendimento pendente 🎉');
  const corpoHtml = () => {
    const lista = S.pendentes;
    if (!lista.length) return `<div class="vazio"><b>Tudo em dia 🎉</b>Todos os atendimentos foram marcados.</div>`;
    let html = `<p class="small muted" style="margin:0 2px 12px">${plural(lista.length, 'Este horário já passou', 'Estes horários já passaram')} e ainda não ${plural(lista.length, 'foi marcado', 'foram marcados')}. A cliente veio?</p>`;
    let dia = '';
    for (const a of lista) {
      if (a.data !== dia) { dia = a.data; html += `<h4 class="pend-dia">${a.data === hojeISO() ? 'Hoje' : a.data === addDias(hojeISO(), -1) ? 'Ontem' : DIAS_CURTO[parseISO(a.data).getDay()] + ', ' + dataCurta(a.data)}</h4>`; }
      html += `<div class="pend-card" data-id="${a.id}">
        <button class="pend-info" data-abrir="${a.id}">
          <div class="hora"><b>${hhmm(a.inicio)}</b><small>até ${hhmm(a.fim)}</small></div>
          <div class="info"><b>${esc(a.cliente?.nome || 'Cliente')}</b><span>${esc(a.servico_nome)} · ${brl(a.preco)}</span></div>
          ${ICON.chev}</button>
        <div class="pend-acoes">
          <button class="btn btn-sm pend-ok" data-marcar="concluido">✅ Concluído</button>
          <button class="btn btn-sm pend-nao" data-marcar="faltou">⚠️ Não veio</button>
        </div></div>`;
    }
    return html;
  };
  const baseHtml = () => S.pendentes.length > 1 ? `<button class="btn btn-primario btn-bloco" data-todos>✅ Marcar todos como concluídos</button>` : '';
  const el = abrirSheet({ titulo: 'Atendimentos pendentes', corpo: `<div id="pend-lista">${corpoHtml()}</div>`, base: `<div id="pend-base" style="display:flex;flex:1">${baseHtml()}</div>` });
  const redesenhar = () => {
    $('#pend-lista', el).innerHTML = corpoHtml();
    $('#pend-base', el).innerHTML = baseHtml();
    if (!S.pendentes.length) setTimeout(() => { if (pilha.at(-1)?.el === el) fecharSheet(); }, 1200);
  };
  const marcar = async (ids, st) => {
    const { error } = await sb.from('en_agendamentos').update({ status: st }).in('id', ids).eq('status', 'confirmado');
    if (error) { toast(erroMsg(error), 'erro'); return false; }
    S.pendentes = S.pendentes.filter(a => !ids.includes(a.id));
    return true;
  };
  el.addEventListener('click', async e => {
    const ab = e.target.closest('[data-abrir]');
    if (ab) return detalheAgendamento(S.pendentes.find(a => a.id === ab.dataset.abrir));
    const mb = e.target.closest('[data-marcar]');
    if (mb) {
      const card = mb.closest('.pend-card'), st = mb.dataset.marcar;
      card.querySelectorAll('button').forEach(b => b.disabled = true);
      if (!await marcar([card.dataset.id], st)) { card.querySelectorAll('button').forEach(b => b.disabled = false); return; }
      card.classList.add('feito');
      toast(st === 'concluido' ? 'Marcado como concluído ✅' : 'Marcado como falta');
      setTimeout(() => { redesenhar(); aposPendentes(); }, 350);
      return;
    }
    if (e.target.closest('[data-todos]')) {
      const n = S.pendentes.length;
      if (!await confirmar(`Marcar ${n} atendimentos como concluídos?`, { ok: 'Marcar todos' })) return;
      if (!await marcar(S.pendentes.map(a => a.id), 'concluido')) return;
      toast(`${n} atendimentos concluídos ✅`);
      redesenhar(); aposPendentes();
    }
  });
}
// depois de marcar pela lista: atualiza bolinha, aviso e a tela de trás
function aposPendentes() {
  atualizarPendentes();
  if (S.aba === 'agenda') renderAgenda(); else if (S.aba === 'ultimos') renderUltimos();
}

async function carregarClientes(forcar = false) {
  if (S.clientes && !forcar) return S.clientes;
  const { data, error } = await sb.from('en_clientes').select('*, agendamentos:en_agendamentos(data,status,preco)').order('nome');
  if (error) { toast(erroMsg(error), 'erro'); return []; }
  S.clientes = data;
  return data;
}

async function formAgendamento({ data, inicio, editar, cliente } = {}) {
  const a = editar;
  const servAtivos = S.servicos.filter(s => s.ativo || s.id === a?.servico_id);
  if (!servAtivos.length) return toast('Cadastre um serviço primeiro (aba Serviços).', 'erro');
  const el = abrirSheet({
    titulo: a ? 'Editar agendamento' : 'Novo agendamento',
    corpo: `
      <form id="f-ag" novalidate autocomplete="off">
        ${a ? (a.cliente?.origem === 'painel'
          ? `<label class="campo"><span>Nome da cliente</span>
              <input id="ag-nome-edit" autocapitalize="words" value="${esc(a.cliente?.nome || '')}" maxlength="120">
              <small>Cliente cadastrada por você — o nome muda em todos os agendamentos dela.</small></label>`
          : `<div class="det" style="margin-bottom:16px"><div><span>Cliente</span><b>${esc(a.cliente?.nome)}<br><small class="muted" style="font-weight:600">cadastrada pelo site</small></b></div></div>`) : `
        <label class="campo"><span>Nome da cliente</span>
          <input id="ag-nome" autocapitalize="words" placeholder="Digite para buscar ou cadastrar" required></label>
        <div id="sugestoes" class="lista" style="margin:-8px 0 16px" hidden></div>
        <label class="campo"><span>Telefone</span>
          <input id="ag-tel" type="tel" inputmode="tel" placeholder="(85) 99999-9999"></label>
        <label class="campo"><span>E-mail <span class="muted" style="font-weight:400">(opcional — envia a confirmação)</span></span>
          <input id="ag-email" type="email" inputmode="email" autocapitalize="none" placeholder="cliente@email.com"></label>`}
        <label class="campo"><span>Serviço</span>
          <select id="ag-serv">${servAtivos.map(s => `<option value="${s.id}" ${s.id === a?.servico_id ? 'selected' : ''}>${esc(s.nome)} — ${brl(s.preco)} · ${duracaoTxt(s.duracao_min)}</option>`).join('')}</select></label>
        <div class="linha">
          <label class="campo"><span>Data</span><input id="ag-data" type="date" value="${a?.data || data || S.dia}"></label>
          <label class="campo"><span>Horário</span><input id="ag-hora" type="time" step="300" value="${a ? hhmm(a.inicio) : inicio || ''}"></label>
        </div>
        <div id="ag-livres" style="margin:-6px 0 16px"></div>
        <div class="linha">
          <label class="campo"><span>Valor (R$)</span><input id="ag-preco" type="number" inputmode="decimal" step="0.01" min="0" value="${a ? a.preco : ''}"></label>
          <label class="campo"><span>Duração (min)</span><input id="ag-dur" type="number" inputmode="numeric" step="5" min="5" value=""></label>
        </div>
        <label class="campo"><span>Observação</span><textarea id="ag-obs" maxlength="300">${esc(a?.obs || '')}</textarea></label>
      </form>`,
    base: `<button class="btn btn-primario" id="ag-salvar">${a ? 'Salvar alterações' : 'Agendar'}</button>`,
  });

  const serv = $('#ag-serv', el), dataI = $('#ag-data', el), horaI = $('#ag-hora', el), preco = $('#ag-preco', el), dur = $('#ag-dur', el);
  const durOriginal = a ? (+hhmm(a.fim).slice(0, 2) * 60 + +hhmm(a.fim).slice(3)) - (+hhmm(a.inicio).slice(0, 2) * 60 + +hhmm(a.inicio).slice(3)) : null;
  const aplicaServ = (inicial) => {
    const s = S.servicos.find(x => x.id === serv.value);
    if (!(inicial && a)) preco.value = s.preco;
    dur.value = inicial && a ? durOriginal : s.duracao_min;
  };
  aplicaServ(true);
  serv.onchange = () => { aplicaServ(false); mostrarLivres(); };

  async function mostrarLivres() {
    const box = $('#ag-livres', el);
    if (!dataI.value) { box.innerHTML = ''; return; }
    box.innerHTML = '<small class="muted">Buscando horários livres…</small>';
    const { data: livres, error } = await sb.rpc('en_horarios_livres', { p_servico: serv.value, p_de: dataI.value, p_ate: dataI.value });
    if (error) { box.innerHTML = ''; return; }
    const hs = livres.map(r => hhmm(r.inicio));
    if (a && a.data === dataI.value) hs.unshift(hhmm(a.inicio));
    const unicos = [...new Set(hs)].sort();
    box.innerHTML = unicos.length
      ? `<small class="muted" style="display:block;margin-bottom:6px">Livres neste dia (ou digite outro horário acima):</small><div class="horarios">${unicos.map(h => `<button type="button" class="horario ${h === horaI.value ? 'sel' : ''}" data-h="${h}" style="min-height:44px;font-size:15px">${h}</button>`).join('')}</div>`
      : `<small class="muted">Sem horários livres pela agenda online neste dia — você ainda pode digitar um horário para encaixe.</small>`;
    box.onclick = e => { const b = e.target.closest('[data-h]'); if (!b) return; horaI.value = b.dataset.h; $$('.horario', box).forEach(x => x.classList.toggle('sel', x === b)); };
  }
  dataI.onchange = mostrarLivres;
  horaI.oninput = () => $$('#ag-livres .horario', el).forEach(x => x.classList.toggle('sel', x.dataset.h === horaI.value));
  mostrarLivres();

  // busca de clientes
  let clienteSel = null;
  if (!a) {
    const nome = $('#ag-nome', el), tel = $('#ag-tel', el), sug = $('#sugestoes', el);
    const lista = await carregarClientes();
    nome.oninput = () => {
      clienteSel = null;
      const q = nome.value.trim().toLowerCase();
      const qd = soDigitos(q);
      const achados = q.length < 2 ? [] : lista.filter(c => c.nome.toLowerCase().includes(q) || (qd.length >= 3 && c.telefone.includes(qd))).slice(0, 5);
      sug.hidden = !achados.length;
      sug.innerHTML = achados.map(c => `<button type="button" class="item" data-c="${c.id}" style="min-height:52px;padding:10px 14px"><div class="avatar" style="width:34px;height:34px;font-size:13px">${iniciais(c.nome)}</div><div class="info"><b>${esc(c.nome)}</b><span>${esc(mascaraTelefone(c.telefone))}</span></div></button>`).join('');
    };
    sug.onclick = e => {
      const b = e.target.closest('[data-c]'); if (!b) return;
      clienteSel = lista.find(c => c.id === b.dataset.c);
      nome.value = clienteSel.nome; tel.value = mascaraTelefone(clienteSel.telefone);
      $('#ag-email', el).value = clienteSel.email || '';
      sug.hidden = true;
    };
    tel.oninput = () => { tel.value = mascaraTelefone(tel.value); clienteSel = null; };
    if (cliente) { clienteSel = cliente; nome.value = cliente.nome; tel.value = mascaraTelefone(cliente.telefone); $('#ag-email', el).value = cliente.email || ''; }
    else setTimeout(() => nome.focus(), 350);
  }

  $('#ag-salvar', el).onclick = async () => {
    const btn = $('#ag-salvar', el);
    const s = S.servicos.find(x => x.id === serv.value);
    const hora = horaI.value, d = dataI.value, duracao = +dur.value || s.duracao_min;
    if (!d || !hora) return toast('Escolha data e horário.', 'erro');
    const [h, m] = hora.split(':').map(Number);
    const fimMin = h * 60 + m + duracao;
    if (fimMin >= 24 * 60) return toast('O atendimento passaria da meia-noite.', 'erro');
    const fim = `${String(Math.floor(fimMin / 60)).padStart(2, '0')}:${String(fimMin % 60).padStart(2, '0')}`;

    let clienteId = a?.cliente_id;
    if (!a) {
      const nome = $('#ag-nome', el).value.trim().replace(/\s+/g, ' ');
      const telD = soDigitos($('#ag-tel', el).value);
      if (nome.length < 2) return toast('Informe o nome da cliente.', 'erro');
      if (telD.length < 10) return toast('Informe o telefone com DDD.', 'erro');
      clienteSel = clienteSel || S.clientes?.find(c => c.telefone === telD);
      if (clienteSel) clienteId = clienteSel.id;
    }

    // conflito de horário
    let q = sb.from('en_agendamentos').select('inicio,fim,servico_nome,cliente:en_clientes(nome)').eq('data', d).neq('status', 'cancelado').lt('inicio', fim).gt('fim', hora);
    if (a) q = q.neq('id', a.id);
    const { data: conf } = await q;
    if (conf?.length) {
      const c = conf[0];
      if (!await confirmar(`Já existe <b>${esc(c.cliente?.nome)}</b> (${esc(c.servico_nome)}) das ${hhmm(c.inicio)} às ${hhmm(c.fim)}. Agendar mesmo assim?`, { ok: 'Agendar mesmo assim' })) return;
    }

    btn.disabled = true;
    const emailNovo = a ? null : ($('#ag-email', el).value.trim().toLowerCase() || null);
    if (emailNovo && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(emailNovo)) { btn.disabled = false; return toast('E-mail inválido.', 'erro'); }
    if (!a && !clienteId) {
      const { data: nova, error } = await sb.from('en_clientes').insert({ nome: $('#ag-nome', el).value.trim().replace(/\s+/g, ' '), telefone: soDigitos($('#ag-tel', el).value), email: emailNovo }).select().single();
      if (error) { btn.disabled = false; return toast(erroMsg(error), 'erro'); }
      clienteId = nova.id;
    } else if (!a && emailNovo && emailNovo !== clienteSel?.email) {
      // grava o e-mail antes do agendamento, para a confirmação já sair para ele
      await sb.from('en_clientes').update({ email: emailNovo }).eq('id', clienteId);
    }
    // nome da cliente (só para clientes cadastradas no painel)
    const nomeEdit = a ? $('#ag-nome-edit', el) : null;
    if (nomeEdit) {
      const novoNome = nomeEdit.value.trim().replace(/\s+/g, ' ');
      if (novoNome.length < 2) { btn.disabled = false; return toast('Informe o nome da cliente.', 'erro'); }
      if (novoNome !== a.cliente?.nome) {
        const { error: eN } = await sb.from('en_clientes').update({ nome: novoNome }).eq('id', a.cliente_id).eq('origem', 'painel');
        if (eN) { btn.disabled = false; return toast(erroMsg(eN), 'erro'); }
      }
    }
    const reg = {
      cliente_id: clienteId, servico_id: s.id, servico_nome: s.nome,
      preco: preco.value === '' ? s.preco : Number(preco.value),
      data: d, inicio: hora, fim, obs: $('#ag-obs', el).value.trim(),
    };
    const { error } = a
      ? await sb.from('en_agendamentos').update(reg).eq('id', a.id)
      : await sb.from('en_agendamentos').insert({ ...reg, status: 'confirmado' });
    btn.disabled = false;
    if (error) return toast(erroMsg(error), 'erro');
    toast(a ? 'Agendamento atualizado' : 'Agendado!');
    S.clientes = null;
    S.dia = d;
    fecharTodas();
    if (S.aba === 'agenda') renderAgenda(); else if (a && (S.aba === 'clientes' || S.aba === 'ultimos')) aposFechar(recarregarAtual); else trocarAba('agenda');
  };
}

// =========================================================
// ADIANTAR HORÁRIO
// =========================================================
const SITE_BASE = SITE_CLIENTES || 'https://emilly-nails.vercel.app/';
const linkProposta = token => `${SITE_BASE}${SITE_BASE.includes('?') ? '&' : '?'}proposta=${token}`;
const diaCurto = iso => `${DIAS_CURTO[parseISO(iso).getDay()]}, ${dataCurta(iso)}`;
function msgWhatsProposta(nomeCliente, agAtual, prop) {
  const primeiro = (nomeCliente || '').split(' ')[0];
  return `Olá, ${primeiro}! Aqui é da ${S.cfg?.nome || 'Emilly Nails'} 💅\n\n` +
    `Abriu um horário mais cedo: *${diaCurto(prop.data)} às ${hhmm(prop.inicio)}*.\n` +
    `Hoje seu horário está marcado para ${diaCurto(agAtual.data)} às ${hhmm(agAtual.inicio)}.\n\n` +
    `Quer adiantar? É só responder aqui ou confirmar pelo link:\n${linkProposta(prop.token)}\n\n` +
    `Se preferir, seu horário atual continua mantido 😊`;
}

async function formAdiantar(a) {
  const el = abrirSheet({
    titulo: 'Adiantar horário',
    corpo: `<p class="muted" style="margin-top:0">Horários livres antes de <b>${diaCurto(a.data)} às ${hhmm(a.inicio)}</b> para ${esc(a.cliente?.nome?.split(' ')[0] || 'a cliente')} (${duracaoTxt((+hhmm(a.fim).slice(0, 2) * 60 + +hhmm(a.fim).slice(3)) - (+hhmm(a.inicio).slice(0, 2) * 60 + +hhmm(a.inicio).slice(3)))}):</p>
      <div id="adi-lista"><div class="spinner"></div></div>
      <p class="small muted" style="margin:14px 0 0">O horário escolhido fica reservado só para ela até 1h antes. Ela recebe um e-mail e você pode perguntar pelo WhatsApp.</p>`,
    base: `<button class="btn btn-primario" id="adi-ok" disabled>Escolha um horário</button>`,
  });
  const { data, error } = await sb.rpc('en_opcoes_adiantamento', { p_agendamento: a.id });
  const box = $('#adi-lista', el);
  if (error) { box.innerHTML = `<div class="vazio">${esc(erroMsg(error))}</div>`; return; }
  if (!data.length) {
    box.innerHTML = `<div class="vazio"><b>Nenhum horário livre antes</b>Não há vaga mais cedo para a duração desse serviço (considerando pelo menos 1h30 de antecedência).</div>`;
    return;
  }
  const porDia = {};
  data.forEach(o => (porDia[o.data] = porDia[o.data] || []).push(o));
  box.innerHTML = Object.entries(porDia).map(([d, hs]) => `
    <div class="periodo"><h4>${d === hojeISO() ? 'Hoje' : esc(dataLonga(d))}</h4>
      <div class="horarios">${hs.map(o => `<button class="horario" data-d="${o.data}" data-h="${hhmm(o.inicio)}" style="min-height:46px;font-size:15.5px">${hhmm(o.inicio)}</button>`).join('')}</div></div>`).join('');
  let escolha = null;
  const ok = $('#adi-ok', el);
  box.onclick = e => {
    const b = e.target.closest('.horario'); if (!b) return;
    escolha = { data: b.dataset.d, inicio: b.dataset.h };
    $$('.horario', box).forEach(x => x.classList.toggle('sel', x === b));
    ok.disabled = false;
    ok.textContent = `Oferecer ${diaCurto(escolha.data)} às ${escolha.inicio}`;
  };
  ok.onclick = async () => {
    if (!escolha) return;
    ok.disabled = true; ok.textContent = 'Reservando…';
    const { data: prop, error: e2 } = await sb.rpc('en_propor_adiantamento', { p_agendamento: a.id, p_data: escolha.data, p_inicio: escolha.inicio });
    if (e2) { ok.disabled = false; ok.textContent = 'Tentar de novo'; return toast(erroMsg(e2), 'erro'); }
    fecharTodas();
    aposFechar(() => {
      telaPropostaEnviada(a, prop);
      if (S.aba === 'agenda') renderAgenda();
    });
  };
}

function telaPropostaEnviada(a, prop) {
  const tel = a.cliente?.telefone || '';
  abrirSheet({
    titulo: 'Proposta reservada ✅',
    corpo: `<div class="det" style="margin-bottom:14px">
        <div><span>Cliente</span><b>${esc(a.cliente?.nome || '')}</b></div>
        <div><span>Horário atual</span><b><s style="color:var(--ink-3)">${diaCurto(a.data)} ${hhmm(a.inicio)}</s></b></div>
        <div><span>Oferecido</span><b style="color:var(--rosa-escuro)">${diaCurto(prop.data)} às ${hhmm(prop.inicio)}</b></div>
        <div><span>Reservado até</span><b>${dataCurta(prop.data)} ${String(prop.expira).slice(11, 16)}</b></div>
      </div>
      <p class="small" style="margin:0 0 14px">${prop.email ? '📧 E-mail com a proposta enviado para a cliente.' : '⚠️ Essa cliente não tem e-mail cadastrado — pergunte pelo WhatsApp.'}</p>
      ${tel ? `<a class="btn btn-whats btn-bloco" href="${linkWhats(tel, msgWhatsProposta(a.cliente?.nome, a, prop))}" target="_blank" rel="noopener">Perguntar no WhatsApp</a>` : ''}
      <p class="small muted" style="margin:12px 0 0">Quando ela aceitar ou recusar (pelo link ou no site), o horário muda sozinho e você recebe um aviso. Se ela responder só pelo WhatsApp, use “Editar / remarcar” no agendamento.</p>`,
  });
}

function detalheProposta(p) {
  if (!p) return;
  const ag = S.propostas && p.agendamento ? p.agendamento : null;
  const el = abrirSheet({
    titulo: 'Proposta de adiantamento',
    corpo: `<div class="det" style="margin-bottom:14px">
        <div><span>Cliente</span><b>${esc(p.agendamento?.cliente?.nome || '')}</b></div>
        ${ag ? `<div><span>Horário atual</span><b>${diaCurto(ag.data)} ${hhmm(ag.inicio)}</b></div>` : ''}
        <div><span>Oferecido</span><b style="color:var(--rosa-escuro)">${diaCurto(p.data)} às ${hhmm(p.inicio)}</b></div>
        <div><span>Reservado até</span><b>${dataCurta(p.data)} ${expiraProposta(p).slice(11)}</b></div>
        <div><span>Situação</span><b>Aguardando resposta</b></div>
      </div>
      <div style="display:grid;gap:10px">
        <button class="btn btn-whats btn-bloco" data-zap>Perguntar de novo no WhatsApp</button>
        <button class="btn btn-secundario btn-bloco" data-copiar>Copiar link da proposta</button>
        <button class="btn btn-perigo btn-bloco" data-retirar>Retirar proposta e liberar horário</button>
      </div>`,
  });
  $('[data-zap]', el).onclick = async () => {
    const { data: a } = await sb.from('en_agendamentos').select('*, cliente:en_clientes(nome,telefone)').eq('id', p.agendamento_id).single();
    if (a?.cliente?.telefone) window.open(linkWhats(a.cliente.telefone, msgWhatsProposta(a.cliente.nome, a, p)), '_blank');
  };
  $('[data-copiar]', el).onclick = async () => {
    try { await navigator.clipboard.writeText(linkProposta(p.token)); toast('Link copiado'); } catch { toast('Não foi possível copiar', 'erro'); }
  };
  $('[data-retirar]', el).onclick = async () => {
    if (!await confirmar('Retirar a proposta? O horário oferecido volta a ficar livre e o horário atual da cliente continua igual.', { ok: 'Retirar', perigo: true })) return;
    const { error } = await sb.from('en_propostas').update({ status: 'retirada', respondido_em: new Date().toISOString() }).eq('id', p.id);
    if (error) return toast(erroMsg(error), 'erro');
    toast('Proposta retirada'); fecharTodas(); aposFechar(recarregarAtual);
  };
}

// Menu do dia: fechar, horário especial, bloquear
async function menuDia() {
  const { data: exc } = await sb.from('en_excecoes').select('*').eq('data', S.dia).maybeSingle();
  const el = abrirSheet({
    titulo: dataLonga(S.dia),
    corpo: `<div class="lista">
      <button class="item" data-op="bloquear"><div class="info"><b>🚫 Bloquear um horário</b><span>Ex.: compromisso das 14h às 16h</span></div>${ICON.chev}</button>
      ${exc?.fechado ? '' : `<button class="item" data-op="fechar"><div class="info"><b>🔒 Fechar o dia inteiro</b><span>Folga, feriado, viagem…</span></div>${ICON.chev}</button>`}
      <button class="item" data-op="especial"><div class="info"><b>⭐ Horário especial neste dia</b><span>Abrir em outro horário só nesta data</span></div>${ICON.chev}</button>
      ${exc ? `<button class="item" data-op="normal"><div class="info"><b>↩️ Voltar ao horário normal</b><span>Remove ${exc.fechado ? 'o fechamento' : 'o horário especial'}</span></div>${ICON.chev}</button>` : ''}
    </div>`,
  });
  el.onclick = async e => {
    const op = e.target.closest('[data-op]')?.dataset.op;
    if (!op) return;
    if (op === 'bloquear') return formBloqueio(S.dia);
    if (op === 'fechar' || op === 'especial') return formExcecao(S.dia, op === 'fechar');
    if (op === 'normal') {
      const { error } = await sb.from('en_excecoes').delete().eq('data', S.dia);
      if (error) return toast(erroMsg(error), 'erro');
      toast('Horário normal restaurado'); fecharTodas(); recarregarAtual();
    }
  };
}
function recarregarAtual() { if (S.aba === 'agenda') renderAgenda(); else if (S.aba === 'horarios') renderHorarios(); else if (S.aba === 'clientes') renderClientes(); else if (S.aba === 'ultimos') renderUltimos(); }

function formBloqueio(data) {
  const el = abrirSheet({
    titulo: 'Bloquear horário',
    corpo: `<p class="muted" style="margin-top:0">As clientes não conseguirão agendar nesse intervalo.</p>
      <label class="campo"><span>Data</span><input id="b-data" type="date" value="${data || S.dia}"></label>
      <div class="linha"><label class="campo"><span>De</span><input id="b-ini" type="time" step="300" value="12:00"></label>
      <label class="campo"><span>Até</span><input id="b-fim" type="time" step="300" value="13:00"></label></div>
      <label class="campo"><span>Motivo (só você vê)</span><input id="b-mot" placeholder="Ex.: médico"></label>`,
    base: `<button class="btn btn-primario" id="b-salvar">Bloquear</button>`,
  });
  $('#b-salvar', el).onclick = async () => {
    const r = { data: $('#b-data', el).value, inicio: $('#b-ini', el).value, fim: $('#b-fim', el).value, motivo: $('#b-mot', el).value.trim() };
    if (!r.data || !r.inicio || !r.fim || r.fim <= r.inicio) return toast('Confira o intervalo.', 'erro');
    const { error } = await sb.from('en_bloqueios').insert(r);
    if (error) return toast(erroMsg(error), 'erro');
    toast('Horário bloqueado'); fecharTodas(); recarregarAtual();
  };
}
async function removerBloqueio(b) {
  if (!b || !await confirmar(`Remover o bloqueio de ${hhmm(b.inicio)} às ${hhmm(b.fim)}?`, { ok: 'Remover' })) return;
  const { error } = await sb.from('en_bloqueios').delete().eq('id', b.id);
  if (error) return toast(erroMsg(error), 'erro');
  toast('Bloqueio removido'); recarregarAtual();
}

function formExcecao(data, fechar) {
  const el = abrirSheet({
    titulo: fechar ? 'Fechar dia' : 'Horário especial',
    corpo: `<label class="campo"><span>Data</span><input id="e-data" type="date" value="${data || S.dia}"></label>
      ${fechar ? '' : `<div class="linha"><label class="campo"><span>Abre</span><input id="e-abre" type="time" step="300" value="09:00"></label>
      <label class="campo"><span>Fecha</span><input id="e-fecha" type="time" step="300" value="14:00"></label></div>`}
      <label class="campo"><span>Motivo (só você vê)</span><input id="e-mot" placeholder="${fechar ? 'Ex.: feriado' : 'Ex.: véspera de Natal'}"></label>
      <p class="small muted">Agendamentos já marcados nessa data continuam valendo — confira na agenda.</p>`,
    base: `<button class="btn btn-primario" id="e-salvar">${fechar ? 'Fechar dia' : 'Salvar'}</button>`,
  });
  $('#e-salvar', el).onclick = async () => {
    const r = { data: $('#e-data', el).value, fechado: fechar, turno: null, motivo: $('#e-mot', el).value.trim(), abre: null, fecha: null };
    if (!fechar) { r.abre = $('#e-abre', el).value; r.fecha = $('#e-fecha', el).value; if (!r.abre || !r.fecha || r.fecha <= r.abre) return toast('Confira os horários.', 'erro'); }
    if (!r.data) return toast('Escolha a data.', 'erro');
    const { error } = await sb.from('en_excecoes').upsert(r);
    if (error) return toast(erroMsg(error), 'erro');
    toast(fechar ? 'Dia fechado' : 'Horário especial salvo'); fecharTodas(); recarregarAtual();
  };
}

// =========================================================
// CLIENTES
// =========================================================
const iniciais = n => esc(n.split(' ').filter(Boolean).slice(0, 2).map(p => p[0]).join('').toUpperCase());

async function renderClientes() {
  titulo('Clientes');
  $('#fab').hidden = false;
  $('#fab').onclick = () => formCliente();
  conteudo().innerHTML = `<div class="busca"><input class="input" id="busca" type="search" placeholder="Buscar por nome ou telefone" value="${esc(S.busca)}" enterkeyhint="search"></div><div id="lista-cli"><div class="spinner"></div></div>`;
  const lista = await carregarClientes(true);
  if (S.aba !== 'clientes') return;
  titulo('Clientes', `${lista.length} cadastrada(s)`);
  const desenhar = () => {
    const q = S.busca.trim().toLowerCase(), qd = soDigitos(q);
    const f = lista.filter(c => !q || c.nome.toLowerCase().includes(q) || (qd && c.telefone.includes(qd)));
    $('#lista-cli').innerHTML = f.length ? `<div class="lista">${f.map(c => {
      const vis = c.agendamentos.filter(a => a.status === 'concluido');
      const prox = c.agendamentos.filter(a => a.status === 'confirmado' && a.data >= hojeISO()).sort((x, y) => x.data.localeCompare(y.data))[0];
      return `<button class="item" data-c="${c.id}"><div class="avatar">${iniciais(c.nome)}</div>
        <div class="info"><b>${esc(c.nome)}</b><span>${esc(mascaraTelefone(c.telefone))}${prox ? ` · próximo ${dataCurta(prox.data)}` : ''}</span></div>
        <div class="dir small" style="color:var(--ink-2);font-weight:700">${vis.length} visita${vis.length === 1 ? '' : 's'}</div></button>`;
    }).join('')}</div>` : `<div class="vazio"><b>${q ? 'Nenhuma cliente encontrada' : 'Nenhuma cliente ainda'}</b>${q ? '' : 'Elas aparecem aqui quando agendam pelo site.'}</div>`;
  };
  desenhar();
  $('#busca').oninput = e => { S.busca = e.target.value; desenhar(); };
  $('#lista-cli').onclick = e => { const b = e.target.closest('[data-c]'); if (b) detalheCliente(lista.find(c => c.id === b.dataset.c)); };
}

const brlCurtoCli = v => brl(v).replace(',00', '');

async function renderUltimos() {
  titulo('Clientes', 'Últimos agendamentos');
  $('#fab').hidden = false;
  $('#fab').onclick = () => formAgendamento({ data: hojeISO() });
  conteudo().innerHTML = `<div id="ultimos"><div class="spinner"></div></div>`;
  const { data, error } = await sb.from('en_agendamentos').select('*, cliente:en_clientes(id,nome,telefone,origem)').order('criado_em', { ascending: false }).limit(100);
  if (S.aba !== 'ultimos') return;
  if (error) { $('#ultimos').innerHTML = `<div class="vazio">${esc(erroMsg(error))}</div>`; return; }
  const recentes = data || [];
  let mostrar = 20;
  const desenhar = () => {
    $('#ultimos').innerHTML = recentes.length ? `
      <p class="small muted" style="margin:0 4px 10px">Na ordem em que foram feitos, do mais recente para o mais antigo.</p>
      <div class="lista">${recentes.slice(0, mostrar).map(a => `
        <button class="item ult" data-ult="${a.id}">
          <div class="avatar">${iniciais(a.cliente?.nome || '?')}</div>
          <div class="info"><b>${esc(a.cliente?.nome || 'Cliente')}</b>
            <span>${esc(a.servico_nome)} · ${DIAS_CURTO[parseISO(a.data).getDay()]}, ${dataCurta(a.data)} às ${hhmm(a.inicio)}</span>
            ${a.criado_em ? `<span class="small" style="color:var(--ink-3)">agendado ${momentoLocal(a.criado_em)}${a.origem === 'site' ? ' · pelo site' : a.origem === 'painel' ? ' · no painel' : ''}</span>` : ''}</div>
          <div style="text-align:right;flex:none">${a.status !== 'confirmado' ? `<span class="tag ${a.status}" style="margin:0">${a.status === 'cancelado' && a.cancelado_pela_cliente ? 'Cancelou' : rotStatus(a.status)}</span>` : `<span class="dir">${brlCurtoCli(a.preco)}</span>`}</div>
        </button>`).join('')}</div>
      ${recentes.length > mostrar ? `<div class="center" style="margin-top:8px"><button class="link" id="ult-mais">Ver mais</button></div>` : ''}`
      : `<div class="vazio"><b>Nenhum agendamento ainda</b>Eles aparecem aqui assim que forem feitos.</div>`;
    $('#ult-mais')?.addEventListener('click', () => { mostrar = Math.min(recentes.length, mostrar + 20); desenhar(); });
  };
  desenhar();
  $('#ultimos').onclick = e => {
    const b = e.target.closest('[data-ult]');
    if (b) detalheAgendamento(recentes.find(a => a.id === b.dataset.ult));
  };
}

async function detalheCliente(c) {
  const { data: hist } = await sb.from('en_agendamentos').select('*').eq('cliente_id', c.id).order('data', { ascending: false }).order('inicio', { ascending: false }).limit(50);
  const concl = (hist || []).filter(a => a.status === 'concluido');
  const gasto = concl.reduce((s, a) => s + Number(a.preco), 0);
  const faltas = (hist || []).filter(a => a.status === 'faltou').length;
  const el = abrirSheet({
    titulo: c.nome,
    corpo: `
      <div class="stats">
        <div class="stat"><small>Visitas</small><b>${concl.length}</b></div>
        <div class="stat"><small>Total gasto</small><b>${brl(gasto).replace(',00', '')}</b></div>
        <div class="stat"><small>Faltas</small><b>${faltas}</b></div>
      </div>
      ${c.email ? `<p class="small muted" style="margin:-4px 0 10px;text-align:center">📧 ${esc(c.email)}</p>` : ''}
      <div class="acoes-grade" style="margin-top:0">
        <a class="btn btn-whats" href="${linkWhats(c.telefone, `Olá, ${c.nome.split(' ')[0]}!`)}" target="_blank" rel="noopener">WhatsApp</a>
        <a class="btn btn-secundario" href="tel:+55${c.telefone}">Ligar</a>
      </div>
      <label class="campo"><span>Anotações sobre a cliente</span>
        <textarea id="c-obs" placeholder="Preferências, alergias, formato de unha…">${esc(c.observacoes || '')}</textarea></label>
      <div class="secao-titulo" style="margin-top:4px"><h2>Histórico</h2></div>
      ${(hist || []).length ? `<div class="lista">${hist.map(a => `
        <div class="item" style="min-height:56px"><div class="info"><b>${esc(a.servico_nome)}</b><span>${dataCurta(a.data)}/${a.data.slice(2, 4)} às ${hhmm(a.inicio)}</span><span class="small" style="color:var(--ink-3)">agendado ${momentoLocal(a.criado_em)}${a.origem === 'site' ? ' pelo site' : a.origem === 'painel' ? ' no painel' : ''}</span></div>
        <div style="text-align:right"><div class="dir">${brl(a.preco)}</div><span class="tag ${a.status}" style="margin-top:2px">${rotStatus(a.status)}</span></div></div>`).join('')}</div>`
        : '<div class="vazio">Sem agendamentos.</div>'}
      <div style="display:grid;gap:10px;margin-top:16px">
        <button class="btn btn-secundario btn-bloco" data-agendar>Agendar para ela</button>
        <button class="btn btn-secundario btn-bloco" data-editar>Editar nome / telefone</button>
        <button class="link" style="color:var(--verm)" data-excluir>Excluir cliente</button>
      </div>`,
  });
  const obs = $('#c-obs', el);
  obs.onchange = async () => {
    const { error } = await sb.from('en_clientes').update({ observacoes: obs.value.trim() }).eq('id', c.id);
    if (error) toast(erroMsg(error), 'erro'); else { c.observacoes = obs.value.trim(); toast('Anotação salva'); }
  };
  el.querySelector('[data-agendar]').onclick = () => {
    fecharTodas();
    aposFechar(() => formAgendamento({ data: hojeISO(), cliente: c }));
  };
  el.querySelector('[data-editar]').onclick = () => formCliente(c);
  el.querySelector('[data-excluir]').onclick = async () => {
    if (!await confirmar(`Excluir <b>${esc(c.nome)}</b> e todo o histórico de agendamentos dela? Isso não pode ser desfeito.`, { ok: 'Excluir', perigo: true })) return;
    const { error } = await sb.from('en_clientes').delete().eq('id', c.id);
    if (error) return toast(erroMsg(error), 'erro');
    toast('Cliente excluída'); fecharTodas(); renderClientes();
  };
}

function formCliente(c) {
  const el = abrirSheet({
    titulo: c ? 'Editar cliente' : 'Nova cliente',
    corpo: `<label class="campo"><span>Nome completo</span><input id="fc-nome" autocapitalize="words" value="${esc(c?.nome || '')}"></label>
      <label class="campo"><span>Telefone</span><input id="fc-tel" type="tel" inputmode="tel" value="${esc(mascaraTelefone(c?.telefone || ''))}"></label>
      <label class="campo"><span>E-mail <span class="muted" style="font-weight:400">(opcional)</span></span><input id="fc-email" type="email" inputmode="email" autocapitalize="none" value="${esc(c?.email || '')}"><small>Com e-mail, ela recebe confirmação, lembrete e avisos.</small></label>`,
    base: `<button class="btn btn-primario" id="fc-salvar">Salvar</button>`,
  });
  const tel = $('#fc-tel', el);
  tel.oninput = () => { tel.value = mascaraTelefone(tel.value); };
  $('#fc-salvar', el).onclick = async () => {
    const r = { nome: $('#fc-nome', el).value.trim().replace(/\s+/g, ' '), telefone: soDigitos(tel.value), email: $('#fc-email', el).value.trim().toLowerCase() || null };
    if (r.nome.length < 2 || r.telefone.length < 10) return toast('Preencha nome e telefone com DDD.', 'erro');
    if (r.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(r.email)) return toast('E-mail inválido.', 'erro');
    const { error } = c ? await sb.from('en_clientes').update(r).eq('id', c.id) : await sb.from('en_clientes').insert(r);
    if (error) return toast(/duplicate|unique/i.test(error.message) ? 'Já existe uma cliente com esse telefone.' : erroMsg(error), 'erro');
    toast('Cliente salva'); fecharTodas(); renderClientes();
  };
}

// =========================================================
// SERVIÇOS
// =========================================================
async function renderServicos() {
  titulo('Serviços');
  $('#fab').hidden = false;
  $('#fab').onclick = () => formServico();
  const { data, error } = await sb.from('en_servicos').select('*').order('ordem').order('nome');
  if (error) { conteudo().innerHTML = `<div class="vazio">${esc(erroMsg(error))}</div>`; return; }
  S.servicos = data;
  if (S.aba !== 'servicos') return;
  titulo('Serviços', `${data.filter(s => s.ativo).length} ativo(s) no site`);
  conteudo().innerHTML = data.length ? `<div class="lista">${data.map(s => `
    <button class="item ${s.ativo ? '' : 'inativo'}" data-s="${s.id}">
      ${s.foto_url ? `<img class="foto-mini" style="width:48px;height:48px;border-radius:12px" src="${esc(s.foto_url)}" alt="" loading="lazy">` : ''}
      <div class="info"><b>${esc(s.nome)}</b><span>${duracaoTxt(s.duracao_min)}${s.ativo ? '' : ' · oculto do site'}</span></div>
      <div class="dir">${brl(s.preco)}</div>${ICON.chev}</button>`).join('')}</div>
    <p class="small muted center" style="margin-top:14px">A ordem da lista é a mesma que as clientes veem.</p>`
    : `<div class="vazio"><b>Nenhum serviço</b>Toque no + para cadastrar.</div>`;
  conteudo().onclick = e => { const b = e.target.closest('[data-s]'); if (b && S.aba === 'servicos') formServico(data.find(s => s.id === b.dataset.s)); };
}

function formServico(s) {
  let foto = s?.foto_url || null;     // foto atual no formulário
  const enviadas = [];                // fotos enviadas nesta edição (para limpar se não salvar)
  let salvo = false;
  const el = abrirSheet({
    titulo: s ? 'Editar serviço' : 'Novo serviço',
    corpo: `
      <div class="campo"><span>Foto de amostra <span class="muted" style="font-weight:400">(opcional)</span></span>
        <div class="foto-editor">
          <button type="button" class="previa" id="s-previa"></button>
          <div class="botoes">
            <button type="button" class="btn btn-secundario btn-sm" id="s-foto-trocar"></button>
            <button type="button" class="btn btn-perigo btn-sm" id="s-foto-remover">Remover foto</button>
          </div>
        </div>
      </div>
      <label class="campo"><span>Nome</span><input id="s-nome" value="${esc(s?.nome || '')}" placeholder="Ex.: Alongamento em fibra"></label>
      <label class="campo"><span>Descrição curta</span><input id="s-desc" value="${esc(s?.descricao || '')}" placeholder="Aparece para as clientes"></label>
      <div class="linha">
        <label class="campo"><span>Valor (R$)</span><input id="s-preco" type="number" inputmode="decimal" step="0.01" min="0" value="${s?.preco ?? ''}"></label>
        <label class="campo"><span>Duração (min)</span><input id="s-dur" type="number" inputmode="numeric" step="5" min="5" value="${s?.duracao_min ?? 60}"></label>
      </div>
      <label class="campo"><span>Posição na lista</span><input id="s-ordem" type="number" inputmode="numeric" value="${s?.ordem ?? (S.servicos.length + 1)}"><small>Menor número aparece primeiro.</small></label>
      <div class="card" style="display:flex;align-items:center;gap:12px;box-shadow:none;border:1.5px solid var(--line)">
        <div style="flex:1"><b>Disponível no site</b><div class="small muted">Desligue para esconder sem apagar.</div></div>
        <label class="switch"><input type="checkbox" id="s-ativo" ${s?.ativo === false ? '' : 'checked'}><span></span></label>
      </div>
      ${s ? `<div class="center"><button class="link" style="color:var(--verm)" id="s-excluir">Excluir serviço</button></div>` : ''}`,
    base: `<button class="btn btn-primario" id="s-salvar">Salvar</button>`,
  });

  const previa = $('#s-previa', el), trocar = $('#s-foto-trocar', el), remover = $('#s-foto-remover', el);
  const desenharFoto = () => {
    previa.innerHTML = foto ? `<img src="${esc(foto)}" alt="">` : '📷<br>Sem foto';
    trocar.textContent = foto ? 'Trocar foto' : 'Adicionar foto';
    remover.hidden = !foto;
  };
  desenharFoto();
  const escolher = async () => {
    const file = await escolherImagem();
    if (!file) return;
    trocar.disabled = true; trocar.textContent = 'Enviando…';
    try { foto = await enviarImagem(file, 'servicos'); enviadas.push(foto); }
    catch (e) { toast(erroMsg(e), 'erro'); }
    trocar.disabled = false; desenharFoto();
  };
  trocar.onclick = escolher;
  previa.onclick = () => foto ? verFoto(foto, $('#s-nome', el).value) : escolher();
  remover.onclick = () => { foto = null; desenharFoto(); };
  // se fechar sem salvar, apaga as fotos que foram enviadas à toa
  new MutationObserver((_, obs) => {
    if (el.isConnected) return;
    obs.disconnect();
    if (!salvo) enviadas.forEach(apagarImagem);
  }).observe(document.body, { childList: true });

  $('#s-salvar', el).onclick = async () => {
    const r = {
      nome: $('#s-nome', el).value.trim(), descricao: $('#s-desc', el).value.trim(),
      preco: Number($('#s-preco', el).value || 0), duracao_min: parseInt($('#s-dur', el).value, 10),
      ordem: parseInt($('#s-ordem', el).value || '0', 10), ativo: $('#s-ativo', el).checked,
      foto_url: foto,
    };
    if (!r.nome) return toast('Informe o nome do serviço.', 'erro');
    if (!(r.duracao_min >= 5)) return toast('Duração mínima de 5 minutos.', 'erro');
    const { error } = s ? await sb.from('en_servicos').update(r).eq('id', s.id) : await sb.from('en_servicos').insert(r);
    if (error) return toast(erroMsg(error), 'erro');
    salvo = true;
    // limpa fotos que não ficaram em uso
    [s?.foto_url, ...enviadas].filter(u => u && u !== foto).forEach(apagarImagem);
    toast('Serviço salvo'); fecharTodas(); renderServicos();
  };
  $('#s-excluir', el)?.addEventListener('click', async () => {
    if (!await confirmar(`Excluir <b>${esc(s.nome)}</b>? Os agendamentos antigos continuam com o nome do serviço. Se quiser só esconder do site, desligue “Disponível no site”.`, { ok: 'Excluir', perigo: true })) return;
    const { error } = await sb.from('en_servicos').delete().eq('id', s.id);
    if (error) return toast(erroMsg(error), 'erro');
    salvo = true;
    [s.foto_url, ...enviadas].forEach(apagarImagem);
    toast('Serviço excluído'); fecharTodas(); renderServicos();
  });
}

// =========================================================
// HORÁRIOS
// =========================================================
async function renderHorarios() {
  titulo('Horários', 'Quando as clientes podem agendar');
  const hoje = hojeISO();
  const [sem, ex, bl, cfg] = await Promise.all([
    sb.from('en_horarios_semana').select('*').order('dia_semana'),
    sb.from('en_excecoes').select('*').gte('data', hoje).order('data'),
    sb.from('en_bloqueios').select('*').gte('data', hoje).order('data').order('inicio'),
    sb.from('en_config').select('*').eq('id', 1).single(),
  ]);
  if (sem.error) { conteudo().innerHTML = `<div class="vazio">${esc(erroMsg(sem.error))}</div>`; return; }
  if (S.aba !== 'horarios') return;
  S.semana = sem.data; S.cfg = cfg.data;
  const ordem = [1, 2, 3, 4, 5, 6, 0];

  conteudo().innerHTML = `
    <div class="secao-titulo"><h2>Semana padrão</h2></div>
    <div class="card" id="semana-form">
      ${ordem.map(i => { const w = sem.data.find(x => x.dia_semana === i); return `
        <div class="dia-linha ${w.ativo ? '' : 'fechado'}" data-dia="${i}">
          <div class="topo"><b>${DIAS[i]}</b>
            <div style="display:flex;align-items:center;gap:10px"><span class="small muted" data-rot>${w.ativo ? 'Aberto' : 'Fechado'}</span>
            <label class="switch"><input type="checkbox" data-k="ativo" ${w.ativo ? 'checked' : ''}><span></span></label></div></div>
          <div class="horas">
            <div><label>Abre</label><input type="time" step="300" data-k="abre" value="${hhmm(w.abre)}"></div>
            <div><label>Fecha</label><input type="time" step="300" data-k="fecha" value="${hhmm(w.fecha)}"></div>
            <div><label>Pausa de</label><input type="time" step="300" data-k="pausa_inicio" value="${hhmm(w.pausa_inicio)}"></div>
            <div><label>até</label><input type="time" step="300" data-k="pausa_fim" value="${hhmm(w.pausa_fim)}"></div>
          </div>
        </div>`; }).join('')}
      <button class="btn btn-primario btn-bloco" id="salvar-semana" style="margin-top:14px">Salvar semana</button>
    </div>

    <div class="secao-titulo"><h2>Folgas e datas especiais</h2></div>
    <div class="acoes-grade" style="margin-top:0">
      <button class="btn btn-secundario" id="add-fechar">🔒 Fechar um dia</button>
      <button class="btn btn-secundario" id="add-bloq">🚫 Bloquear horário</button>
    </div>
    ${ex.data.length || bl.data.length ? `<div class="lista">
      ${ex.data.map(e => `<div class="item"><div class="info"><b>${dataLonga(e.data)}</b><span>${e.fechado ? 'Fechado' : `Horário especial ${hhmm(e.abre)}–${hhmm(e.fecha)}`}${e.motivo ? ' · ' + esc(e.motivo) : ''}</span></div>
        <button class="btn-icone" data-del-ex="${e.data}" aria-label="Remover">${ICON.x}</button></div>`).join('')}
      ${bl.data.map(b => `<div class="item"><div class="info"><b>${dataLonga(b.data)}</b><span>Bloqueado ${hhmm(b.inicio)}–${hhmm(b.fim)}${b.motivo ? ' · ' + esc(b.motivo) : ''}</span></div>
        <button class="btn-icone" data-del-bl="${b.id}" aria-label="Remover">${ICON.x}</button></div>`).join('')}
    </div>` : `<div class="vazio">Nenhuma folga ou bloqueio programado.</div>`}
    <p class="small muted" style="margin:10px 4px 0">Dica: na Agenda, o botão ⋯ faz isso direto no dia escolhido. Para abrir num dia fora do padrão, use “Horário especial” por lá.</p>

    <div class="secao-titulo"><h2>Regras da agenda online</h2></div>
    <div class="card">
      <label class="campo"><span>Intervalo entre horários oferecidos</span>
        <select id="r-int">${[15, 20, 30, 45, 60].map(v => `<option value="${v}" ${S.cfg.intervalo_min === v ? 'selected' : ''}>A cada ${v} min</option>`).join('')}</select>
        <small>Ex.: 30 min → 09:00, 09:30, 10:00…</small></label>
      <label class="campo"><span>Antecedência mínima</span>
        <select id="r-ant">${[0, 1, 2, 3, 4, 6, 12, 24, 48].map(v => `<option value="${v}" ${S.cfg.antecedencia_min_horas === v ? 'selected' : ''}>${v === 0 ? 'Sem antecedência' : v + (v === 1 ? ' hora' : ' horas')}</option>`).join('')}</select>
        <small>Evita agendamentos em cima da hora.</small></label>
      <label class="campo"><span>Agenda aberta para os próximos</span>
        <select id="r-dias">${[7, 14, 21, 30, 45, 60, 90].map(v => `<option value="${v}" ${S.cfg.dias_a_frente === v ? 'selected' : ''}>${v} dias</option>`).join('')}</select></label>
      <button class="btn btn-primario btn-bloco" id="salvar-regras">Salvar regras</button>
    </div>`;

  $('#semana-form').addEventListener('change', e => {
    if (e.target.dataset.k !== 'ativo') return;
    const linha = e.target.closest('.dia-linha');
    linha.classList.toggle('fechado', !e.target.checked);
    linha.querySelector('[data-rot]').textContent = e.target.checked ? 'Aberto' : 'Fechado';
  });
  $('#salvar-semana').onclick = async () => {
    const linhas = $$('.dia-linha', $('#semana-form')).map(l => {
      const v = k => l.querySelector(`[data-k="${k}"]`);
      return {
        dia_semana: +l.dataset.dia, ativo: v('ativo').checked, abre: v('abre').value || '09:00', fecha: v('fecha').value || '18:00',
        pausa_inicio: v('pausa_inicio').value || null, pausa_fim: v('pausa_fim').value || null,
      };
    });
    for (const l of linhas) {
      if (l.fecha <= l.abre) return toast(`${DIAS[l.dia_semana]}: o fechamento deve ser depois da abertura.`, 'erro');
      if (!!l.pausa_inicio !== !!l.pausa_fim) return toast(`${DIAS[l.dia_semana]}: preencha início e fim da pausa (ou deixe ambos vazios).`, 'erro');
      if (l.pausa_inicio && l.pausa_fim <= l.pausa_inicio) return toast(`${DIAS[l.dia_semana]}: confira a pausa.`, 'erro');
    }
    const { error } = await sb.from('en_horarios_semana').upsert(linhas);
    if (error) return toast(erroMsg(error), 'erro');
    S.semana = linhas; toast('Semana salva');
  };
  $('#salvar-regras').onclick = async () => {
    const r = { intervalo_min: +$('#r-int').value, antecedencia_min_horas: +$('#r-ant').value, dias_a_frente: +$('#r-dias').value, atualizado_em: new Date().toISOString() };
    const { error } = await sb.from('en_config').update(r).eq('id', 1);
    if (error) return toast(erroMsg(error), 'erro');
    Object.assign(S.cfg, r); toast('Regras salvas');
  };
  $('#add-fechar').onclick = () => formExcecao(hojeISO(), true);
  $('#add-bloq').onclick = () => formBloqueio(hojeISO());
  conteudo().onclick = async e => {
    if (S.aba !== 'horarios') return;
    const de = e.target.closest('[data-del-ex]')?.dataset.delEx;
    const db = e.target.closest('[data-del-bl]')?.dataset.delBl;
    if (de) {
      if (!await confirmar(`Remover a exceção de ${dataLonga(de)}? O dia volta ao horário normal.`, { ok: 'Remover' })) return;
      const { error } = await sb.from('en_excecoes').delete().eq('data', de);
      if (error) return toast(erroMsg(error), 'erro');
      toast('Removido'); renderHorarios();
    } else if (db) {
      removerBloqueio(bl.data.find(b => b.id === db));
    }
  };
}

// =========================================================
// RELATÓRIO
// =========================================================
const PERIODOS = [['dia', 'Dia'], ['semana', 'Semana'], ['mes', 'Mês'], ['ano', 'Ano']];
function faixaPeriodo(tipo, ref) {
  const d = parseISO(ref);
  if (tipo === 'dia') return { de: ref, ate: ref };
  if (tipo === 'semana') { const de = inicioSemana(ref); return { de, ate: addDias(de, 6) }; }
  if (tipo === 'mes') return { de: toISO(new Date(d.getFullYear(), d.getMonth(), 1, 12)), ate: toISO(new Date(d.getFullYear(), d.getMonth() + 1, 0, 12)) };
  return { de: `${d.getFullYear()}-01-01`, ate: `${d.getFullYear()}-12-31` };
}
function moverPeriodo(tipo, ref, n) {
  const d = parseISO(ref);
  if (tipo === 'dia') return addDias(ref, n);
  if (tipo === 'semana') return addDias(ref, 7 * n);
  if (tipo === 'mes') return toISO(new Date(d.getFullYear(), d.getMonth() + n, 1, 12));
  return toISO(new Date(d.getFullYear() + n, 0, 1, 12));
}
function rotuloPeriodo(tipo, ref) {
  const { de, ate } = faixaPeriodo(tipo, ref), a = parseISO(de), b = parseISO(ate);
  if (tipo === 'dia') return `${ref === hojeISO() ? 'Hoje, ' : ''}${dataLonga(ref)}`;
  if (tipo === 'semana') return a.getMonth() === b.getMonth()
    ? `${a.getDate()} a ${b.getDate()} de ${MESES[a.getMonth()]}`
    : `${a.getDate()} de ${MESES[a.getMonth()].slice(0, 3)} a ${b.getDate()} de ${MESES[b.getMonth()].slice(0, 3)}`;
  if (tipo === 'mes') return `${MESES[a.getMonth()]} de ${a.getFullYear()}`;
  return String(a.getFullYear());
}
const igualA = { dia: 'igual a ontem', semana: 'igual à semana anterior', mes: 'igual ao mês anterior', ano: 'igual ao ano anterior' };
const vsAnterior = { dia: 'vs ontem', semana: 'vs semana anterior', mes: 'vs mês anterior', ano: 'vs ano anterior' };
const brlCurto = v => brl(v).replace(',00', '');
const pct = (a, b) => b ? Math.round((a / b) * 100) : 0;

function variacao(atual, anterior, tipo) {
  if (!anterior && !atual) return '';
  if (!anterior) return `<span class="rel-delta">sem registros no período anterior</span>`;
  const v = Math.round(((atual - anterior) / anterior) * 100);
  if (v === 0) return `<span class="rel-delta">${igualA[tipo]}</span>`;
  return `<span class="rel-delta">${v > 0 ? '▲' : '▼'} ${Math.abs(v)}% ${vsAnterior[tipo]}</span>`;
}

// Barras horizontais ranqueadas (uma cor só; valor escrito ao lado)
function barrasRanking(itens, formatar, vazio = 'Sem dados no período.') {
  if (!itens.length) return `<p class="small muted" style="margin:4px 0">${vazio}</p>`;
  const max = Math.max(...itens.map(i => i.valor), 1);
  return `<div class="rel-rank">${itens.map(i => `
    <div class="rel-rank-item" title="${esc(i.nome)}: ${esc(formatar(i.valor))}">
      <div class="rel-rank-topo"><span>${esc(i.nome)}</span><b>${formatar(i.valor)}${i.extra ? ` <small>${i.extra}</small>` : ''}</b></div>
      <div class="rel-trilho"><i style="width:${Math.max(2, (i.valor / max) * 100)}%"></i></div>
    </div>`).join('')}</div>`;
}

// Colunas verticais com toque/hover mostrando o valor
function colunas(id, pontos, formatar, detalhe) {
  const max = Math.max(...pontos.map(p => p.valor), 0);
  const passoRotulo = pontos.length > 16 ? Math.ceil(pontos.length / 8) : 1;
  return `<div class="rel-colunas-wrap">
    <div class="rel-tip" id="${id}-tip">${max ? 'Toque numa barra para ver o valor' : 'Nada no período'}</div>
    <div class="rel-colunas" id="${id}" style="--n:${pontos.length}">
      ${pontos.map((p, i) => `<button class="rel-col ${p.valor ? '' : 'zero'}" data-i="${i}" aria-label="${esc(p.rotuloLongo)}: ${esc(formatar(p.valor))}">
        <i style="height:${max ? Math.max(p.valor ? 4 : 0, (p.valor / max) * 100) : 0}%"></i>
        <span>${i % passoRotulo === 0 ? esc(p.rotulo) : ''}</span></button>`).join('')}
    </div>
    <details class="rel-tabela"><summary>Ver em números</summary>
      <table>${pontos.filter(p => p.valor || p.qtd).map(p => `<tr><td>${esc(p.rotuloLongo)}</td><td>${formatar(p.valor)}</td><td>${detalhe ? detalhe(p) : ''}</td></tr>`).join('') || '<tr><td>Nada no período</td></tr>'}</table>
    </details>
  </div>`;
}
function ligarColunas(id, pontos, formatar, detalhe) {
  const box = $('#' + id), tip = $('#' + id + '-tip');
  if (!box) return;
  const mostrar = b => {
    const p = pontos[+b.dataset.i];
    $$('.rel-col', box).forEach(x => x.classList.toggle('sel', x === b));
    tip.innerHTML = `<b>${esc(p.rotuloLongo)}</b> · ${formatar(p.valor)}${detalhe ? ' · ' + detalhe(p) : ''}`;
  };
  box.addEventListener('click', e => { const b = e.target.closest('.rel-col'); if (b) mostrar(b); });
  box.addEventListener('mouseover', e => { const b = e.target.closest('.rel-col'); if (b) mostrar(b); });
}

async function renderRelatorio() {
  S.relTipo = S.relTipo || 'mes';
  S.relRef = S.relRef || hojeISO();
  const tipo = S.relTipo, ref = S.relRef;
  const { de, ate } = faixaPeriodo(tipo, ref);
  const ant = faixaPeriodo(tipo, moverPeriodo(tipo, ref, -1));
  titulo('Relatório', rotuloPeriodo(tipo, ref));

  conteudo().innerHTML = `
    <div class="turnos" id="rel-tipo" style="grid-template-columns:repeat(4,1fr);margin-bottom:10px">
      ${PERIODOS.map(([k, r]) => `<button class="${k === tipo ? 'sel' : ''}" data-tipo="${k}">${r}</button>`).join('')}
    </div>
    <div class="dia-nav" style="margin-bottom:14px">
      <button class="btn-icone" data-rel-nav="-1" aria-label="Período anterior">${ICON.esq}</button>
      <div class="meio-janela"><div class="meio"><b>${esc(rotuloPeriodo(tipo, ref))}</b><small>${ref === hojeISO() || (de <= hojeISO() && hojeISO() <= ate) ? 'período atual' : 'toque nas setas para mudar'}</small></div></div>
      <button class="btn-icone" data-rel-nav="1" aria-label="Próximo período">${ICON.dir}</button>
    </div>
    <div id="rel-corpo"><div class="spinner"></div></div>`;
  $('#rel-tipo').onclick = e => { const b = e.target.closest('[data-tipo]'); if (b) { S.relTipo = b.dataset.tipo; renderRelatorio(); } };
  $$('[data-rel-nav]').forEach(b => b.onclick = () => { S.relRef = moverPeriodo(tipo, ref, +b.dataset.relNav); renderRelatorio(); });

  const campos = 'id,data,inicio,fim,servico_nome,preco,status,origem,criado_em,cliente_id,cliente:en_clientes(nome)';
  const [atual, anterior, novas] = await Promise.all([
    sb.from('en_agendamentos').select(campos).gte('data', de).lte('data', ate).limit(5000),
    sb.from('en_agendamentos').select('preco,status').gte('data', ant.de).lte('data', ant.ate).limit(5000),
    sb.from('en_clientes').select('id', { count: 'exact', head: true }).gte('criado_em', `${de}T03:00:00Z`).lt('criado_em', `${addDias(ate, 1)}T03:00:00Z`),
  ]);
  if (S.aba !== 'relatorio' || S.relTipo !== tipo || S.relRef !== ref) return;
  if (atual.error || anterior.error) { $('#rel-corpo').innerHTML = `<div class="vazio">${esc(erroMsg(atual.error || anterior.error))}</div>`; return; }

  const todos = atual.data;
  const validos = todos.filter(a => a.status === 'confirmado' || a.status === 'concluido');
  const concluidos = validos.filter(a => a.status === 'concluido');
  const cancelados = todos.filter(a => a.status === 'cancelado');
  const faltas = todos.filter(a => a.status === 'faltou');
  const soma = l => l.reduce((s, a) => s + Number(a.preco || 0), 0);
  const fat = soma(validos), fatConcl = soma(concluidos);
  const antValidos = anterior.data.filter(a => a.status === 'confirmado' || a.status === 'concluido');
  const fatAnt = soma(antValidos);
  const ticket = validos.length ? fat / validos.length : 0;
  const agora = agoraLocal();
  const aRealizar = validos.filter(a => a.status === 'confirmado' && `${a.data}T${hhmm(a.inicio)}` > agora);
  const passadosSemMarcar = validos.filter(a => a.status === 'confirmado' && `${a.data}T${hhmm(a.inicio)}` <= agora);

  // por serviço
  const porServ = {};
  validos.forEach(a => { const s = porServ[a.servico_nome] = porServ[a.servico_nome] || { nome: a.servico_nome, qtd: 0, rec: 0 }; s.qtd++; s.rec += Number(a.preco || 0); });
  const servs = Object.values(porServ);
  const topQtd = [...servs].sort((x, y) => y.qtd - x.qtd || y.rec - x.rec);
  const topRec = [...servs].sort((x, y) => y.rec - x.rec || y.qtd - x.qtd);
  const dobrar = (lista, campo) => {
    if (lista.length <= 7) return lista;
    const resto = lista.slice(6);
    return [...lista.slice(0, 6), { nome: `Outros (${resto.length})`, qtd: resto.reduce((s, x) => s + x.qtd, 0), rec: resto.reduce((s, x) => s + x.rec, 0) }];
  };

  // evolução
  let pontos = [];
  if (tipo === 'semana' || tipo === 'mes') {
    for (let d = de; d <= ate; d = addDias(d, 1)) {
      const doDia = validos.filter(a => a.data === d), dt = parseISO(d);
      pontos.push({ rotulo: tipo === 'semana' ? DIAS_CURTO[dt.getDay()] : String(dt.getDate()), rotuloLongo: `${DIAS_CURTO[dt.getDay()]}, ${dataCurta(d)}`, valor: soma(doDia), qtd: doDia.length });
    }
  } else if (tipo === 'ano') {
    for (let m = 0; m < 12; m++) {
      const doMes = validos.filter(a => +a.data.slice(5, 7) === m + 1);
      pontos.push({ rotulo: MESES[m].slice(0, 1).toUpperCase(), rotuloLongo: MESES[m].charAt(0).toUpperCase() + MESES[m].slice(1), valor: soma(doMes), qtd: doMes.length });
    }
  }
  const qtdTxt = p => `${p.qtd} atendimento${p.qtd === 1 ? '' : 's'}`;

  // dias da semana e horários
  const porDiaSem = Array.from({ length: 7 }, (_, i) => ({ nome: DIAS[i], valor: 0 }));
  validos.forEach(a => porDiaSem[parseISO(a.data).getDay()].valor++);
  const diasOrd = [1, 2, 3, 4, 5, 6, 0].map(i => porDiaSem[i]).filter(x => x.valor);
  const porHora = {};
  validos.forEach(a => { const h = hhmm(a.inicio).slice(0, 2) + 'h'; porHora[h] = (porHora[h] || 0) + 1; });
  const horas = Object.entries(porHora).map(([nome, valor]) => ({ nome, valor })).sort((x, y) => y.valor - x.valor).slice(0, 6);

  // clientes
  const porCli = {};
  validos.forEach(a => { const c = porCli[a.cliente_id] = porCli[a.cliente_id] || { nome: a.cliente?.nome || 'Cliente', qtd: 0, rec: 0 }; c.qtd++; c.rec += Number(a.preco || 0); });
  const topCli = Object.values(porCli).sort((x, y) => y.rec - x.rec || y.qtd - x.qtd).slice(0, 5);
  const clientesUnicas = Object.keys(porCli).length;
  const retorno = Object.values(porCli).filter(c => c.qtd > 1).length;

  // origem
  const doSite = validos.filter(a => a.origem === 'site').length, doPainel = validos.filter(a => a.origem === 'painel').length;
  const comOrigem = doSite + doPainel;

  const totalComCancel = validos.length + cancelados.length + faltas.length;

  $('#rel-corpo').innerHTML = `
    <div class="rel-hero card">
      <small>Faturamento ${tipo === 'dia' ? 'do dia' : tipo === 'ano' ? 'do ano' : tipo === 'mes' ? 'do mês' : 'da semana'}</small>
      <div class="rel-hero-num">${brlCurto(fat)}</div>
      ${variacao(fat, fatAnt, tipo)}
      <div class="rel-split">
        <span><b>${brlCurto(fatConcl)}</b> concluído</span>
        <span><b>${brlCurto(soma(aRealizar))}</b> a realizar</span>
        ${passadosSemMarcar.length ? `<span><b>${brlCurto(soma(passadosSemMarcar))}</b> já passou, sem marcar concluído</span>` : ''}
      </div>
    </div>

    <div class="stats stats-4">
      <div class="stat"><small>Atendimentos</small><b>${validos.length}</b></div>
      <div class="stat"><small>Ticket médio</small><b>${brlCurto(Math.round(ticket))}</b></div>
      <div class="stat"><small>Cancelados</small><b>${cancelados.length}</b></div>
      <div class="stat"><small>Faltas</small><b>${faltas.length}</b></div>
    </div>
    <p class="small muted" style="margin:-6px 4px 14px">${variacao(validos.length, antValidos.length, tipo).replace('rel-delta', 'rel-delta inline')}${totalComCancel ? ` · ${pct(cancelados.length + faltas.length, totalComCancel)}% de cancelamentos e faltas` : ''}${faltas.length ? ` · ${brlCurto(soma(faltas))} perdidos com faltas` : ''}</p>

    ${pontos.length ? `<div class="card"><h3>${tipo === 'ano' ? 'Faturamento por mês' : 'Faturamento por dia'}</h3>${colunas('rel-evol', pontos, brlCurto, qtdTxt)}</div>` : ''}

    ${tipo === 'dia' ? `<div class="card"><h3>Atendimentos do dia</h3>${validos.length ? `<div class="lista" style="box-shadow:none">${[...validos].sort((x, y) => x.inicio.localeCompare(y.inicio)).map(a => `<div class="item" style="min-height:52px"><div class="info"><b>${hhmm(a.inicio)} · ${esc(a.cliente?.nome || '')}</b><span>${esc(a.servico_nome)}</span></div><div class="dir">${brl(a.preco)}</div></div>`).join('')}</div>` : '<p class="small muted">Nenhum atendimento neste dia.</p>'}</div>` : ''}

    <div class="card"><h3>Serviços mais realizados</h3>${barrasRanking(dobrar(topQtd).map(s => ({ nome: s.nome, valor: s.qtd, extra: brlCurto(s.rec) })), v => `${v}×`)}</div>
    <div class="card"><h3>Serviços que mais rendem</h3>${barrasRanking(dobrar(topRec).map(s => ({ nome: s.nome, valor: s.rec, extra: `${pct(s.rec, fat)}%` })), brlCurto)}</div>

    ${tipo !== 'dia' ? `<div class="card"><h3>Dias mais movimentados</h3>${barrasRanking(diasOrd, v => `${v} atend.`)}</div>` : ''}
    <div class="card"><h3>Horários mais procurados</h3>${barrasRanking(horas, v => `${v} atend.`)}</div>

    <div class="card"><h3>Clientes</h3>
      <div class="rel-mini">
        <div><b>${clientesUnicas}</b><span>atendidas</span></div>
        <div><b>${novas.count ?? 0}</b><span>novas no período</span></div>
        <div><b>${retorno}</b><span>vieram mais de 1×</span></div>
      </div>
      <h4 class="rel-sub">Quem mais gastou</h4>
      ${barrasRanking(topCli.map(c => ({ nome: c.nome, valor: c.rec, extra: `${c.qtd}×` })), brlCurto)}
    </div>

    ${comOrigem ? `<div class="card"><h3>Por onde agendaram</h3>
      ${barrasRanking([{ nome: 'Pelo site (cliente)', valor: doSite, extra: `${pct(doSite, comOrigem)}%` }, { nome: 'Pelo painel (você)', valor: doPainel, extra: `${pct(doPainel, comOrigem)}%` }], v => `${v}`)}
      ${validos.length > comOrigem ? `<p class="small muted" style="margin:8px 0 0">${validos.length - comOrigem} agendamento(s) antigo(s) sem essa informação.</p>` : ''}</div>` : ''}

    <p class="small muted center" style="margin:8px 0 4px">Faturamento considera agendamentos confirmados e concluídos. Cancelados e faltas ficam de fora.</p>`;

  if (pontos.length) ligarColunas('rel-evol', pontos, brlCurto, qtdTxt);
}

// =========================================================
// AJUSTES
// =========================================================
async function renderAjustes() {
  titulo('Ajustes');
  const { data: c } = await sb.from('en_config').select('*').eq('id', 1).single();
  if (S.aba !== 'ajustes') return;
  S.cfg = c;
  const { data: { user } } = await sb.auth.getUser();
  conteudo().innerHTML = `
    ${SITE_CLIENTES ? `<div class="card">
      <h3>Link para as clientes</h3>
      <p class="muted small" style="margin-top:-6px">Coloque na bio do Instagram e mande no WhatsApp.</p>
      <div class="input" style="display:flex;align-items:center;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;margin-bottom:10px">${esc(SITE_CLIENTES)}</div>
      <div class="acoes-grade" style="margin:0"><button class="btn btn-secundario" id="copiar">Copiar</button><button class="btn btn-primario" id="compartilhar">Compartilhar</button></div>
    </div>` : ''}
    <div class="secao-titulo"><h2>Notificações</h2></div>
    <div class="card" id="card-push">
      <div style="display:flex;align-items:center;gap:12px">
        <div style="flex:1"><b>Notificações no celular</b><div class="small muted">Resumo todo dia às 8:00 e aviso na hora quando uma cliente agenda ou cancela.</div></div>
        <label class="switch"><input type="checkbox" id="push-switch" disabled><span></span></label>
      </div>
      <p class="small" id="push-status" style="margin:12px 0 0;color:var(--ink-2)">Verificando…</p>
      <button class="btn btn-secundario btn-bloco btn-sm" id="push-teste" style="margin-top:12px" hidden>Enviar notificação de teste</button>
    </div>
    <div class="card" id="card-email">
      <div style="display:flex;align-items:center;gap:12px">
        <div style="flex:1"><b>E-mails para as clientes</b><div class="small muted">Confirmação, lembrete na véspera (10h), cancelamento e remarcação — para quem informar e-mail.</div></div>
      </div>
      <p class="small" id="email-status" style="margin:12px 0 0;color:var(--ink-2)">Verificando…</p>
      <button class="btn btn-secundario btn-bloco btn-sm" id="email-teste" style="margin-top:12px" hidden>Enviar e-mail de teste para mim</button>
    </div>
    <div class="secao-titulo"><h2>Logo</h2></div>
    <div class="card">
      <div class="foto-editor" style="margin-bottom:8px">
        <div class="previa logo" id="logo-previa"></div>
        <div class="botoes">
          <button class="btn btn-primario btn-sm" id="logo-trocar">Trocar logo</button>
          <button class="btn btn-secundario btn-sm" id="logo-padrao">Restaurar logo original</button>
        </div>
      </div>
      <p class="small muted" style="margin:0">Aparece no topo do site das clientes, na tela de login do painel, na aba do navegador e nas notificações. Use de preferência uma imagem PNG com fundo transparente.</p>
    </div>
    <div class="secao-titulo"><h2>Informações do salão</h2></div>
    <div class="card">
      <label class="campo"><span>Nome</span><input id="a-nome" value="${esc(c.nome)}"></label>
      <label class="campo"><span>Frase de apresentação</span><input id="a-slogan" value="${esc(c.slogan || '')}"></label>
      <label class="campo"><span>WhatsApp do salão</span><input id="a-whats" type="tel" inputmode="tel" value="${esc(mascaraTelefone(c.whatsapp || ''))}" placeholder="(85) 99999-9999"><small>Usado nos botões “Avisar no WhatsApp” das clientes.</small></label>
      <label class="campo"><span>Instagram</span><input id="a-insta" autocapitalize="none" value="${esc(c.instagram || '')}" placeholder="@emillynails"></label>
      <label class="campo"><span>Endereço</span><input id="a-end" value="${esc(c.endereco || '')}" placeholder="Rua, número, bairro"></label>
      <label class="campo"><span>Aviso no topo do site</span><textarea id="a-aviso" placeholder="Ex.: Fechado de 24 a 26/12. Boas festas!">${esc(c.aviso || '')}</textarea><small>Deixe vazio para não mostrar.</small></label>
      <button class="btn btn-primario btn-bloco" id="a-salvar">Salvar</button>
    </div>
    <div class="secao-titulo"><h2>Conta</h2></div>
    <div class="lista">
      <div class="item"><div class="info"><b>Usuário</b><span>${esc((user?.email || '').replace('@' + ADMIN_DOMINIO, ''))}</span></div></div>
      <button class="item" id="trocar-senha"><div class="info"><b>Trocar senha</b></div>${ICON.chev}</button>
      <button class="item" id="instalar"><div class="info"><b>Adicionar à tela inicial</b><span>Abrir o painel como um app</span></div>${ICON.chev}</button>
      <button class="item" id="sair"><div class="info"><b style="color:var(--verm)">Sair</b></div></button>
    </div>`;

  configurarPush(user?.email || '');
  configurarLogo();
  configurarEmail();
  const w = $('#a-whats'); w.oninput = () => { w.value = mascaraTelefone(w.value); };
  $('#a-salvar').onclick = async () => {
    const r = {
      nome: $('#a-nome').value.trim() || 'Emilly Nails', slogan: $('#a-slogan').value.trim(), whatsapp: soDigitos(w.value),
      instagram: $('#a-insta').value.trim().replace(/^@/, ''), endereco: $('#a-end').value.trim(), aviso: $('#a-aviso').value.trim(),
      atualizado_em: new Date().toISOString(),
    };
    const { error } = await sb.from('en_config').update(r).eq('id', 1);
    if (error) return toast(erroMsg(error), 'erro');
    Object.assign(S.cfg, r); toast('Informações salvas');
  };
  $('#copiar')?.addEventListener('click', async () => { try { await navigator.clipboard.writeText(SITE_CLIENTES); toast('Link copiado'); } catch { toast('Não foi possível copiar', 'erro'); } });
  $('#compartilhar')?.addEventListener('click', async () => {
    const texto = `Agende seu horário na ${S.cfg.nome} 💅`;
    if (navigator.share) { try { await navigator.share({ title: S.cfg.nome, text: texto, url: SITE_CLIENTES }); } catch {} }
    else window.open(`https://wa.me/?text=${encodeURIComponent(texto + ' ' + SITE_CLIENTES)}`, '_blank');
  });
  $('#trocar-senha').onclick = () => {
    const el = abrirSheet({
      titulo: 'Trocar senha',
      corpo: `<label class="campo"><span>Nova senha</span><input id="ns1" type="password" autocomplete="new-password" minlength="6"></label>
        <label class="campo"><span>Repita a nova senha</span><input id="ns2" type="password" autocomplete="new-password"></label>`,
      base: `<button class="btn btn-primario" id="ns-ok">Salvar senha</button>`,
    });
    $('#ns-ok', el).onclick = async () => {
      const a = $('#ns1', el).value, b = $('#ns2', el).value;
      if (a.length < 6) return toast('Use pelo menos 6 caracteres.', 'erro');
      if (a !== b) return toast('As senhas não conferem.', 'erro');
      const { error } = await sb.auth.updateUser({ password: a });
      if (error) return toast(erroMsg(error), 'erro');
      toast('Senha alterada'); fecharSheet();
    };
  };
  $('#instalar').onclick = () => {
    if (window.__instalar) { window.__instalar.prompt(); return; }
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    abrirSheet({
      titulo: 'Adicionar à tela inicial',
      corpo: ios
        ? `<ol style="padding-left:20px;line-height:1.8"><li>Abra esta página no <b>Safari</b></li><li>Toque em <b>Compartilhar</b> (quadrado com seta ↑)</li><li>Escolha <b>Adicionar à Tela de Início</b></li></ol>`
        : `<ol style="padding-left:20px;line-height:1.8"><li>No <b>Chrome</b>, toque no menu <b>⋮</b></li><li>Escolha <b>Adicionar à tela inicial</b> ou <b>Instalar app</b></li></ol>`,
    });
  };
  $('#sair').onclick = async () => {
    if (!await confirmar('Sair do painel neste aparelho?', { ok: 'Sair' })) return;
    await sb.auth.signOut();
    if (S.canal) { sb.removeChannel(S.canal); S.canal = null; }
    mostrarLogin();
  };
}

// ---------- E-mails para clientes ----------
async function configurarEmail() {
  const st = $('#email-status'), teste = $('#email-teste');
  if (!st) return;
  const { data, error } = await sb.functions.invoke('en-emails', { body: { acao: 'status' } });
  if (error) { st.textContent = 'Não foi possível verificar agora.'; return; }
  if (data.configurado) {
    st.innerHTML = `✅ Ativo. Enviando por <b>${esc(data.remetente)}</b>.`;
    teste.hidden = false;
  } else {
    st.innerHTML = '⚠️ Ainda não configurado: falta ligar o Gmail que vai enviar (veja o README do projeto). Até lá, as clientes não recebem e-mail.';
    st.style.color = 'var(--verm)';
  }
  teste.onclick = async () => {
    teste.disabled = true; teste.textContent = 'Enviando…';
    const { data: r, error: e } = await sb.functions.invoke('en-emails', { body: { acao: 'teste' } });
    teste.disabled = false; teste.textContent = 'Enviar e-mail de teste para mim';
    if (e) toast('Falha no envio. Confira a senha de app do Gmail.', 'erro');
    else toast(`E-mail de exemplo enviado para ${r.para}`);
  };
}

// ---------- Logo ----------
const LOGO_PADRAO_HTML = '<svg width="54" height="54" viewBox="0 0 48 48" fill="none"><path d="M24 6c-5 0-8 5-8 11v15a8 8 0 0 0 16 0V17c0-6-3-11-8-11Z" fill="#f8e4e9" stroke="#8e3b52" stroke-width="2.4"/><path d="M19 16c0-3.5 2.2-6 5-6" stroke="#b8925a" stroke-width="2.4" stroke-linecap="round"/><path d="M16 26h16" stroke="#8e3b52" stroke-width="2.4"/></svg>';
function configurarLogo() {
  const previa = $('#logo-previa'), trocar = $('#logo-trocar'), padrao = $('#logo-padrao');
  const desenhar = () => {
    const url = S.cfg.logo_url;
    previa.innerHTML = url ? `<img src="${esc(url)}" alt="Logo atual">` : LOGO_PADRAO_HTML;
    padrao.hidden = !url;
  };
  desenhar();
  const salvar = async (novo) => {
    const antigo = S.cfg.logo_url;
    const { error } = await sb.from('en_config').update({ logo_url: novo, atualizado_em: new Date().toISOString() }).eq('id', 1);
    if (error) { if (novo) apagarImagem(novo); throw error; }
    S.cfg.logo_url = novo;
    if (antigo && antigo !== novo) apagarImagem(antigo);
    aplicarLogo(novo || '');
    desenhar();
  };
  trocar.onclick = async () => {
    const file = await escolherImagem();
    if (!file) return;
    trocar.disabled = true; trocar.textContent = 'Enviando…';
    try {
      const url = await enviarImagem(file, 'logo', { max: 800, tipo: 'image/png' });
      await salvar(url);
      toast('Logo atualizada em todo o site');
    } catch (e) { toast(erroMsg(e), 'erro'); }
    trocar.disabled = false; trocar.textContent = 'Trocar logo';
  };
  padrao.onclick = async () => {
    if (!await confirmar('Voltar para a logo original do Emilly Nails?', { ok: 'Restaurar' })) return;
    try { await salvar(null); toast('Logo original restaurada'); } catch (e) { toast(erroMsg(e), 'erro'); }
  };
}

// =========================================================
// NOTIFICAÇÕES (Web Push)
// =========================================================
function chaveParaBytes(b64) {
  const pad = '='.repeat((4 - b64.length % 4) % 4);
  const bin = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, c => c.charCodeAt(0));
}
const ehIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
const instalado = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

async function inscricaoAtual() {
  const reg = await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}

async function configurarPush(email) {
  const sw = $('#push-switch'), st = $('#push-status'), teste = $('#push-teste');
  if (!sw) return;
  const status = (t, cor = 'var(--ink-2)') => { st.innerHTML = t; st.style.color = cor; };
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    status(ehIOS() && !instalado()
      ? 'No iPhone, primeiro adicione o painel à tela inicial (Ajustes → <b>Adicionar à tela inicial</b>) e abra por lá. Depois ative aqui.'
      : 'Este navegador não suporta notificações. Use o Chrome (Android) ou o painel instalado na tela inicial (iPhone).', 'var(--verm)');
    return;
  }
  const atualizar = async () => {
    const sub = await inscricaoAtual().catch(() => null);
    let salvo = false;
    if (sub) {
      const { data } = await sb.from('en_push_inscricoes').select('id').eq('endpoint', sub.endpoint).maybeSingle();
      salvo = !!data;
    }
    sw.disabled = false;
    sw.checked = !!(sub && salvo && Notification.permission === 'granted');
    teste.hidden = !sw.checked;
    if (Notification.permission === 'denied') status('As notificações estão bloqueadas para este site. Libere nas configurações do navegador/celular e volte aqui.', 'var(--verm)');
    else status(sw.checked ? '✅ Ativado neste celular: resumo às 8h, novos agendamentos e cancelamentos.' : 'Desativado neste celular.');
  };
  await atualizar();

  sw.onchange = async () => {
    sw.disabled = true;
    try {
      if (sw.checked) {
        status('Ativando…');
        const perm = await Notification.requestPermission();
        if (perm !== 'granted') throw new Error('Permissão de notificação não concedida.');
        const { data, error } = await sb.functions.invoke('en-notificacoes', { body: { acao: 'chave' } });
        if (error || !data?.publica) throw new Error('Não foi possível obter a chave de notificação.');
        const reg = await navigator.serviceWorker.ready;
        let sub = await reg.pushManager.getSubscription();
        if (sub) await sub.unsubscribe(); // garante a chave certa
        sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveParaBytes(data.publica) });
        const j = sub.toJSON();
        const { error: e2 } = await sb.from('en_push_inscricoes').upsert(
          { email: email.toLowerCase(), endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth }, { onConflict: 'endpoint' });
        if (e2) throw e2;
        toast('Notificações ativadas');
      } else {
        const sub = await inscricaoAtual();
        if (sub) { await sb.from('en_push_inscricoes').delete().eq('endpoint', sub.endpoint); await sub.unsubscribe(); }
        toast('Notificações desativadas');
      }
    } catch (e) { toast(erroMsg(e), 'erro'); }
    await atualizar();
  };

  teste.onclick = async () => {
    teste.disabled = true; teste.textContent = 'Enviando…';
    const sub = await inscricaoAtual();
    const { error } = await sb.functions.invoke('en-notificacoes', { body: { acao: 'teste', endpoint: sub?.endpoint } });
    teste.disabled = false; teste.textContent = 'Enviar notificação de teste';
    if (error) { toast('Falha ao enviar. Desative e ative de novo.', 'erro'); await atualizar(); }
    else toast('Enviada! Deve chegar em alguns segundos.');
  };
}

window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); window.__instalar = e; });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

iniciar();
