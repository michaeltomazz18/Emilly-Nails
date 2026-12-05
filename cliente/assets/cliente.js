import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import {
  $, $$, esc, brl, hhmm, duracaoTxt, hojeISO, addDias, parseISO, dataLonga, DIAS_CURTO, MESES,
  soDigitos, mascaraTelefone, linkWhats, toast, erroMsg, aplicarLogo, logoGuardada, verFoto
} from './util.js';

aplicarLogo(logoGuardada()); // mostra a última logo conhecida sem "piscar" a padrão

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });

const CHAVE_DADOS = 'emillynails:cliente';
const CHAVE_CODIGOS = 'emillynails:codigos'; // id do agendamento -> código para cancelar (só neste celular)
const lerCodigos = () => { try { return JSON.parse(localStorage.getItem(CHAVE_CODIGOS)) || {}; } catch { return {}; } };
function guardarCodigo(id, codigo) {
  try {
    const c = lerCodigos(); c[id] = codigo;
    const ids = Object.keys(c); if (ids.length > 30) delete c[ids[0]];
    localStorage.setItem(CHAVE_CODIGOS, JSON.stringify(c));
  } catch {}
}
const salvo = (() => { try { return JSON.parse(localStorage.getItem(CHAVE_DADOS)) || {}; } catch { return {}; } })();

const E = {
  cfg: null,
  servicos: [],
  servico: null,
  slots: null,          // Map data -> [horas]
  slotsServico: null,
  data: null,
  hora: null,
  nome: salvo.nome || '',
  tel: salvo.tel || '',
  email: salvo.email || '',
  obs: '',
  passo: null,          // 1 serviço · 2 data/hora · 3 dados · 'ok' · 'meus'
  prof: 0,              // quantas entradas de histórico o fluxo criou
  resultado: null,
  enviando: false,
};

// ---------- Início ----------
async function carregarInicio() {
  const [cfg, sv] = await Promise.all([
    sb.from('en_config').select('*').eq('id', 1).single(),
    sb.from('en_servicos').select('*').eq('ativo', true).order('ordem').order('nome'),
  ]);
  if (cfg.error || sv.error) {
    $('#vitrine').innerHTML = `<div class="vazio"><b>Não foi possível carregar</b>${esc(erroMsg(cfg.error || sv.error))}</div>`;
    return;
  }
  E.cfg = cfg.data;
  E.servicos = sv.data;
  aplicarLogo(E.cfg.logo_url || '');

  const nome = E.cfg.nome || 'Emilly Nails';
  const partes = nome.split(' ');
  $('#nome-salao').innerHTML = partes.length > 1
    ? `${esc(partes.slice(0, -1).join(' '))} <em>${esc(partes.at(-1))}</em>` : esc(nome);
  document.title = `${nome} · Agende seu horário`;
  $('#slogan').textContent = E.cfg.slogan || '';
  if (E.cfg.aviso) { $('#aviso').hidden = false; $('#aviso').textContent = E.cfg.aviso; }

  $('#vitrine').innerHTML = E.servicos.length ? E.servicos.map(s => `
    <button class="vitrine-item" style="width:100%;text-align:left;align-items:center" data-sv="${s.id}">
      ${s.foto_url ? `<img class="foto-mini" src="${esc(s.foto_url)}" alt="" loading="lazy" data-foto="${s.id}">` : ''}
      <div style="flex:1;min-width:0"><b>${esc(s.nome)}</b><span>${duracaoTxt(s.duracao_min)}${s.descricao ? ' · ' + esc(s.descricao) : ''}</span></div>
      <div class="preco">${brl(s.preco)}</div>
    </button>`).join('') : `<div class="vazio">Nenhum serviço disponível no momento.</div>`;

  const rod = [];
  if (E.cfg.whatsapp) rod.push(`<a href="${linkWhats(E.cfg.whatsapp, 'Olá! Vim pelo site da ' + nome + '.')}" target="_blank" rel="noopener">WhatsApp ${esc(mascaraTelefone(E.cfg.whatsapp))}</a>`);
  if (E.cfg.instagram) rod.push(`<a href="https://instagram.com/${esc(E.cfg.instagram.replace(/^@/, ''))}" target="_blank" rel="noopener">@${esc(E.cfg.instagram.replace(/^@/, ''))}</a>`);
  if (E.cfg.endereco) rod.push(`<a href="https://maps.google.com/?q=${encodeURIComponent(E.cfg.endereco)}" target="_blank" rel="noopener">${esc(E.cfg.endereco)}</a>`);
  rod.push(`<span class="small" style="color:var(--ink-3)">© ${new Date().getFullYear()} ${esc(nome)}</span>`);
  $('#rodape').innerHTML = rod.join('');
}

