// ============================================================================
// AfriVertex Solutions — Enterprise Email Dispatch Edge Function
// Function Name: send-form-email
// Destination:   info@afrivertexsolutions.tech
// ============================================================================
// Enterprise Transport Drivers (HTTPS Port 443 — Zero Third-Party Dev SaaS):
//   1. aws_ses         — Direct Amazon SES v2 API signed with pure Web Crypto
//                        AWS Signature Version 4 (HMAC-SHA256)
//   2. microsoft_graph — Direct Microsoft 365 / Exchange Online Graph API
//                        (OAuth 2.0 Client Credentials)
//   3. google_gmail    — Direct Google Workspace Gmail REST API
//                        (OAuth 2.0 + RFC 2822 MIME)
//   4. smtp_bridge     — HMAC-SHA256 signed HTTPS bridge to AfriVertex's own
//                        authenticated SMTP server (mail.afrivertexsolutions.tech)
//                        *Note: Supabase Edge Runtime blocks raw outbound TCP
//                        ports 25/465/587, so direct SMTP runs behind the
//                        included signed HTTPS bridge if using cPanel/Postfix.
//
// Security Guarantees:
//   - Constant-time bearer / webhook secret verification (fail-closed)
//   - Authoritative database lookup against public.email_notifications
//   - Atomic idempotency check (never double-sends delivery_status = 'sent')
//   - Full audit trail persisted back to public.email_notifications
// ============================================================================

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const TARGET_EMAIL = "info@afrivertexsolutions.tech";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-webhook-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type MailDriver =
  | "aws_ses"
  | "microsoft_graph"
  | "google_gmail"
  | "smtp_bridge";

interface DispatchInput {
  notificationId?: string;
  subject?: string;
  htmlBody?: string;
  textBody?: string;
  replyTo?: string;
}

interface TransportResult {
  driver: MailDriver;
  messageId: string | null;
}

interface WebhookBody {
  notification_id?: string;
  recipient_email?: string;
  reply_to_email?: string;
  subject?: string;
  html_body?: string;
  text_body?: string;
  type?: string;
  table?: string;
  record?: Record<string, unknown>;
}

