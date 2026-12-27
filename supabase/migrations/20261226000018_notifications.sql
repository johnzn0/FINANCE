-- AO FINANCE · migração 18 — central de avisos e preferências
--
-- Só cria objetos novos: nenhuma tabela, lançamento, fatura ou saldo existente é alterado.
--
--  * Um aviso guarda só o tipo, a fatura e as datas. Nome do cartão e valor são lidos na hora
--    (view notification_feed), com a RLS de quem consulta: quem perde o acesso ao cartão deixa de ver.
--  * Só recebe aviso quem enxerga o cartão. O administrador NÃO recebe avisos de cartão privado de ninguém.
--  * O mesmo aviso não se repete: chave única por pessoa, fatura, tipo e data de referência.
--    Se o vencimento muda, a data de referência muda, o aviso antigo some da central e um novo pode surgir.
--  * "Hoje" é a data no fuso do núcleo, como nas faturas e nos saldos.

-- Preferências (uma linha por pessoa, criada na primeira leitura com os padrões abaixo) -----------------
create table public.notification_preferences (
  user_id          uuid primary key references public.profiles (id) on delete cascade,
  invoice_closing  boolean not null default true,
  invoice_due      boolean not null default true,
  invoice_due_days smallint not null default 3 check (invoice_due_days in (1, 3, 5)),
  invoice_overdue  boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create trigger notification_preferences_updated_at before update on public.notification_preferences
  for each row execute function private.set_updated_at();

-- Avisos ------------------------------------------------------------------------------------------------
create table public.notifications (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles (id) on delete cascade,
  kind         text not null check (kind in (
    'invoice_closing', 'invoice_due_soon', 'invoice_due_today', 'invoice_overdue', 'invoice_overdue_week'
  )),
  invoice_id   uuid not null references public.card_invoices (id) on delete cascade,
  reference_on date not null, -- fechamento (invoice_closing) ou vencimento (demais) quando o aviso surgiu
  notice_on    date not null, -- dia em que o aviso surgiu, no fuso do núcleo
  read_at      timestamptz,
  created_at   timestamptz not null default now(),
  unique (user_id, invoice_id, kind, reference_on)
);
create index notifications_user_idx on public.notifications (user_id, notice_on desc);
create index notifications_invoice_idx on public.notifications (invoice_id);

alter table public.notification_preferences enable row level security;
alter table public.notifications enable row level security;
revoke all on public.notification_preferences, public.notifications from anon, authenticated;
grant select on public.notification_preferences, public.notifications to authenticated;

create policy notification_preferences_select on public.notification_preferences for select to authenticated
  using (user_id = (select auth.uid()));
create policy notifications_select on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));

-- Central: um aviso por linha, com os dados atuais do cartão e da fatura ---------------------------------
-- Fatura sem nada em aberto (paga ou zerada) deixa de contar como não lida.
create view public.notification_feed with (security_invoker = true) as
select
  n.id,
  n.kind,
  n.notice_on,
  n.reference_on,
  n.created_at,
  (n.read_at is null and s.due_cents > 0) as is_unread,
  s.card_id,
  c.name as card_name,
  s.reference_month,
  s.due_cents,
  s.status
from public.notifications n
join public.card_invoice_summaries s on s.invoice_id = n.invoice_id
join public.cards c on c.id = s.card_id
where n.reference_on = case when n.kind = 'invoice_closing' then s.closing_on else s.due_on end;

revoke all on public.notification_feed from anon, authenticated;
grant select on public.notification_feed to authenticated;

-- Funções -----------------------------------------------------------------------------------------------
create function private.ensure_notification_preferences()
returns public.notification_preferences
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_prefs public.notification_preferences;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  insert into public.notification_preferences (user_id) values (v_uid) on conflict (user_id) do nothing;
  select * into v_prefs from public.notification_preferences where user_id = v_uid;
  return v_prefs;