$('#vitrine').addEventListener('click', e => {
  const f = e.target.closest('[data-foto]');
  if (f) { const s = E.servicos.find(x => x.id === f.dataset.foto); return verFoto(s.foto_url, s.nome); }
  const b = e.target.closest('[data-sv]');
  if (!b) return;
  E.servico = E.servicos.find(s => s.id === b.dataset.sv);
  abrirFluxo(2);
});
$('#btn-agendar').addEventListener('click', () => abrirFluxo(1));
$('#btn-meus').addEventListener('click', () => abrirFluxo('meus'));

// ---------- Navegação (com botão voltar do celular) ----------
function abrirFluxo(passo) {
  if (!E.cfg) return toast('Carregando, só um instante…');
  E.resultado = null;
  E.prof = 0;
  if (passo === 2 && !E.servico) passo = 1;
  if (passo === 1) { E.data = null; E.hora = null; }
  $('#fluxo').hidden = false;
  document.body.style.overflow = 'hidden';
  ir(passo);
}
function ir(passo) {
  E.passo = passo;
  E.prof++;
  history.pushState({ en: passo }, '');
  render();
}
function fecharFluxo() {
  $('#fluxo').hidden = true;
  document.body.style.overflow = '';
  E.passo = null;
}
window.addEventListener('popstate', e => {
  if (!E.passo) return;
  E.prof = Math.max(0, E.prof - 1);
  if (E.resultado && E.prof > 0) { // depois de agendar, voltar fecha tudo
    const n = E.prof; E.prof = 0; fecharFluxo(); E.resultado = null; history.go(-n); return;
  }
  const p = e.state?.en;
  if (!p || E.prof === 0) { fecharFluxo(); return; }
  E.passo = p;
  render();
});
$('#fluxo-voltar').addEventListener('click', () => history.back());

// ---------- Render ----------
const corpo = () => $('#fluxo-corpo');

function render() {
  const p = E.passo;
  const titulos = { 1: 'Escolha o serviço', 2: 'Data e horário', 3: 'Seus dados', ok: 'Agendamento confirmado', meus: 'Meus agendamentos', proposta: 'Adiantar horário' };
  $('#fluxo-titulo').textContent = titulos[p];
  const prog = { 1: 25, 2: 50, 3: 75, ok: 100 }[p];
  $('#progresso').parentElement.hidden = !prog;
  if (prog) $('#progresso').style.width = prog + '%';
  corpo().scrollTop = 0;
  ({ 1: passoServico, 2: passoData, 3: passoDados, ok: passoOk, meus: passoMeus, proposta: passoProposta })[p]();
}

function base({ resumo = '', botao = 'Continuar', ativo = false, acao = null, oculto = false }) {
  $('#fluxo-base').hidden = oculto;
  $('#fluxo-resumo').innerHTML = resumo;
  const b = $('#fluxo-continuar');
  b.textContent = botao;
  b.disabled = !ativo;
  b.onclick = acao;
}

