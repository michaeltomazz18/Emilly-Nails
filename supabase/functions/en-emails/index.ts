// Emilly Nails — e-mails para as clientes (enviados pelo Gmail da Emilly).
// Segredos necessários (Supabase → Edge Functions → Secrets):
//   GMAIL_USER          e-mail do Gmail que envia (ex.: emillynails@gmail.com)
//   GMAIL_APP_PASSWORD  senha de app de 16 letras gerada no Google
// Opcional: SITE_CLIENTES (link do site das clientes)
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import nodemailer from "npm:nodemailer@6.9.16";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const GMAIL_USER = Deno.env.get("GMAIL_USER") || "";
const GMAIL_PASS = (Deno.env.get("GMAIL_APP_PASSWORD") || "").replace(/\s+/g, "");
const SITE = Deno.env.get("SITE_CLIENTES") || "https://emilly-nails.vercel.app/";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const falhar = (r: any) => { if (r.error) throw r.error; return r; };
const configurado = () => !!(GMAIL_USER && GMAIL_PASS);

// Porta 465 (SSL): as Edge Functions bloqueiam 25 e 587.
const transporte = () => nodemailer.createTransport({
  host: "smtp.gmail.com", port: 465, secure: true,
  auth: { user: GMAIL_USER, pass: GMAIL_PASS },
});

// ---------- formatação ----------
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const hhmm = (t: string) => (t || "").slice(0, 5);
const dataLonga = (iso: string) => {
  const s = new Date(`${iso}T12:00:00Z`).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const brl = (v: number) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const duracao = (min: number) => { const h = Math.floor(min / 60), m = min % 60; return !h ? `${m} min` : m ? `${h}h${String(m).padStart(2, "0")}` : `${h}h`; };
const minutos = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
const whats = (tel: string, msg = "") => { let d = String(tel || "").replace(/\D/g, ""); if (!d) return ""; if (d.length <= 11) d = "55" + d; return `https://wa.me/${d}${msg ? "?text=" + encodeURIComponent(msg) : ""}`; };

function ics(a: any, cfg: any, cancelar = false) {
  const [y, m, d] = a.data.split("-").map(Number);
  const [hh, mm] = hhmm(a.inicio).split(":").map(Number);
  const ini = new Date(Date.UTC(y, m - 1, d, hh + 3, mm)); // Fortaleza = UTC-3
  const fim = new Date(ini.getTime() + (minutos(hhmm(a.fim)) - minutos(hhmm(a.inicio))) * 60000);
  const f = (dt: Date) => dt.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Emilly Nails//PT", `METHOD:${cancelar ? "CANCEL" : "PUBLISH"}`, "BEGIN:VEVENT",
    `UID:${a.id}@emillynails`, `DTSTAMP:${f(new Date())}`, `DTSTART:${f(ini)}`, `DTEND:${f(fim)}`,
    `SUMMARY:${a.servico_nome} - ${cfg.nome || "Emilly Nails"}`,
    cfg.endereco ? `LOCATION:${String(cfg.endereco).replace(/[,;]/g, "\\$&")}` : "",
    cancelar ? "STATUS:CANCELLED" : "STATUS:CONFIRMED",
    "BEGIN:VALARM", "TRIGGER:-PT2H", "ACTION:DISPLAY", `DESCRIPTION:${a.servico_nome}`, "END:VALARM",
    "END:VEVENT", "END:VCALENDAR",
  ].filter(Boolean).join("\r\n");
}

