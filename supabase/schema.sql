-- =====================================================================
-- Emilly Nails — banco de dados (Supabase / Postgres)
-- Já aplicado no projeto Supabase "demandas" (tabelas com prefixo en_).
-- Guardado aqui como referência / para recriar em outro projeto.
-- =====================================================================

create table public.en_config (
  id int primary key default 1 check (id = 1),
  nome text not null default 'Emilly Nails',
  slogan text default 'Unhas lindas, do seu jeito',
  whatsapp text default '',
  instagram text default '',
  endereco text default '',
  aviso text default '',
  intervalo_min int not null default 30 check (intervalo_min between 5 and 240),
  antecedencia_min_horas int not null default 2 check (antecedencia_min_horas >= 0),
  dias_a_frente int not null default 30 check (dias_a_frente between 1 and 365),
  atualizado_em timestamptz default now()
);
insert into public.en_config (id) values (1);

create table public.en_servicos (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  descricao text default '',
  duracao_min int not null default 60 check (duracao_min between 5 and 600),
  preco numeric(10,2) not null default 0 check (preco >= 0),
  ativo boolean not null default true,
  ordem int not null default 0,
  criado_em timestamptz default now()
);

create table public.en_horarios_semana (
  dia_semana int primary key check (dia_semana between 0 and 6), -- 0=domingo
  ativo boolean not null default false,
  abre time not null default '09:00',
  fecha time not null default '18:00',
  pausa_inicio time,
  pausa_fim time,
  check (fecha > abre)
);
insert into public.en_horarios_semana (dia_semana, ativo, abre, fecha, pausa_inicio, pausa_fim) values
 (0,false,'09:00','13:00',null,null),
 (1,true,'09:00','18:00','12:00','13:00'),
 (2,true,'09:00','18:00','12:00','13:00'),
 (3,true,'09:00','18:00','12:00','13:00'),
 (4,true,'09:00','18:00','12:00','13:00'),
 (5,true,'09:00','18:00','12:00','13:00'),
 (6,true,'08:00','14:00',null,null);

-- Exceções por data: fechar um dia ou usar horário diferente
create table public.en_excecoes (
  data date primary key,
  fechado boolean not null default true,
  abre time,
  fecha time,
  motivo text default '',
  check (fechado or (abre is not null and fecha is not null and fecha > abre))
);

-- Bloqueios de faixa de horário em uma data
create table public.en_bloqueios (
  id uuid primary key default gen_random_uuid(),
  data date not null,
  inicio time not null,
  fim time not null,
  motivo text default '',
  check (fim > inicio)
);
create index on public.en_bloqueios (data);

create table public.en_clientes (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  telefone text not null unique, -- só dígitos
  observacoes text default '',
  criado_em timestamptz default now()
);

create table public.en_agendamentos (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.en_clientes(id) on delete cascade,
  servico_id uuid references public.en_servicos(id) on delete set null,
  servico_nome text not null,
  preco numeric(10,2) not null default 0,
  data date not null,
  inicio time not null,
  fim time not null,
  status text not null default 'confirmado' check (status in ('confirmado','concluido','cancelado','faltou')),
  obs text default '',
  criado_em timestamptz default now(),
  check (fim > inicio)
);
create index on public.en_agendamentos (data);
create index on public.en_agendamentos (cliente_id);

-- Quem pode entrar no painel (e-mail do usuário do Supabase Auth)
create table public.en_admins (
  email text primary key,
  criado_em timestamptz default now()
);
insert into public.en_admins (email) values ('emilly@emillynails.example.com');

create or replace function public.en_is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.en_admins a where a.email = lower(coalesce(auth.jwt() ->> 'email','')));
$$;

-- ===== Segurança (RLS) =====
alter table public.en_config enable row level security;
alter table public.en_servicos enable row level security;
alter table public.en_horarios_semana enable row level security;
alter table public.en_excecoes enable row level security;
alter table public.en_bloqueios enable row level security;
alter table public.en_clientes enable row level security;
alter table public.en_agendamentos enable row level security;
alter table public.en_admins enable row level security;

-- Público: só a vitrine (config, serviços ativos, horários da semana)
create policy en_config_pub on public.en_config for select to anon, authenticated using (true);
create policy en_servicos_pub on public.en_servicos for select to anon, authenticated using (ativo or public.en_is_admin());
create policy en_horarios_pub on public.en_horarios_semana for select to anon, authenticated using (true);