// 1 — Serviço
function passoServico() {
  corpo().innerHTML = `
    <h3>O que vamos fazer?</h3>
    <p class="sub">Toque no serviço desejado${E.servicos.some(s => s.foto_url) ? ' (ou na foto para ampliar)' : ''}.</p>
    <div class="servicos">
      ${E.servicos.map(s => `
        <button class="servico ${E.servico?.id === s.id ? 'sel' : ''}" data-id="${s.id}">
          ${s.foto_url ? `<img class="foto-mini" src="${esc(s.foto_url)}" alt="Foto de ${esc(s.nome)}" loading="lazy" data-foto="${s.id}">` : '<span class="check"></span>'}
          <span class="info">
            <b>${esc(s.nome)}</b>
            ${s.descricao ? `<span class="desc">${esc(s.descricao)}</span>` : ''}
            <span class="meta">⏱ ${duracaoTxt(s.duracao_min)}</span>
          </span>
          <span class="preco">${brl(s.preco)}</span>
        </button>`).join('')}
    </div>`;
  const atualizarBase = () => base({
    resumo: E.servico ? `<b>${esc(E.servico.nome)}</b>${brl(E.servico.preco)} · ${duracaoTxt(E.servico.duracao_min)}` : '<span class="muted">Nenhum serviço escolhido</span>',
    ativo: !!E.servico,
    acao: () => ir(2),
  });
  atualizarBase();
  corpo().querySelectorAll('.servico').forEach(b => b.addEventListener('click', e => {
    const f = e.target.closest('[data-foto]');
    if (f) { const s = E.servicos.find(x => x.id === f.dataset.foto); return verFoto(s.foto_url, s.nome); } // tocar na foto só amplia
    const novo = E.servicos.find(s => s.id === b.dataset.id);
    if (E.servico?.id !== novo.id) { E.data = null; E.hora = null; }
    E.servico = novo;
    $$('.servico', corpo()).forEach(x => x.classList.toggle('sel', x === b));
    atualizarBase();
    // um toque já avança, sem precisar descer até o botão
    setTimeout(() => { if (E.passo === 1) ir(2); }, 220);
  }));
}

// 2 — Data e horário
async function carregarSlots() {
  if (E.slots && E.slotsServico === E.servico.id) return;
  const de = hojeISO();
  const ate = addDias(de, Math.min(E.cfg.dias_a_frente, 62));
  const { data, error } = await sb.rpc('en_horarios_livres', { p_servico: E.servico.id, p_de: de, p_ate: ate });
  if (error) throw error;
  const m = new Map();
  for (let d = de; d <= ate; d = addDias(d, 1)) m.set(d, []);
  data.forEach(r => m.get(r.data)?.push(hhmm(r.inicio)));
  E.slots = m;
  E.slotsServico = E.servico.id;
}

async function passoData() {
  base({ resumo: `<b>${esc(E.servico.nome)}</b>Escolha um dia`, ativo: false });
  if (!(E.slots && E.slotsServico === E.servico.id)) {
    corpo().innerHTML = `<h3>Quando fica bom?</h3><p class="sub">Buscando horários livres…</p>
      <div style="display:flex;gap:8px;overflow:hidden">${'<div class="skeleton" style="width:64px;height:82px;flex:none"></div>'.repeat(6)}</div>`;
    try { await carregarSlots(); }
    catch (e) {
      corpo().innerHTML = `<div class="vazio"><b>Não foi possível carregar os horários</b>${esc(erroMsg(e))}<br><br><button class="btn btn-secundario btn-sm" id="tentar">Tentar de novo</button></div>`;
      $('#tentar').onclick = passoData;
      return;
    }
    if (E.passo !== 2) return;
  }
  const dias = [...E.slots.entries()];
  const comVaga = dias.filter(([, h]) => h.length);
  if (!comVaga.length) {
    corpo().innerHTML = `<h3>Agenda cheia 😕</h3><div class="vazio"><b>Sem horários livres para este serviço nos próximos dias.</b>
      ${E.cfg.whatsapp ? `Chame no WhatsApp que a gente tenta um encaixe.<br><br><a class="btn btn-whats btn-sm" href="${linkWhats(E.cfg.whatsapp, `Olá! Queria um horário para ${E.servico.nome}.`)}" target="_blank" rel="noopener">Chamar no WhatsApp</a>` : 'Tente novamente mais tarde.'}</div>`;
    return;
  }
  if (!E.data || !E.slots.get(E.data)?.length) { E.data = comVaga[0][0]; E.hora = null; }

  corpo().innerHTML = `
    <h3>Quando fica bom?</h3>
    <p class="sub">Dias apagados estão sem vaga.</p>
    <div class="mes-titulo"><b id="mes"></b></div>
    <div class="datas" id="datas">
      ${dias.map(([d, h]) => {
        const dt = parseISO(d);
        const hoje = d === hojeISO();
        return `<button class="data ${h.length ? '' : 'off'} ${d === E.data ? 'sel' : ''}" data-d="${d}" ${h.length ? '' : 'disabled'}>
          <small>${hoje ? 'Hoje' : DIAS_CURTO[dt.getDay()]}</small><b>${dt.getDate()}</b><i>${h.length ? h.length + (h.length > 1 ? ' vagas' : ' vaga') : 'lotado'}</i>
        </button>`;
      }).join('')}
    </div>
    <div id="horas"></div>`;

  const faixa = $('#datas');
  faixa.querySelector('.sel')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  const atualizaMes = () => {
    // mês do primeiro dia visível na faixa
    const r = faixa.getBoundingClientRect();
    const vis = [...faixa.children].find(c => c.getBoundingClientRect().right > r.left + 30) || faixa.children[0];
    const dt = parseISO(vis.dataset.d);
    $('#mes').textContent = `${MESES[dt.getMonth()]} ${dt.getFullYear()}`;
  };
  atualizaMes();
  faixa.addEventListener('scroll', () => requestAnimationFrame(atualizaMes), { passive: true });

  faixa.addEventListener('click', e => {
    const b = e.target.closest('.data:not(.off)');
    if (!b) return;
    E.data = b.dataset.d; E.hora = null;
    $$('.data', faixa).forEach(x => x.classList.toggle('sel', x === b));
    b.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
    renderHoras();
  });
  renderHoras();
}

