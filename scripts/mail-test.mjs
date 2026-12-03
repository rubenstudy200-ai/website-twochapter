/* Local SMTP test, no browser or admin session needed.
   Usage: npm run mail:test
   Reads .env.local via the npm script (Node 20.6+). */
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { getMailConfigStatus, sendMail, verifyMailer } = require("../api/_lib/mailer.js");

const status = getMailConfigStatus();

if (!status.configured) {
  console.error("SMTP is not configured. Missing:", status.missing.join(", "));
  console.error("Add the values to .env.local (see .env.example) and run again.");
  process.exitCode = 1;
} else {
  const to = process.env.MAIL_TEST_TO || process.env.ADMIN_NOTIFY_EMAIL;
  console.log("Verifying SMTP connection…");
  const verified = await verifyMailer();

  if (!verified.ok) {
    console.error("SMTP verification failed:", verified.error || "unknown error");
    process.exitCode = 1;
  } else {
    console.log("SMTP connection OK. Sending test email to", to, "…");
    const result = await sendMail({
      to,
      subject: "TWOCHAPTER — local SMTP test",
      text: [
        "SMTP is working.",
        "",
        "This is a local test from scripts/mail-test.mjs.",
        "If you can read it, Nodemailer and your SMTP provider are configured correctly.",
      ].join("\n"),
      html: `<div style="font-family:Georgia,serif;color:#1b1917;padding:24px;">
        <p style="font-family:Arial,sans-serif;font-size:10px;letter-spacing:.18em;text-transform:uppercase;color:#8c6239;">TWOCHAPTER</p>
        <h1 style="font-weight:400;">SMTP is working.</h1>
        <p>This is a local test from <code>scripts/mail-test.mjs</code>.</p>
      </div>`,
    });

    if (!result.ok) {
      console.error("Send failed:", result.error || "unknown error");
      process.exitCode = 1;
    } else {
      console.log("Test email sent. Message ID:", result.messageId || "(none)");
    }
  }
}
