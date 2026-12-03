/* POST /api/mail-test
   Admin-only SMTP check. Sends a single test email to MAIL_TEST_TO or
   ADMIN_NOTIFY_EMAIL. Never returns credentials. */
const { requireAdmin } = require("./_lib/supabase");
const { getMailConfigStatus, sendMail, verifyMailer } = require("./_lib/mailer");

function json(res, status, body) {
  res.setHeader("Cache-Control", "no-store");
  return res.status(status).json(body);
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return json(res, 405, { error: "method_not_allowed" });
  }

  const auth = await requireAdmin(req);
  if (!auth.ok) {
    return json(res, auth.status, { error: auth.error, message: auth.message });
  }

  const status = getMailConfigStatus();
  if (!status.configured) {
    return json(res, 503, {
      error: "smtp_not_configured",
      message: "Add the SMTP environment variables in Vercel (or .env.local for local testing).",
      missing: status.missing,
    });
  }

  const to = process.env.MAIL_TEST_TO || process.env.ADMIN_NOTIFY_EMAIL;
  if (!to) {
    return json(res, 503, { error: "missing_recipient" });
  }

  const verified = await verifyMailer();
  if (!verified.ok) {
    return json(res, 502, {
      error: verified.skipped ? "smtp_not_configured" : "smtp_connection_failed",
      message: "The SMTP server could not be reached. Check host, port, TLS and credentials.",
      missing: verified.missing || [],
    });
  }

  const site = (process.env.SITE_URL || "https://website-twochapter.vercel.app").replace(/\/+$/, "");
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>SMTP test</title></head>
<body style="margin:0;padding:0;background:#f5f5f5;font-family:Georgia,'Times New Roman',serif;color:#1b1917;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f5f5f5;"><tr><td align="center" style="padding:32px 14px;">
    <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:#ffffff;border:1px solid #e3e3e3;">
      <tr><td style="padding:28px 32px;border-bottom:1px solid #e3e3e3;font-family:Arial,Helvetica,sans-serif;font-size:10px;letter-spacing:0.2em;text-transform:uppercase;color:#8c6239;">TWOCHAPTER</td></tr>
      <tr><td style="padding:32px;">
        <h1 style="margin:0 0 14px;font-size:26px;font-weight:400;line-height:1.2;">SMTP is working.</h1>
        <p style="margin:0 0 16px;font-size:15px;line-height:1.7;color:#4a4744;">This is a test email from the TWOCHAPTER booking system. If you can read it, Nodemailer and your SMTP provider are configured correctly.</p>
        <p style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:1.7;color:#6b6b6b;">Site: ${site}</p>
      </td></tr>
    </table>
  </td></tr></table>
</body></html>`;

  const text = [
    "SMTP is working.",
    "",
    "This is a test email from the TWOCHAPTER booking system.",
    "If you can read it, Nodemailer and your SMTP provider are configured correctly.",
    "",
    "Site: " + site,
  ].join("\n");

  const result = await sendMail({
    to,
    subject: "TWOCHAPTER — SMTP test",
    html,
    text,
  });

  if (!result.ok) {
    return json(res, 502, { error: result.error || "send_failed" });
  }

  return json(res, 200, { ok: true, to, messageId: result.messageId || "" });
};