function renderHoras() {
  const horas = E.slots.get(E.data) || [];
  const grupos = [['Manhã', h => h < '12:00'], ['Tarde', h => h >= '12:00' && h < '18:00'], ['Noite', h => h >= '18:00']];
  $('#horas').innerHTML = `<p style="font-weight:800;margin:0 0 12px">${dataLonga(E.data)}</p>` + grupos.map(([nome, f]) => {
    const hs = horas.filter(f);
    if (!hs.length) return '';
    return `<div class="periodo"><h4>${nome}</h4><div class="horarios">
      ${hs.map(h => `<button class="horario ${h === E.hora ? 'sel' : ''}" data-h="${h}">${h}</button>`).join('')}
    </div></div>`;
  }).join('');
  $('#horas').onclick = e => {
    const b = e.target.closest('.horario');
    if (!b) return;
    E.hora = b.dataset.h;
    $$('.horario').forEach(x => x.classList.toggle('sel', x === b));
    atualizaBaseData();
    navigator.vibrate?.(8);
  };
  atualizaBaseData();
}
function atualizaBaseData() {
  base({
    resumo: `<b>${esc(E.servico.nome)}</b>${E.hora ? `${dataLonga(E.data).split(',')[0].slice(0, 3)}, ${parseISO(E.data).getDate()}/${parseISO(E.data).getMonth() + 1} às ${E.hora}` : 'Escolha um horário'}`,
    ativo: !!E.hora,
    acao: () => ir(3),
  });
}