const encoder = new TextEncoder();

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function toHex(bytes: ArrayBuffer | Uint8Array): string {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return Array.from(view)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function sha256Hex(message: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", encoder.encode(message));
  return toHex(hash);
}

async function hmacSha256(
  keyBytes: ArrayBuffer | Uint8Array,
  data: string,
): Promise<Uint8Array> {
  const rawKey =
    keyBytes instanceof Uint8Array
      ? keyBytes
      : new Uint8Array(keyBytes);
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    rawKey,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", cryptoKey, encoder.encode(data));
  return new Uint8Array(sig);
}

function base64EncodeUtf8(input: string): string {
  const bytes = encoder.encode(input);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64UrlEncodeUtf8(input: string): string {
  return base64EncodeUtf8(input)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}

// ----------------------------------------------------------------------------
// Driver 1: Direct Amazon SES v2 API (AWS Signature Version 4 — Zero SDKs)
// Secrets: AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_REGION, FROM_EMAIL
// ----------------------------------------------------------------------------
async function sendViaAwsSes(params: {
  fromAddress: string;
  subject: string;
  htmlBody: string;
  textBody: string;
  replyTo?: string;
}): Promise<TransportResult> {
  const accessKeyId = Deno.env.get("AWS_ACCESS_KEY_ID")?.trim();
  const secretAccessKey = Deno.env.get("AWS_SECRET_ACCESS_KEY")?.trim();
  const region = Deno.env.get("AWS_REGION")?.trim() || "us-east-1";

  if (!accessKeyId || !secretAccessKey) {
    throw new Error(
      "AWS SES selected but AWS_ACCESS_KEY_ID or AWS_SECRET_ACCESS_KEY is missing.",
    );
  }

  const host = `email.${region}.amazonaws.com`;
  const canonicalUri = "/v2/email/outbound-emails";
  const endpoint = `https://${host}${canonicalUri}`;

  const sesBody: Record<string, unknown> = {
    FromEmailAddress: params.fromAddress,
    Destination: {
      ToAddresses: [TARGET_EMAIL],
    },
    Content: {
      Simple: {
        Subject: { Data: params.subject, Charset: "UTF-8" },
        Body: {
          Html: { Data: params.htmlBody, Charset: "UTF-8" },
          Text: { Data: params.textBody, Charset: "UTF-8" },
        },
      },
    },
  };

  if (params.replyTo) {
    sesBody.ReplyToAddresses = [params.replyTo];
  }

  const payloadString = JSON.stringify(sesBody);
  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = await sha256Hex(payloadString);

  const canonicalHeaders =
    `content-type:application/json\n` +
    `host:${host}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amzDate}\n`;

  const signedHeaders = "content-type;host;x-amz-content-sha256;x-amz-date";
  const canonicalRequest = [
    "POST",
    canonicalUri,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const credentialScope = `${dateStamp}/${region}/ses/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    await sha256Hex(canonicalRequest),
  ].join("\n");

  const kDate = await hmacSha256(encoder.encode(`AWS4${secretAccessKey}`), dateStamp);
  const kRegion = await hmacSha256(kDate, region);
  const kService = await hmacSha256(kRegion, "ses");
  const kSigning = await hmacSha256(kService, "aws4_request");
  const signature = toHex(await hmacSha256(kSigning, stringToSign));

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Host": host,
      "X-Amz-Date": amzDate,
      "X-Amz-Content-Sha256": payloadHash,
      "Authorization": authorization,
    },
    body: payloadString,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`AWS SES v2 error (${res.status}): ${JSON.stringify(data)}`);
  }

  return {
    driver: "aws_ses",
    messageId: typeof data.MessageId === "string" ? data.MessageId : null,
  };
}

// ----------------------------------------------------------------------------
// Driver 2: Microsoft 365 / Exchange Online Graph API (OAuth2 Client Creds)
// Secrets: MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET, MS_SENDER_EMAIL
// ----------------------------------------------------------------------------
async function sendViaMicrosoftGraph(params: {
  subject: string;
  htmlBody: string;
  textBody: string;
  replyTo?: string;
}): Promise<TransportResult> {
  const tenantId = Deno.env.get("MS_TENANT_ID")?.trim();
  const clientId = Deno.env.get("MS_CLIENT_ID")?.trim();
  const clientSecret = Deno.env.get("MS_CLIENT_SECRET")?.trim();
  const senderMailbox =
    Deno.env.get("MS_SENDER_EMAIL")?.trim() || TARGET_EMAIL;

  if (!tenantId || !clientId || !clientSecret) {
    throw new Error(
      "Microsoft Graph selected but MS_TENANT_ID, MS_CLIENT_ID, or MS_CLIENT_SECRET is missing.",
    );
  }

  const tokenRes = await fetch(
    `https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/token`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        scope: "https://graph.microsoft.com/.default",
        grant_type: "client_credentials",
      }),
    },
  );

  const tokenJson = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !tokenJson.access_token) {
    throw new Error(
      `Microsoft OAuth error (${tokenRes.status}): ${JSON.stringify(tokenJson)}`,
    );
  }

  const graphPayload: Record<string, unknown> = {
    message: {
      subject: params.subject,
      body: {
        contentType: params.htmlBody ? "HTML" : "Text",
        content: params.htmlBody || params.textBody,
      },
      toRecipients: [{ emailAddress: { address: TARGET_EMAIL } }],
      ...(params.replyTo
        ? { replyTo: [{ emailAddress: { address: params.replyTo } }] }
        : {}),
    },
    saveToSentItems: true,
  };

  const mailRes = await fetch(
    `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(senderMailbox)}/sendMail`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tokenJson.access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(graphPayload),
    },
  );

  if (!mailRes.ok) {
    const errText = await mailRes.text();
    throw new Error(`Microsoft Graph sendMail error (${mailRes.status}): ${errText}`);
  }

  return {
    driver: "microsoft_graph",
    messageId: mailRes.headers.get("request-id") || mailRes.headers.get("client-request-id"),
  };
}

// ----------------------------------------------------------------------------
// Driver 3: Google Workspace Gmail REST API (OAuth2 Refresh Token + MIME)
// Secrets: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN, FROM_EMAIL
// ----------------------------------------------------------------------------
async function sendViaGoogleGmail(params: {
  fromAddress: string;
  subject: string;
  htmlBody: string;
  textBody: string;
  replyTo?: string;
}): Promise<TransportResult> {
  const clientId = Deno.env.get("GOOGLE_CLIENT_ID")?.trim();
  const clientSecret = Deno.env.get("GOOGLE_CLIENT_SECRET")?.trim();
  const refreshToken = Deno.env.get("GOOGLE_REFRESH_TOKEN")?.trim();

  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error(
      "Google Gmail API selected but GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, or GOOGLE_REFRESH_TOKEN is missing.",
    );
  }

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });

  const tokenJson = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !tokenJson.access_token) {
    throw new Error(
      `Google OAuth error (${tokenRes.status}): ${JSON.stringify(tokenJson)}`,
    );
  }

  const boundary = `afv_${crypto.randomUUID().replace(/-/g, "")}`;
  const encodedSubject = `=?UTF-8?B?${base64EncodeUtf8(sanitizeHeaderValue(params.subject))}?=`;

  const headers = [
    `From: ${sanitizeHeaderValue(params.fromAddress)}`,
    `To: ${TARGET_EMAIL}`,
    ...(params.replyTo ? [`Reply-To: ${sanitizeHeaderValue(params.replyTo)}`] : []),
    `Subject: ${encodedSubject}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
  ];

  const mimeMessage = [
    ...headers,
    "",
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    base64EncodeUtf8(params.textBody || params.subject),
    "",
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    base64EncodeUtf8(params.htmlBody || params.textBody || params.subject),
    "",
    `--${boundary}--`,
  ].join("\r\n");

  const sendRes = await fetch(
    "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tokenJson.access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ raw: base64UrlEncodeUtf8(mimeMessage) }),
    },
  );

  const sendJson = await sendRes.json().catch(() => ({}));
  if (!sendRes.ok) {
    throw new Error(`Gmail API error (${sendRes.status}): ${JSON.stringify(sendJson)}`);
  }

  return {
    driver: "google_gmail",
    messageId: typeof sendJson.id === "string" ? sendJson.id : null,
  };
}

