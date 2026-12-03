/* TWOCHAPTER — transactional email templates.
   Inline CSS only (email clients strip <style>). Every interpolated value is
   escaped before it reaches the HTML. Each template also has a text fallback. */

const SERVICE_LABELS = {
  personal: "Personal",
  couple: "Couple",
  family: "Family",
  travel: "Travel",
  sports: "Sports",
  corporate_events: "Corporate & events",
};

const STATUS_LABELS = {
  pending: "Pending review",
  confirmed: "Confirmed",
  cancelled: "Cancelled",
};

const PAYMENT_LABELS = {
  bank: "Bank transfer",
  card: "Credit / debit card",
  paypal: "PayPal",
  other: "Other",
};

const REFERRAL_LABELS = {
  instagram: "Instagram",
  google: "Google",
  friend: "Friend / referral",
  other: "Other",
};

function escapeHtml(value) {
  return String(value === null || value === undefined ? "" : value).replace(/[&<>"']/g, function (char) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char];
  });
}

function nl2br(value) {
  return escapeHtml(value).replace(/\r?\n/g, "<br>");
}

function parseDate(value) {
  if (!value) return null;
  const parts = String(value).split("-");
  if (parts.length !== 3) return null;
  const date = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatDate(value) {
  const date = parseDate(value);
  return date
    ? date.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "long", year: "numeric" })
    : "To be confirmed";
}

function firstName(customer) {
  const name = (customer && customer.full_name) || "";
  return name.trim().split(/\s+/)[0] || "there";
}

function serviceLabel(value) {
  return SERVICE_LABELS[value] || "Photography session";
}

function reference(inquiry) {
  return inquiry && inquiry.id ? String(inquiry.id).slice(0, 8).toUpperCase() : "—";
}

function siteUrl() {
  return (process.env.SITE_URL || "https://website-twochapter.vercel.app").replace(/\/+$/, "");
}

