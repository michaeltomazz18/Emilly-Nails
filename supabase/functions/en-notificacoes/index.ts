// Emilly Nails — notificações no celular da administradora.
// Cron (8h): resumo do dia. Cron (21h): atendimentos que já passaram e não foram marcados. Banco (gatilho): novo agendamento / cancelamento feito pela cliente.
// Painel: chave pública e envio de teste.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import webpush from "npm:web-push@3.6.7";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const falhar = (r: any) => { if (r.error) throw r.error; return r; };
const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Fortaleza", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const dataTxt = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return iso === hoje() ? "Hoje" : `${DIAS[dow]}, ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}`;
};

// Chaves VAPID criadas no primeiro uso; ficam só no banco.
async function chaves() {
  let c = falhar(await admin.from("en_push_config").select("*").eq("id", 1).single()).data;
  if (!c.publica) {
    const k = webpush.generateVAPIDKeys();
    falhar(await admin.from("en_push_config").update({ publica: k.publicKey, privada: k.privateKey }).eq("id", 1).is("publica", null));
    c = falhar(await admin.from("en_push_config").select("*").eq("id", 1).single()).data;
  }
  return c;
}

// Logo personalizada (se houver) vira o ícone da notificação.
let logoCache: { url: string | null; em: number } | null = null;
async function logoAtual() {
  if (logoCache && Date.now() - logoCache.em < 60000) return logoCache.url;
  const { data } = await admin.from("en_config").select("logo_url").eq("id", 1).maybeSingle();
  logoCache = { url: data?.logo_url || null, em: Date.now() };
  return logoCache.url;
}

async function enviar(c: any, s: any, msg: Record<string, unknown>) {
  try {
    const icone = await logoAtual();
    const r = await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(icone ? { ...msg, icone } : msg), {
      TTL: 43200,
      urgency: "high",
      vapidDetails: { subject: "mailto:noreply@emillynails.example.com", publicKey: c.publica, privateKey: c.privada },
    });
    return r.statusCode as number;
  } catch (e) {
    const status = (e as any).statusCode || 0;
    console.error("push", status, (e as any).body || (e as Error).message);
    return status;
  }
}
const sumiu = (st: number) => st === 404 || st === 410;
const ok = (st: number) => st >= 200 && st < 300;

// Envia para todos os aparelhos inscritos; remove os que não existem mais.
async function enviarParaTodos(msg: Record<string, unknown>, filtro?: (s: any) => boolean) {
  const c = await chaves();
  const subs = (falhar(await admin.from("en_push_inscricoes").select("*")).data as any[]).filter(filtro || (() => true));
  let enviados = 0, falhas = 0;
  const certos: string[] = [];
  for (const s of subs) {
    const st = await enviar(c, s, msg);
    if (ok(st)) { enviados++; certos.push(s.id); }
    else { falhas++; if (sumiu(st)) await admin.from("en_push_inscricoes").delete().eq("id", s.id); }
  }
  return { inscricoes: subs.length, enviados, falhas, certos };
}

async function mensagemDoDia(dia: string) {
  const ags = falhar(await admin.from("en_agendamentos").select("inicio").eq("data", dia).in("status", ["confirmado", "concluido"]).order("inicio")).data as { inicio: string }[];
  const exc = falhar(await admin.from("en_excecoes").select("fechado,turno").eq("data", dia).maybeSingle()).data;
  const n = ags.length;
  let corpo = n === 0 ? "Nenhum agendamento para hoje." : n === 1 ? `1 agendamento hoje, às ${ags[0].inicio.slice(0, 5)}.` : `${n} agendamentos hoje. O primeiro é às ${ags[0].inicio.slice(0, 5)}.`;
  if (exc?.fechado) corpo += " (dia marcado como folga)";
  else if (exc?.turno) corpo += exc.turno === "manha" ? " (atendendo só de manhã)" : " (atendendo só à tarde)";
  const pend = await contarPendentes();
  if (pend) corpo += `\n⏰ ${pend} atendimento${pend > 1 ? "s" : ""} anterior${pend > 1 ? "es" : ""} sem marcar se foi concluído.`;
  return { titulo: n === 0 ? "Agenda de hoje 💅" : `Você tem ${n} agendamento${n > 1 ? "s" : ""} hoje 💅`, corpo: corpo + "\nVenha conferir!", tag: "en-diario", url: "./#agenda" };
}