end;
$$;

create function public.get_notification_preferences()
returns public.notification_preferences
language sql security definer
set search_path = ''
as $$
  select private.ensure_notification_preferences();
$$;

-- Salvar a mesma escolha de novo dá o mesmo resultado (a pessoa tem uma linha só).
create function public.save_notification_preferences(
  p_invoice_closing boolean, p_invoice_due boolean, p_invoice_due_days integer, p_invoice_overdue boolean
)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if p_invoice_closing is null or p_invoice_due is null or p_invoice_overdue is null
     or p_invoice_due_days is null or p_invoice_due_days not in (1, 3, 5) then
    raise exception 'notification_preferences_invalid' using errcode = 'P0001';
  end if;
  insert into public.notification_preferences (user_id, invoice_closing, invoice_due, invoice_due_days, invoice_overdue)
  values (v_uid, p_invoice_closing, p_invoice_due, p_invoice_due_days, p_invoice_overdue)
  on conflict (user_id) do update set
    invoice_closing = excluded.invoice_closing,
    invoice_due = excluded.invoice_due,
    invoice_due_days = excluded.invoice_due_days,
    invoice_overdue = excluded.invoice_overdue;
end;
$$;

-- Cria os avisos de fatura que faltam para quem está logado. Pode ser chamada quantas vezes for preciso.
--  fecha amanhã · vence nos próximos N dias (depois de fechada) · vence hoje · venceu há 1–6 dias · há 7–30 dias
-- As faixas (em vez de um dia exato) cobrem quem passou alguns dias sem abrir o app.
create function public.refresh_notifications()
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_prefs public.notification_preferences := private.ensure_notification_preferences();
begin
  insert into public.notifications (user_id, kind, invoice_id, reference_on, notice_on)
  select v_prefs.user_id, k.kind, s.invoice_id, k.reference_on, x.today
  from public.family_members fm
  join public.cards c on c.family_id = fm.family_id
  join public.card_invoice_summaries s on s.card_id = c.id
  cross join lateral (select private.family_today(c.family_id) as today) x
  cross join lateral (values
    ('invoice_closing', s.closing_on, v_prefs.invoice_closing and x.today = s.closing_on - 1),
    ('invoice_due_soon', s.due_on, v_prefs.invoice_due and x.today >= s.closing_on
      and x.today between s.due_on - v_prefs.invoice_due_days and s.due_on - 1),
    ('invoice_due_today', s.due_on, v_prefs.invoice_due and x.today = s.due_on),
    ('invoice_overdue', s.due_on, v_prefs.invoice_overdue and x.today between s.due_on + 1 and s.due_on + 6),
    ('invoice_overdue_week', s.due_on, v_prefs.invoice_overdue and x.today between s.due_on + 7 and s.due_on + 30)
  ) k (kind, reference_on, applies)
  where fm.user_id = v_prefs.user_id
    and private.card_access_level(c.id) >= 1
    and s.due_cents > 0
    and k.applies
  on conflict (user_id, invoice_id, kind, reference_on) do nothing;
end;
$$;

-- Aviso de outra pessoa ou inexistente é ignorado em silêncio: a resposta é a mesma nos dois casos.
create function public.mark_notifications_read(p_ids uuid[])
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  update public.notifications set read_at = now()
  where user_id = v_uid and id = any (p_ids) and read_at is null;
end;
$$;

revoke execute on function private.ensure_notification_preferences() from public, anon, authenticated;
revoke execute on function
  public.get_notification_preferences(),
  public.save_notification_preferences(boolean, boolean, integer, boolean),
  public.refresh_notifications(),
  public.mark_notifications_read(uuid[])
from public, anon;
grant execute on function
  public.get_notification_preferences(),
  public.save_notification_preferences(boolean, boolean, integer, boolean),
  public.refresh_notifications(),
  public.mark_notifications_read(uuid[])
to authenticated;