function layout(cfg: any, titulo: string, conteudo: string) {
  const nome = esc(cfg.nome || "Emilly Nails");
  const topo = cfg.logo_url
    ? `<img src="${esc(cfg.logo_url)}" alt="${nome}" style="max-width:200px;max-height:90px;display:block;margin:0 auto">`
    : `<div style="font-family:Georgia,serif;font-size:30px;color:#2b1e21">${nome.replace(/ (\S+)$/, ' <i style="color:#8e3b52">$1</i>')}</div>`;
  const contatos = [
    cfg.whatsapp ? `<a href="${whats(cfg.whatsapp, "Olá! Vim pelo e-mail de agendamento.")}" style="color:#8e3b52;font-weight:700;text-decoration:none">WhatsApp</a>` : "",
    cfg.instagram ? `<a href="https://instagram.com/${esc(String(cfg.instagram).replace(/^@/, ""))}" style="color:#8e3b52;font-weight:700;text-decoration:none">Instagram</a>` : "",
    `<a href="${esc(SITE)}" style="color:#8e3b52;font-weight:700;text-decoration:none">Site</a>`,
  ].filter(Boolean).join(" &nbsp;·&nbsp; ");
  return `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#fbf6f3;font-family:Arial,Helvetica,sans-serif;color:#2b1e21">
  <div style="max-width:520px;margin:0 auto;padding:28px 18px">
    <div style="text-align:center;margin-bottom:20px">${topo}</div>
    <div style="background:#ffffff;border-radius:18px;padding:26px 22px;box-shadow:0 4px 18px rgba(43,30,33,.08)">
      <h1 style="font-size:22px;margin:0 0 14px;line-height:1.25">${titulo}</h1>
      ${conteudo}
    </div>
    <p style="text-align:center;font-size:13px;color:#6f5b60;margin:20px 0 4px">${contatos}</p>
    <p style="text-align:center;font-size:12px;color:#a3939a;margin:0">Você recebeu este e-mail porque agendou na ${nome}.</p>
  </div></body></html>`;
}

function tabela(linhas: [string, string][]) {
  return `<table role="presentation" style="width:100%;border-collapse:collapse;margin:6px 0 18px;font-size:15px">${linhas.map(([k, v]) =>
    `<tr><td style="padding:10px 0;border-bottom:1px solid #eee2dd;color:#6f5b60">${k}</td><td style="padding:10px 0;border-bottom:1px solid #eee2dd;text-align:right;font-weight:700">${v}</td></tr>`).join("")}</table>`;
}
const botao = (href: string, texto: string, cor = "#8e3b52") =>
  `<a href="${esc(href)}" style="display:block;text-align:center;background:${cor};color:#fff;text-decoration:none;font-weight:700;padding:14px 18px;border-radius:999px;margin:8px 0">${texto}</a>`;

function detalhes(a: any, cfg: any) {
  const l: [string, string][] = [
    ["Serviço", esc(a.servico_nome)],
    ["Data", esc(dataLonga(a.data))],
    ["Horário", `${hhmm(a.inicio)} às ${hhmm(a.fim)}`],
    ["Duração", duracao(minutos(hhmm(a.fim)) - minutos(hhmm(a.inicio)))],
    ["Valor", brl(a.preco)],
  ];
  if (cfg.endereco) l.push(["Endereço", `<a href="https://maps.google.com/?q=${encodeURIComponent(cfg.endereco)}" style="color:#8e3b52">${esc(cfg.endereco)}</a>`]);
  return tabela(l);
}

