-- Automation engine. Preview and execution share automation_candidates(), so a preview never lies.

create function public.render_template(p_body text, p_vars jsonb) returns text
language plpgsql immutable as $$
declare r record; v text := p_body;
begin
  for r in select key, value from jsonb_each_text(p_vars) loop
    v := replace(v, '{{' || r.key || '}}', coalesce(r.value, ''));
  end loop;
  return v;
end $$;

create function public.fmt_date(p date) returns text
language sql immutable as $$ select to_char(p, 'DD Mon YYYY') $$;

-- Queues one message (and the matching in-app notification). Returns false for a duplicate.
create function public.enqueue_message(
  p_rule text, p_template text, p_dedupe text, p_member uuid default null, p_lead uuid default null,
  p_membership uuid default null, p_vars jsonb default '{}', p_to text default null
) returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_t message_templates; v_g gym_settings; v_m members; v_l leads;
  v_phone text; v_name text; v_lang text := 'en'; v_opt boolean := false; v_profile uuid;
  v_vars jsonb; v_params jsonb; v_status message_status; v_err text; v_id uuid; v_pay uuid;
begin
  select * into v_t from message_templates where key = p_template;
  if not found then raise exception 'template_missing: %', p_template; end if;
  select * into v_g from gym_settings where id = 1;

  if p_member is not null then
    select * into v_m from members where id = p_member;
    v_phone := v_m.phone; v_name := v_m.full_name; v_lang := v_m.language;
    v_opt := v_m.whatsapp_opt_in; v_profile := v_m.profile_id;
  elsif p_lead is not null then
    select * into v_l from leads where id = p_lead;
    v_phone := v_l.phone; v_name := v_l.full_name; v_lang := v_l.language; v_opt := v_l.whatsapp_opt_in;
  else
    v_phone := p_to; v_name := 'Admin'; v_opt := true;
  end if;

  if p_membership is not null then
    select pay_token into v_pay from memberships where id = p_membership;
  end if;

  v_vars := jsonb_build_object(
    'name', v_name, 'gym_name', v_g.gym_name, 'member_code', v_m.member_code,
    'pay_link', case when v_pay is not null and coalesce(v_g.app_url, '') <> ''
                     then rtrim(v_g.app_url, '/') || '/pay/' || v_pay
                     else coalesce(nullif(v_g.phone, ''), 'the front desk') end
  ) || p_vars;

  select coalesce(jsonb_agg(coalesce(v_vars ->> v.name, '-') order by v.ord), '[]')
  into v_params from unnest(v_t.variables) with ordinality as v(name, ord);

  if v_phone is null then v_status := 'skipped'; v_err := 'no_phone';
  elsif not v_opt then v_status := 'skipped'; v_err := 'no_opt_in';
  elsif v_g.whatsapp_api_enabled and coalesce(v_t.wa_name, '') <> '' then v_status := 'queued';
  else v_status := 'manual';
  end if;

  insert into message_logs (rule_key, template_key, member_id, lead_id, membership_id, to_phone, recipient_name,
                            language, body, params, status, error, dedupe_key)
  values (p_rule, p_template, p_member, p_lead, p_membership, v_phone, v_name, v_lang,
          render_template(case when v_lang = 'hi' then v_t.body_hi else v_t.body_en end, v_vars),
          v_params, v_status, v_err, p_dedupe)
  on conflict (dedupe_key) do nothing
  returning id into v_id;
  if v_id is null then return false; end if;

  if p_member is not null and v_profile is not null then
    insert into notifications (profile_id, title_en, title_hi, body_en, body_hi, dedupe_key)
    values (v_profile, v_t.title_en, v_t.title_hi, render_template(v_t.body_en, v_vars),
            render_template(v_t.body_hi, v_vars), 'msg:' || p_dedupe)
    on conflict (dedupe_key) do nothing;
  elsif p_member is null and p_lead is null then
    insert into notifications (profile_id, title_en, title_hi, body_en, body_hi, dedupe_key)
    select id, v_t.title_en, v_t.title_hi, render_template(v_t.body_en, v_vars),
           render_template(v_t.body_hi, v_vars), 'msg:' || p_dedupe || ':' || id
    from profiles where role = 'admin' and is_active
    on conflict (dedupe_key) do nothing;
  end if;
  return true;
end $$;

