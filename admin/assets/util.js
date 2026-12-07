import { TZ } from './config.js';

export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];

export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export const brl = v => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export const hhmm = t => (t || '').slice(0, 5);

export function duracaoTxt(min) {
  min = Number(min);
  const h = Math.floor(min / 60), m = min % 60;
  if (!h) return `${m} min`;
  return m ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`;
}

// Datas sempre como 'YYYY-MM-DD' no fuso do salão
export function hojeISO() {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return p; // en-CA => YYYY-MM-DD
}
// 'YYYY-MM-DDTHH:MM' agora, no fuso do salão (para comparar com data + horário)
export function agoraLocal() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
    .format(new Date()).replace(' ', 'T');
}
// Proposta de adiantamento vale até 1h antes do horário proposto
export function expiraProposta(p) {
  const [h, m] = p.inicio.split(':').map(Number);
  return `${p.data}T${String(Math.max(0, h - 1)).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
export const propostaValida = p => p && p.status === 'pendente' && expiraProposta(p) > agoraLocal();

// Momento em que algo foi registrado (timestamp do banco) no fuso do salão: "hoje às 14:05", "ontem às 09:12", "03/12 às 18:40"
export function momentoLocal(ts) {
  if (!ts) return '';
  const f = new Intl.DateTimeFormat('sv-SE', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
    .format(new Date(ts)).replace(' ', 'T');
  const dia = f.slice(0, 10), hora = f.slice(11, 16), hoje = hojeISO();
  const quando = dia === hoje ? 'hoje' : dia === addDias(hoje, -1) ? 'ontem' : `${dia.slice(8, 10)}/${dia.slice(5, 7)}${dia.slice(0, 4) !== hoje.slice(0, 4) ? '/' + dia.slice(2, 4) : ''}`;
  return `${quando} às ${hora}`;
}

export function parseISO(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}
export function toISO(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function addDias(iso, n) {
  const d = parseISO(iso); d.setDate(d.getDate() + n); return toISO(d);
}
export const DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
export const DIAS_CURTO = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
export const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

export function dataLonga(iso) {
  const d = parseISO(iso);
  return `${DIAS[d.getDay()]}, ${d.getDate()} de ${MESES[d.getMonth()]}`;
}
export function dataCurta(iso) {
  const d = parseISO(iso);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function soDigitos(s) { return String(s || '').replace(/\D/g, ''); }

export function mascaraTelefone(v) {
  const d = soDigitos(v).slice(0, 11);
  if (d.length <= 2) return d ? `(${d}` : '';
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export function linkWhats(tel, msg = '') {
  let d = soDigitos(tel);
  if (!d) return '';
  if (d.length <= 11) d = '55' + d;
  return `https://wa.me/${d}${msg ? '?text=' + encodeURIComponent(msg) : ''}`;
}

export function toast(msg, tipo = 'ok') {
  let box = document.getElementById('toasts');
  if (!box) { box = document.createElement('div'); box.id = 'toasts'; document.body.appendChild(box); }
  const t = document.createElement('div');
  t.className = `toast ${tipo}`;
  t.textContent = msg;
  box.appendChild(t);
  setTimeout(() => t.classList.add('sai'), 3200);
  setTimeout(() => t.remove(), 3700);
}

// ---------- Logo do salão (personalizável no painel) ----------
const CHAVE_LOGO = 'emillynails:logo';
export function logoGuardada() { try { return localStorage.getItem(CHAVE_LOGO) || ''; } catch { return ''; } }
export function aplicarLogo(url) {
  try { url ? localStorage.setItem(CHAVE_LOGO, url) : localStorage.removeItem(CHAVE_LOGO); } catch {}
  document.querySelectorAll('.logo-mark').forEach(el => {
    if (el.dataset.padrao === undefined) el.dataset.padrao = el.innerHTML;
    if (url) {
      el.classList.add('custom');
      el.innerHTML = `<img src="${esc(url)}" alt="Logo" onerror="this.closest('.logo-mark').classList.remove('custom');this.closest('.logo-mark').innerHTML=this.closest('.logo-mark').dataset.padrao">`;
    } else {
      el.classList.remove('custom');
      el.innerHTML = el.dataset.padrao;
    }
  });
  const icone = document.querySelector('link[rel="icon"]');
  if (icone) { icone.href = url || 'assets/icone.svg'; url ? icone.removeAttribute('type') : icone.setAttribute('type', 'image/svg+xml'); }
  const apple = document.querySelector('link[rel="apple-touch-icon"]');
  if (apple) apple.href = url || 'assets/icone-180.png';
}

// Visualizar foto em tela cheia (toque para fechar)
export function verFoto(url, legenda = '') {
  const el = document.createElement('div');
  el.className = 'lightbox';
  el.innerHTML = `<img src="${esc(url)}" alt="${esc(legenda)}">${legenda ? `<p>${esc(legenda)}</p>` : ''}<button aria-label="Fechar">✕</button>`;
  const fechar = () => { el.remove(); document.removeEventListener('keydown', esc_); };
  const esc_ = e => { if (e.key === 'Escape') fechar(); };
  el.onclick = fechar;
  document.addEventListener('keydown', esc_);
  document.body.appendChild(el);
}

export function erroMsg(e) {
  const m = e?.message || String(e);
  if (/Failed to fetch|NetworkError/i.test(m)) return 'Sem conexão. Verifique sua internet e tente de novo.';
  if (/Invalid login credentials/i.test(m)) return 'Usuário ou senha incorretos.';
  return m;
}