// 3 — Dados
function passoDados() {
  if (!E.hora) { history.back(); return; }
  corpo().innerHTML = `
    <h3>Quase lá!</h3>
    <p class="sub">Confira e informe seus dados.</p>
    <div class="revisao">
      <div><span>Serviço</span><b>${esc(E.servico.nome)}</b></div>
      <div><span>Quando</span><b>${dataLonga(E.data)}<br>às ${E.hora}</b></div>
      <div><span>Duração</span><b>${duracaoTxt(E.servico.duracao_min)}</b></div>
      <div><span>Valor</span><b>${brl(E.servico.preco)}</b></div>
    </div>
    <form id="form-dados" novalidate>
      <label class="campo" id="c-nome"><span>Nome completo</span>
        <input id="nome" name="name" autocomplete="name" autocapitalize="words" enterkeyhint="next" placeholder="Ex.: Maria da Silva" value="${esc(E.nome)}" required></label>
      <label class="campo" id="c-tel"><span>Telefone / WhatsApp</span>
        <input id="tel" name="tel" type="tel" inputmode="tel" autocomplete="tel-national" enterkeyhint="next" placeholder="(85) 99999-9999" value="${esc(mascaraTelefone(E.tel))}" required>
        <small>Usado só para confirmar seu horário.</small></label>
      <label class="campo" id="c-email"><span>E-mail</span>
        <input id="email" name="email" type="email" inputmode="email" autocomplete="email" autocapitalize="none" spellcheck="false" enterkeyhint="next" placeholder="voce@email.com" value="${esc(E.email)}" required>
        <small>Você recebe a confirmação e um lembrete na véspera.</small></label>
      <label class="campo"><span>Observação <span class="muted" style="font-weight:400">(opcional)</span></span>
        <textarea id="obs" enterkeyhint="done" maxlength="300" placeholder="Ex.: quero francesinha, tenho alergia a…">${esc(E.obs)}</textarea></label>
    </form>`;

  const nome = $('#nome'), tel = $('#tel'), obs = $('#obs'), email = $('#email');
  const emailOk = () => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.value.trim());
  const valido = () => {
    const n = nome.value.trim().replace(/\s+/g, ' ');
    return n.length >= 3 && n.includes(' ') && soDigitos(tel.value).length >= 10 && emailOk();
  };
  email.addEventListener('input', () => { E.email = email.value.trim(); $('#c-email').classList.remove('erro'); atualiza(); });
  email.addEventListener('blur', () => { if (email.value.trim() && !emailOk()) $('#c-email').classList.add('erro'); });
  email.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); obs.focus(); } });
  const atualiza = () => base({
    resumo: `<b>${E.hora} · ${parseISO(E.data).getDate()}/${parseISO(E.data).getMonth() + 1}</b>${brl(E.servico.preco)}`,
    botao: E.enviando ? 'Agendando…' : 'Confirmar',
    ativo: valido() && !E.enviando,
    acao: confirmar,
  });
  nome.addEventListener('input', () => { E.nome = nome.value; $('#c-nome').classList.remove('erro'); atualiza(); });
  tel.addEventListener('input', () => {
    const fim = tel.selectionStart === tel.value.length;
    tel.value = mascaraTelefone(tel.value);
    if (fim) tel.setSelectionRange(tel.value.length, tel.value.length);
    E.tel = soDigitos(tel.value); $('#c-tel').classList.remove('erro'); atualiza();
  });
  obs.addEventListener('input', () => { E.obs = obs.value; });
  nome.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); tel.focus(); } });
  tel.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); email.focus(); } });
  nome.addEventListener('blur', () => { const n = nome.value.trim(); if (n && !n.includes(' ')) $('#c-nome').classList.add('erro'); });
  $('#form-dados').addEventListener('submit', e => { e.preventDefault(); if (valido()) confirmar(); });
  atualiza();
  // garante que o campo focado fique visível acima do teclado
  corpo().addEventListener('focusin', e => setTimeout(() => e.target.scrollIntoView({ block: 'center', behavior: 'smooth' }), 300));
}

async function confirmar() {
  if (E.enviando) return;
  E.enviando = true; passoDadosBase();
  const nome = E.nome.trim().replace(/\s+/g, ' ');
  const { data, error } = await sb.rpc('en_agendar', {
    p_nome: nome, p_telefone: E.tel, p_servico: E.servico.id, p_data: E.data, p_inicio: E.hora, p_obs: E.obs.trim(),
    p_email: E.email.trim() || null,
  });
  E.enviando = false;
  if (error) {
    toast(erroMsg(error), 'erro');
    if (/ocupado/i.test(error.message)) { E.slots = null; E.hora = null; history.back(); }
    else passoDadosBase();
    return;
  }
  try { localStorage.setItem(CHAVE_DADOS, JSON.stringify({ nome, tel: E.tel, email: E.email.trim() })); } catch {}
  if (data.codigo) guardarCodigo(data.id, data.codigo);
  E.resultado = data;
  E.slots = null;
  E.obs = '';
  history.replaceState({ en: 'ok' }, '');
  E.passo = 'ok';
  render();
}
function passoDadosBase() {
  const b = $('#fluxo-continuar');
  b.textContent = E.enviando ? 'Agendando…' : 'Confirmar';
  b.disabled = E.enviando;
}