create type public.automation_candidate as (
  kind          text,   -- 'message' | 'task'
  dedupe_key    text,
  member_id     uuid,
  lead_id       uuid,
  membership_id uuid,
  template_key  text,
  vars          jsonb,
  task_type     public.task_type,
  task_title    text,
  task_assignee uuid,
  subject       text
);

-- Who owns follow-up work: the assigned trainer's login, otherwise the first admin.
create function public.task_owner(p_trainer uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select t.profile_id from trainers t join profiles p on p.id = t.profile_id and p.is_active where t.id = p_trainer),
    (select id from profiles where role = 'admin' and is_active order by created_at limit 1))
$$;

create function public.automation_candidates(p_rule text) returns setof public.automation_candidate
language plpgsql stable security definer set search_path = public as $$
declare
  v_today date := today_ist(); v_cfg jsonb; v_g gym_settings;
begin
  select config into v_cfg from automation_rules where key = p_rule;
  if not found then raise exception 'unknown_rule: %', p_rule; end if;
  select * into v_g from gym_settings where id = 1;

  if p_rule = 'renewal' then
    -- The smallest threshold that covers days_left, so a missed cron day is caught up.
    -- A renewal moves membership_end into the future, which ends the reminders by itself.
    return query
      select 'message', 'renewal:' || s.id || ':' || t.threshold, m.id, null::uuid, s.id, 'renewal',
             jsonb_build_object('days_left', (m.membership_end - v_today)::text, 'end_date', fmt_date(m.membership_end),
                                'plan', s.plan_name),
             null::task_type, null::text, null::uuid, m.full_name
      from members m
      join memberships s on s.member_id = m.id and s.cancelled_at is null and s.end_date = m.membership_end
      cross join lateral (
        select min(x::int) as threshold
        from jsonb_array_elements_text(coalesce(v_cfg -> 'days_before', '[7,3,1]')) x
        where x::int >= m.membership_end - v_today
      ) t
      where m.archived_at is null and m.membership_end >= v_today and t.threshold is not null;

  elsif p_rule = 'inactive' then
    return query
      with idle as (
        select m.id, m.full_name, m.trainer_id,
               -- created_at matters for imported members: visits are only known from that day on.
               greatest(m.last_visit_on, m.joined_on, (m.created_at at time zone 'Asia/Kolkata')::date,
                        (select max(f.end_date) from membership_freezes f where f.member_id = m.id and f.end_date < v_today)) as since
        from members m
        where m.archived_at is null and m.membership_end >= v_today and m.frozen_until is null
          and exists (select 1 from memberships s where s.member_id = m.id and s.cancelled_at is null
                      and v_today between s.start_date and s.end_date)
      ), due as (
        select * from idle where since <= v_today - coalesce((v_cfg ->> 'days')::int, 7)
      )
      select 'task', 'inactive:' || d.id || ':' || d.since, d.id, null::uuid, null::uuid, null::text, '{}'::jsonb,
             'inactive_member'::task_type, 'Not visiting: ' || d.full_name || ' (last ' || fmt_date(d.since) || ')',
             task_owner(d.trainer_id), d.full_name
      from due d
      union all
      select 'message', 'inactive_msg:' || d.id || ':' || d.since, d.id, null, null, 'inactive',
             jsonb_build_object('days', (v_today - d.since)::text), null, null, null, d.full_name
      from due d
      where coalesce((v_cfg ->> 'send_message')::boolean, true);

  elsif p_rule = 'lead_followup' then
    return query
      select 'task', 'lead_new:' || l.id, null::uuid, l.id, null::uuid, null::text, '{}'::jsonb,
             'lead_followup'::task_type, 'Contact new lead: ' || l.full_name, task_owner(l.trainer_id), l.full_name
      from leads l
      where l.status = 'new' and l.last_contacted_at is null
        and l.created_at <= now() - make_interval(hours => coalesce((v_cfg ->> 'hours')::int, 24))
      union all
      select 'task', 'lead_due:' || l.id || ':' || l.next_followup_on, null, l.id, null, null, '{}',
             'lead_followup', 'Follow up: ' || l.full_name, task_owner(l.trainer_id), l.full_name
      from leads l
      where l.status not in ('converted', 'lost') and l.next_followup_on <= v_today
      union all
      select 'task', 'trial_missed:' || l.id || ':' || l.trial_date, null, l.id, null, null, '{}',
             'trial_missed', 'Missed trial: ' || l.full_name, task_owner(l.trainer_id), l.full_name
      from leads l
      where l.status = 'trial' and l.trial_date < v_today and l.trial_attended is not true
      union all
      select 'message', 'trial_msg:' || l.id || ':' || l.trial_date, null, l.id, null, 'trial_missed', '{}',
             null, null, null, l.full_name
      from leads l
      where l.status = 'trial' and l.trial_date < v_today and l.trial_attended is not true
        and coalesce((v_cfg ->> 'send_trial_message')::boolean, true);

  elsif p_rule = 'payment' then
    return query
      with owing as (
        select b.id as membership_id, b.member_id, b.due, m.full_name, m.trainer_id,
               v_today - (b.created_at at time zone 'Asia/Kolkata')::date as age
        from membership_balances b
        join members m on m.id = b.member_id and m.archived_at is null
        where b.due > 0 and b.cancelled_at is null
      )
      select 'message', 'payment:' || o.membership_id || ':' || (o.age / greatest(coalesce((v_cfg ->> 'every_days')::int, 3), 1)),
             o.member_id, null::uuid, o.membership_id, 'payment_due',
             jsonb_build_object('amount', trim(to_char(o.due, 'FM999999990.00'))),
             null::task_type, null::text, null::uuid, o.full_name
      from owing o
      where o.age >= greatest(coalesce((v_cfg ->> 'every_days')::int, 3), 1)
        and (select count(*) from message_logs ml where ml.membership_id = o.membership_id and ml.template_key = 'payment_due'
             and ml.status not in ('cancelled', 'skipped')) < coalesce((v_cfg ->> 'max_reminders')::int, 5)
      union all
      select 'task', 'payment_task:' || o.membership_id, o.member_id, null, o.membership_id, null, '{}',
             'payment_followup', 'Collect due Rs ' || trim(to_char(o.due, 'FM999999990.00')) || ' from ' || o.full_name,
             task_owner(null), o.full_name
      from owing o
      where o.age >= coalesce((v_cfg ->> 'task_after_days')::int, 10);

  elsif p_rule = 'birthday' then
    return query
      select 'message', 'birthday:' || m.id || ':' || extract(year from v_today)::int, m.id, null::uuid, null::uuid,
             'birthday', '{}'::jsonb, null::task_type, null::text, null::uuid, m.full_name
      from members m
      where m.archived_at is null and m.dob is not null
        and (to_char(m.dob, 'MM-DD') = to_char(v_today, 'MM-DD')
             -- 29 February birthdays are greeted on 28 February in other years.
             or (to_char(m.dob, 'MM-DD') = '02-29' and to_char(v_today, 'MM-DD') = '02-28'
                 and to_char(v_today + 1, 'MM-DD') = '03-01'));

  elsif p_rule = 'welcome' then
    return query
      select 'message', 'welcome:' || m.id, m.id, null::uuid, null::uuid, 'welcome', '{}'::jsonb,
             null::task_type, null::text, null::uuid, m.full_name
      from members m
      where m.archived_at is null and m.source <> 'import' and m.created_at > now() - interval '2 days';

  elsif p_rule = 'referral_thanks' then
    return query
      select 'message', 'referral:' || r.id, r.referrer_id, null::uuid, null::uuid, 'referral_thanks',
             jsonb_build_object('friend', r.referred_name), null::task_type, null::text, null::uuid, m.full_name
      from referrals r
      join members m on m.id = r.referrer_id and m.archived_at is null
      where r.status = 'converted' and r.converted_at > now() - interval '7 days';

  elsif p_rule = 'daily_summary' then
    return query
      select 'message', 'summary:' || v_today, null::uuid, null::uuid, null::uuid, 'daily_summary',
             jsonb_build_object(
               'date', fmt_date(v_today),
               'attendance', (select count(*) from attendance where day = v_today)::text,
               'collections', (select trim(to_char(coalesce(sum(amount), 0), 'FM999999990')) from payments
                               where voided_at is null and paid_on = v_today),
               'new_leads', (select count(*) from leads where (created_at at time zone 'Asia/Kolkata')::date = v_today)::text,
               'renewals', (select count(*) from members where archived_at is null
                            and membership_end between v_today and v_today + 7)::text,
               'tasks', (select count(*) from tasks where status = 'open' and due_on <= v_today)::text),
             null::task_type, null::text, null::uuid, 'Admin'::text;
  end if;