-- Administradora: acesso total
create policy en_config_adm on public.en_config for update to authenticated using (public.en_is_admin()) with check (public.en_is_admin());
create policy en_servicos_adm on public.en_servicos for all to authenticated using (public.en_is_admin()) with check (public.en_is_admin());
create policy en_horarios_adm on public.en_horarios_semana for all to authenticated using (public.en_is_admin()) with check (public.en_is_admin());
create policy en_excecoes_adm on public.en_excecoes for all to authenticated using (public.en_is_admin()) with check (public.en_is_admin());
create policy en_bloqueios_adm on public.en_bloqueios for all to authenticated using (public.en_is_admin()) with check (public.en_is_admin());
create policy en_clientes_adm on public.en_clientes for all to authenticated using (public.en_is_admin()) with check (public.en_is_admin());
create policy en_agend_adm on public.en_agendamentos for all to authenticated using (public.en_is_admin()) with check (public.en_is_admin());
create policy en_admins_adm on public.en_admins for select to authenticated using (public.en_is_admin());

-- ===== Horários livres (público) =====
create or replace function public.en_horarios_livres(p_servico uuid, p_de date, p_ate date)
returns table (data date, inicio time)
language plpgsql stable security definer set search_path = public as $$
declare
  cfg public.en_config;
  dur int;
  agora timestamp := (now() at time zone 'America/Fortaleza');
  limite timestamp;
  d date;
  h_abre time; h_fecha time; p_ini time; p_fim time;
  s time;
  wk public.en_horarios_semana;
  ex public.en_excecoes;
begin
  select * into cfg from public.en_config where id = 1;
  select duracao_min into dur from public.en_servicos where id = p_servico and ativo;
  if dur is null then return; end if;
  limite := agora + make_interval(hours => cfg.antecedencia_min_horas);
  p_de := greatest(p_de, agora::date);
  p_ate := least(p_ate, agora::date + cfg.dias_a_frente);
  if p_ate - p_de > 62 then p_ate := p_de + 62; end if;

  d := p_de;
  while d <= p_ate loop
    h_abre := null; p_ini := null; p_fim := null;
    select * into ex from public.en_excecoes e where e.data = d;
    if found then
      if not ex.fechado then h_abre := ex.abre; h_fecha := ex.fecha; end if;
    else
      select * into wk from public.en_horarios_semana w where w.dia_semana = extract(dow from d)::int;
      if found and wk.ativo then
        h_abre := wk.abre; h_fecha := wk.fecha; p_ini := wk.pausa_inicio; p_fim := wk.pausa_fim;
      end if;
    end if;

    if h_abre is not null then
      s := h_abre;
      while s + make_interval(mins => dur) <= h_fecha and s >= h_abre loop
        if (d + s) >= limite
           and not (p_ini is not null and p_fim is not null and s < p_fim and s + make_interval(mins => dur) > p_ini)
           and not exists (select 1 from public.en_agendamentos a
                           where a.data = d and a.status <> 'cancelado'
                             and s < a.fim and s + make_interval(mins => dur) > a.inicio)
           and not exists (select 1 from public.en_bloqueios b
                           where b.data = d and s < b.fim and s + make_interval(mins => dur) > b.inicio)
        then
          data := d; inicio := s; return next;
        end if;
        exit when s + make_interval(mins => cfg.intervalo_min) <= s;
        s := s + make_interval(mins => cfg.intervalo_min);
      end loop;
    end if;
    d := d + 1;
  end loop;
end $$;

-- ===== Agendar (público) =====
create or replace function public.en_agendar(p_nome text, p_telefone text, p_servico uuid, p_data date, p_inicio time, p_obs text default '')
returns json
language plpgsql volatile security definer set search_path = public as $$
declare
  tel text := regexp_replace(coalesce(p_telefone,''), '\D', '', 'g');
  nome text := btrim(regexp_replace(coalesce(p_nome,''), '\s+', ' ', 'g'));
  sv public.en_servicos;
  cli uuid;
  novo uuid;
  qtd_futuros int;
begin
  if length(nome) < 3 or position(' ' in nome) = 0 then raise exception 'Informe seu nome completo.'; end if;
  if length(nome) > 120 then raise exception 'Nome muito longo.'; end if;
  if length(tel) < 10 or length(tel) > 13 then raise exception 'Informe um telefone válido com DDD.'; end if;
  select * into sv from public.en_servicos where id = p_servico and ativo;
  if not found then raise exception 'Serviço indisponível.'; end if;

  perform pg_advisory_xact_lock(hashtext('en_agenda_' || p_data::text));
  if not exists (select 1 from public.en_horarios_livres(p_servico, p_data, p_data) h where h.inicio = p_inicio) then
    raise exception 'Esse horário acabou de ser ocupado. Escolha outro, por favor.';
  end if;

  insert into public.en_clientes (nome, telefone) values (nome, tel)
  on conflict (telefone) do update set nome = excluded.nome
  returning id into cli;

  select count(*) into qtd_futuros from public.en_agendamentos
   where cliente_id = cli and status = 'confirmado' and data >= (now() at time zone 'America/Fortaleza')::date;
  if qtd_futuros >= 3 then
    raise exception 'Você já tem 3 agendamentos em aberto. Fale com a gente pelo WhatsApp para marcar mais.';
  end if;

  insert into public.en_agendamentos (cliente_id, servico_id, servico_nome, preco, data, inicio, fim, obs)
  values (cli, sv.id, sv.nome, sv.preco, p_data, p_inicio, p_inicio + make_interval(mins => sv.duracao_min), left(coalesce(p_obs,''), 300))
  returning id into novo;

  return json_build_object('id', novo, 'servico', sv.nome, 'data', p_data, 'inicio', p_inicio, 'preco', sv.preco, 'duracao', sv.duracao_min);