// Sucesso
function passoOk() {
  const r = E.resultado;
  const nomeSalao = E.cfg.nome || 'Emilly Nails';
  const msg = `Olá! Acabei de agendar pelo site:\n• ${r.servico}\n• ${dataLonga(r.data)} às ${hhmm(r.inicio)}\nNome: ${E.nome.trim()}`;
  corpo().innerHTML = `
    <div class="sucesso">
      <div class="selo"><svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#2f8a5f" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></div>
      <h3>Tudo certo, ${esc(E.nome.trim().split(' ')[0])}!</h3>
      <p class="sub">Seu horário está reservado. Te esperamos 💅</p>
      ${r.email ? `<p class="small muted" style="margin:-8px 0 0">📧 Enviamos a confirmação para <b>${esc(r.email)}</b>. Se não aparecer, olhe o spam.</p>` : ''}
      <div class="revisao">
        <div><span>Serviço</span><b>${esc(r.servico)}</b></div>
        <div><span>Quando</span><b>${dataLonga(r.data)}<br>às ${hhmm(r.inicio)}</b></div>
        <div><span>Valor</span><b>${brl(r.preco)}</b></div>
        ${E.cfg.endereco ? `<div><span>Onde</span><b><a href="https://maps.google.com/?q=${encodeURIComponent(E.cfg.endereco)}" target="_blank" rel="noopener">${esc(E.cfg.endereco)}</a></b></div>` : ''}
      </div>
      <div style="display:grid;gap:10px">
        ${E.cfg.whatsapp ? `<a class="btn btn-whats btn-bloco" href="${linkWhats(E.cfg.whatsapp, msg)}" target="_blank" rel="noopener">Avisar no WhatsApp</a>` : ''}
        <button class="btn btn-secundario btn-bloco" id="btn-cal">Salvar no meu calendário</button>
        <button class="link" id="btn-fim">Voltar ao início</button>
      </div>
      <p class="small muted" style="margin-top:16px">Imprevisto? Você pode cancelar em <b>Ver meus agendamentos</b>, neste mesmo celular.</p>
    </div>`;
  base({ oculto: true });
  $('#btn-fim').onclick = () => history.back();
  $('#btn-cal').onclick = () => baixarICS(r, nomeSalao);
}

function baixarICS(r, nomeSalao) {
  const [y, m, d] = r.data.split('-');
  const [hh, mm] = hhmm(r.inicio).split(':');
  const ini = new Date(Date.UTC(+y, +m - 1, +d, +hh + 3, +mm)); // Fortaleza = UTC-3
  const fim = new Date(ini.getTime() + r.duracao * 60000);
  const f = dt => dt.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Emilly Nails//PT', 'BEGIN:VEVENT',
    `UID:${r.id}@emillynails`, `DTSTAMP:${f(new Date())}`, `DTSTART:${f(ini)}`, `DTEND:${f(fim)}`,
    `SUMMARY:${r.servico} - ${nomeSalao}`, E.cfg.endereco ? `LOCATION:${E.cfg.endereco.replace(/[,;]/g, '\\$&')}` : '',
    'BEGIN:VALARM', 'TRIGGER:-PT2H', 'ACTION:DISPLAY', `DESCRIPTION:${r.servico}`, 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ].filter(Boolean).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
  a.download = 'agendamento-emilly-nails.ics';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// Meus agendamentos