end $$;

create function public.run_rule(p_rule text, p_trigger text default 'schedule') returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c automation_candidate; v_log bigint; v_matched int := 0; v_created int := 0; v_done boolean; v_n int; v_to text;
begin
  insert into automation_logs (rule_key, trigger) values (p_rule, p_trigger) returning id into v_log;
  begin
    select admin_whatsapp into v_to from gym_settings where id = 1;
    for c in select * from automation_candidates(p_rule) loop
      v_matched := v_matched + 1;
      if c.kind = 'task' then
        insert into tasks (type, title, assigned_to, member_id, lead_id, dedupe_key)
        values (c.task_type, c.task_title, c.task_assignee, c.member_id, c.lead_id, c.dedupe_key)
        on conflict (dedupe_key) do nothing;
        get diagnostics v_n = row_count;
        v_created := v_created + v_n;
      else
        v_done := enqueue_message(p_rule, c.template_key, c.dedupe_key, c.member_id, c.lead_id, c.membership_id,
                                  c.vars, case when c.member_id is null and c.lead_id is null then v_to end);
        if v_done then v_created := v_created + 1; end if;
      end if;
    end loop;
    update automation_logs set ok = true, matched = v_matched, created = v_created, finished_at = clock_timestamp()
    where id = v_log;
    return jsonb_build_object('ok', true, 'matched', v_matched, 'created', v_created);
  exception when others then
    -- The failed rule's work is rolled back; the log row survives and other rules still run.
    update automation_logs set ok = false, error = sqlerrm, finished_at = clock_timestamp() where id = v_log;
    return jsonb_build_object('ok', false, 'error', sqlerrm);
  end;