// Agendamentos confirmados cujo horário de término já passou (Emilly ainda não marcou concluído/faltou).
const agoraHHMM = () => new Intl.DateTimeFormat("en-GB", { timeZone: "America/Fortaleza", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
async function listarPendentes() {
  const dia = hoje();
  const ags = falhar(await admin.from("en_agendamentos").select("data,fim").eq("status", "confirmado").lte("data", dia)).data as { data: string; fim: string }[];
  const agora = agoraHHMM();
  return ags.filter((a) => a.data < dia || a.fim.slice(0, 5) <= agora);
}
const contarPendentes = async () => (await listarPendentes()).length;

async function pendentes() {
  const n = await contarPendentes();
  if (!n) return { pendentes: 0, enviados: 0 };
  const r = await enviarParaTodos({
    titulo: `${n} atendimento${n > 1 ? "s" : ""} para marcar ⏰`,
    corpo: `${n > 1 ? "Esses horários já passaram" : "Esse horário já passou"}. Marque se ${n > 1 ? "foram concluídos" : "foi concluído"} ou se a cliente faltou.\nToque para conferir.`,
    tag: "en-pendentes",
    url: "./#pendentes",
  });
  return { pendentes: n, inscricoes: r.inscricoes, enviados: r.enviados, falhas: r.falhas };
}

async function diario() {
  const dia = hoje();
  const r = await enviarParaTodos(await mensagemDoDia(dia), (s) => s.ultimo_dia !== dia);
  if (r.certos.length) await admin.from("en_push_inscricoes").update({ ultimo_dia: dia }).in("id", r.certos);
  return { inscricoes: r.inscricoes, enviados: r.enviados, falhas: r.falhas };
}

async function evento(tipo: string, id: string, extra: any = {}) {
  const a = falhar(await admin.from("en_agendamentos").select("data,inicio,servico_nome,status,cliente:en_clientes(nome)").eq("id", id).maybeSingle()).data as any;
  if (!a) return { ignorado: "nao_encontrado" };
  const nome = a.cliente?.nome || "Cliente";
  const quando = `${dataTxt(a.data)} às ${a.inicio.slice(0, 5)}`;
  if (tipo === "proposta_aceita" || tipo === "proposta_recusada") {
    const antes = extra.data_antiga ? `${dataTxt(String(extra.data_antiga))} às ${String(extra.inicio_antigo).slice(0, 5)}` : "";
    const msg = tipo === "proposta_aceita"
      ? { titulo: "Adiantamento aceito ⏩", corpo: `${nome} aceitou adiantar: ${a.servico_nome}\nAgora: ${quando}${antes ? ` (antes ${antes})` : ""}`, tag: `en-pr-${id}`, url: "./#agenda" }
      : { titulo: "Cliente manteve o horário", corpo: `${nome} preferiu não adiantar.\nContinua: ${quando} — o horário oferecido foi liberado.`, tag: `en-pr-${id}`, url: "./#agenda" };
    const r = await enviarParaTodos(msg);
    return { inscricoes: r.inscricoes, enviados: r.enviados, falhas: r.falhas };
  }
  const msg = tipo === "cancelado"
    ? { titulo: "Agendamento cancelado ❌", corpo: `${nome} cancelou: ${a.servico_nome}\n${quando} — o horário ficou livre.`, tag: `en-ev-${id}`, url: "./#agenda" }
    : { titulo: "Novo agendamento 💅", corpo: `${nome} · ${a.servico_nome}\n${quando}`, tag: `en-ev-${id}`, url: "./#agenda" };
  const r = await enviarParaTodos(msg);
  return { inscricoes: r.inscricoes, enviados: r.enviados, falhas: r.falhas };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ erro: "metodo" }, 405);
  try {
    const corpo = await req.json().catch(() => ({}));
    const token = req.headers.get("x-cron-token");
    if (token) {
      const c = await chaves();
      if (token !== c.cron_token) return json({ erro: "nao_autorizado" }, 401);
      if (corpo.acao === "diario") return json(await diario());
      if (corpo.acao === "pendentes") return json(await pendentes());
      if (corpo.acao === "evento" && ["novo", "cancelado", "proposta_aceita", "proposta_recusada"].includes(corpo.tipo)) return json(await evento(corpo.tipo, String(corpo.id), corpo));
      return json({ erro: "acao" }, 400);
    }
    // Chamadas do painel: só administradoras
    const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer /, "");
    const { data } = await admin.auth.getUser(jwt);
    const email = data?.user?.email?.toLowerCase();
    if (!email) return json({ erro: "nao_autorizado" }, 401);
    const adm = falhar(await admin.from("en_admins").select("email").eq("email", email).maybeSingle()).data;
    if (!adm) return json({ erro: "nao_autorizado" }, 403);
    const c = await chaves();
    if (corpo.acao === "chave") return json({ publica: c.publica });
    if (corpo.acao === "teste") {
      const s = falhar(await admin.from("en_push_inscricoes").select("*").eq("email", email).eq("endpoint", String(corpo.endpoint)).maybeSingle()).data;
      if (!s) return json({ erro: "sem_inscricao" }, 404);
      const st = await enviar(c, s, await mensagemDoDia(hoje()));
      if (sumiu(st)) await admin.from("en_push_inscricoes").delete().eq("id", s.id);
      return ok(st) ? json({ ok: true }) : json({ erro: "envio", status: st }, 502);
    }
    return json({ erro: "acao" }, 400);
  } catch (e) {
    console.error(e);
    return json({ erro: "interno", detalhe: (e as Error).message }, 500);
  }
});