function passoMeus() {
  corpo().innerHTML = `
    <h3>Seus horários</h3>
    <p class="sub">Digite o telefone usado no agendamento.</p>
    <form id="form-meus">
      <label class="campo"><span>Telefone / WhatsApp</span>
        <input id="tel-meus" type="tel" inputmode="tel" autocomplete="tel-national" enterkeyhint="search" placeholder="(85) 99999-9999" value="${esc(mascaraTelefone(E.tel))}"></label>
    </form>
    <div id="lista-meus"></div>`;
  const tel = $('#tel-meus');
  const atualiza = () => base({ botao: 'Buscar', ativo: soDigitos(tel.value).length >= 10, acao: buscar });
  tel.addEventListener('input', () => { tel.value = mascaraTelefone(tel.value); atualiza(); });
  $('#form-meus').addEventListener('submit', e => { e.preventDefault(); if (soDigitos(tel.value).length >= 10) buscar(); });
  atualiza();
  if (soDigitos(tel.value).length >= 10) buscar();

  async function buscar() {
    tel.blur();
    $('#lista-meus').innerHTML = '<div class="spinner"></div>';
    const { data, error } = await sb.rpc('en_meus_agendamentos', { p_telefone: soDigitos(tel.value) });
    if (error) { $('#lista-meus').innerHTML = `<div class="vazio">${esc(erroMsg(error))}</div>`; return; }
    if (!data.length) {
      $('#lista-meus').innerHTML = `<div class="vazio"><b>Nenhum agendamento futuro</b>Não encontramos horários para esse telefone.<br><br><button class="btn btn-primario btn-sm" id="ir-agendar">Agendar agora</button></div>`;
      $('#ir-agendar').onclick = () => { E.data = null; E.hora = null; history.replaceState({ en: 1 }, ''); E.passo = 1; render(); };
      return;
    }
    const codigos = lerCodigos();
    const algumSemCodigo = data.some(a => !codigos[a.id]);
    $('#lista-meus').innerHTML = data.map(a => {
      const dt = parseISO(a.data);
      return `<div class="meu" data-id="${a.id}"><div class="dia"><small>${DIAS_CURTO[dt.getDay()]}</small><b>${dt.getDate()}</b><small>${MESES[dt.getMonth()].slice(0, 3)}</small></div>
        <div style="flex:1;min-width:0"><b>${esc(a.servico)}</b><div class="muted">às ${hhmm(a.inicio)}</div>
          ${a.proposta_data ? `<div class="proposta-box">⏩ <b>Abriu um horário mais cedo:</b> ${DIAS_CURTO[parseISO(a.proposta_data).getDay()]}, ${parseISO(a.proposta_data).getDate()}/${parseISO(a.proposta_data).getMonth() + 1} às ${hhmm(a.proposta_inicio)}.
            ${codigos[a.id] ? `<div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap"><button class="btn btn-primario btn-sm" data-prop-sim>Quero adiantar</button><button class="btn btn-secundario btn-sm" data-prop-nao>Manter</button></div>`
              : `<div class="small" style="margin-top:4px">Responda pelo link que enviamos no seu e-mail ou WhatsApp.</div>`}</div>` : ''}
          ${codigos[a.id] ? `<div class="meu-acoes"><button class="link" data-cancelar style="color:var(--verm);min-height:36px">Cancelar</button></div>` : ''}
        </div></div>`;
    }).join('') + (E.cfg.whatsapp ? `<p class="small muted center">${algumSemCodigo ? 'Agendamentos feitos em outro celular só podem ser cancelados pelo WhatsApp. ' : ''}Para remarcar, <a href="${linkWhats(E.cfg.whatsapp, 'Olá! Preciso remarcar meu horário.')}" target="_blank" rel="noopener">chame no WhatsApp</a>.</p>` : '');

    $('#lista-meus').onclick = async e => {
      const card = e.target.closest('.meu');
      if (!card) return;
      const acoes = card.querySelector('.meu-acoes');
      const pb = e.target.closest('[data-prop-sim],[data-prop-nao]');
      if (pb) {
        const aceitar = pb.hasAttribute('data-prop-sim');
        pb.disabled = true; pb.textContent = aceitar ? 'Adiantando…' : 'Salvando…';
        const id = card.dataset.id;
        const { data: r, error } = await sb.rpc('en_responder_proposta', { p_aceitar: aceitar, p_agendamento: id, p_codigo: lerCodigos()[id] });
        if (error) { toast(erroMsg(error), 'erro'); buscar(); return; }
        toast(aceitar ? `Pronto! Novo horário: ${parseISO(r.data).getDate()}/${parseISO(r.data).getMonth() + 1} às ${hhmm(r.inicio)}` : 'Tudo bem, seu horário continua o mesmo');
        E.slots = null;
        buscar();
        return;
      }
      if (e.target.closest('[data-cancelar]')) {
        acoes.innerHTML = `<span class="small" style="font-weight:700">Cancelar este horário?</span>
          <div style="display:flex;gap:8px;margin-top:6px"><button class="btn btn-perigo btn-sm" data-sim>Sim, cancelar</button><button class="btn btn-secundario btn-sm" data-nao>Não</button></div>`;
      } else if (e.target.closest('[data-nao]')) {
        acoes.innerHTML = `<button class="link" data-cancelar style="color:var(--verm);min-height:36px">Cancelar</button>`;
      } else if (e.target.closest('[data-sim]')) {
        const b = e.target.closest('[data-sim]'); b.disabled = true; b.textContent = 'Cancelando…';
        const id = card.dataset.id;
        const { error } = await sb.rpc('en_cancelar', { p_id: id, p_codigo: lerCodigos()[id] });
        if (error) { toast(erroMsg(error), 'erro'); b.disabled = false; b.textContent = 'Sim, cancelar'; return; }
        toast('Agendamento cancelado');
        E.slots = null; // horários mudaram
        buscar();
      }
    };
  }
}