end $$;

create function public.run_due_automations() returns void
language plpgsql security definer set search_path = public as $$
declare
  r automation_rules; v_now time := (now() at time zone 'Asia/Kolkata')::time; v_today date := today_ist(); v_res jsonb;
begin
  if not pg_try_advisory_xact_lock(hashtext('fw.run_due_automations')) then return; end if;
  -- Housekeeping runs regardless of which rules are enabled.
  perform refresh_member_membership();
  perform auto_checkout();
  for r in select * from automation_rules
           where enabled and run_time <= v_now and (last_run_on is null or last_run_on < v_today) order by key loop
    v_res := run_rule(r.key, 'schedule');
    -- A failed rule keeps its old date and is retried on the next tick.
    if (v_res ->> 'ok')::boolean then
      update automation_rules set last_run_on = v_today where key = r.key;
    end if;
  end loop;
end $$;

create function public.admin_preview_rule(p_rule text)
returns table (kind text, recipient text, detail text, status text)
language plpgsql stable security definer set search_path = public as $$
declare v_g gym_settings;
begin
  perform assert_admin();
  select * into v_g from gym_settings where id = 1;
  return query
    select c.kind, c.subject,
           case when c.kind = 'task' then c.task_title
                else render_template(
                       case when coalesce(m.language, l.language, 'en') = 'hi' then t.body_hi else t.body_en end,
                       jsonb_build_object('name', c.subject, 'gym_name', v_g.gym_name, 'member_code', m.member_code,
                                          'pay_link', '[payment link]') || c.vars) end,
           case when c.kind = 'task' then 'new_task'
                when c.member_id is null and c.lead_id is null and v_g.admin_whatsapp is null then 'no_phone'
                when (c.member_id is not null or c.lead_id is not null) and not coalesce(m.whatsapp_opt_in, l.whatsapp_opt_in, false) then 'no_opt_in'
                else 'will_send' end
    from automation_candidates(p_rule) c
    left join members m on m.id = c.member_id
    left join leads l on l.id = c.lead_id
    left join message_templates t on t.key = c.template_key
    where not exists (select 1 from tasks k where c.kind = 'task' and k.dedupe_key = c.dedupe_key)
      and not exists (select 1 from message_logs g where c.kind = 'message' and g.dedupe_key = c.dedupe_key);
end $$;

create function public.admin_run_rule(p_rule text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform assert_admin();
  return run_rule(p_rule, 'manual');
end $$;

-- ---------------------------------------------------------------- event triggers

create function public.rule_enabled(p_rule text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select enabled from automation_rules where key = p_rule), false)
$$;