// ---------- montagem de cada e-mail ----------
function montar(tipo: string, a: any, cfg: any, extra: any = {}) {
  const primeiro = esc(String(a.cliente.nome).split(" ")[0]);
  const salao = cfg.nome || "Emilly Nails";
  const quando = `${dataLonga(a.data)} às ${hhmm(a.inicio)}`;
  const zap = cfg.whatsapp ? botao(whats(cfg.whatsapp, `Olá! Sobre meu horário de ${quando}.`), "Falar no WhatsApp", "#1f9d55") : "";
  const cancelarInfo = `<p style="font-size:13px;color:#6f5b60;margin:14px 0 0">Imprevisto? Cancele em <a href="${esc(SITE)}" style="color:#8e3b52">Ver meus agendamentos</a> no celular em que agendou${cfg.whatsapp ? ", ou fale com a gente pelo WhatsApp" : ""}.</p>`;
  if (tipo === "confirmacao") return {
    assunto: `Agendamento confirmado ✨ ${quando}`,
    html: layout(cfg, `Tudo certo, ${primeiro}! Seu horário está confirmado ✨`,
      `<p style="margin:0 0 6px;color:#6f5b60">Te esperamos na ${esc(salao)}:</p>${detalhes(a, cfg)}${zap}${cancelarInfo}`),
    calendario: true,
  };
  if (tipo === "lembrete") return {
    assunto: `Lembrete: seu horário é amanhã às ${hhmm(a.inicio)} 💅`,
    html: layout(cfg, `${primeiro}, seu horário é amanhã! 💅`,
      `<p style="margin:0 0 6px;color:#6f5b60">Passando para lembrar do seu atendimento:</p>${detalhes(a, cfg)}${zap}${cancelarInfo}`),
    calendario: false,
  };
  if (tipo === "remarcacao") return {
    assunto: `Seu horário mudou: ${quando}`,
    html: layout(cfg, `${primeiro}, seu horário foi alterado`,
      `<p style="margin:0 0 6px;color:#6f5b60">Antes: <s>${esc(dataLonga(extra.data_antiga))} às ${hhmm(extra.inicio_antigo)}</s></p>
       <p style="margin:0 0 6px;color:#2b1e21;font-weight:700">Novo horário:</p>${detalhes(a, cfg)}
       <p style="font-size:14px;color:#6f5b60">Se o novo horário não for bom para você, fale com a gente.</p>${zap}`),
    calendario: true,
  };
  if (tipo === "proposta") {
    const p = extra.proposta;
    const novo = `${dataLonga(p.data)} às ${hhmm(p.inicio)}`;
    const link = `${SITE}${SITE.includes("?") ? "&" : "?"}proposta=${p.token}`;
    const [ey, em, ed] = String(p.expira).slice(0, 10).split("-");
    const expira = `${ed}/${em} às ${String(p.expira).slice(11, 16)}`;
    return {
      assunto: `Quer adiantar seu horário para ${novo}? ⏩`,
      html: layout(cfg, `${primeiro}, abriu um horário mais cedo! ⏩`,
        `<p style="margin:0 0 6px;color:#6f5b60">Quer adiantar seu atendimento de <b>${esc(a.servico_nome)}</b>?</p>
         ${tabela([["Seu horário atual", `<s style="color:#a3939a">${esc(dataLonga(a.data))} às ${hhmm(a.inicio)}</s>`], ["Novo horário", `<span style="color:#8e3b52">${esc(novo)}</span>`]])}
         ${botao(link + "&r=sim", "Sim, quero adiantar")}
         ${botao(link + "&r=nao", "Prefiro manter meu horário", "#6f5b60")}
         <p style="font-size:13px;color:#6f5b60;margin:14px 0 0">O novo horário fica reservado para você até <b>${expira}</b>. Se não responder, seu horário atual continua mantido normalmente.</p>`),
      calendario: false,
    };
  }
  // cancelamento
  return {
    assunto: `Agendamento cancelado: ${quando}`,
    html: layout(cfg, `Seu agendamento foi cancelado`,
      `<p style="margin:0 0 6px;color:#6f5b60">${primeiro}, o horário abaixo foi cancelado:</p>
       ${tabela([["Serviço", esc(a.servico_nome)], ["Data", esc(dataLonga(a.data))], ["Horário", hhmm(a.inicio)]])}
       ${botao(SITE, "Agendar um novo horário")}${zap}`),
    calendario: false,
    cancelarCalendario: true,
  };
}

async function carregar(id: string) {
  const a = falhar(await admin.from("en_agendamentos").select("*, cliente:en_clientes(nome,email)").eq("id", id).maybeSingle()).data;
  const cfg = falhar(await admin.from("en_config").select("*").eq("id", 1).single()).data;
  return { a, cfg };
}

async function enviar(tipo: string, a: any, cfg: any, extra: any = {}) {
  const para = a?.cliente?.email;
  if (!para) return { ignorado: "sem_email" };
  if (!configurado()) return { ignorado: "gmail_nao_configurado" };
  const m = montar(tipo, a, cfg, extra);
  const anexos: any[] = [];
  if (m.calendario || (m as any).cancelarCalendario) anexos.push({ filename: "agendamento.ics", content: ics(a, cfg, !!(m as any).cancelarCalendario), contentType: "text/calendar; charset=utf-8" });
  await transporte().sendMail({
    from: { name: cfg.nome || "Emilly Nails", address: GMAIL_USER },
    to: para, replyTo: GMAIL_USER, subject: m.assunto, html: m.html, attachments: anexos,
  });
  return { enviado: tipo };
}