// ---------- Proposta de adiantamento (link do e-mail/WhatsApp) ----------
async function passoProposta() {
  base({ oculto: true });
  corpo().innerHTML = '<div class="spinner"></div>';
  const { data: p, error } = await sb.rpc('en_ver_proposta', { p_token: E.propostaToken });
  if (E.passo !== 'proposta') return;
  if (error || !p) {
    corpo().innerHTML = `<div class="vazio"><b>Link inválido</b>Não encontramos essa proposta. Confira o link ou fale com a gente.</div>`;
    return;
  }
  const quando = (d, h) => `${dataLonga(d)} às ${hhmm(h)}`;
  const fimMsg = (titulo, texto, ok = false) => {
    corpo().innerHTML = `<div class="sucesso">
      <div class="selo" style="${ok ? '' : 'background:var(--nude)'}">${ok ? '<svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#2f8a5f" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>' : '<span style="font-size:36px">🗓️</span>'}</div>
      <h3>${titulo}</h3><p class="sub">${texto}</p>
      <button class="btn btn-secundario btn-bloco" id="prop-inicio">Ir para o início</button></div>`;
    $('#prop-inicio').onclick = () => history.back();
  };
  if (p.estado === 'aceita') return fimMsg('Horário já adiantado ✨', `Seu horário agora é <b>${quando(p.data, p.inicio)}</b>.`, true);
  if (p.estado === 'recusada') return fimMsg('Horário mantido', `Você escolheu manter <b>${quando(p.data_atual, p.inicio_atual)}</b>.`);
  if (p.estado === 'expirada' || p.estado === 'retirada') return fimMsg('Essa proposta não está mais disponível', `Seu horário continua <b>${quando(p.data_atual, p.inicio_atual)}</b>. Te esperamos!`);

  const preferiuManter = E.propostaPref === 'nao';
  corpo().innerHTML = `
    <h3>${esc(p.nome)}, abriu um horário mais cedo! ⏩</h3>
    <p class="sub">Quer adiantar seu atendimento de <b>${esc(p.servico)}</b>?</p>
    <div class="revisao">
      <div><span>Horário atual</span><b style="color:var(--ink-3)"><s>${quando(p.data_atual, p.inicio_atual)}</s></b></div>
      <div><span>Novo horário</span><b style="color:var(--rosa-escuro)">${quando(p.data, p.inicio)}</b></div>
    </div>
    <div style="display:grid;gap:10px">
      <button class="btn ${preferiuManter ? 'btn-secundario' : 'btn-primario'} btn-bloco" id="prop-sim">Sim, quero adiantar</button>
      <button class="btn ${preferiuManter ? 'btn-primario' : 'btn-secundario'} btn-bloco" id="prop-nao">Prefiro manter meu horário</button>
    </div>
    <p class="small muted center" style="margin-top:14px">O novo horário fica reservado para você até ${parseISO(p.expira.slice(0, 10)).getDate()}/${parseISO(p.expira.slice(0, 10)).getMonth() + 1} às ${p.expira.slice(11, 16)}.</p>`;
  const responder = async aceitar => {
    const bS = $('#prop-sim'), bN = $('#prop-nao');
    bS.disabled = bN.disabled = true;
    (aceitar ? bS : bN).textContent = aceitar ? 'Adiantando…' : 'Salvando…';
    const { data: r, error: e2 } = await sb.rpc('en_responder_proposta', { p_aceitar: aceitar, p_token: E.propostaToken });
    if (e2) { toast(erroMsg(e2), 'erro'); passoProposta(); return; }
    E.slots = null;
    if (aceitar) fimMsg('Pronto, horário adiantado! ✨', `Seu novo horário é <b>${quando(r.data, r.inicio)}</b>. Você também recebe a confirmação por e-mail.`, true);
    else fimMsg('Tudo certo!', `Seu horário continua <b>${quando(r.data, r.inicio)}</b>. Te esperamos 💅`);
  };
  $('#prop-sim').onclick = () => responder(true);
  $('#prop-nao').onclick = () => responder(false);
}

carregarInicio().then(() => {
  const q = new URLSearchParams(location.search);
  if (q.get('proposta')) {
    E.propostaToken = q.get('proposta');
    E.propostaPref = q.get('r');
    history.replaceState(null, '', location.pathname); // tira o código da barra de endereço
    abrirFluxo('proposta');
  }
});