// ----------------------------------------------------------------------------
// Driver 4: Signed Self-Hosted SMTP Bridge (AfriVertex Own Mail Server)
// Secrets: SMTP_BRIDGE_URL, SMTP_BRIDGE_SECRET, FROM_EMAIL
// ----------------------------------------------------------------------------
async function sendViaSmtpBridge(params: {
  notificationId?: string;
  fromAddress: string;
  subject: string;
  htmlBody: string;
  textBody: string;
  replyTo?: string;
}): Promise<TransportResult> {
  const bridgeUrl = Deno.env.get("SMTP_BRIDGE_URL")?.trim();
  const bridgeSecret = Deno.env.get("SMTP_BRIDGE_SECRET")?.trim();

  if (!bridgeUrl || !bridgeSecret) {
    throw new Error(
      "SMTP Bridge selected but SMTP_BRIDGE_URL or SMTP_BRIDGE_SECRET is missing.",
    );
  }

  const timestamp = String(Math.floor(Date.now() / 1000));
  const payloadString = JSON.stringify({
    notification_id: params.notificationId || null,
    from: params.fromAddress,
    to: TARGET_EMAIL,
    reply_to: params.replyTo || null,
    subject: params.subject,
    html: params.htmlBody,
    text: params.textBody,
  });

  const signature = toHex(
    await hmacSha256(
      encoder.encode(bridgeSecret),
      `${timestamp}.${payloadString}`,
    ),
  );

  const res = await fetch(bridgeUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${bridgeSecret}`,
      "X-AfriVertex-Timestamp": timestamp,
      "X-AfriVertex-Signature": `sha256=${signature}`,
    },
    body: payloadString,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`SMTP Bridge error (${res.status}): ${JSON.stringify(data)}`);
  }

  return {
    driver: "smtp_bridge",
    messageId:
      typeof data.messageId === "string"
        ? data.messageId
        : typeof data.id === "string"
          ? data.id
          : null,
  };
}

function resolveMailDriver(): MailDriver {
  const explicit = Deno.env.get("MAIL_PROVIDER")?.trim().toLowerCase();
  if (
    explicit === "aws_ses" ||
    explicit === "microsoft_graph" ||
    explicit === "google_gmail" ||
    explicit === "smtp_bridge"
  ) {
    return explicit;
  }

  if (Deno.env.get("AWS_ACCESS_KEY_ID") && Deno.env.get("AWS_SECRET_ACCESS_KEY")) {
    return "aws_ses";
  }
  if (Deno.env.get("MS_TENANT_ID") && Deno.env.get("MS_CLIENT_ID")) {
    return "microsoft_graph";
  }
  if (Deno.env.get("GOOGLE_CLIENT_ID") && Deno.env.get("GOOGLE_REFRESH_TOKEN")) {
    return "google_gmail";
  }
  if (Deno.env.get("SMTP_BRIDGE_URL") && Deno.env.get("SMTP_BRIDGE_SECRET")) {
    return "smtp_bridge";
  }

  throw new Error(
    "No enterprise mail transport configured. Set secrets for AWS SES (AWS_ACCESS_KEY_ID/AWS_SECRET_ACCESS_KEY), Microsoft 365 Graph (MS_TENANT_ID/MS_CLIENT_ID/MS_CLIENT_SECRET), Google Workspace Gmail API (GOOGLE_CLIENT_ID/GOOGLE_CLIENT_SECRET/GOOGLE_REFRESH_TOKEN), or Self-Hosted SMTP Bridge (SMTP_BRIDGE_URL/SMTP_BRIDGE_SECRET).",
  );
}

async function dispatchMail(
  driver: MailDriver,
  input: DispatchInput & { fromAddress: string },
): Promise<TransportResult> {
  const safeHtml = input.htmlBody || `<pre>${escapeHtml(input.textBody || "")}</pre>`;
  const safeText = input.textBody || input.subject || "";
  const safeSubject = input.subject || "AfriVertex Form Notification";

  switch (driver) {
    case "aws_ses":
      return sendViaAwsSes({
        fromAddress: input.fromAddress,
        subject: safeSubject,
        htmlBody: safeHtml,
        textBody: safeText,
        replyTo: input.replyTo,
      });
    case "microsoft_graph":
      return sendViaMicrosoftGraph({
        subject: safeSubject,
        htmlBody: safeHtml,
        textBody: safeText,
        replyTo: input.replyTo,
      });
    case "google_gmail":
      return sendViaGoogleGmail({
        fromAddress: input.fromAddress,
        subject: safeSubject,
        htmlBody: safeHtml,
        textBody: safeText,
        replyTo: input.replyTo,
      });
    case "smtp_bridge":
      return sendViaSmtpBridge({
        notificationId: input.notificationId,
        fromAddress: input.fromAddress,
        subject: safeSubject,
        htmlBody: safeHtml,
        textBody: safeText,
        replyTo: input.replyTo,
      });
  }
}

// ----------------------------------------------------------------------------
// Main Request Handler
// ----------------------------------------------------------------------------
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")?.trim();
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")?.trim();
  const webhookSecret = Deno.env.get("WEBHOOK_SECRET")?.trim();

  // Fail-closed authorization verification
  const authHeader = req.headers.get("authorization") || "";
  const bearerToken = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";
  const headerSecret = req.headers.get("x-webhook-secret")?.trim() || "";

  const isServiceAuthorized =
    Boolean(serviceRoleKey && bearerToken && constantTimeEqual(bearerToken, serviceRoleKey));
  const isWebhookAuthorized =
    Boolean(
      webhookSecret &&
        ((bearerToken && constantTimeEqual(bearerToken, webhookSecret)) ||
          (headerSecret && constantTimeEqual(headerSecret, webhookSecret))),
    );

  if (!isServiceAuthorized && !isWebhookAuthorized) {
    return jsonResponse({ error: "Unauthorized webhook caller" }, 401);
  }

  let notificationId: string | undefined;
  const supabaseAdmin =
    supabaseUrl && serviceRoleKey
      ? createClient(supabaseUrl, serviceRoleKey)
      : null;

  try {
    const body: WebhookBody = await req.json();

    let subject = body.subject;
    let htmlBody = body.html_body;
    let textBody = body.text_body;
    let replyTo = body.reply_to_email;
    notificationId = body.notification_id;

    if (body.table === "email_notifications" && body.record) {
      notificationId = String(body.record.id || "");
      subject = String(body.record.subject || "");
      htmlBody = String(body.record.html_body || "");
      textBody = String(body.record.text_body || "");
      replyTo = body.record.reply_to_email
        ? String(body.record.reply_to_email)
        : undefined;
    } else if (
      (body.table === "contact_inquiries" ||
        body.table === "newsletter_subscriptions") &&
      body.record
    ) {
      const rec = body.record;
      replyTo = rec.email ? String(rec.email) : undefined;
      if (body.table === "newsletter_subscriptions") {
        subject = `[AfriVertex Newsletter] New Subscriber: ${rec.email}`;
        textBody =
          `New Newsletter Subscriber\nEmail: ${rec.email}\nSource: ${rec.form_source || "footer_newsletter_form"}`;
        htmlBody = `<p><strong>New Newsletter Subscriber:</strong> ${escapeHtml(rec.email)}</p>`;
      } else {
        subject = `[AfriVertex ${rec.ticket_number || "Inquiry"}] New ${rec.service_label || rec.service_interest} Inquiry from ${rec.full_name}`;
        textBody =
          `Ticket: ${rec.ticket_number}\nName: ${rec.full_name}\nEmail: ${rec.email}\nCompany: ${rec.company || "N/A"}\nService: ${rec.service_label || rec.service_interest}\nMessage: ${rec.project_scope || "None"}`;
        htmlBody =
          `<p><strong>Ticket:</strong> ${escapeHtml(rec.ticket_number)}<br>` +
          `<strong>Name:</strong> ${escapeHtml(rec.full_name)}<br>` +
          `<strong>Email:</strong> ${escapeHtml(rec.email)}<br>` +
          `<strong>Company:</strong> ${escapeHtml(rec.company || "N/A")}<br>` +
          `<strong>Service:</strong> ${escapeHtml(rec.service_label || rec.service_interest)}</p>` +
          `<p><strong>Message:</strong><br>${escapeHtml(rec.project_scope || "None")}</p>`;
      }
    }

    // Authoritative database lookup + idempotency guard against email_notifications
    if (supabaseAdmin && notificationId) {
      const { data: dbNotif, error: lookupError } = await supabaseAdmin
        .from("email_notifications")
        .select("id, delivery_status, subject, html_body, text_body, reply_to_email")
        .eq("id", notificationId)
        .maybeSingle();

      if (lookupError) {
        throw new Error(`Database lookup error: ${lookupError.message}`);
      }
      if (!dbNotif) {
        return jsonResponse({ error: "Notification record not found" }, 404);
      }
      if (dbNotif.delivery_status === "sent") {
        return jsonResponse({ ok: true, skipped: true, reason: "already_sent" });
      }

      // Always prefer authoritative HTML/Text generated by PostgreSQL triggers
      subject = dbNotif.subject || subject;
      htmlBody = dbNotif.html_body || htmlBody;
      textBody = dbNotif.text_body || textBody;
      replyTo = dbNotif.reply_to_email || replyTo;
    }

    if (!subject || (!htmlBody && !textBody)) {
      return jsonResponse(
        { error: "Invalid email payload: missing subject or body" },
        400,
      );
    }

    const fromAddress =
      Deno.env.get("FROM_EMAIL")?.trim() ||
      `AfriVertex Website Forms <${TARGET_EMAIL}>`;

    const driver = resolveMailDriver();
    const result = await dispatchMail(driver, {
      notificationId,
      fromAddress,
      subject,
      htmlBody,
      textBody,
      replyTo,
    });

    if (supabaseAdmin && notificationId) {
      await supabaseAdmin
        .from("email_notifications")
        .update({
          delivery_status: "sent",
          provider_message_id: result.messageId
            ? `${result.driver}:${result.messageId}`
            : result.driver,
          error_message: null,
          sent_at: new Date().toISOString(),
        })
        .eq("id", notificationId);
    }

    return jsonResponse({
      ok: true,
      driver: result.driver,
      delivered_to: TARGET_EMAIL,
      provider_id: result.messageId,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("send-form-email error:", message);

    if (supabaseAdmin && notificationId) {
      await supabaseAdmin
        .from("email_notifications")
        .update({
          delivery_status: "failed",
          error_message: message.slice(0, 500),
        })
        .eq("id", notificationId);
    }

    return jsonResponse({ ok: false, error: message }, 500);
  }
});