function shell(title, preheader, body) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light">
  <title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f5f5f5;color:#1b1917;font-family:Georgia,'Times New Roman',serif;">
  <div style="display:none;font-size:1px;color:#f5f5f5;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;">${escapeHtml(preheader)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f5f5f5;">
    <tr>
      <td align="center" style="padding:32px 14px;">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background-color:#ffffff;border:1px solid #e3e3e3;">
          <tr>
            <td style="padding:26px 32px 20px;border-bottom:1px solid #e3e3e3;">
              <div style="font-family:Arial,Helvetica,sans-serif;font-size:10px;letter-spacing:0.2em;text-transform:uppercase;color:#8c6239;">TWOCHAPTER</div>
              <div style="font-family:Arial,Helvetica,sans-serif;font-size:10px;letter-spacing:0.12em;text-transform:uppercase;color:#6b6b6b;margin-top:4px;">Photography &amp; film · Bali</div>
            </td>
          </tr>
          <tr>
            <td style="padding:32px;">
              ${body}
            </td>
          </tr>
          <tr>
            <td style="padding:20px 32px 28px;border-top:1px solid #e3e3e3;">
              <p style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:1.7;color:#6b6b6b;">
                Your details are used only to handle your inquiry and booking. We never sell or share customer data.
              </p>
              <p style="margin:8px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:1.7;color:#6b6b6b;">
                TWOCHAPTER · Bali, Indonesia · <a href="${escapeHtml(siteUrl())}" style="color:#8c6239;text-decoration:none;">website</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function heading(text) {
  return `<h1 style="margin:0 0 16px;font-family:Georgia,'Times New Roman',serif;font-size:27px;font-weight:400;line-height:1.2;letter-spacing:-0.01em;color:#1b1917;">${escapeHtml(text)}</h1>`;
}

function paragraph(text) {
  return `<p style="margin:0 0 16px;font-family:Georgia,'Times New Roman',serif;font-size:15px;line-height:1.7;color:#4a4744;">${text}</p>`;
}

function summaryTable(rows) {
  const cells = rows
    .map(function (row) {
      return `<tr>
        <td style="padding:10px 0;border-bottom:1px solid #f0eeeb;font-family:Arial,Helvetica,sans-serif;font-size:10px;letter-spacing:0.1em;text-transform:uppercase;color:#6b6b6b;width:140px;vertical-align:top;">${escapeHtml(row[0])}</td>
        <td style="padding:10px 0 10px 16px;border-bottom:1px solid #f0eeeb;font-family:Georgia,'Times New Roman',serif;font-size:14px;line-height:1.55;color:#1b1917;vertical-align:top;">${row[1]}</td>
      </tr>`;
    })
    .join("");

  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 24px;border-top:1px solid #f0eeeb;">${cells}</table>`;
}

function inquiryRows(inquiry) {
  const group = inquiry.group_size
    ? inquiry.group_size + (inquiry.group_size === 1 ? " person" : " people")
    : "—";

  const rows = [
    ["Service", escapeHtml(serviceLabel(inquiry.service_type))],
    ["Preferred date", escapeHtml(formatDate(inquiry.preferred_date))],
    ["Location", escapeHtml(inquiry.location || "—")],
    ["Group size", escapeHtml(group)],
    ["Phone / WhatsApp", escapeHtml(inquiry.phone || "—")],
  ];

  if (inquiry.payment_preference) {
    rows.push([
      "Payment method",
      escapeHtml(PAYMENT_LABELS[inquiry.payment_preference] || inquiry.payment_preference),
    ]);
  }

  if (inquiry.referral_source) {
    rows.push([
      "Found us via",
      escapeHtml(REFERRAL_LABELS[inquiry.referral_source] || inquiry.referral_source),
    ]);
  }

  rows.push([
    "Message",
    `<span style="white-space:pre-line;">${escapeHtml(inquiry.message || "")}</span>`,
  ]);

  return rows;
}

function button(label, href) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 8px;">
    <tr>
      <td style="background-color:#1b1917;">
        <a href="${escapeHtml(href)}" style="display:inline-block;padding:13px 22px;font-family:Arial,Helvetica,sans-serif;font-size:11px;letter-spacing:0.08em;color:#ffffff;text-decoration:none;">${escapeHtml(label)}</a>
      </td>
    </tr>
  </table>`;
}

function statusBadge(status) {
  const colors = {
    confirmed: { border: "#4f6b52", color: "#3f5942", background: "#f4f8f4" },
    cancelled: { border: "#a37a72", color: "#8a3226", background: "#fdf6f4" },
    pending: { border: "#b58a52", color: "#8c6239", background: "#fbf7f2" },
  };
  const style = colors[status] || colors.pending;
  return `<span style="display:inline-block;padding:4px 10px;border:1px solid ${style.border};background-color:${style.background};color:${style.color};font-family:Arial,Helvetica,sans-serif;font-size:9px;letter-spacing:0.12em;text-transform:uppercase;">${escapeHtml(STATUS_LABELS[status] || "Pending review")}</span>`;
}

/* -------------------------------------------------------------------------
   1. Customer: inquiry received
   ------------------------------------------------------------------------- */
function inquiryReceivedEmail({ inquiry, customer }) {
  const name = firstName(customer);
  const ref = reference(inquiry);
  const subject = "We received your inquiry — TWOCHAPTER";

  const body = [
    heading("Thank you, " + name + "."),
    paragraph(
      "Your inquiry has reached the studio. We will reply by email, usually within one working day, with availability and a clear recommendation."
    ),
    summaryTable(inquiryRows(inquiry)),
    paragraph(
      "If anything changes — the date, the location, or the idea — simply reply to this email and we will adjust it together."
    ),
    paragraph(`<span style="font-family:Arial,Helvetica,sans-serif;font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#6b6b6b;">Reference</span> · ${escapeHtml(ref)}`),
  ].join("");

  const text = [
    "Thank you, " + name + ".",
    "",
    "Your inquiry has reached the TWOCHAPTER studio. We will reply by email, usually within one working day.",
    "",
    "Service: " + serviceLabel(inquiry.service_type),
    "Preferred date: " + formatDate(inquiry.preferred_date),
    "Location: " + (inquiry.location || "—"),
    "Group size: " + (inquiry.group_size || "—"),
    "Phone / WhatsApp: " + (inquiry.phone || "—"),
    "Payment method: " + (PAYMENT_LABELS[inquiry.payment_preference] || "—"),
    "Found us via: " + (REFERRAL_LABELS[inquiry.referral_source] || "—"),
    "Message: " + (inquiry.message || ""),
    "",
    "Reference: " + ref,
    "",
    "Reply to this email if anything changes.",
    "",
    "TWOCHAPTER · Bali",
  ].join("\n");

  return {
    to: customer.email,
    subject,
    replyTo: process.env.ADMIN_NOTIFY_EMAIL || undefined,
    html: shell(subject, "We received your inquiry. Here is a summary.", body),
    text,
  };
}

/* -------------------------------------------------------------------------
   2. Admin: new inquiry
   ------------------------------------------------------------------------- */
function adminNewInquiryEmail({ inquiry, customer }) {
  const name = customer.full_name || customer.email || "A customer";
  const subject = "New inquiry — " + name + " · " + formatDate(inquiry.preferred_date);
  const adminUrl = siteUrl() + "/admin.html";

  const customerRows = [
    ["Customer", escapeHtml(name)],
    ["Email", escapeHtml(customer.email || "—")],
    ["Phone / WhatsApp", escapeHtml(customer.phone || inquiry.phone || "—")],
  ];

  const body = [
    heading("New inquiry."),
    paragraph(
      "A customer has sent a booking request. It is waiting in the admin dashboard with the status <strong style=\"font-weight:600;\">pending</strong>."
    ),
    summaryTable(customerRows),
    summaryTable(inquiryRows(inquiry)),
    button("Open the admin dashboard", adminUrl),
    paragraph(
      `${escapeHtml(customer.email || "The customer")} · Reference ${escapeHtml(reference(inquiry))}`
    ),
  ].join("");

  const text = [
    "New inquiry from " + name + ".",
    "",
    "Customer: " + name,
    "Email: " + (customer.email || "—"),
    "Phone / WhatsApp: " + (customer.phone || inquiry.phone || "—"),
    "",
    "Service: " + serviceLabel(inquiry.service_type),
    "Preferred date: " + formatDate(inquiry.preferred_date),
    "Location: " + (inquiry.location || "—"),
    "Group size: " + (inquiry.group_size || "—"),
    "Payment method: " + (PAYMENT_LABELS[inquiry.payment_preference] || "—"),
    "Found us via: " + (REFERRAL_LABELS[inquiry.referral_source] || "—"),
    "Message: " + (inquiry.message || ""),
    "",
    "Open the admin dashboard: " + adminUrl,
    "Reference: " + reference(inquiry),
    "",
    "TWOCHAPTER",
  ].join("\n");

  return {
    to: process.env.ADMIN_NOTIFY_EMAIL,
    subject,
    replyTo: customer.email || undefined,
    html: shell(subject, "New inquiry from " + name + ".", body),
    text,
  };
}

/* -------------------------------------------------------------------------
   3. Customer: status changed
   ------------------------------------------------------------------------- */
function statusChangedEmail({ inquiry, customer, status }) {
  const name = firstName(customer);
  const state = STATUS_LABELS[status] ? status : "pending";
  const ref = reference(inquiry);

  const copy = {
    confirmed: {
      subject: "Your TWOCHAPTER session is confirmed",
      title: "Your session is confirmed.",
      intro:
        "Good news — your date is now confirmed. We will follow up shortly with the practical details: start time, meeting point, and what to bring.",
    },
    cancelled: {
      subject: "Your TWOCHAPTER inquiry was cancelled",
      title: "Your inquiry was cancelled.",
      intro:
        "Your inquiry has been marked cancelled. If this was not expected, or you would like to choose another date, simply reply to this email and we will help.",
    },
    pending: {
      subject: "Update on your TWOCHAPTER inquiry",
      title: "Your inquiry is back with us.",
      intro:
        "We have moved your inquiry back to pending review while we check a few details. We will be in touch by email as soon as it is settled.",
    },
  }[state];

  const body = [
    heading(copy.title),
    paragraph(statusBadge(state)),
    paragraph(escapeHtml(copy.intro)),
    summaryTable(inquiryRows(inquiry)),
    paragraph(`<span style="font-family:Arial,Helvetica,sans-serif;font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#6b6b6b;">Reference</span> · ${escapeHtml(ref)}`),
  ].join("");

  const text = [
    copy.title,
    "",
    copy.intro,
    "",
    "Status: " + (STATUS_LABELS[state] || "Pending review"),
    "Service: " + serviceLabel(inquiry.service_type),
    "Preferred date: " + formatDate(inquiry.preferred_date),
    "Location: " + (inquiry.location || "—"),
    "Group size: " + (inquiry.group_size || "—"),
    "",
    "Reference: " + ref,
    "",
    "TWOCHAPTER · Bali",
  ].join("\n");

  return {
    to: customer.email,
    subject: copy.subject,
    replyTo: process.env.ADMIN_NOTIFY_EMAIL || undefined,
    html: shell(copy.subject, copy.title, body),
    text,
  };
}

module.exports = {
  SERVICE_LABELS,
  STATUS_LABELS,
  escapeHtml,
  formatDate,
  inquiryReceivedEmail,
  adminNewInquiryEmail,
  statusChangedEmail,
};