end $$;

-- ===== Meus agendamentos (público, dados mínimos) =====
create or replace function public.en_meus_agendamentos(p_telefone text)
returns table (data date, inicio time, servico text, status text)
language sql stable security definer set search_path = public as $$
  select a.data, a.inicio, a.servico_nome, a.status
  from public.en_agendamentos a join public.en_clientes c on c.id = a.cliente_id
  where c.telefone = regexp_replace(coalesce(p_telefone,''), '\D', '', 'g')
    and length(regexp_replace(coalesce(p_telefone,''), '\D', '', 'g')) >= 10
    and a.data >= (now() at time zone 'America/Fortaleza')::date
    and a.status in ('confirmado')
  order by a.data, a.inicio
  limit 10;
$$;

revoke all on function public.en_horarios_livres(uuid, date, date) from public;
revoke all on function public.en_agendar(text, text, uuid, date, time, text) from public;
revoke all on function public.en_meus_agendamentos(text) from public;
grant execute on function public.en_horarios_livres(uuid, date, date) to anon, authenticated;
grant execute on function public.en_agendar(text, text, uuid, date, time, text) to anon, authenticated;
grant execute on function public.en_meus_agendamentos(text) to anon, authenticated;
grant execute on function public.en_is_admin() to anon, authenticated;

-- Avisos em tempo real no painel quando chega agendamento novo
alter publication supabase_realtime add table public.en_agendamentos;

-- Serviços iniciais (editáveis no painel)
insert into public.en_servicos (nome, descricao, duracao_min, preco, ordem) values
 ('Manicure tradicional', 'Cutilagem, lixamento e esmaltação', 45, 30, 1),
 ('Pedicure tradicional', 'Cutilagem, lixamento e esmaltação dos pés', 50, 35, 2),
 ('Pé e mão', 'Manicure + pedicure tradicional', 90, 60, 3),
 ('Esmaltação em gel', 'Brilho e duração de até 3 semanas', 60, 60, 4),
 ('Alongamento em gel', 'Aplicação completa com molde', 150, 150, 5),
 ('Manutenção do alongamento', 'Manutenção em até 21 dias', 90, 90, 6),
 ('Nail art (por unha)', 'Decoração personalizada', 15, 10, 7);

-- ===== Expediente por turno + notificações das 8h =====
alter table public.en_excecoes add column if not exists turno text check (turno in ('manha','tarde'));

create table public.en_push_config (
  id int primary key default 1 check (id = 1),
  publica text, privada text,
  cron_token text not null default encode(extensions.gen_random_bytes(24), 'hex')
);
insert into public.en_push_config (id) values (1);
alter table public.en_push_config enable row level security; -- só a função (service role) lê

create table public.en_push_inscricoes (
  id uuid primary key default gen_random_uuid(),
  email text not null, endpoint text not null unique, p256dh text not null, auth text not null,
  ultimo_dia date, criado_em timestamptz default now()
);
alter table public.en_push_inscricoes enable row level security;
create policy en_push_adm on public.en_push_inscricoes for all to authenticated
  using (public.en_is_admin() and email = lower(auth.jwt() ->> 'email'))
  with check (public.en_is_admin() and email = lower(auth.jwt() ->> 'email'));

-- Edge Function "en-notificacoes" (no Supabase) envia o push; este agendamento chama às 8h de Fortaleza
select cron.schedule('en-resumo-8h', '0 11 * * *', $$
  select net.http_post(
    url := 'https://lmvurgqrbfljrnpqojcg.supabase.co/functions/v1/en-notificacoes',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-token', (select cron_token from public.en_push_config where id = 1)),
    body := '{"acao":"diario"}'::jsonb, timeout_milliseconds := 60000)
$$);

