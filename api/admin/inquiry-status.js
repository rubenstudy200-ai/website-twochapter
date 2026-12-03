/* POST /api/admin/inquiry-status
   Admin-only status change. The database RPC updates the inquiry and books or
   frees the schedule date atomically, then we notify the customer. */
const { requireAdmin } = require("../_lib/supabase");
const { sendMail } = require("../_lib/mailer");
const { statusChangedEmail } = require("../_lib/emails");

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STATUSES = ["pending", "confirmed", "cancelled"];

function json(res, status, body) {
  res.setHeader("Cache-Control", "no-store");
  return res.status(status).json(body);
}

function readBody(req) {
  if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) return req.body;
  if (Buffer.isBuffer(req.body)) {
    try {
      return JSON.parse(req.body.toString("utf8") || "{}");
    } catch (error) {
      return null;
    }
  }
  if (typeof req.body === "string") {
    try {
      return JSON.parse(req.body || "{}");
    } catch (error) {
      return null;
    }
  }
  return {};
}

function mapRpcError(error) {
  const code = String((error && error.code) || "");
  const message = String((error && error.message) || "");

  if (code === "42501" || /not authorized|permission denied/i.test(message)) {
    return { status: 403, body: { error: "forbidden", message: "Administrator access is required." } };
  }
  if (code === "23505") {
    return {
      status: 409,
      body: {
        error: "date_conflict",
        message: message || "That date is already booked by another inquiry.",
      },
    };
  }
  if (code === "P0002" || /not found/i.test(message)) {
    return { status: 404, body: { error: "not_found", message: "Inquiry not found." } };
  }
  if (code === "22023" || /invalid status/i.test(message)) {
    return { status: 400, body: { error: "invalid_status", message: "That status is not valid." } };
  }
  return {
    status: 500,
    body: { error: "update_failed", message: "We couldn't update the inquiry. Please try again." },
  };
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

  const body = readBody(req);
  if (!body) return json(res, 400, { error: "invalid_json" });

  const inquiryId = String(body.inquiry_id || "").trim();
  const status = String(body.status || "").trim();

  if (!UUID_RE.test(inquiryId)) {
    return json(res, 400, { error: "invalid_inquiry_id" });
  }
  if (STATUSES.indexOf(status) === -1) {
    return json(res, 400, { error: "invalid_status" });
  }

  let inquiry;
  try {
    const { data, error } = await auth.client.rpc("admin_set_inquiry_status", {
      p_inquiry_id: inquiryId,
      p_status: status,
    });

    if (error) throw error;
    inquiry = Array.isArray(data) ? data[0] : data;
    if (!inquiry) throw new Error("Inquiry not found.");
  } catch (error) {
    console.error(
      "[admin-status] update failed:",
      (error && error.code) || "unknown",
      (error && error.message) || ""
    );
    const friendly = mapRpcError(error);
    return json(res, friendly.status, friendly.body);
  }

  let customer = null;
  try {
    const { data: profile } = await auth.client
      .from("profiles")
      .select("id, full_name, email, phone")
      .eq("id", inquiry.user_id)
      .maybeSingle();
    customer = profile;
  } catch (error) {
    console.warn("[admin-status] customer lookup failed:", error && error.message);
  }

  let emailSent = false;
  if (customer && customer.email) {
    const mail = statusChangedEmail({ inquiry, customer, status });
    const result = await sendMail(mail);
    emailSent = Boolean(result && result.ok);
    if (!emailSent) console.warn("[admin-status] status email was not sent");
  } else {
    console.warn("[admin-status] customer email missing; status email skipped");
  }

  console.log("[admin-status] updated", inquiry.id, status, "emailSent:", emailSent);

  return json(res, 200, {
    ok: true,
    inquiry,
    emailSent,
  });
};
