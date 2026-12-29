-- Behaviour tests. Everything runs in one transaction and is rolled back at the end.
begin;

create function pg_temp.ok(cond boolean, label text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'FAIL: %', label; end if;
  raise notice 'ok - %', label;
end $$;

create function pg_temp.fails(sql text, expected text, label text) returns void language plpgsql as $$
begin
  begin
    execute sql;
  exception when others then
    if sqlerrm ilike '%' || expected || '%' then raise notice 'ok - %', label; return; end if;
    raise exception 'FAIL: % (got: %)', label, sqlerrm;
  end;
  raise exception 'FAIL: % (statement succeeded)', label;
end $$;

create function pg_temp.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function pg_temp.logout() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

-- ------------------------------------------------------------ fixtures
insert into auth.users (id, instance_id, aud, role, email)
select id::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', email
from (values ('a0000000-0000-0000-0000-000000000001', 'admin@t.local'),
             ('a0000000-0000-0000-0000-000000000002', 'trainer@t.local'),
             ('a0000000-0000-0000-0000-000000000003', 'member@t.local')) v(id, email);
insert into profiles (id, role, full_name) values
  ('a0000000-0000-0000-0000-000000000001', 'admin', 'Test Admin'),
  ('a0000000-0000-0000-0000-000000000002', 'trainer', 'Test Trainer'),
  ('a0000000-0000-0000-0000-000000000003', 'member', 'Asha Test');
insert into trainers (id, profile_id, full_name) values
  ('b0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', 'Test Trainer');
update membership_plans set price = 1000 where duration_months = 1;
update gym_settings set admin_whatsapp = '919000000000', app_url = 'https://example.test';
update automation_rules set enabled = true;

insert into members (id, full_name, phone, profile_id, trainer_id, whatsapp_opt_in, dob) values
  ('c0000000-0000-0000-0000-000000000001', 'Asha Test', '919000000001',
   'a0000000-0000-0000-0000-000000000003', 'b0000000-0000-0000-0000-000000000001', true, today_ist() - interval '25 years'),
  ('c0000000-0000-0000-0000-000000000002', 'Bala Test', '919000000002', null, null, false, null);

select pg_temp.ok((select count(*) = 1 from message_logs where dedupe_key = 'welcome:c0000000-0000-0000-0000-000000000001'),
  'welcome message is created on registration');
select pg_temp.ok((select status = 'skipped' and error = 'no_opt_in' from message_logs
  where dedupe_key = 'welcome:c0000000-0000-0000-0000-000000000002'), 'no consent means nothing is sent');
select pg_temp.ok((select member_code like 'FW-%' and length(member_code) >= 7 from members limit 1), 'member code format');

-- ------------------------------------------------------------ admin money flow
select pg_temp.login('a0000000-0000-0000-0000-000000000001');

select pg_temp.fails($$select add_membership('c0000000-0000-0000-0000-000000000001',
  (select id from membership_plans where duration_months = 12))$$, 'plan_price_not_set', 'unpriced plan cannot be sold');

select add_membership('c0000000-0000-0000-0000-000000000001',
  (select id from membership_plans where duration_months = 1), null, 100, 400, 'cash');
select pg_temp.ok((select due = 500 and paid = 400 from membership_balances
  where member_id = 'c0000000-0000-0000-0000-000000000001'), 'partial payment leaves the right balance');
select pg_temp.ok((select membership_end = (today_ist() + interval '1 month')::date - 1 from members
  where id = 'c0000000-0000-0000-0000-000000000001'), 'membership end date is derived onto the member');

select pg_temp.fails($$select record_payment((select id from memberships limit 1), 501, 'upi')$$,
  'overpayment', 'overpayment is rejected');
select pg_temp.fails($$update payments set amount = 1$$, 'permission denied', 'admin cannot edit a payment');
select pg_temp.fails($$delete from payments$$, 'permission denied', 'admin cannot delete a payment');
select pg_temp.fails($$insert into payments (member_id, membership_id, amount, method)
  select member_id, id, 1, 'cash' from memberships limit 1$$, 'permission denied', 'no direct payment insert');
select pg_temp.fails($$select void_payment((select id from payments limit 1), '')$$, 'reason_required', 'void needs a reason');

select void_payment((select id from payments limit 1), 'wrong entry');
select pg_temp.ok((select due = 900 from membership_balances
  where member_id = 'c0000000-0000-0000-0000-000000000001'), 'void restores the balance');
select record_payment((select id from memberships limit 1), 900, 'upi', 'TXN1');
select pg_temp.ok((select due = 0 from membership_balances
  where member_id = 'c0000000-0000-0000-0000-000000000001'), 'full payment clears the due');

-- early renewal and freeze
select add_membership('c0000000-0000-0000-0000-000000000001',
  (select id from membership_plans where duration_months = 1));
select pg_temp.ok((select count(*) = 2 and max(start_date) = (select min(end_date) from memberships) + 1 from memberships),
  'early renewal starts after the current membership');

create temp table before_freeze as select id, start_date, end_date from memberships;
select freeze_membership((select id from memberships order by start_date limit 1), today_ist(), 5, 'travel');
select pg_temp.ok((select bool_and(m.end_date = b.end_date + 5) from memberships m join before_freeze b using (id)),
  'freeze extends this and the following membership');
select pg_temp.ok((select frozen_until = today_ist() + 4 from members where id = 'c0000000-0000-0000-0000-000000000001'),
  'member shows as frozen');
select pg_temp.ok((select (check_in(null, 'c0000000-0000-0000-0000-000000000001') ->> 'code') = 'frozen'),
  'frozen member cannot check in');
select pg_temp.fails($$select freeze_membership((select id from memberships order by start_date limit 1),
  today_ist() + 10, 26)$$, 'freeze_limit', 'freeze limit is enforced');
select end_freeze((select id from membership_freezes limit 1));
select pg_temp.ok((select bool_and(m.end_date = b.end_date and m.start_date = b.start_date)
  from memberships m join before_freeze b using (id)), 'ending a freeze on day one restores the dates');

select pg_temp.ok((select (check_in((select qr_token from members where id = 'c0000000-0000-0000-0000-000000000001'))
  ->> 'code') = 'checked_in'), 'QR check-in works');
select pg_temp.ok((select (check_in(null, 'c0000000-0000-0000-0000-000000000001') ->> 'code') = 'already_in'),
  'double scan does not check out');
select pg_temp.ok((select (check_in(null, 'c0000000-0000-0000-0000-000000000002') ->> 'code') = 'no_membership'),
  'member without a plan is refused');
select pg_temp.ok((select (dashboard_stats() ->> 'total_members')::int = 2), 'dashboard stats');

savepoint imp;
select import_member(jsonb_build_object('name', 'Imported One', 'phone', '919000000099', 'paid', 300, 'due', 200,
  'end_date', today_ist() + 10, 'consent', true,
  'plan_id', (select id from membership_plans where duration_months = 1)));
select pg_temp.ok((select paid = 300 and due = 200 and end_date = today_ist() + 10 from membership_balances
  where member_id = (select id from members where phone = '919000000099')), 'import keeps money and dates');
select pg_temp.fails($$select import_member(jsonb_build_object('name','Dup','phone','919000000099'))$$,
  'duplicate', 'import rejects a repeated phone number');
rollback to savepoint imp;

-- ------------------------------------------------------------ row level security
select pg_temp.logout();
select pg_temp.login('a0000000-0000-0000-0000-000000000002');
select pg_temp.ok((select count(*) = 1 from members), 'trainer sees only assigned members');
select pg_temp.ok((select count(*) = 0 from payments), 'trainer sees no payments');
select pg_temp.ok((select count(*) = 0 from memberships), 'trainer sees no prices');
select pg_temp.ok((select count(*) = 0 from message_logs), 'trainer sees no message logs');
select pg_temp.ok((select (check_in(null, 'c0000000-0000-0000-0000-000000000001') ->> 'due') is null),
  'trainer check-in does not reveal dues');
select pg_temp.fails($$select add_membership('c0000000-0000-0000-0000-000000000001',
  (select id from membership_plans where duration_months = 1))$$, 'forbidden', 'trainer cannot sell memberships');
select pg_temp.fails($$select dashboard_stats()$$, 'forbidden', 'trainer cannot read gym finances');
select pg_temp.fails($$insert into workout_plans (member_id, trainer_id, title) values
  ('c0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000001', 'x')$$,
  'row-level security', 'trainer cannot write plans for other members');

select pg_temp.logout();
select pg_temp.login('a0000000-0000-0000-0000-000000000003');
select pg_temp.ok((select count(*) = 1 from members), 'member sees only themselves');
select pg_temp.ok((select count(*) = 2 from payments), 'member sees own payments');
select pg_temp.ok((select count(*) = 1 from profiles), 'member sees only own profile');
select pg_temp.ok((select count(*) = 0 from gym_settings) and public_gym_info() ->> 'gym_name' = 'Fitness Warrior',
  'member sees only public gym details');
select pg_temp.ok((select count(*) = 0 from leads) and (select count(*) = 0 from tasks), 'member sees no CRM data');
select pg_temp.fails($$update members set full_name = 'x'$$ || ' returning (select 1/0)', 'division', 'unused') where false;
update members set full_name = 'Hacked';
select pg_temp.ok((select full_name = 'Asha Test' from members), 'member cannot edit the member record');
select pg_temp.fails($$update profiles set role = 'admin'$$ || ' where id = auth.uid() returning 1/0', 'division', 'x') where false;
update profiles set role = 'admin';
select pg_temp.ok((select role = 'member' from profiles), 'member cannot promote themselves');
select pg_temp.fails($$select record_payment((select id from memberships limit 1), 1, 'cash')$$,
  'forbidden', 'member cannot record a payment');
select pg_temp.fails($$select check_in(null, 'c0000000-0000-0000-0000-000000000001')$$,
  'forbidden', 'member cannot mark own attendance');
select pg_temp.fails($$select run_due_automations()$$, 'permission denied', 'member cannot run automations');
select pg_temp.fails($$select * from claim_messages(5)$$, 'permission denied', 'member cannot read the send queue');
select pg_temp.fails($$select admin_preview_rule('renewal')$$, 'forbidden', 'member cannot preview automations');
select pg_temp.ok((select count(*) >= 1 from notifications), 'member gets in-app notifications');

select pg_temp.logout();
select set_config('role', 'anon', true);
select pg_temp.fails($$select * from members$$, 'permission denied', 'anonymous cannot read members');
select pg_temp.ok((select pay_info(gen_random_uuid()) is null), 'unknown payment token reveals nothing');
select pg_temp.fails($$select check_in(null, gen_random_uuid())$$, 'permission denied', 'anonymous cannot check in');
select pg_temp.logout();

-- ------------------------------------------------------------ automations
delete from attendance;
insert into members (id, full_name, phone, whatsapp_opt_in, source) values
  ('c0000000-0000-0000-0000-000000000003', 'Chand Test', '919000000003', true, 'import');
update members set last_visit_on = null, joined_on = today_ist() - 300;
select pg_temp.ok((select count(*) = 0 from automation_candidates('inactive')),
  'members imported today are not reported as inactive');
update members set joined_on = today_ist() - 30, created_at = now() - interval '30 days';
select pg_temp.ok((select count(*) = 0 from message_logs where member_id = 'c0000000-0000-0000-0000-000000000003'),
  'imported members get no welcome blast');

insert into memberships (member_id, plan_id, plan_name, start_date, end_date, price, created_at)
select 'c0000000-0000-0000-0000-000000000003', id, name, today_ist() - 27, today_ist() + 2, 1000, now() - interval '12 days'
from membership_plans where duration_months = 1;

select pg_temp.ok((select (run_rule('renewal') ->> 'created')::int = 1), 'renewal reminder is queued');
select pg_temp.ok((select dedupe_key like '%:3' and status = 'manual' and body like '%days left: 2%'
  from message_logs where template_key = 'renewal'), 'missed day is caught up with the true days left');
select pg_temp.ok((select (run_rule('renewal') ->> 'created')::int = 0), 'running twice does not duplicate');

select pg_temp.ok((select (run_rule('payment') ->> 'created')::int = 2), 'payment reminder and collection task');
select pg_temp.ok((select body like '%https://example.test/pay/%' and body like '%1000.00%'
  from message_logs where template_key = 'payment_due'), 'reminder has the amount and pay link');
select pg_temp.ok((select (pay_info(pay_token) ->> 'due')::numeric = 1000 from memberships
  where member_id = 'c0000000-0000-0000-0000-000000000003'), 'pay page shows the balance');

insert into payments (member_id, membership_id, amount, method)
select member_id, id, 1000, 'upi' from memberships where member_id = 'c0000000-0000-0000-0000-000000000003';
select pg_temp.ok((select status = 'cancelled' from message_logs where template_key = 'payment_due'),
  'payment cancels the pending reminder');
select pg_temp.ok((select status = 'done' from tasks where type = 'payment_followup'), 'payment closes the task');
select pg_temp.ok((select (run_rule('payment') ->> 'created')::int = 0), 'no reminder after payment');

select pg_temp.ok((select (run_rule('inactive') ->> 'created')::int >= 2), 'inactive member raises a task and message');
insert into attendance (member_id) values ('c0000000-0000-0000-0000-000000000003');
select pg_temp.ok((select status = 'done' from tasks
  where type = 'inactive_member' and member_id = 'c0000000-0000-0000-0000-000000000003'), 'a visit closes the alert');

insert into memberships (member_id, plan_id, plan_name, start_date, end_date, price)
select 'c0000000-0000-0000-0000-000000000003', id, name, today_ist() + 3, today_ist() + 32, 1000
from membership_plans where duration_months = 1;
select pg_temp.ok((select status = 'cancelled' and error = 'renewed' from message_logs where template_key = 'renewal'),
  'renewal cancels the pending reminder');
select pg_temp.ok((select (run_rule('renewal') ->> 'matched')::int = 0), 'renewed member is not reminded');

select pg_temp.ok((select (run_rule('birthday') ->> 'created')::int = 1), 'birthday greeting');
select pg_temp.ok((select (run_rule('birthday') ->> 'created')::int = 0), 'one greeting per year');

insert into leads (id, full_name, phone, status, created_at, referred_by) values
  ('d0000000-0000-0000-0000-000000000001', 'Lead One', '919000000011', 'new', now() - interval '2 days',
   'c0000000-0000-0000-0000-000000000001');
insert into leads (full_name, phone, status, trial_date) values ('Lead Two', '919000000012', 'trial', today_ist() - 1);
select pg_temp.ok((select (run_rule('lead_followup') ->> 'created')::int = 2), 'uncontacted lead and missed trial tasks');
select convert_lead('d0000000-0000-0000-0000-000000000001') from (select set_config('request.jwt.claims',
  '{"role":"service_role"}', true)) s;
select set_config('request.jwt.claims', '', true);
select pg_temp.ok((select status = 'converted' from referrals), 'referral conversion is recorded');
update leads set trainer_id = 'b0000000-0000-0000-0000-000000000001' where full_name = 'Lead Two';
select pg_temp.login('a0000000-0000-0000-0000-000000000002');
update leads set notes = 'called twice' where full_name = 'Lead Two';
select pg_temp.ok((select notes = 'called twice' from leads where full_name = 'Lead Two'), 'trainer can log follow-up');
select pg_temp.fails($$update leads set phone = '919000000055' where full_name = 'Lead Two'$$, 'forbidden',
  'trainer cannot change a lead phone');
select pg_temp.fails($$update leads set whatsapp_opt_in = true where full_name = 'Lead Two'$$, 'forbidden',
  'trainer cannot grant consent');
select pg_temp.logout();
select pg_temp.ok((select count(*) = 1 from message_logs where template_key = 'referral_thanks'), 'referrer is thanked once');
select pg_temp.ok((select count(*) = 2 from lead_history where lead_id = 'd0000000-0000-0000-0000-000000000001'),
  'lead history is kept');
select pg_temp.ok((select status = 'done' from tasks where dedupe_key = 'lead_new:d0000000-0000-0000-0000-000000000001'),
  'status change closes the follow-up');

select pg_temp.ok((select (run_rule('daily_summary') ->> 'created')::int = 1), 'daily summary');
select pg_temp.ok((select to_phone = '919000000000' and body like '%Collection: Rs 1900%' from message_logs
  where template_key = 'daily_summary'), 'summary totals exclude voided money');

update automation_rules set run_time = '00:00', last_run_on = null;
select run_due_automations();
select pg_temp.ok((select bool_and(last_run_on = today_ist()) from automation_rules), 'scheduler runs every due rule');
select pg_temp.ok((select count(*) = 0 from automation_logs where not ok), 'no rule reported an error');

-- ------------------------------------------------------------ dispatcher
update message_logs set status = 'cancelled' where status in ('manual', 'queued');
update gym_settings set whatsapp_api_enabled = true, send_window_start = '00:00', send_window_end = '23:59:59';
select enqueue_message('birthday', 'birthday', 't:1', 'c0000000-0000-0000-0000-000000000001');
select enqueue_message('birthday', 'birthday', 't:2', 'c0000000-0000-0000-0000-000000000003');
select pg_temp.ok((select not enqueue_message('birthday', 'birthday', 't:1', 'c0000000-0000-0000-0000-000000000001')),
  'dedupe key blocks a second copy');

update gym_settings set daily_message_cap = 0;
select pg_temp.ok((select count(*) = 0 from claim_messages(10)), 'daily cap is respected');
update gym_settings set daily_message_cap = 100;

create temp table claimed as select * from claim_messages(10);
select pg_temp.ok((select count(*) = 2 and bool_and(wa_name = 'fw_birthday') from claimed), 'dispatcher claims queued messages');
select pg_temp.ok((select count(*) = 0 from claim_messages(10)), 'a claimed message is not handed out twice');

select finish_message((select id from message_logs where dedupe_key = 't:1'), false, null, 'http 500', true);
select pg_temp.ok((select status = 'queued' and next_attempt_at > now() + interval '4 minutes' from message_logs
  where dedupe_key = 't:1'), 'temporary failure is retried with a delay');
select finish_message((select id from message_logs where dedupe_key = 't:2'), true, 'wamid.T2');
select apply_delivery_status('wamid.T2', 'read');
select apply_delivery_status('wamid.T2', 'delivered');
select pg_temp.ok((select status = 'read' and delivered_at is not null from message_logs where dedupe_key = 't:2'),
  'delivery status never moves backwards');

update message_logs set next_attempt_at = now() where dedupe_key = 't:1';
select count(*) from claim_messages(10);
update message_logs set locked_at = now() - interval '20 minutes' where dedupe_key = 't:1';
select count(*) from claim_messages(10);
select pg_temp.ok((select status = 'failed' and error = 'delivery_unknown' from message_logs where dedupe_key = 't:1'),
  'a lost send is not repeated automatically');

select opt_out_phone('919000000001');
select pg_temp.ok((select not whatsapp_opt_in from members where id = 'c0000000-0000-0000-0000-000000000001'),
  'STOP removes consent');

rollback;
