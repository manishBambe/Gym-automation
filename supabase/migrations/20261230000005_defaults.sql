-- Configuration every installation needs. No sample members, leads or money.

insert into public.roles (key, name_en, name_hi) values
  ('admin', 'Admin', 'एडमिन'), ('trainer', 'Trainer', 'ट्रेनर'), ('member', 'Member', 'मेंबर');

insert into public.gym_settings (id) values (1);

-- Prices are deliberately zero: a membership cannot be sold until the owner sets them.
insert into public.membership_plans (name, duration_months) values
  ('Monthly', 1), ('Quarterly', 3), ('Half-yearly', 6), ('Yearly', 12);

insert into public.automation_rules (key, enabled, config, run_time) values
  ('welcome',         false, '{}', '10:00'),
  ('renewal',         false, '{"days_before": [7, 3, 1]}', '10:00'),
  ('payment',         false, '{"every_days": 3, "max_reminders": 5, "task_after_days": 10}', '11:00'),
  ('inactive',        false, '{"days": 7, "send_message": true}', '11:00'),
  ('lead_followup',   true,  '{"hours": 24, "send_trial_message": false}', '09:00'),
  ('birthday',        false, '{}', '09:30'),
  ('referral_thanks', false, '{}', '10:00'),
  ('daily_summary',   false, '{}', '21:00');

insert into public.message_templates (key, title_en, title_hi, body_en, body_hi, variables, wa_name, category) values
('welcome', 'Welcome', 'स्वागत',
 'Hi {{name}}, welcome to {{gym_name}}! Your member ID is {{member_code}}. See you at the gym.',
 'नमस्ते {{name}}, {{gym_name}} में आपका स्वागत है! आपकी मेंबर ID {{member_code}} है। जिम में मिलते हैं।',
 '{name,gym_name,member_code}', 'fw_welcome', 'utility'),
('renewal', 'Membership renewal', 'मेंबरशिप रिन्यूअल',
 'Hi {{name}}, your {{plan}} membership at {{gym_name}} ends on {{end_date}} (days left: {{days_left}}). Please renew to keep training.',
 'नमस्ते {{name}}, {{gym_name}} में आपकी {{plan}} मेंबरशिप {{end_date}} को खत्म हो रही है (बचे दिन: {{days_left}})। ट्रेनिंग जारी रखने के लिए रिन्यू करें।',
 '{name,plan,gym_name,end_date,days_left}', 'fw_renewal', 'utility'),
('payment_due', 'Payment due', 'बकाया भुगतान',
 'Hi {{name}}, Rs {{amount}} is pending for your membership at {{gym_name}}. Pay here: {{pay_link}} - thank you.',
 'नमस्ते {{name}}, {{gym_name}} की आपकी मेंबरशिप के ₹{{amount}} बाकी हैं। यहाँ भुगतान करें: {{pay_link}} - धन्यवाद।',
 '{name,amount,gym_name,pay_link}', 'fw_payment_due', 'utility'),
('inactive', 'We miss you', 'आपकी याद आ रही है',
 'Hi {{name}}, we have not seen you at {{gym_name}} for {{days}} days. Come back and keep your progress going!',
 'नमस्ते {{name}}, आप {{days}} दिन से {{gym_name}} नहीं आए। वापस आइए और अपनी प्रोग्रेस जारी रखिए!',
 '{name,gym_name,days}', 'fw_inactive', 'marketing'),
('trial_missed', 'Missed trial', 'ट्रायल छूट गया',
 'Hi {{name}}, we missed you at your trial session at {{gym_name}}. Reply to pick another day.',
 'नमस्ते {{name}}, आप {{gym_name}} के ट्रायल सेशन में नहीं आ पाए। दूसरा दिन तय करने के लिए रिप्लाई करें।',
 '{name,gym_name}', 'fw_trial_missed', 'marketing'),
('birthday', 'Happy birthday', 'जन्मदिन मुबारक',
 'Happy birthday {{name}}! Everyone at {{gym_name}} wishes you a strong and healthy year.',
 'जन्मदिन मुबारक {{name}}! {{gym_name}} की तरफ से आपको सेहतमंद और मज़बूत साल की शुभकामनाएँ।',
 '{name,gym_name}', 'fw_birthday', 'marketing'),
('referral_thanks', 'Referral joined', 'रेफ़रल जुड़ गया',
 'Hi {{name}}, your friend {{friend}} has joined {{gym_name}}. Thank you for referring them!',
 'नमस्ते {{name}}, आपके दोस्त {{friend}} ने {{gym_name}} जॉइन कर लिया है। रेफ़र करने के लिए धन्यवाद!',
 '{name,friend,gym_name}', 'fw_referral_thanks', 'marketing'),
('daily_summary', 'Daily summary', 'आज का सारांश',
 'Summary for {{date}} - Visits: {{attendance}}, Collection: Rs {{collections}}, New leads: {{new_leads}}, Renewals in 7 days: {{renewals}}, Pending tasks: {{tasks}}. Open the dashboard for details.',
 '{{date}} का सारांश - हाज़िरी: {{attendance}}, कलेक्शन: ₹{{collections}}, नई लीड: {{new_leads}}, 7 दिन में रिन्यूअल: {{renewals}}, बाकी काम: {{tasks}}। पूरी जानकारी के लिए डैशबोर्ड खोलें।',
 '{date,attendance,collections,new_leads,renewals,tasks}', 'fw_daily_summary', 'utility');
