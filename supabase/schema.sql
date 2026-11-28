-- ============================================================================
-- AfriVertex Solutions — Complete Supabase Database & Email Routing Script
-- ============================================================================
-- Forms covered from index.html:
--   1. On-Page Enterprise Brief Form   (#onpageContactForm)
--   2. Modal Consultation Contact Form (#contactForm inside #contactModal)
--   3. Footer Newsletter Form          (#newsletterForm)
--
-- Destination Inbox: info@afrivertexsolutions.tech
-- Every submission to ANY form automatically creates a formatted email record
-- addressed to info@afrivertexsolutions.tech and dispatches it via pg_net /
-- Supabase Edge Function ("send-form-email").
--
-- Safe to re-run (idempotent where possible). Run in Supabase SQL Editor.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Extensions & Private Schema
-- ----------------------------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS private;

CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA extensions;
-- pg_net installs into its own "net" schema in Supabase and enables async HTTP calls from triggers
CREATE EXTENSION IF NOT EXISTS "pg_net";

-- Restrict access to private schema
REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO postgres, service_role;

-- ----------------------------------------------------------------------------
-- 2. Private Webhook / Email Dispatcher Configuration
-- ----------------------------------------------------------------------------
-- Store your Supabase Edge Function URL and shared webhook secret here
-- (never exposed via PostgREST because it lives in the private schema).
CREATE TABLE IF NOT EXISTS private.webhook_config (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  edge_function_url TEXT NOT NULL DEFAULT '',
  webhook_bearer_token TEXT NOT NULL DEFAULT '',
  destination_email TEXT NOT NULL DEFAULT 'info@afrivertexsolutions.tech',
  is_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Seed default configuration row (update after deploying Edge Function)
INSERT INTO private.webhook_config (id, destination_email, is_enabled)
VALUES (1, 'info@afrivertexsolutions.tech', FALSE)
ON CONFLICT (id) DO NOTHING;

-- Helper view/config update example (uncomment & replace placeholders after deploying Edge Function):
-- UPDATE private.webhook_config
-- SET
--   edge_function_url = 'https://<YOUR-PROJECT-REF>.supabase.co/functions/v1/send-form-email',
--   webhook_bearer_token = '<YOUR-SUPABASE-SERVICE-ROLE-OR-WEBHOOK-SECRET>',
--   destination_email = 'info@afrivertexsolutions.tech',
--   is_enabled = TRUE,
--   updated_at = NOW()
-- WHERE id = 1;

-- ----------------------------------------------------------------------------
-- 3. Utility Functions (Timestamps, HTML Escaping, Service Labels)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.escape_html(input TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN input IS NULL THEN ''
    ELSE replace(
           replace(
             replace(
               replace(
                 replace(input, '&', '&amp;'),
               '<', '&lt;'),
             '>', '&gt;'),
           '"', '&quot;'),
         '''', '&#39;')
  END;
$$;

CREATE OR REPLACE FUNCTION public.resolve_service_label(service_code TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE lower(coalesce(trim(service_code), ''))
    WHEN 'web'     THEN 'Website Development (Enterprise Portals, Next.js)'
    WHEN 'app'     THEN 'App Development (iOS, Android, Flutter)'
    WHEN 'brand'   THEN 'Branding Services & Digital Experience'
    WHEN 'data'    THEN 'Data Development, Analytics & AI'
    WHEN 'support' THEN '24/7 Tech Support & SRE Infrastructure'
    WHEN 'cloud'   THEN 'Enterprise Cloud Transformation'
    WHEN 'full'    THEN 'End-to-End Enterprise Modernization'
    WHEN 'all'     THEN 'Comprehensive Full-Stack Transformation'
    ELSE COALESCE(NULLIF(trim(service_code), ''), 'General Enterprise Inquiry')
  END;
$$;

-- ----------------------------------------------------------------------------
-- 4. Table Creation: Contact & Enterprise Brief Inquiries
--    Covers Form #1 (#onpageContactForm) and Form #2 (#contactForm Modal)
-- ----------------------------------------------------------------------------
CREATE SEQUENCE IF NOT EXISTS public.inquiry_ticket_seq
  START WITH 100001
  INCREMENT BY 1;

CREATE TABLE IF NOT EXISTS public.contact_inquiries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_number TEXT NOT NULL UNIQUE DEFAULT ('AFV-' || nextval('public.inquiry_ticket_seq')::TEXT),

  -- Identifies which form on index.html captured this lead
  form_source TEXT NOT NULL DEFAULT 'modal_contact_form'
    CHECK (form_source IN ('onpage_contact_form', 'modal_contact_form')),

  -- Form inputs from #onpageContactForm & #contactForm
  full_name TEXT NOT NULL
    CHECK (char_length(trim(full_name)) >= 2 AND char_length(full_name) <= 200),
  email TEXT NOT NULL
    CHECK (email ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$'),
  company TEXT
    CHECK (company IS NULL OR char_length(company) <= 200),
  service_interest TEXT NOT NULL
    CHECK (service_interest IN ('web', 'app', 'brand', 'data', 'support', 'cloud', 'full', 'all')),
  service_label TEXT,
  project_scope TEXT
    CHECK (project_scope IS NULL OR char_length(project_scope) <= 5000),

  -- Context & telemetry (which CTA button opened the modal, referrer, URL)
  cta_context TEXT CHECK (cta_context IS NULL OR char_length(cta_context) <= 200),
  page_url TEXT CHECK (page_url IS NULL OR char_length(page_url) <= 1000),
  user_agent TEXT CHECK (user_agent IS NULL OR char_length(user_agent) <= 500),

  -- Internal CRM workflow tracking
  status TEXT NOT NULL DEFAULT 'new'
    CHECK (status IN ('new', 'in_review', 'contacted', 'archived')),

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_contact_inquiries_created_at
  ON public.contact_inquiries (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_contact_inquiries_email
  ON public.contact_inquiries (lower(email));
CREATE INDEX IF NOT EXISTS idx_contact_inquiries_form_source
  ON public.contact_inquiries (form_source);
CREATE INDEX IF NOT EXISTS idx_contact_inquiries_status
  ON public.contact_inquiries (status);

-- Populate service_label automatically before insert/update
CREATE OR REPLACE FUNCTION public.populate_inquiry_defaults()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.full_name := trim(NEW.full_name);
  NEW.email := lower(trim(NEW.email));
  NEW.company := NULLIF(trim(COALESCE(NEW.company, '')), '');
  NEW.project_scope := NULLIF(trim(COALESCE(NEW.project_scope, '')), '');
  NEW.service_label := public.resolve_service_label(NEW.service_interest);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_contact_inquiries_defaults ON public.contact_inquiries;
CREATE TRIGGER trg_contact_inquiries_defaults
  BEFORE INSERT OR UPDATE ON public.contact_inquiries
  FOR EACH ROW
  EXECUTE FUNCTION public.populate_inquiry_defaults();

DROP TRIGGER IF EXISTS trg_contact_inquiries_updated_at ON public.contact_inquiries;
CREATE TRIGGER trg_contact_inquiries_updated_at
  BEFORE UPDATE ON public.contact_inquiries
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. Table Creation: Footer Newsletter Subscriptions
--    Covers Form #3 (#newsletterForm)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.newsletter_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE
    CHECK (email ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$'),
  form_source TEXT NOT NULL DEFAULT 'footer_newsletter_form',
  page_url TEXT CHECK (page_url IS NULL OR char_length(page_url) <= 1000),
  user_agent TEXT CHECK (user_agent IS NULL OR char_length(user_agent) <= 500),
  status TEXT NOT NULL DEFAULT 'subscribed'
    CHECK (status IN ('subscribed', 'unsubscribed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_newsletter_created_at
  ON public.newsletter_subscriptions (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_newsletter_status
  ON public.newsletter_subscriptions (status);

CREATE OR REPLACE FUNCTION public.normalize_newsletter_email()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.email := lower(trim(NEW.email));
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_newsletter_normalize ON public.newsletter_subscriptions;
CREATE TRIGGER trg_newsletter_normalize
  BEFORE INSERT OR UPDATE ON public.newsletter_subscriptions
  FOR EACH ROW
  EXECUTE FUNCTION public.normalize_newsletter_email();

DROP TRIGGER IF EXISTS trg_newsletter_updated_at ON public.newsletter_subscriptions;
CREATE TRIGGER trg_newsletter_updated_at
  BEFORE UPDATE ON public.newsletter_subscriptions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6. Table Creation: Outbound Email Notification Queue & Audit Log
--    Every submission across ALL forms logs a ready-to-send email payload
--    directed strictly to info@afrivertexsolutions.tech
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.email_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_email TEXT NOT NULL DEFAULT 'info@afrivertexsolutions.tech',
  reply_to_email TEXT,
  source_table TEXT NOT NULL CHECK (source_table IN ('contact_inquiries', 'newsletter_subscriptions')),
  source_id UUID NOT NULL,
  form_type TEXT NOT NULL,
  subject TEXT NOT NULL,
  html_body TEXT NOT NULL,
  text_body TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  delivery_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (delivery_status IN ('pending', 'dispatched', 'sent', 'failed')),
  pg_net_request_id BIGINT,
  provider_message_id TEXT,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sent_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_email_notifications_status
  ON public.email_notifications (delivery_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_email_notifications_source
  ON public.email_notifications (source_table, source_id);

-- ----------------------------------------------------------------------------
-- 7. Trigger Functions: Route All Form Submissions to info@afrivertexsolutions.tech
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.dispatch_email_notification(p_notification_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, extensions, net, pg_temp
AS $$
DECLARE
  v_cfg private.webhook_config%ROWTYPE;
  v_notif public.email_notifications%ROWTYPE;
  v_headers JSONB;
  v_req_id BIGINT;
BEGIN
  SELECT * INTO v_cfg FROM private.webhook_config WHERE id = 1;
  SELECT * INTO v_notif FROM public.email_notifications WHERE id = p_notification_id;

  IF v_notif.id IS NULL THEN
    RETURN;
  END IF;

  -- Dispatch via pg_net only if configured & enabled; otherwise leaves row as
  -- 'pending' for Supabase Dashboard Database Webhooks or manual retry.
  IF COALESCE(v_cfg.is_enabled, FALSE)
     AND NULLIF(trim(COALESCE(v_cfg.edge_function_url, '')), '') IS NOT NULL THEN

    v_headers := jsonb_build_object(
      'Content-Type', 'application/json'
    );

    IF NULLIF(trim(COALESCE(v_cfg.webhook_bearer_token, '')), '') IS NOT NULL THEN
      v_headers := v_headers || jsonb_build_object(
        'Authorization', 'Bearer ' || trim(v_cfg.webhook_bearer_token)
      );
    END IF;

    BEGIN
      SELECT net.http_post(
        url := trim(v_cfg.edge_function_url),
        body := jsonb_build_object(
          'notification_id', v_notif.id,
          'recipient_email', v_notif.recipient_email,
          'reply_to_email', v_notif.reply_to_email,
          'source_table', v_notif.source_table,
          'source_id', v_notif.source_id,
          'form_type', v_notif.form_type,
          'subject', v_notif.subject,
          'html_body', v_notif.html_body,
          'text_body', v_notif.text_body,
          'payload', v_notif.payload
        ),
        headers := v_headers,
        timeout_milliseconds := 8000
      ) INTO v_req_id;

      UPDATE public.email_notifications
      SET delivery_status = 'dispatched',
          pg_net_request_id = v_req_id
      WHERE id = v_notif.id;
    EXCEPTION WHEN OTHERS THEN
      -- Never block a visitor's form submission if async HTTP dispatch fails
      UPDATE public.email_notifications
      SET error_message = LEFT(SQLERRM, 500)
      WHERE id = v_notif.id;
    END;
  END IF;
END;
$$;

-- Trigger handler for contact_inquiries (#onpageContactForm & #contactForm)
CREATE OR REPLACE FUNCTION public.notify_contact_inquiry_insert()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, extensions, net, pg_temp
AS $$
DECLARE
  v_target_email TEXT;
  v_form_label TEXT;
  v_subject TEXT;
  v_html TEXT;
  v_text TEXT;
  v_notif_id UUID;
BEGIN
  SELECT COALESCE(NULLIF(trim(destination_email), ''), 'info@afrivertexsolutions.tech')
  INTO v_target_email
  FROM private.webhook_config
  WHERE id = 1;

  v_target_email := COALESCE(v_target_email, 'info@afrivertexsolutions.tech');

  v_form_label := CASE NEW.form_source
    WHEN 'onpage_contact_form' THEN 'On-Page Enterprise Brief (#onpageContactForm)'
    ELSE 'Consultation Modal Inquiry (#contactForm)'
  END;

  v_subject := format(
    '[AfriVertex %s] New %s Inquiry from %s',
    NEW.ticket_number,
    COALESCE(NEW.service_label, NEW.service_interest),
    NEW.full_name
  );

  v_text := format(
    E'New AfriVertex Website Inquiry\n' ||
    E'========================================\n' ||
    E'Ticket Number:    %s\n' ||
    E'Source Form:      %s\n' ||
    E'Trigger Context:  %s\n' ||
    E'Full Name:        %s\n' ||
    E'Email Address:    %s\n' ||
    E'Company / Org:    %s\n' ||
    E'Service Interest: %s (%s)\n' ||
    E'Submitted At:     %s UTC\n' ||
    E'Page URL:         %s\n\n' ||
    E'Project Scope / Message:\n%s\n',
    NEW.ticket_number,
    v_form_label,
    COALESCE(NEW.cta_context, 'Direct Form'),
    NEW.full_name,
    NEW.email,
    COALESCE(NEW.company, 'Not provided (Modal Form)'),
    COALESCE(NEW.service_label, NEW.service_interest),
    NEW.service_interest,
    to_char(NEW.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
    COALESCE(NEW.page_url, 'N/A'),
    COALESCE(NEW.project_scope, 'No message provided.')
  );

  v_html := format(
    '<div style="font-family:Arial,Helvetica,sans-serif;max-width:640px;margin:0 auto;border:1px solid #dde8d8;border-radius:12px;overflow:hidden;">' ||
      '<div style="background:#113812;color:#ffffff;padding:24px 28px;border-bottom:4px solid #e5a93c;">' ||
        '<p style="margin:0 0 6px 0;font-size:12px;letter-spacing:1.4px;text-transform:uppercase;color:#e5a93c;font-weight:700;">AfriVertex Lead Notification</p>' ||
        '<h2 style="margin:0;font-size:20px;">Ticket %s &mdash; %s</h2>' ||
      '</div>' ||
      '<div style="padding:24px 28px;background:#ffffff;color:#0f172a;">' ||
        '<table style="width:100%%;border-collapse:collapse;font-size:14px;">' ||
          '<tr><td style="padding:8px 0;color:#64748b;width:160px;"><strong>Source Form:</strong></td><td style="padding:8px 0;">%s</td></tr>' ||
          '<tr><td style="padding:8px 0;color:#64748b;"><strong>Trigger Context:</strong></td><td style="padding:8px 0;">%s</td></tr>' ||
          '<tr><td style="padding:8px 0;color:#64748b;"><strong>Full Name:</strong></td><td style="padding:8px 0;">%s</td></tr>' ||
          '<tr><td style="padding:8px 0;color:#64748b;"><strong>Email:</strong></td><td style="padding:8px 0;"><a href="mailto:%s">%s</a></td></tr>' ||
          '<tr><td style="padding:8px 0;color:#64748b;"><strong>Company / Org:</strong></td><td style="padding:8px 0;">%s</td></tr>' ||
          '<tr><td style="padding:8px 0;color:#64748b;"><strong>Capability:</strong></td><td style="padding:8px 0;"><strong>%s</strong></td></tr>' ||
          '<tr><td style="padding:8px 0;color:#64748b;"><strong>Submitted (UTC):</strong></td><td style="padding:8px 0;">%s</td></tr>' ||
        '</table>' ||
        '<div style="margin-top:20px;padding:16px;background:#f8faf5;border-left:4px solid #113812;border-radius:6px;">' ||
          '<p style="margin:0 0 8px 0;font-size:12px;text-transform:uppercase;color:#6d4a06;font-weight:700;">Project Scope / Message</p>' ||
          '<p style="margin:0;white-space:pre-wrap;line-height:1.6;color:#1e293b;">%s</p>' ||
        '</div>' ||
      '</div>' ||
      '<div style="padding:14px 28px;background:#f4f7f0;font-size:12px;color:#64748b;">' ||
        'Routed automatically via AfriVertex Supabase Pipeline &rarr; %s' ||
      '</div>' ||
    '</div>',
    public.escape_html(NEW.ticket_number),
    public.escape_html(COALESCE(NEW.service_label, NEW.service_interest)),
    public.escape_html(v_form_label),
    public.escape_html(COALESCE(NEW.cta_context, 'Direct Form')),
    public.escape_html(NEW.full_name),
    public.escape_html(NEW.email),
    public.escape_html(NEW.email),
    public.escape_html(COALESCE(NEW.company, 'Not provided')),
    public.escape_html(COALESCE(NEW.service_label, NEW.service_interest)),
    to_char(NEW.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
    public.escape_html(COALESCE(NEW.project_scope, 'No message provided.')),
    public.escape_html(v_target_email)
  );

  INSERT INTO public.email_notifications (
    recipient_email,
    reply_to_email,
    source_table,
    source_id,
    form_type,
    subject,
    html_body,
    text_body,
    payload
  )
  VALUES (
    v_target_email,
    NEW.email,
    'contact_inquiries',
    NEW.id,
    NEW.form_source,
    v_subject,
    v_html,
    v_text,
    to_jsonb(NEW)
  )
  RETURNING id INTO v_notif_id;

  PERFORM private.dispatch_email_notification(v_notif_id);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_contact_inquiries_notify ON public.contact_inquiries;
CREATE TRIGGER trg_contact_inquiries_notify
  AFTER INSERT ON public.contact_inquiries
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_contact_inquiry_insert();

-- Trigger handler for newsletter_subscriptions (#newsletterForm)
CREATE OR REPLACE FUNCTION public.notify_newsletter_upsert()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, extensions, net, pg_temp
AS $$
DECLARE
  v_target_email TEXT;
  v_event_label TEXT;
  v_subject TEXT;
  v_html TEXT;
  v_text TEXT;
  v_notif_id UUID;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.status = 'unsubscribed' THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(NULLIF(trim(destination_email), ''), 'info@afrivertexsolutions.tech')
  INTO v_target_email
  FROM private.webhook_config
  WHERE id = 1;

  v_target_email := COALESCE(v_target_email, 'info@afrivertexsolutions.tech');

  v_event_label := CASE
    WHEN TG_OP = 'INSERT' THEN 'New Architecture Briefings Subscriber'
    ELSE 'Re-Confirmed Architecture Briefings Subscriber'
  END;

  v_subject := format('[AfriVertex Newsletter] %s: %s', v_event_label, NEW.email);

  v_text := format(
    E'%s\n' ||
    E'========================================\n' ||
    E'Subscriber Email: %s\n' ||
    E'Source Form:      %s\n' ||
    E'Status:           %s\n' ||
    E'Timestamp (UTC):  %s\n' ||
    E'Page URL:         %s\n',
    v_event_label,
    NEW.email,
    NEW.form_source,
    NEW.status,
    to_char(NEW.updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
    COALESCE(NEW.page_url, 'N/A')
  );

  v_html := format(
    '<div style="font-family:Arial,Helvetica,sans-serif;max-width:600px;margin:0 auto;border:1px solid #dde8d8;border-radius:12px;overflow:hidden;">' ||
      '<div style="background:#113812;color:#ffffff;padding:20px 24px;border-bottom:4px solid #e5a93c;">' ||
        '<p style="margin:0 0 4px 0;font-size:11px;letter-spacing:1.4px;text-transform:uppercase;color:#e5a93c;font-weight:700;">AfriVertex Architecture Briefings</p>' ||
        '<h2 style="margin:0;font-size:18px;">%s</h2>' ||
      '</div>' ||
      '<div style="padding:20px 24px;background:#ffffff;color:#0f172a;font-size:14px;">' ||
        '<p style="margin:0 0 10px 0;"><strong>Subscriber Email:</strong> <a href="mailto:%s">%s</a></p>' ||
        '<p style="margin:0 0 10px 0;"><strong>Source:</strong> Footer Newsletter Form (#newsletterForm)</p>' ||
        '<p style="margin:0 0 10px 0;"><strong>Status:</strong> %s</p>' ||
        '<p style="margin:0;"><strong>Timestamp (UTC):</strong> %s</p>' ||
      '</div>' ||
      '<div style="padding:12px 24px;background:#f4f7f0;font-size:12px;color:#64748b;">' ||
        'Routed automatically via AfriVertex Supabase Pipeline &rarr; %s' ||
      '</div>' ||
    '</div>',
    public.escape_html(v_event_label),
    public.escape_html(NEW.email),
    public.escape_html(NEW.email),
    public.escape_html(NEW.status),
    to_char(NEW.updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
    public.escape_html(v_target_email)
  );

  INSERT INTO public.email_notifications (
    recipient_email,
    reply_to_email,
    source_table,
    source_id,
    form_type,
    subject,
    html_body,
    text_body,
    payload
  )
  VALUES (
    v_target_email,
    NEW.email,
    'newsletter_subscriptions',
    NEW.id,
    NEW.form_source,
    v_subject,
    v_html,
    v_text,
    to_jsonb(NEW)
  )
  RETURNING id INTO v_notif_id;

  PERFORM private.dispatch_email_notification(v_notif_id);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_newsletter_notify ON public.newsletter_subscriptions;
CREATE TRIGGER trg_newsletter_notify
  AFTER INSERT OR UPDATE ON public.newsletter_subscriptions
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_newsletter_upsert();

-- ----------------------------------------------------------------------------
-- 8. Reporting Views for Supabase Dashboard
-- ----------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.v_onpage_briefs
WITH (security_invoker = true) AS
SELECT
  id, ticket_number, full_name, email, company,
  service_interest, service_label, project_scope, status, created_at
FROM public.contact_inquiries
WHERE form_source = 'onpage_contact_form'
ORDER BY created_at DESC;

CREATE OR REPLACE VIEW public.v_modal_inquiries
WITH (security_invoker = true) AS
SELECT
  id, ticket_number, full_name, email, cta_context,
  service_interest, service_label, project_scope, status, created_at
FROM public.contact_inquiries
WHERE form_source = 'modal_contact_form'
ORDER BY created_at DESC;

CREATE OR REPLACE VIEW public.v_all_form_submissions
WITH (security_invoker = true) AS
SELECT
  id,
  ticket_number AS reference_code,
  form_source,
  full_name,
  email,
  company,
  service_label AS topic_or_service,
  project_scope AS details,
  status,
  created_at
FROM public.contact_inquiries
UNION ALL
SELECT
  id,
  'NEWS-' || LEFT(id::TEXT, 8) AS reference_code,
  form_source,
  NULL::TEXT AS full_name,
  email,
  NULL::TEXT AS company,
  'AfriVertex Architecture Briefings' AS topic_or_service,
  NULL::TEXT AS details,
  status,
  created_at
FROM public.newsletter_subscriptions
ORDER BY created_at DESC;

-- ----------------------------------------------------------------------------
-- 9. Secure Public RPC Endpoints (Optional Recommended Submission Path)
--    Allows visitors to submit forms and receive their generated Ticket #AFV-...
--    WITHOUT exposing SELECT access on customer tables!
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.submit_contact_inquiry(
  p_form_source TEXT,
  p_full_name TEXT,
  p_email TEXT,
  p_company TEXT DEFAULT NULL,
  p_service_interest TEXT DEFAULT 'all',
  p_project_scope TEXT DEFAULT NULL,
  p_cta_context TEXT DEFAULT NULL,
  p_page_url TEXT DEFAULT NULL,
  p_user_agent TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row public.contact_inquiries%ROWTYPE;
BEGIN
  INSERT INTO public.contact_inquiries (
    form_source,
    full_name,
    email,
    company,
    service_interest,
    project_scope,
    cta_context,
    page_url,
    user_agent
  )
  VALUES (
    p_form_source,
    p_full_name,
    p_email,
    p_company,
    p_service_interest,
    p_project_scope,
    p_cta_context,
    p_page_url,
    p_user_agent
  )
  RETURNING * INTO v_row;

  RETURN jsonb_build_object(
    'success', TRUE,
    'id', v_row.id,
    'ticket_number', v_row.ticket_number,
    'recipient_notified', 'info@afrivertexsolutions.tech',
    'created_at', v_row.created_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_newsletter_subscription(
  p_email TEXT,
  p_page_url TEXT DEFAULT NULL,
  p_user_agent TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row public.newsletter_subscriptions%ROWTYPE;
BEGIN
  INSERT INTO public.newsletter_subscriptions (
    email,
    form_source,
    page_url,
    user_agent,
    status
  )
  VALUES (
    lower(trim(p_email)),
    'footer_newsletter_form',
    p_page_url,
    p_user_agent,
    'subscribed'
  )
  ON CONFLICT (email) DO UPDATE
    SET status = 'subscribed',
        page_url = COALESCE(EXCLUDED.page_url, public.newsletter_subscriptions.page_url),
        user_agent = COALESCE(EXCLUDED.user_agent, public.newsletter_subscriptions.user_agent),
        updated_at = NOW()
  RETURNING * INTO v_row;

  RETURN jsonb_build_object(
    'success', TRUE,
    'id', v_row.id,
    'email', v_row.email,
    'status', v_row.status,
    'recipient_notified', 'info@afrivertexsolutions.tech'
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 10. Row Level Security (RLS) & Least-Privilege Permissions
-- ----------------------------------------------------------------------------
ALTER TABLE public.contact_inquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.newsletter_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_notifications ENABLE ROW LEVEL SECURITY;

-- Public visitors (anon/authenticated) may INSERT inquiries directly (no SELECT/UPDATE/DELETE)
DROP POLICY IF EXISTS "Allow public insert on contact_inquiries" ON public.contact_inquiries;
CREATE POLICY "Allow public insert on contact_inquiries"
  ON public.contact_inquiries
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "Allow service_role full access on contact_inquiries" ON public.contact_inquiries;
CREATE POLICY "Allow service_role full access on contact_inquiries"
  ON public.contact_inquiries
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- Public visitors (anon/authenticated) may INSERT newsletter subscriptions directly (no SELECT/UPDATE/DELETE)
DROP POLICY IF EXISTS "Allow public insert on newsletter_subscriptions" ON public.newsletter_subscriptions;
CREATE POLICY "Allow public insert on newsletter_subscriptions"
  ON public.newsletter_subscriptions
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "Allow service_role full access on newsletter_subscriptions" ON public.newsletter_subscriptions;
CREATE POLICY "Allow service_role full access on newsletter_subscriptions"
  ON public.newsletter_subscriptions
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- Lock down email_notifications strictly to service_role (triggers write via SECURITY DEFINER)
DROP POLICY IF EXISTS "Allow service_role full access on email_notifications" ON public.email_notifications;
CREATE POLICY "Allow service_role full access on email_notifications"
  ON public.email_notifications
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- Explicit SQL Privileges
REVOKE ALL ON public.contact_inquiries FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.newsletter_subscriptions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.email_notifications FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.v_onpage_briefs FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.v_modal_inquiries FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.v_all_form_submissions FROM PUBLIC, anon, authenticated;

GRANT INSERT ON public.contact_inquiries TO anon, authenticated;
GRANT INSERT ON public.newsletter_subscriptions TO anon, authenticated;

GRANT USAGE, SELECT ON SEQUENCE public.inquiry_ticket_seq TO anon, authenticated, service_role;

GRANT ALL ON public.contact_inquiries TO service_role;
GRANT ALL ON public.newsletter_subscriptions TO service_role;
GRANT ALL ON public.email_notifications TO service_role;
GRANT SELECT ON public.v_onpage_briefs TO service_role;
GRANT SELECT ON public.v_modal_inquiries TO service_role;
GRANT SELECT ON public.v_all_form_submissions TO service_role;

GRANT EXECUTE ON FUNCTION public.submit_contact_inquiry(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.submit_newsletter_subscription(TEXT, TEXT, TEXT) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.escape_html(TEXT) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.resolve_service_label(TEXT) TO anon, authenticated, service_role;
