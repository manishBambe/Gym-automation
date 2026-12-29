-- Identity helpers, invariants and business operations.

create function public.app_role() returns public.user_role
language sql stable security definer set search_path = public as $$
  select role from profiles where id = auth.uid() and is_active
$$;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(app_role() = 'admin', false)
$$;

create function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(app_role() in ('admin', 'trainer'), false)
$$;

create function public.my_member_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from members where profile_id = auth.uid() and app_role() = 'member'
$$;

create function public.my_trainer_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from trainers where profile_id = auth.uid() and app_role() = 'trainer'
$$;

create function public.trainer_has_member(p_member uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from members where id = p_member and trainer_id = my_trainer_id())
$$;

create function public.assert_admin() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' and not is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end $$;

create function public.audit(p_action text, p_entity text, p_id text, p_details jsonb default '{}')
returns void language sql security definer set search_path = public as $$
  insert into audit_log (actor, action, entity, entity_id, details)
  values (auth.uid(), p_action, p_entity, p_id, p_details)
$$;

-- ---------------------------------------------------------------- derived fields

create function public.refresh_member_membership(p_member uuid default null) returns void
language sql security definer set search_path = public as $$
  update members m set
    membership_end = (select max(end_date) from memberships s
                      where s.member_id = m.id and s.cancelled_at is null),
    frozen_until   = (select max(f.end_date) from membership_freezes f
                      join memberships s on s.id = f.membership_id and s.cancelled_at is null
                      where f.member_id = m.id and today_ist() between f.start_date and f.end_date)
  where p_member is null or m.id = p_member
$$;

create function public.tg_membership_changed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform refresh_member_membership(coalesce(new.member_id, old.member_id));
  return null;
end $$;

create trigger memberships_sync after insert or update or delete on public.memberships
  for each row execute function public.tg_membership_changed();
create trigger freezes_sync after insert or update or delete on public.membership_freezes
  for each row execute function public.tg_membership_changed();

-- ---------------------------------------------------------------- payments are append-only

create function public.tg_payment_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'payments_cannot_be_deleted';
  end if;
  if old.voided_at is not null
     or (to_jsonb(new) - 'voided_at' - 'voided_by' - 'void_reason')
        is distinct from (to_jsonb(old) - 'voided_at' - 'voided_by' - 'void_reason') then
    raise exception 'payments_cannot_be_edited';
  end if;
  return new;
end $$;

create trigger payments_guard before update or delete on public.payments
  for each row execute function public.tg_payment_guard();

create view public.membership_balances with (security_invoker = true) as
select s.id, s.member_id, s.plan_id, s.plan_name, s.start_date, s.end_date, s.price, s.discount,
       s.total, s.pay_token, s.cancelled_at, s.created_at,
       coalesce(p.paid, 0)::numeric(10, 2) as paid,
       (case when s.cancelled_at is null then greatest(s.total - coalesce(p.paid, 0), 0) else 0 end)::numeric(10, 2) as due
from public.memberships s
left join lateral (
  select sum(amount) as paid from public.payments p
  where p.membership_id = s.id and p.voided_at is null
) p on true;

-- ---------------------------------------------------------------- membership operations

