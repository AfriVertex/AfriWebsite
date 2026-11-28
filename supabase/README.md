# AfriVertex Enterprise Form Delivery Pipeline (`info@afrivertexsolutions.tech`)

This directory implements the production database & email dispatch architecture for all forms on the AfriVertex website:
1. **On-Page Enterprise Brief Form** (`#onpageContactForm`)
2. **Consultation / Architect Modal Form** (`#contactForm`)
3. **Footer Newsletter Subscription Form** (`#newsletterForm`)

---

## Architecture Overview

```text
Visitor Form Submit
   │  (script.js -> Supabase RPC submit_contact_inquiry / submit_newsletter_subscription)
   ▼
PostgreSQL (RLS + Triggers)
   ├─► Stores lead/subscriber row (`contact_inquiries` / `newsletter_subscriptions`)
   └─► Renders sanitized HTML/Plain-Text & queues row in `public.email_notifications`
         │
         ▼ (Database Webhook on INSERT -> Authorization: Bearer <SERVICE_ROLE_KEY>)
Supabase Edge Function (`send-form-email`)
   ├─► Verifies caller authorization (constant-time comparison)
   ├─► Fetches authoritative row from `public.email_notifications` (prevents spoofing & duplicates)
   └─► Dispatches via your chosen Enterprise Transport -> info@afrivertexsolutions.tech
```

> **Why no raw SMTP directly inside Supabase Edge Functions?**
> Supabase's Edge Runtime blocks outbound TCP connections to standard mail ports (`25`, `465`, `587`) at the infrastructure firewall level. To deliver enterprise email reliably with **zero reliance on third-party dev tools like Resend.com**, [`send-form-email/index.ts`](file:///c:/Users/Prez/Desktop/AfriVertex/AfriWebsite/supabase/functions/send-form-email/index.ts) uses pure HTTPS (port `443`) Web Crypto / OAuth2 enterprise drivers.

---

## Step 1: Deploy the Edge Function (`send-form-email`)

In **Supabase Dashboard → Edge Functions → Deploy a new function → Via Editor**:
- Name it `send-form-email`.
- Paste the contents of [`supabase/functions/send-form-email/index.ts`](file:///c:/Users/Prez/Desktop/AfriVertex/AfriWebsite/supabase/functions/send-form-email/index.ts).
- Click **Deploy function**.

---

## Step 2: Choose ONE Enterprise Mail Transport & Set Secrets

Open **Supabase Dashboard → Edge Functions → Secrets** and add `FROM_EMAIL` plus the secrets for **whichever mail infrastructure AfriVertex uses**:

### Option A — Microsoft 365 / Exchange Online (`microsoft_graph`) *(Best if your inbox is Microsoft 365)*
- `MAIL_PROVIDER` = `microsoft_graph`
- `MS_TENANT_ID` = `<Azure AD Tenant ID>`
- `MS_CLIENT_ID` = `<App Registration Client ID>` *(with `Mail.Send` application permission + Admin Consent)*
- `MS_CLIENT_SECRET` = `<App Client Secret>`
- `MS_SENDER_EMAIL` = `info@afrivertexsolutions.tech` *(or `noreply@afrivertexsolutions.tech`)*

### Option B — Amazon SES v2 (`aws_ses`, Native AWS SigV4 — Zero SDKs) *(Best cloud infrastructure choice)*
- `MAIL_PROVIDER` = `aws_ses`
- `AWS_ACCESS_KEY_ID` = `<IAM User Access Key with ses:SendEmail>`
- `AWS_SECRET_ACCESS_KEY` = `<IAM User Secret Key>`
- `AWS_REGION` = `us-east-1` *(or your SES region)*
- `FROM_EMAIL` = `AfriVertex Website Forms <forms@afrivertexsolutions.tech>`

### Option C — Google Workspace Gmail REST API (`google_gmail`) *(Best if your inbox is Google Workspace)*
- `MAIL_PROVIDER` = `google_gmail`
- `GOOGLE_CLIENT_ID` = `<Google Cloud OAuth Client ID>`
- `GOOGLE_CLIENT_SECRET` = `<Google Cloud OAuth Client Secret>`
- `GOOGLE_REFRESH_TOKEN` = `<Authorized OAuth2 Refresh Token>`
- `FROM_EMAIL` = `AfriVertex Website Forms <info@afrivertexsolutions.tech>`

### Option D — Self-Hosted AfriVertex SMTP Bridge (`smtp_bridge`) *(Best if you host your own cPanel / Zoho / Postfix mail server)*
Run [`supabase/smtp-bridge/server.mjs`](file:///c:/Users/Prez/Desktop/AfriVertex/AfriWebsite/supabase/smtp-bridge/server.mjs) on your server (where port `465`/`587` is open), then set in Supabase Secrets:
- `MAIL_PROVIDER` = `smtp_bridge`
- `SMTP_BRIDGE_URL` = `https://mail-relay.afrivertexsolutions.tech/dispatch`
- `SMTP_BRIDGE_SECRET` = `<Long random HMAC secret matching server.mjs>`
- `FROM_EMAIL` = `AfriVertex Website Forms <info@afrivertexsolutions.tech>`

---

## Step 3: Create the Database Webhook Trigger
In **Supabase Dashboard → Database → Webhooks → Create a new hook**:
1. **Table:** `public.email_notifications`
2. **Events:** `INSERT`
3. **Type:** `Supabase Edge Functions` → select `send-form-email`
4. **HTTP Headers:** `Authorization: Bearer <YOUR_SUPABASE_SERVICE_ROLE_KEY>`

---

## Step 4: Connect Frontend (`script.js`)
Open [`script.js`](file:///c:/Users/Prez/Desktop/AfriVertex/AfriWebsite/script.js#L16-L19) and set `AFRIVERTEX_SUPABASE_CONFIG`:
- `url`: Project URL (`https://<YOUR-PROJECT-REF>.supabase.co`)
- `anonKey`: Your **anon public** key (never put `service_role` in frontend code).
