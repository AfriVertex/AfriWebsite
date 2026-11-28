// ============================================================================
// Optional AfriVertex Self-Hosted Authenticated SMTP Bridge (Node.js)
// ============================================================================
// Only needed if you choose Driver 4 ("smtp_bridge") to send directly through
// AfriVertex's own SMTP mail server (e.g., mail.afrivertexsolutions.tech:465/587)
// because Supabase Edge Runtime blocks raw outbound TCP ports 25/465/587.
//
// Host on any Node 18+ server/VPS/container and set in Supabase Secrets:
//   MAIL_PROVIDER=smtp_bridge
//   SMTP_BRIDGE_URL=https://mail-relay.afrivertexsolutions.tech/dispatch
//   SMTP_BRIDGE_SECRET=<long-random-secret>
//
// Dependencies: npm install nodemailer
// Environment variables required on this host:
//   SMTP_HOST, SMTP_PORT (465 or 587), SMTP_USER, SMTP_PASS,
//   SMTP_BRIDGE_SECRET, PORT (default 8080)
// ============================================================================

import http from "node:http";
import crypto from "node:crypto";
import nodemailer from "nodemailer";

const PORT = Number(process.env.PORT || 8080);
const BRIDGE_SECRET = process.env.SMTP_BRIDGE_SECRET || "";
const SMTP_PORT = Number(process.env.SMTP_PORT || 465);

if (!BRIDGE_SECRET || !process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
  console.error("Missing required env vars: SMTP_BRIDGE_SECRET, SMTP_HOST, SMTP_USER, SMTP_PASS");
  process.exit(1);
}

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: SMTP_PORT,
  secure: SMTP_PORT === 465,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

function verifySignature(timestamp, rawBody, signatureHeader) {
  if (!timestamp || !signatureHeader) return false;
  const ageSeconds = Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp));
  if (!Number.isFinite(ageSeconds) || ageSeconds > 300) return false;

  const expected =
    "sha256=" +
    crypto
      .createHmac("sha256", BRIDGE_SECRET)
      .update(`${timestamp}.${rawBody}`)
      .digest("hex");

  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(String(signatureHeader), "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const server = http.createServer((req, res) => {
  if (req.method !== "POST" || req.url !== "/dispatch") {
    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Not found" }));
    return;
  }

  const chunks = [];
  req.on("data", (chunk) => chunks.push(chunk));
  req.on("end", async () => {
    try {
      const rawBody = Buffer.concat(chunks).toString("utf8");
      const timestamp = req.headers["x-afrivertex-timestamp"];
      const sig = req.headers["x-afrivertex-signature"];

      if (!verifySignature(timestamp, rawBody, sig)) {
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Invalid HMAC signature" }));
        return;
      }

      const payload = JSON.parse(rawBody);
      const info = await transporter.sendMail({
        from: payload.from || `AfriVertex Website Forms <${process.env.SMTP_USER}>`,
        to: "info@afrivertexsolutions.tech",
        replyTo: payload.reply_to || undefined,
        subject: payload.subject,
        text: payload.text,
        html: payload.html,
      });

      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, messageId: info.messageId }));
    } catch (err) {
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : String(err) }));
    }
  });
});

server.listen(PORT, () => {
  console.log(`AfriVertex SMTP Bridge listening on port ${PORT}`);
});