async function lembretes() {
  const amanha = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Fortaleza", year: "numeric", month: "2-digit", day: "2-digit" })
    .format(new Date(Date.now() + 86400000));
  const lista = falhar(await admin.from("en_agendamentos").select("*, cliente:en_clientes(nome,email)")
    .eq("data", amanha).eq("status", "confirmado").eq("lembrete_enviado", false)).data as any[];
  const cfg = falhar(await admin.from("en_config").select("*").eq("id", 1).single()).data;
  let enviados = 0, falhas = 0;
  for (const a of lista.filter((x) => x.cliente?.email)) {
    try {
      const r = await enviar("lembrete", a, cfg);
      if ((r as any).enviado) { enviados++; await admin.from("en_agendamentos").update({ lembrete_enviado: true }).eq("id", a.id); }
    } catch (e) { falhas++; console.error("lembrete", a.id, (e as Error).message); }
  }
  return { dia: amanha, enviados, falhas };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ erro: "metodo" }, 405);
  try {
    const corpo = await req.json().catch(() => ({}));
    const token = req.headers.get("x-cron-token");
    if (token) {
      const cfgPush = falhar(await admin.from("en_push_config").select("cron_token").eq("id", 1).single()).data;
      if (token !== cfgPush.cron_token) return json({ erro: "nao_autorizado" }, 401);
      if (corpo.acao === "lembretes") return json(await lembretes());
      if (corpo.acao === "proposta") {
        const p = falhar(await admin.from("en_propostas").select("*").eq("id", String(corpo.id)).maybeSingle()).data;
        if (!p || p.status !== "pendente") return json({ ignorado: "proposta_inativa" });
        const { a, cfg } = await carregar(p.agendamento_id);
        if (!a) return json({ ignorado: "nao_encontrado" });
        const [y, m, d] = p.data.split("-").map(Number);
        const [hh, mm] = p.inicio.split(":").map(Number);
        const exp = new Date(Date.UTC(y, m - 1, d, hh - 1, mm)); // 1h antes, no horário local
        const expira = `${exp.toISOString().slice(0, 10)}T${exp.toISOString().slice(11, 16)}`;
        return json(await enviar("proposta", a, cfg, { proposta: { ...p, expira } }));
      }
      if (["confirmacao", "cancelamento", "remarcacao"].includes(corpo.acao)) {
        const { a, cfg } = await carregar(String(corpo.id));
        if (!a) return json({ ignorado: "nao_encontrado" });
        return json(await enviar(corpo.acao, a, cfg, corpo));
      }
      return json({ erro: "acao" }, 400);
    }
    // Painel (administradora): situação e teste
    const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer /, "");
    const { data } = await admin.auth.getUser(jwt);
    const email = data?.user?.email?.toLowerCase();
    if (!email) return json({ erro: "nao_autorizado" }, 401);
    const adm = falhar(await admin.from("en_admins").select("email").eq("email", email).maybeSingle()).data;
    if (!adm) return json({ erro: "nao_autorizado" }, 403);
    if (corpo.acao === "status") return json({ configurado: configurado(), remetente: GMAIL_USER || null });
    if (corpo.acao === "teste") {
      if (!configurado()) return json({ erro: "gmail_nao_configurado" }, 400);
      const cfg = falhar(await admin.from("en_config").select("*").eq("id", 1).single()).data;
      const exemplo = {
        id: "teste", data: new Date(Date.now() + 86400000).toISOString().slice(0, 10), inicio: "14:00:00", fim: "15:30:00",
        servico_nome: "Pé e mão (exemplo)", preco: 60, cliente: { nome: "Emilly Teste", email: GMAIL_USER },
      };
      try { await enviar("confirmacao", exemplo, cfg); return json({ ok: true, para: GMAIL_USER }); }
      catch (e) { return json({ erro: "envio", detalhe: (e as Error).message }, 502); }
    }
    return json({ erro: "acao" }, 400);
  } catch (e) {
    console.error(e);
    return json({ erro: "interno", detalhe: (e as Error).message }, 500);
  }
});