-- ===== Cancelamento pela cliente + aviso de novo/cancelado =====
-- (versão completa de en_agendar, en_meus_agendamentos e en_cancelar aplicada na migration
--  "emilly_nails_eventos_e_cancelamento" do Supabase)
alter table public.en_agendamentos add column if not exists codigo uuid not null default gen_random_uuid();
alter table public.en_agendamentos add column if not exists cancelado_pela_cliente boolean not null default false;
-- Gatilho en_agendamentos_aviso -> função en_avisar_evento(): quando uma cliente (não a administradora)
-- agenda ou cancela, chama a Edge Function en-notificacoes com {acao:'evento', tipo:'novo'|'cancelado', id}.

-- ===== Fotos dos serviços e logo personalizada =====
alter table public.en_servicos add column if not exists foto_url text;
alter table public.en_config add column if not exists logo_url text;  -- null = logo original
-- Bucket público "emilly-nails" (pastas servicos/ e logo/), até 5 MB, JPG/PNG/WebP.
-- Qualquer um vê as imagens; só administradoras (en_is_admin) enviam, alteram ou apagam.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('emilly-nails', 'emilly-nails', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
create policy en_storage_ver on storage.objects for select to authenticated using (bucket_id = 'emilly-nails' and public.en_is_admin());
create policy en_storage_enviar on storage.objects for insert to authenticated with check (bucket_id = 'emilly-nails' and public.en_is_admin());
create policy en_storage_alterar on storage.objects for update to authenticated using (bucket_id = 'emilly-nails' and public.en_is_admin()) with check (bucket_id = 'emilly-nails' and public.en_is_admin());
create policy en_storage_apagar on storage.objects for delete to authenticated using (bucket_id = 'emilly-nails' and public.en_is_admin());

-- ===== E-mails para clientes =====
alter table public.en_clientes add column if not exists email text;
alter table public.en_agendamentos add column if not exists lembrete_enviado boolean not null default false;
-- en_agendar ganhou o parâmetro p_email (opcional). Gatilho BEFORE en_agendamentos_email -> en_avisar_email()
-- chama a Edge Function en-emails (confirmacao | cancelamento | remarcacao) quando a cliente tem e-mail.
-- Cron "en-lembrete-vespera" às 13h UTC (10h Fortaleza) chama {acao:'lembretes'}.

-- ===== Adiantar horário =====
-- Tabela en_propostas (pendente | aceita | recusada | retirada), vale até 1h antes do horário proposto.
-- Horários de propostas pendentes ficam reservados (en_slots, usado por en_horarios_livres).
-- RPCs: en_opcoes_adiantamento / en_propor_adiantamento (administradora),
--       en_ver_proposta / en_responder_proposta (cliente, pelo link ?proposta=TOKEN ou pelo celular onde agendou).
-- Gatilho en_agendamentos_retira_propostas: cancelar/remarcar retira propostas pendentes.
-- Migration completa: "emilly_nails_adiantar_horario" no Supabase.

-- ===== Origem do agendamento =====
-- criado_em (já existia) = momento em que foi agendado. origem: 'site' (en_agendar) | 'painel' (padrão).
alter table public.en_agendamentos add column if not exists origem text check (origem in ('site','painel'));
alter table public.en_agendamentos alter column origem set default 'painel';

-- ===== Momento do cancelamento =====
-- cancelado_em: preenchido pelo gatilho en_agendamentos_cancelado_em (en_marcar_cancelamento) ao cancelar; limpo ao reativar.
alter table public.en_agendamentos add column if not exists cancelado_em timestamptz;

-- ===== Origem da cliente =====
-- en_clientes.origem: 'site' (criada por en_agendar) | 'painel' (padrão). O nome só é editável no agendamento para 'painel'.
alter table public.en_clientes add column if not exists origem text check (origem in ('site','painel'));
alter table public.en_clientes alter column origem set default 'painel';

-- ===== Horários fixos =====
-- en_config.modo_horarios: 'intervalo' (a cada intervalo_min, dentro de abre/fecha e fora da pausa) | 'fixos'
-- en_config.horarios_padrao: lista usada no modo fixo. en_horarios_semana.horarios: personalização por dia da semana.
-- en_excecoes.horarios: lista só para a data (vale em qualquer modo). Prioridade: data > dia da semana > padrão.
-- Exceções de turno (manhã/tarde) filtram a lista pelo intervalo abre–fecha. Ver en_slots (migration "emilly_nails_horarios_fixos").
alter table public.en_config add column if not exists modo_horarios text not null default 'intervalo' check (modo_horarios in ('intervalo','fixos'));
alter table public.en_config add column if not exists horarios_padrao time[] not null default '{08:00,10:30,13:00,15:30,18:00}';
alter table public.en_horarios_semana add column if not exists horarios time[];
alter table public.en_excecoes add column if not exists horarios time[];