create function public.tg_member_welcome() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.source <> 'import' and rule_enabled('welcome') then
    -- A messaging problem must never stop a registration.
    begin
      perform enqueue_message('welcome', 'welcome', 'welcome:' || new.id, new.id);
    exception when others then
      insert into automation_logs (rule_key, trigger, ok, error, finished_at)
      values ('welcome', 'event', false, sqlerrm, clock_timestamp());
    end;
  end if;
  return null;
end $$;

create trigger members_welcome after insert on public.members
  for each row execute function public.tg_member_welcome();

create function public.tg_referral_converted() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'converted' and (tg_op = 'INSERT' or old.status <> 'converted') and rule_enabled('referral_thanks') then
    begin
      perform enqueue_message('referral_thanks', 'referral_thanks', 'referral:' || new.id, new.referrer_id,
                              p_vars => jsonb_build_object('friend', new.referred_name));
    exception when others then
      insert into automation_logs (rule_key, trigger, ok, error, finished_at)
      values ('referral_thanks', 'event', false, sqlerrm, clock_timestamp());
    end;
  end if;
  return null;
end $$;

create trigger referrals_converted after insert or update on public.referrals
  for each row execute function public.tg_referral_converted();

-- A member added at the desk with a referrer converts that referral too.
create function public.tg_member_referral() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.referred_by is not null and new.source = 'manual' then
    insert into referrals (referrer_id, referred_name, referred_phone, member_id, status, converted_at)
    values (new.referred_by, new.full_name, new.phone, new.id, 'converted', now())
    on conflict (referrer_id, referred_phone)
    do update set member_id = excluded.member_id, status = 'converted', converted_at = now();
  end if;
  return null;
end $$;

create trigger members_referral after insert on public.members
  for each row execute function public.tg_member_referral();

create function public.cancel_pending_messages(p_member uuid, p_template text, p_reason text) returns void
language sql security definer set search_path = public as $$
  update message_logs set status = 'cancelled', error = p_reason
  where member_id = p_member and template_key = p_template and status in ('queued', 'manual')
$$;

create function public.tg_renewed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform cancel_pending_messages(new.member_id, 'renewal', 'renewed');
  return null;
end $$;

create trigger memberships_renewed after insert on public.memberships
  for each row execute function public.tg_renewed();

create function public.tg_paid() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_due numeric;
begin
  select due into v_due from membership_balances where id = new.membership_id;
  -- Any payment makes a queued reminder's amount wrong; a later run sends the new balance.
  update message_logs set status = 'cancelled', error = 'payment_received'
  where membership_id = new.membership_id and template_key = 'payment_due' and status in ('queued', 'manual');
  if v_due = 0 then
    update tasks set status = 'done', completed_at = now()
    where dedupe_key = 'payment_task:' || new.membership_id and status = 'open';
  end if;
  return null;
end $$;

create trigger payments_paid after insert on public.payments
  for each row execute function public.tg_paid();

create function public.tg_membership_cancelled() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.cancelled_at is not null and old.cancelled_at is null then
    update message_logs set status = 'cancelled', error = 'membership_cancelled'
    where membership_id = new.id and status in ('queued', 'manual');
    update tasks set status = 'cancelled' where dedupe_key = 'payment_task:' || new.id and status = 'open';
  end if;
  return null;
end $$;

create trigger memberships_cancelled after update on public.memberships
  for each row execute function public.tg_membership_cancelled();

create function public.tg_visited() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update members set last_visit_on = greatest(last_visit_on, new.day) where id = new.member_id;
  update tasks set status = 'done', completed_at = now()
  where member_id = new.member_id and type = 'inactive_member' and status = 'open';
  perform cancel_pending_messages(new.member_id, 'inactive', 'member_returned');
  return null;
end $$;

create trigger attendance_visited after insert on public.attendance
  for each row execute function public.tg_visited();

-- ---------------------------------------------------------------- dispatcher (service role only)

