# Emilly Nails 💅

Sistema de agendamento para design de unhas, feito para o celular.

| Pasta | O que é | Login |
|---|---|---|
| `cliente/` | Site das clientes: escolhem o serviço, a data e o horário livre e informam nome e telefone | Não |
| `admin/` | Painel da administradora: agenda, clientes, serviços, horários e ajustes | Sim |
| `compartilhado/` | Estilo, utilidades, configuração e ícones usados pelos dois | — |
| `supabase/schema.sql` | Estrutura do banco (já aplicada no Supabase) | — |

Os dois sites usam o mesmo banco no Supabase (projeto **demandas**, tabelas com prefixo `en_`).

## Publicar na Vercel (2 sites, 1 repositório)

Crie **dois projetos** na Vercel importando este mesmo repositório:

1. **Site das clientes** → *Root Directory*: `cliente` · *Framework Preset*: Other · sem build.
2. **Painel** → *Root Directory*: `admin` · *Framework Preset*: Other · sem build.

Cada `git push` atualiza os dois automaticamente.

Depois de publicar, coloque o link do site das clientes em `compartilhado/config.js` (`SITE_CLIENTES`) e rode o passo abaixo — assim o painel mostra o botão de copiar/compartilhar o link.

## Editando arquivos compartilhados

Edite em `compartilhado/` e depois rode:

```bash
bash scripts/sincronizar.sh
```

Isso copia os arquivos para `cliente/assets` e `admin/assets` (cada site da Vercel só enxerga a própria pasta).

## Acesso da administradora

O login usa o Supabase Auth. Usuário `emilly` = e-mail `emilly@emillynails.example.com`.

Para criar a senha: Supabase → projeto **demandas** → *Authentication* → *Users* → *Add user* → *Create new user* →
e-mail `emilly@emillynails.example.com`, a senha desejada e marque **Auto Confirm User**.

Para dar acesso a outra pessoa, crie o usuário do mesmo jeito e adicione o e-mail na tabela `en_admins`.

## Como funciona a disponibilidade

- **Semana padrão** (aba Horários): dias abertos, horário de abertura/fechamento e pausa.
- **Folgas e horários especiais**: fecham um dia inteiro ou mudam o horário de uma data.
- **Bloqueios**: tiram uma faixa de horário de uma data.
- **Regras**: intervalo entre horários oferecidos, antecedência mínima e quantos dias à frente a agenda fica aberta.
- O horário livre considera a duração do serviço e os agendamentos existentes; o banco impede que duas clientes peguem o mesmo horário ao mesmo tempo.

## E-mails para as clientes (Gmail)

O e-mail é obrigatório no site das clientes (no painel continua opcional, para agendamentos feitos por telefone). As clientes recebem: **confirmação** (com anexo para salvar no calendário), **lembrete na véspera** (10h), **aviso de cancelamento** e **aviso de remarcação**. Os e-mails saem pelo Gmail da Emilly.

Para ligar:

1. Na conta Google que vai enviar, ative a **Verificação em duas etapas** (myaccount.google.com → Segurança).
2. Em myaccount.google.com/apppasswords crie uma **senha de app** (nome: "Emilly Nails"). O Google mostra 16 letras — copie.
3. No Supabase → projeto **demandas** → *Edge Functions* → *Secrets*, adicione:
   - `GMAIL_USER` = o e-mail do Gmail (ex.: `emillynails@gmail.com`)
   - `GMAIL_APP_PASSWORD` = as 16 letras da senha de app
4. No painel → **Ajustes → E-mails para as clientes**, toque em **Enviar e-mail de teste para mim**.

O Gmail permite cerca de 500 envios por dia — mais do que suficiente para a agenda.
O código está em `supabase/functions/en-emails/`.