create function public.record_payment(
  p_membership uuid, p_amount numeric, p_method public.payment_method,
  p_reference text default null, p_paid_on date default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_ms memberships; v_due numeric; v_id uuid;
begin
  perform assert_admin();
  -- Row lock stops two concurrent payments from overpaying the same membership.
  select * into v_ms from memberships where id = p_membership for update;
  if not found or v_ms.cancelled_at is not null then raise exception 'membership_not_found'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'invalid_amount'; end if;
  if p_paid_on > today_ist() then raise exception 'future_date'; end if;

  select v_ms.total - coalesce(sum(amount), 0) into v_due
  from payments where membership_id = p_membership and voided_at is null;
  if p_amount > v_due then raise exception 'overpayment'; end if;

  insert into payments (member_id, membership_id, amount, method, reference, paid_on, received_by)
  values (v_ms.member_id, p_membership, p_amount, p_method, nullif(trim(p_reference), ''),
          coalesce(p_paid_on, today_ist()), auth.uid())
  returning id into v_id;
  return v_id;
end $$;

create function public.add_membership(
  p_member uuid, p_plan uuid, p_start date default null, p_discount numeric default 0,
  p_paid numeric default 0, p_method public.payment_method default 'cash', p_reference text default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_plan membership_plans; v_last date; v_start date; v_end date; v_id uuid;
begin
  perform assert_admin();
  perform 1 from members where id = p_member and archived_at is null for update;
  if not found then raise exception 'member_not_found'; end if;
  select * into v_plan from membership_plans where id = p_plan and active;
  if not found then raise exception 'plan_not_found'; end if;
  if v_plan.price <= 0 then raise exception 'plan_price_not_set'; end if;
  if coalesce(p_discount, 0) < 0 or coalesce(p_discount, 0) > v_plan.price then raise exception 'invalid_discount'; end if;
  if coalesce(p_paid, 0) < 0 or coalesce(p_paid, 0) > v_plan.price - coalesce(p_discount, 0) then
    raise exception 'overpayment';
  end if;

  -- An early renewal starts after the running membership, so no paid day is lost.
  select max(end_date) into v_last from memberships where member_id = p_member and cancelled_at is null;
  v_start := coalesce(p_start, greatest(today_ist(), coalesce(v_last + 1, today_ist())));
  v_end := (v_start + make_interval(months => v_plan.duration_months))::date - 1;

  begin
    insert into memberships (member_id, plan_id, plan_name, start_date, end_date, price, discount, created_by)
    values (p_member, p_plan, v_plan.name, v_start, v_end, v_plan.price, coalesce(p_discount, 0), auth.uid())
    returning id into v_id;
  exception when exclusion_violation then
    raise exception 'membership_overlap';
  end;

  if coalesce(p_paid, 0) > 0 then
    perform record_payment(v_id, p_paid, p_method, p_reference);
  end if;
  insert into member_events (member_id, kind, details, actor)
  values (p_member, 'membership_added', jsonb_build_object('plan', v_plan.name, 'start', v_start, 'end', v_end), auth.uid());
  return v_id;
end $$;

create function public.void_payment(p_payment uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare v_p payments;
begin
  perform assert_admin();
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'reason_required'; end if;
  update payments set voided_at = now(), voided_by = auth.uid(), void_reason = trim(p_reason)
  where id = p_payment and voided_at is null returning * into v_p;
  if not found then raise exception 'payment_not_found'; end if;
  perform audit('payment_voided', 'payment', p_payment::text,
    jsonb_build_object('receipt', v_p.receipt_no, 'amount', v_p.amount, 'reason', trim(p_reason)));
end $$;

create function public.cancel_membership(p_membership uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare v_ms memberships;
begin
  perform assert_admin();
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'reason_required'; end if;
  update memberships set cancelled_at = now(), cancel_reason = trim(p_reason)
  where id = p_membership and cancelled_at is null returning * into v_ms;
  if not found then raise exception 'membership_not_found'; end if;
  insert into member_events (member_id, kind, details, actor)
  values (v_ms.member_id, 'membership_cancelled', jsonb_build_object('plan', v_ms.plan_name, 'reason', trim(p_reason)), auth.uid());
  perform audit('membership_cancelled', 'membership', p_membership::text, jsonb_build_object('reason', trim(p_reason)));
end $$;

-- Moves this membership's end and every later membership of the member by p_days.
create function public.shift_memberships(p_membership uuid, p_days int) returns void
language plpgsql security definer set search_path = public as $$
declare v_ms memberships;
begin
  select * into v_ms from memberships where id = p_membership;
  set constraints memberships_no_overlap deferred;
  update memberships set start_date = start_date + p_days, end_date = end_date + p_days
  where member_id = v_ms.member_id and cancelled_at is null and start_date > v_ms.end_date;
  update memberships set end_date = end_date + p_days where id = p_membership;
  set constraints memberships_no_overlap immediate;
end $$;

create function public.freeze_membership(p_membership uuid, p_start date, p_days int, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_ms memberships; v_used int; v_max int; v_start date := coalesce(p_start, today_ist());
begin
  perform assert_admin();
  select * into v_ms from memberships where id = p_membership and cancelled_at is null for update;
  if not found then raise exception 'membership_not_found'; end if;
  if p_days is null or p_days <= 0 then raise exception 'invalid_days'; end if;
  if v_start < today_ist() or v_start < v_ms.start_date or v_start > v_ms.end_date then
    raise exception 'invalid_freeze_date';
  end if;
  select max_freeze_days into v_max from gym_settings where id = 1;
  select coalesce(sum(days), 0) into v_used from membership_freezes where membership_id = p_membership;
  if v_used + p_days > v_max then raise exception 'freeze_limit'; end if;
  if exists (select 1 from membership_freezes where membership_id = p_membership
             and daterange(start_date, end_date, '[]') && daterange(v_start, v_start + p_days - 1, '[]')) then
    raise exception 'freeze_overlap';
  end if;

  perform shift_memberships(p_membership, p_days);
  insert into membership_freezes (membership_id, member_id, start_date, end_date, days, reason, created_by)
  values (p_membership, v_ms.member_id, v_start, v_start + p_days - 1, p_days, p_reason, auth.uid());
  insert into member_events (member_id, kind, details, actor)
  values (v_ms.member_id, 'membership_frozen', jsonb_build_object('start', v_start, 'days', p_days), auth.uid());
end $$;

create function public.end_freeze(p_freeze uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_f membership_freezes; v_used int;
begin
  perform assert_admin();
  select * into v_f from membership_freezes where id = p_freeze for update;
  if not found or v_f.end_date < today_ist() then raise exception 'freeze_not_active'; end if;
  v_used := greatest(today_ist() - v_f.start_date, 0);
  perform shift_memberships(v_f.membership_id, -(v_f.days - v_used));
  if v_used = 0 then
    delete from membership_freezes where id = p_freeze;
  else
    update membership_freezes set days = v_used, end_date = start_date + v_used - 1 where id = p_freeze;
  end if;
  insert into member_events (member_id, kind, details, actor)
  values (v_f.member_id, 'freeze_ended', jsonb_build_object('days_used', v_used), auth.uid());
end $$;

-- One spreadsheet row: member, running membership and money already received, all or nothing.
create function public.import_member(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid; v_ms uuid; v_plan membership_plans; v_start date; v_end date; v_consent boolean;
  v_paid numeric := coalesce((p ->> 'paid')::numeric, 0);
  v_due numeric := coalesce((p ->> 'due')::numeric, 0);
begin
  perform assert_admin();
  v_consent := coalesce((p ->> 'consent')::boolean, false);
  insert into members (full_name, phone, gender, dob, address, joined_on, whatsapp_opt_in, opt_in_source, source)
  values (p ->> 'name', p ->> 'phone', p ->> 'gender', (p ->> 'dob')::date, p ->> 'address',
          coalesce((p ->> 'joined')::date, today_ist()), v_consent, case when v_consent then 'import' end, 'import')
  returning id into v_id;

  if p ? 'plan_id' then
    select * into v_plan from membership_plans where id = (p ->> 'plan_id')::uuid;
    if not found then raise exception 'plan_not_found'; end if;
    v_end := (p ->> 'end_date')::date;
    v_start := coalesce((p ->> 'start_date')::date,
                        (v_end + 1 - make_interval(months => v_plan.duration_months))::date, today_ist());
    v_end := coalesce(v_end, (v_start + make_interval(months => v_plan.duration_months))::date - 1);
    insert into memberships (member_id, plan_id, plan_name, start_date, end_date, price, created_by)
    values (v_id, v_plan.id, v_plan.name, v_start, v_end, v_paid + v_due, auth.uid())
    returning id into v_ms;
    if v_paid > 0 then
      -- Dated at the plan start so old money does not appear in today's collection.
      insert into payments (member_id, membership_id, amount, method, reference, paid_on, received_by)
      values (v_id, v_ms, v_paid, 'cash', 'import', least(v_start, today_ist()), auth.uid());
    end if;
  end if;
  return v_id;
end $$;

-- ---------------------------------------------------------------- attendance

create function public.check_in(p_token uuid default null, p_member uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_m members; v_ms memberships; v_a attendance; v_due numeric; v_code text; v_ok boolean := false;
  v_today date := today_ist();
begin
  if not is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;

  select * into v_m from members
  where (p_token is not null and qr_token = p_token) or (p_token is null and id = p_member);
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;

  select * into v_ms from memberships
  where member_id = v_m.id and cancelled_at is null and v_today between start_date and end_date;

  if v_m.archived_at is not null then
    v_code := 'archived';
  elsif v_ms.id is null then
    v_code := case
      when exists (select 1 from memberships where member_id = v_m.id and cancelled_at is null and start_date > v_today) then 'not_started'
      when exists (select 1 from memberships where member_id = v_m.id and cancelled_at is null) then 'expired'
      else 'no_membership' end;
  elsif exists (select 1 from membership_freezes where membership_id = v_ms.id and v_today between start_date and end_date) then
    v_code := 'frozen';
  else
    v_ok := true;
    perform pg_advisory_xact_lock(hashtext(v_m.id::text));
    select * into v_a from attendance where member_id = v_m.id and day = v_today;
    if not found then
      insert into attendance (member_id, day, source, marked_by)
      values (v_m.id, v_today, case when p_token is null then 'manual' else 'qr' end, auth.uid());
      v_code := 'checked_in';
    elsif v_a.check_out_at is not null then
      v_code := 'already_done';
    elsif now() - v_a.check_in_at < interval '10 minutes' then
      -- A double scan at the door must not check the member straight out.
      v_code := 'already_in';
    else
      update attendance set check_out_at = now() where id = v_a.id;
      v_code := 'checked_out';
    end if;
  end if;

  if is_admin() then
    select coalesce(sum(due), 0) into v_due from membership_balances where member_id = v_m.id;
  end if;

  return jsonb_build_object(
    'ok', v_ok, 'code', v_code, 'member_id', v_m.id, 'name', v_m.full_name, 'member_code', v_m.member_code,
    'end_date', v_m.membership_end, 'days_left', v_m.membership_end - v_today, 'due', v_due);
end $$;

create function public.check_out(p_attendance uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  update attendance set check_out_at = now() where id = p_attendance and check_out_at is null;
end $$;

create function public.auto_checkout() returns void
language sql security definer set search_path = public as $$
  update attendance a set
    check_out_at = greatest(a.check_in_at, (a.day + s.closing_time) at time zone 'Asia/Kolkata'),
    auto_closed = true
  from gym_settings s
  where s.id = 1 and a.check_out_at is null
    and (a.day + s.closing_time) at time zone 'Asia/Kolkata' < now()
$$;

-- ---------------------------------------------------------------- leads and referrals

create function public.tg_lead_before() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  -- A trainer records follow-up progress; identity, consent and conversion stay with the admin.
  if tg_op = 'UPDATE' and app_role() = 'trainer' and (
       new.full_name is distinct from old.full_name or new.phone is distinct from old.phone
       or new.whatsapp_opt_in is distinct from old.whatsapp_opt_in or new.referred_by is distinct from old.referred_by
       or new.member_id is distinct from old.member_id
       or (new.status = 'converted' and old.status <> 'converted')) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    if old.status = 'new' then new.last_contacted_at := coalesce(new.last_contacted_at, now()); end if;
    if new.status = 'converted' then new.converted_at := coalesce(new.converted_at, now()); end if;
  end if;
  return new;
end $$;

create trigger leads_before before insert or update on public.leads
  for each row execute function public.tg_lead_before();

create function public.tg_lead_after() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into lead_history (lead_id, from_status, to_status, changed_by)
    values (new.id, case when tg_op = 'UPDATE' then old.status end, new.status, auth.uid());
    -- Work that only made sense for the earlier status is closed.
    if tg_op = 'UPDATE' then
      update tasks set status = 'done', completed_at = now()
      where lead_id = new.id and status = 'open' and type in ('lead_followup', 'trial_missed');
    end if;
  end if;
  if new.referred_by is not null then
    insert into referrals (referrer_id, referred_name, referred_phone, lead_id)
    values (new.referred_by, new.full_name, new.phone, new.id)
    on conflict (referrer_id, referred_phone) do update set lead_id = excluded.lead_id;
    if new.status = 'lost' then
      update referrals set status = 'lost' where lead_id = new.id and status = 'pending';
    end if;
  end if;
  return null;
end $$;

create trigger leads_after after insert or update on public.leads
  for each row execute function public.tg_lead_after();

create function public.convert_lead(p_lead uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_l leads; v_id uuid;
begin
  perform assert_admin();
  select * into v_l from leads where id = p_lead for update;
  if not found then raise exception 'lead_not_found'; end if;
  if v_l.member_id is not null then return v_l.member_id; end if;

  select id into v_id from members where phone = v_l.phone;
  if v_id is null then
    insert into members (full_name, phone, language, whatsapp_opt_in, opt_in_source, trainer_id, referred_by, source)
    values (v_l.full_name, v_l.phone, v_l.language, v_l.whatsapp_opt_in,
            case when v_l.whatsapp_opt_in then 'enquiry' end, v_l.trainer_id, v_l.referred_by, 'lead')
    returning id into v_id;
  end if;
  update leads set status = 'converted', member_id = v_id where id = p_lead;
  update referrals set status = 'converted', member_id = v_id, converted_at = now()
  where lead_id = p_lead and status <> 'converted';
  return v_id;
end $$;

create function public.tg_member_before() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.whatsapp_opt_in and (tg_op = 'INSERT' or not old.whatsapp_opt_in) then
    new.opt_in_at := now();
    new.opt_in_source := coalesce(new.opt_in_source, 'front_desk');
  elsif not new.whatsapp_opt_in then
    new.opt_in_at := null;
  end if;
  return new;
end $$;

create trigger members_before before insert or update on public.members
  for each row execute function public.tg_member_before();

-- ---------------------------------------------------------------- public and dashboard reads

create function public.public_gym_info() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('gym_name', gym_name, 'phone', phone, 'address', address, 'instagram_url', instagram_url)
  from gym_settings where id = 1
$$;

-- Shown on the payment link sent to a member. The token is unguessable and reveals only a first name.
create function public.pay_info(p_token uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'gym_name', g.gym_name, 'upi_id', g.upi_id, 'payee', coalesce(nullif(g.upi_payee_name, ''), g.gym_name),
    'first_name', split_part(m.full_name, ' ', 1), 'member_code', m.member_code, 'plan', s.plan_name,
    'total', s.total,
    'due', case when s.cancelled_at is null then greatest(s.total - coalesce(
             (select sum(amount) from payments p where p.membership_id = s.id and p.voided_at is null), 0), 0)
           else 0 end)
  from memberships s
  join members m on m.id = s.member_id
  cross join gym_settings g
  where s.pay_token = p_token and g.id = 1
$$;

create function public.dashboard_stats() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_today date := today_ist(); v_month date := date_trunc('month', today_ist())::date; v_days int;
begin
  perform assert_admin();
  select coalesce((config ->> 'days')::int, 7) into v_days from automation_rules where key = 'inactive';
  return jsonb_build_object(
    'total_members', (select count(*) from members where archived_at is null),
    'active_members', (select count(*) from members where archived_at is null and membership_end >= v_today),
    'expired_members', (select count(*) from members where archived_at is null and membership_end < v_today),
    'new_leads', (select count(*) from leads where (created_at at time zone 'Asia/Kolkata')::date >= v_month),
    'month_revenue', (select coalesce(sum(amount), 0) from payments where voided_at is null and paid_on >= v_month),
    'today_revenue', (select coalesce(sum(amount), 0) from payments where voided_at is null and paid_on = v_today),
    'pending_dues', (select coalesce(sum(due), 0) from membership_balances),
    'today_checkins', (select count(*) from attendance where day = v_today),
    'expiring_soon', (select count(*) from members where archived_at is null and membership_end between v_today and v_today + 7),
    'inactive', (select count(*) from members where archived_at is null and membership_end >= v_today and frozen_until is null
                 and greatest(last_visit_on, joined_on, (created_at at time zone 'Asia/Kolkata')::date)
                     <= v_today - coalesce(v_days, 7)),
    'tasks_due', (select count(*) from tasks where status = 'open' and due_on <= v_today),
    'manual_messages', (select count(*) from message_logs where status = 'manual'),
    'failed_messages', (select count(*) from message_logs where status = 'failed' and created_at > now() - interval '7 days'),
    'inactive_days', coalesce(v_days, 7));
end $$;

create function public.revenue_by_month(p_months int default 6)
returns table (month date, amount numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  perform assert_admin();
  return query
    select g::date, coalesce(sum(p.amount), 0)
    from generate_series(date_trunc('month', today_ist()) - make_interval(months => p_months - 1),
                         date_trunc('month', today_ist()), interval '1 month') g
    left join payments p on p.voided_at is null and date_trunc('month', p.paid_on) = g
    group by g order by g;
end $$;

create function public.attendance_by_day(p_days int default 14)
returns table (day date, visits bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
    select g::date, count(a.id)
    from generate_series(today_ist() - (p_days - 1), today_ist(), interval '1 day') g
    left join attendance a on a.day = g::date and (is_admin() or trainer_has_member(a.member_id))
    group by g order by g;
end $$;
