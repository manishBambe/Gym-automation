-- Row Level Security and privileges. Nothing is reachable unless granted here.

do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- ---------------------------------------------------------------- policies

create policy roles_read on public.roles for select to authenticated using (true);

create policy profiles_read on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());
create policy profiles_admin_update on public.profiles for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Members get the public fields through public_gym_info(); the rest is staff only.
create policy settings_read on public.gym_settings for select to authenticated using (public.is_staff());
create policy settings_write on public.gym_settings for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy trainers_admin on public.trainers for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy trainers_read on public.trainers for select to authenticated using (
  (profile_id = auth.uid() and public.app_role() = 'trainer')
  or id = (select m.trainer_id from public.members m where m.id = public.my_member_id()));

create policy members_admin on public.members for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy members_trainer on public.members for select to authenticated using (trainer_id = public.my_trainer_id());
create policy members_self on public.members for select to authenticated using (id = public.my_member_id());

create policy events_admin on public.member_events for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy plans_read on public.membership_plans for select to authenticated using (public.app_role() is not null);
create policy plans_admin on public.membership_plans for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Money is written only through the functions, never directly.
create policy memberships_read on public.memberships for select to authenticated
  using (public.is_admin() or member_id = public.my_member_id());
create policy payments_read on public.payments for select to authenticated
  using (public.is_admin() or member_id = public.my_member_id());
create policy freezes_read on public.membership_freezes for select to authenticated
  using (public.is_admin() or member_id = public.my_member_id());

create policy leads_admin on public.leads for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy leads_trainer_read on public.leads for select to authenticated using (trainer_id = public.my_trainer_id());
create policy leads_trainer_update on public.leads for update to authenticated
  using (trainer_id = public.my_trainer_id()) with check (trainer_id = public.my_trainer_id());

create policy lead_history_read on public.lead_history for select to authenticated using (
  public.is_admin() or exists (select 1 from public.leads l where l.id = lead_id and l.trainer_id = public.my_trainer_id()));

create policy referrals_admin on public.referrals for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy referrals_self on public.referrals for select to authenticated using (referrer_id = public.my_member_id());

create policy attendance_read on public.attendance for select to authenticated using (
  public.is_admin() or member_id = public.my_member_id() or public.trainer_has_member(member_id));

create policy workouts_admin on public.workout_plans for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy workouts_trainer on public.workout_plans for all to authenticated
  using (public.trainer_has_member(member_id))
  with check (public.trainer_has_member(member_id) and trainer_id = public.my_trainer_id());
create policy workouts_self on public.workout_plans for select to authenticated using (member_id = public.my_member_id());

create policy progress_admin on public.progress_entries for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy progress_trainer on public.progress_entries for all to authenticated
  using (public.trainer_has_member(member_id)) with check (public.trainer_has_member(member_id));
create policy progress_self on public.progress_entries for select to authenticated using (member_id = public.my_member_id());

create policy tasks_admin on public.tasks for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy tasks_trainer_read on public.tasks for select to authenticated
  using (assigned_to = auth.uid() and public.app_role() = 'trainer');
create policy tasks_trainer_update on public.tasks for update to authenticated
  using (assigned_to = auth.uid() and public.app_role() = 'trainer')
  with check (assigned_to = auth.uid());

create policy rules_admin on public.automation_rules for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy templates_admin on public.message_templates for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy automation_logs_read on public.automation_logs for select to authenticated using (public.is_admin());
create policy message_logs_read on public.message_logs for select to authenticated using (public.is_admin());
create policy audit_read on public.audit_log for select to authenticated using (public.is_admin());

create policy notifications_read on public.notifications for select to authenticated using (profile_id = auth.uid());
create policy notifications_update on public.notifications for update to authenticated
  using (profile_id = auth.uid()) with check (profile_id = auth.uid());

-- ---------------------------------------------------------------- grants

grant select on public.roles, public.profiles, public.gym_settings, public.trainers, public.members,
  public.member_events, public.membership_plans, public.memberships, public.membership_freezes,
  public.payments, public.membership_balances, public.leads, public.lead_history, public.referrals,
  public.attendance, public.workout_plans, public.progress_entries, public.tasks, public.automation_rules,
  public.message_templates, public.automation_logs, public.message_logs, public.notifications,
  public.audit_log to authenticated;

grant update (role, full_name, phone, is_active, must_change_password) on public.profiles to authenticated;
grant update on public.gym_settings to authenticated;
grant insert, update on public.trainers to authenticated;
-- Derived columns, codes and QR tokens cannot be written by hand.
grant insert (full_name, phone, email, gender, dob, address, emergency_contact, trainer_id, language,
              whatsapp_opt_in, opt_in_source, joined_on, source, referred_by) on public.members to authenticated;
grant update (full_name, phone, email, gender, dob, address, emergency_contact, trainer_id, language,
              whatsapp_opt_in, opt_in_source, referred_by, archived_at, profile_id) on public.members to authenticated;
grant insert, update on public.membership_plans to authenticated;
grant insert, update, delete on public.leads to authenticated;
grant insert, update, delete on public.workout_plans, public.progress_entries, public.tasks to authenticated;
grant insert on public.member_events to authenticated;
grant update (enabled, config, run_time, updated_at) on public.automation_rules to authenticated;
grant update (title_en, title_hi, body_en, body_hi, wa_name, wa_lang_en, wa_lang_hi) on public.message_templates to authenticated;
grant update (read_at) on public.notifications to authenticated;

grant execute on function
  public.today_ist(), public.app_role(), public.is_admin(), public.is_staff(), public.my_member_id(),
  public.my_trainer_id(), public.trainer_has_member(uuid),
  public.next_member_code(),
  public.add_membership(uuid, uuid, date, numeric, numeric, public.payment_method, text),
  public.record_payment(uuid, numeric, public.payment_method, text, date),
  public.void_payment(uuid, text), public.cancel_membership(uuid, text),
  public.freeze_membership(uuid, date, int, text), public.end_freeze(uuid),
  public.check_in(uuid, uuid), public.check_out(uuid), public.convert_lead(uuid),
  public.dashboard_stats(), public.revenue_by_month(int), public.attendance_by_day(int),
  public.admin_preview_rule(text), public.admin_run_rule(text), public.admin_message_action(uuid, text),
  public.public_gym_info(), public.pay_info(uuid), public.import_member(jsonb)
to authenticated;

grant execute on function public.public_gym_info(), public.pay_info(uuid) to anon;

-- Profile self-service is limited to these two fields.
create function public.set_my_locale(p_locale text) returns void
language sql security definer set search_path = public as $$
  update profiles set locale = p_locale where id = auth.uid() and p_locale in ('en', 'hi')
$$;
create function public.password_changed() returns void
language sql security definer set search_path = public as $$
  update profiles set must_change_password = false where id = auth.uid()
$$;
revoke execute on function public.set_my_locale(text), public.password_changed() from public, anon;
grant execute on function public.set_my_locale(text), public.password_changed() to authenticated, service_role;