create function public.claim_messages(p_limit int default 20)
returns table (id uuid, to_phone text, params jsonb, wa_name text, wa_lang text, body text, attempts int)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_g gym_settings; v_now time := (now() at time zone 'Asia/Kolkata')::time; v_sent int; v_window boolean;
begin
  select * into v_g from gym_settings g where g.id = 1;

  -- A send that never reported back may have reached WhatsApp, so it is not repeated automatically.
  update message_logs set status = 'failed', error = 'delivery_unknown'
  where status = 'sending' and locked_at < now() - interval '10 minutes';

  update message_logs ml set status = 'skipped', error = 'no_opt_in'
  from members m
  where ml.member_id = m.id and ml.status = 'queued' and not m.whatsapp_opt_in;

  select count(*) into v_sent from message_logs
  where status in ('sending', 'sent', 'delivered', 'read')
    and (coalesce(sent_at, locked_at) at time zone 'Asia/Kolkata')::date = today_ist();
  v_window := v_now between v_g.send_window_start and v_g.send_window_end;

  return query
    with picked as (
      select q.id from message_logs q
      where q.status = 'queued' and q.next_attempt_at <= now()
        -- The owner's own summary is exempt from the member-facing send window.
        and (v_window or q.template_key = 'daily_summary')
      order by q.next_attempt_at
      limit greatest(least(p_limit, v_g.daily_message_cap - v_sent), 0)
      for update skip locked
    ), claimed as (
      update message_logs u set status = 'sending', attempts = u.attempts + 1, locked_at = now()
      from picked where u.id = picked.id
      returning u.*
    )
    select c.id, c.to_phone, c.params, t.wa_name,
           case when c.language = 'hi' then t.wa_lang_hi else t.wa_lang_en end, c.body, c.attempts
    from claimed c join message_templates t on t.key = c.template_key;
end $$;

create function public.finish_message(
  p_id uuid, p_ok boolean, p_provider_id text default null, p_error text default null, p_retry boolean default false
) returns void language sql security definer set search_path = public as $$
  update message_logs set
    status = case when p_ok then 'sent'::message_status
                  when p_retry and attempts < 4 then 'queued'::message_status
                  else 'failed'::message_status end,
    provider_id = coalesce(p_provider_id, provider_id),
    sent_at = case when p_ok then now() else sent_at end,
    error = case when p_ok then null else left(p_error, 500) end,
    next_attempt_at = case when p_retry and not p_ok
                           then now() + make_interval(mins => (array[5, 30, 120, 120])[least(greatest(attempts, 1), 4)])
                           else next_attempt_at end,
    locked_at = null
  where id = p_id and status = 'sending'
$$;

-- Used when the Edge Function has no WhatsApp credentials: the message is handed to a person.
create function public.release_to_manual(p_id uuid) returns void
language sql security definer set search_path = public as $$
  update message_logs set status = 'manual', attempts = 0, locked_at = null, error = 'whatsapp_not_configured'
  where id = p_id and status = 'sending'
$$;

create function public.apply_delivery_status(p_provider_id text, p_status text, p_error text default null) returns void
language sql security definer set search_path = public as $$
  update message_logs set
    status = case
      when p_status = 'failed' and status in ('sending', 'sent') then 'failed'::message_status
      when p_status = 'delivered' and status in ('sending', 'sent') then 'delivered'::message_status
      when p_status = 'read' and status in ('sending', 'sent', 'delivered') then 'read'::message_status
      else status end,
    delivered_at = case when p_status in ('delivered', 'read') then coalesce(delivered_at, now()) else delivered_at end,
    read_at = case when p_status = 'read' then coalesce(read_at, now()) else read_at end,
    error = case when p_status = 'failed' then left(p_error, 500) else error end
  where provider_id = p_provider_id
$$;

create function public.opt_out_phone(p_phone text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update members set whatsapp_opt_in = false where phone = p_phone;
  update leads set whatsapp_opt_in = false where phone = p_phone;
  update message_logs set status = 'cancelled', error = 'opted_out' where to_phone = p_phone and status in ('queued', 'manual');
end $$;

create function public.admin_message_action(p_id uuid, p_action text) returns void
language plpgsql security definer set search_path = public as $$
declare v_api boolean;
begin
  perform assert_admin();
  select whatsapp_api_enabled into v_api from gym_settings where id = 1;
  if p_action = 'manual_sent' then
    update message_logs set status = 'manual_sent', sent_at = now(), error = null
    where id = p_id and status in ('manual', 'failed');
  elsif p_action = 'retry' then
    update message_logs ml set
      status = case when v_api and coalesce(t.wa_name, '') <> '' then 'queued'::message_status else 'manual'::message_status end,
      attempts = 0, next_attempt_at = now(), error = null, provider_id = null
    from message_templates t
    where t.key = ml.template_key and ml.id = p_id and ml.status = 'failed';
  elsif p_action = 'cancel' then
    update message_logs set status = 'cancelled' where id = p_id and status in ('queued', 'manual', 'failed');
  else
    raise exception 'unknown_action';
  end if;
end $$;
