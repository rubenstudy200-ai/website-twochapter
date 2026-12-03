/* TWOCHAPTER — SMTP mailer.
   Configured only through environment variables. Never throws: every send
   returns a result object so a failed email can never break a booking. */
const nodemailer = require("nodemailer");

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function parsePort(value, fallback) {
  const port = Number(value);
  return Number.isInteger(port) && port > 0 && port < 65536 ? port : fallback;
}

function parseBoolean(value, fallback) {
  if (value === undefined || value === null || value === "") return fallback;
  return /^(true|1|yes|on)$/i.test(String(value).trim());
}

function getMailConfig() {
  const port = parsePort(process.env.SMTP_PORT, 587);
  const secureDefault = port === 465;
  const user = process.env.SMTP_USER || "";
  const pass = process.env.SMTP_PASS || "";

  return {
    host: process.env.SMTP_HOST || "",
    port,
    secure: parseBoolean(process.env.SMTP_SECURE, secureDefault),
    user,
    pass,
    from: process.env.MAIL_FROM || "",
    admin: process.env.ADMIN_NOTIFY_EMAIL || "",
    siteUrl: (process.env.SITE_URL || "https://website-twochapter.vercel.app").replace(/\/+$/, ""),
  };
}

function getMailConfigStatus() {
  const config = getMailConfig();
  const missing = [];
  if (!config.host) missing.push("SMTP_HOST");
  if (!config.user) missing.push("SMTP_USER");
  if (!config.pass) missing.push("SMTP_PASS");
  if (!config.from) missing.push("MAIL_FROM");
  if (!config.admin) missing.push("ADMIN_NOTIFY_EMAIL");
  return { configured: missing.length === 0, missing, config };
}

function createTransport(config) {
  const options = {
    host: config.host,
    port: config.port,
    secure: config.secure,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
    pool: false,
    // Prefer IPv4 for SMTP. Brevo authorises IPs per address family, and
    // rotating local IPv6 privacy addresses otherwise break authentication.
    localAddress: "0.0.0.0",
  };

  if (config.user || config.pass) {
    options.auth = { user: config.user, pass: config.pass };
  }

  return nodemailer.createTransport(options);
}

/**
 * Send one email.
 * @returns {Promise<{ok: boolean, skipped?: boolean, error?: string, messageId?: string}>}
 */
async function sendMail({ to, subject, html, text, replyTo }) {
  const status = getMailConfigStatus();
  if (!status.configured) {
    console.warn("[mailer] SMTP is not configured; skipping email. Missing:", status.missing.join(", "));
    return { ok: false, skipped: true, error: "smtp_not_configured" };
  }

  if (!to || !EMAIL_RE.test(String(to))) {
    console.warn("[mailer] Refusing to send: invalid recipient.");
    return { ok: false, error: "invalid_recipient" };
  }

  if (!subject || (!html && !text)) {
    return { ok: false, error: "invalid_message" };
  }

  const config = status.config;
  const message = {
    from: config.from,
    to: String(to),
    subject: String(subject).replace(/[\r\n]+/g, " ").slice(0, 180),
    html: html || undefined,
    text: text || undefined,
  };

  if (replyTo && EMAIL_RE.test(String(replyTo))) {
    message.replyTo = String(replyTo).replace(/[\r\n]+/g, " ");
  }

  try {
    const transporter = createTransport(config);
    const info = await transporter.sendMail(message);
    return { ok: true, messageId: info.messageId || "" };
  } catch (error) {
    console.error(
      "[mailer] send failed:",
      (error && (error.code || error.responseCode)) || "unknown",
      "—",
      (error && error.message) || "unknown error"
    );
    return { ok: false, error: "send_failed" };
  }
}

async function verifyMailer() {
  const status = getMailConfigStatus();
  if (!status.configured) {
    return { ok: false, skipped: true, error: "smtp_not_configured", missing: status.missing };
  }

  try {
    const transporter = createTransport(status.config);
    await transporter.verify();
    return { ok: true };
  } catch (error) {
    console.error(
      "[mailer] verification failed:",
      (error && (error.code || error.responseCode)) || "unknown",
      "—",
      (error && error.message) || "unknown error"
    );
    return { ok: false, error: "verify_failed" };
  }
}

module.exports = {
  EMAIL_RE,
  getMailConfig,
  getMailConfigStatus,
  sendMail,
  verifyMailer,
};
