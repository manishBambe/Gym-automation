# Fitness Warrior — Gym CRM

Single-branch gym management with server-side automation. Next.js on Vercel, Supabase (Postgres, Auth, Row Level
Security, Cron, Edge Functions) and the official WhatsApp Cloud API. English and Hindi, light and dark, mobile first.

**Roles:** Admin (everything) · Trainer (assigned members and leads, attendance, workouts, tasks) · Member (own card,
payments, attendance, workout, notifications).

---

## Go live — do these in order

### 0. Before you start (cost and limits)

| Service | Note |
|---|---|
| Vercel | The free Hobby plan does not allow commercial use. A real gym needs Pro. |
| Supabase | The free plan can pause an idle project and has no automatic backups. Use Pro for live data. |
| WhatsApp | Meta charges per template message. Without it the app still works, but you press "send" yourself. |

### 1. Supabase project

Create a project at [supabase.com](https://supabase.com/dashboard) (region: **Mumbai / ap-south-1**). Then, from this folder:

```bash
npx supabase login
npx supabase link --project-ref YOUR_PROJECT_REF
npx supabase db push
```

`db push` creates the tables, security rules, default plans, message templates and the two cron jobs.

**Turn off public sign-up:** Dashboard → Authentication → Sign In / Providers → disable *Allow new users to sign up*.
Accounts are created only by the admin.

### 2. Environment variables

Copy `.env.example` to `.env.local` and fill it from Dashboard → Project Settings → API.

| Variable | Where | Secret? |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Vercel, `.env.local` | No |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Vercel, `.env.local` | No (RLS protects the data) |
| `SUPABASE_SERVICE_ROLE_KEY` | Vercel, `.env.local` | **Yes.** Server only. |

### 3. Create the owner's login

```bash
npm install
npm run create-admin -- "Owner Name" 9876543210 "a-strong-password"
```

The second value can be a username, a phone number or an email. On the live site use a password that cannot be
guessed: this account can see every member's phone number and all payments.

### 4. Deploy to Vercel

Push this repository to GitHub, then in Vercel: **Add New → Project → import the repository**. The framework is detected
automatically. Add the three variables from step 2 and deploy.

**Keep the server next to the database.** `vercel.json` sets the Vercel function region. It must match the Supabase
project's region, or every page pays for several long round trips: `bom1` for a database in Mumbai, `dub1` for Ireland.

### 5. First-time setup inside the app

The dashboard shows a checklist:

1. **Plans** — set prices (a plan with price 0 cannot be sold).
2. **Settings** — UPI ID, app web address (your Vercel URL), your WhatsApp number, gym details.
3. **Members → Import** — bring in your existing list from Excel (save as CSV).
4. **Automations** — press **Preview** on each rule, then turn it on. All message rules start **off**.

---

## Cron setup

Two jobs are created by the migration and need no action:

| Job | When | Does |
|---|---|---|
| `fw-automations` | every 15 min | expiry upkeep, auto check-out, enabled rules that are due (Asia/Kolkata) |
| `fw-dispatch` | every 5 min | calls the Edge Function when messages are queued |

`fw-dispatch` stays idle until you store its two secrets. Run once in Dashboard → SQL Editor, after step "WhatsApp" below:

```sql
select vault.create_secret('https://YOUR_PROJECT_REF.supabase.co/functions/v1/dispatch-messages', 'dispatch_url');
select vault.create_secret('THE_SAME_VALUE_AS_DISPATCH_SECRET', 'dispatch_secret');
```

Check runs with `select * from cron.job_run_details order by start_time desc limit 20;` or in the app under
**Automations → Execution log**.

## WhatsApp configuration

Until this is done, every message appears under **Messages → To send** with a Click-to-WhatsApp button. Nothing is ever
shown as sent or delivered unless it really was.

1. Create a Meta Business account and an app with the **WhatsApp** product ([developers.facebook.com](https://developers.facebook.com)).
2. Add a phone number (preferably one not used in the normal WhatsApp app) and complete business verification.
3. Create a **System User** permanent access token with `whatsapp_business_messaging`.
4. In WhatsApp Manager create the templates below, in **English (`en`)** and **Hindi (`hi`)**. Use the text shown in the
   app under **Automations → Message templates**, replacing each `{{word}}` with `{{1}}`, `{{2}}`… in the order shown
   there.

   | Template name | Category | Variables in order |
   |---|---|---|
   | `fw_welcome` | Utility | name, gym_name, member_code |
   | `fw_renewal` | Utility | name, plan, gym_name, end_date, days_left |
   | `fw_payment_due` | Utility | name, amount, gym_name, pay_link |
   | `fw_inactive` | Marketing | name, gym_name, days |
   | `fw_trial_missed` | Marketing | name, gym_name |
   | `fw_birthday` | Marketing | name, gym_name |
   | `fw_referral_thanks` | Marketing | name, friend, gym_name |
   | `fw_daily_summary` | Utility | date, attendance, collections, new_leads, renewals, tasks |

   Meta decides the final category and may change it.
5. Deploy the functions and set their secrets:

   ```bash
   npx supabase functions deploy dispatch-messages
   npx supabase functions deploy whatsapp-webhook
   npx supabase secrets set DISPATCH_SECRET=... WHATSAPP_TOKEN=... WHATSAPP_PHONE_NUMBER_ID=... \
     WHATSAPP_APP_SECRET=... WHATSAPP_VERIFY_TOKEN=...
   ```

6. In the Meta app, set the webhook to `https://YOUR_PROJECT_REF.supabase.co/functions/v1/whatsapp-webhook`, enter the
   same verify token, and subscribe to **messages**.
7. Run the Vault SQL above, then turn on **Settings → WhatsApp Cloud API is set up**.

---

## How the automations behave

- **No duplicates:** every message and task has a unique key (for example membership + "7 days").
- **Catch-up:** if a run is missed, the next run still sends the reminder with the true number of days left.
- **Stops on its own:** renewal cancels renewal reminders; a payment cancels payment reminders; a visit cancels the
  inactivity alert.
- **Retries:** temporary WhatsApp errors retry after 5, 30 and 120 minutes. If it is unknown whether a message arrived, it
  is **not** resent automatically.
- **Consent:** nothing goes to a person without recorded consent. Replying STOP removes it.
- **Limits:** send window (default 9 AM – 8 PM) and daily cap, both in Settings.

## Money rules

- Payments cannot be edited or deleted. A wrong entry is **voided** with a reason and stays visible under Reports.
- Part payment activates the membership and shows the balance.
- An early renewal starts after the current plan ends.
- A freeze pushes the end date (and any renewal already bought) forward; maximum days are set in Settings.
- The `/pay/...` link shows a UPI QR. The app cannot see whether UPI money arrived, so the admin records the payment.

## Local development

Needs Node 20.9+ and Docker.

```bash
npm install
npm run db:start          # local Supabase; prints the keys for .env.local
npm run create-admin -- "Test Owner" 9000000001 "Admin-test-123"
npm run dev
```

| Check | Command |
|---|---|
| Unit tests | `npm test` |
| Database, security and automation tests | `npm run test:db` (after `npm run db:reset`) |
| Types | `npm run typecheck` |
| Production build | `npm run build` |

`npm run db:reset` erases the **local** database only.

## Project map

```
app/            pages (app/(app) = signed-in screens) and server actions
components/     UI
lib/            auth, Supabase clients, i18n (en.ts / hi.ts), helpers
supabase/
  migrations/   schema → business rules → automation → security → defaults → cron
  functions/    dispatch-messages, whatsapp-webhook
  tests/        SQL behaviour tests
```
