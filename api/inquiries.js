/* POST /api/inquiries
   Creates an inquiry for the signed-in customer, applies server-side
   validation and rate limiting, then sends the customer + admin emails. */
const { requireUser } = require("./_lib/supabase");
const { validateInquiry } = require("./_lib/inquiry-validation");
const { sendMail, getMailConfigStatus } = require("./_lib/mailer");
const { inquiryReceivedEmail, adminNewInquiryEmail } = require("./_lib/emails");

const MAX_BODY_BYTES = 20 * 1024;
const RATE_WINDOW_MINUTES = 10;
const RATE_MAX = 3;

function json(res, status, body, extraHeaders) {
  res.setHeader("Cache-Control", "no-store");
  if (extraHeaders) {
    Object.keys(extraHeaders).forEach(function (key) {
      res.setHeader(key, extraHeaders[key]);
    });
  }
  return res.status(status).json(body);
}

function readStream(req, limit) {
  return new Promise(function (resolve, reject) {
    let raw = "";
    let size = 0;
    req.on("data", function (chunk) {
      size += chunk.length;
      if (size > limit) {
        const error = new Error("body_too_large");
        error.code = "body_too_large";
        reject(error);
        req.destroy();
        return;
      }
      raw += chunk.toString("utf8");
    });
    req.on("end", function () {
      resolve(raw);
    });
    req.on("error", reject);
  });
}

async function getBody(req) {
  if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) {
    return req.body;
  }
  if (Buffer.isBuffer(req.body)) {
    return JSON.parse(req.body.toString("utf8") || "{}");
  }
  if (typeof req.body === "string") {
    return JSON.parse(req.body || "{}");
  }

  const contentLength = Number(req.headers["content-length"] || 0);
  if (contentLength > MAX_BODY_BYTES) {
    const error = new Error("body_too_large");
    error.code = "body_too_large";
    throw error;
  }

  const raw = await readStream(req, MAX_BODY_BYTES);
  if (!raw) return {};
  return JSON.parse(raw);
}

function friendlyInsertError(error) {
  const code = String((error && error.code) || "");
  const message = String((error && error.message) || "");

  if (code === "42501" || /row-level security|permission denied/i.test(message)) {
    return { status: 403, body: { error: "forbidden", message: "Your session is not allowed to create this inquiry." } };
  }
  if (code === "23503") {
    return {
      status: 409,
      body: { error: "profile_missing", message: "Your customer profile is missing. Please sign out and sign in again." },
    };
  }
  if (code === "23514" || /check constraint|violates check/i.test(message)) {
    return { status: 400, body: { error: "invalid_input", message: "Some details were not accepted. Please check the form." } };
  }
  if (code === "PGRST301" || /jwt|token/i.test(message)) {
    return { status: 401, body: { error: "session_expired", message: "Your session has expired. Please sign in again." } };
  }
  return { status: 500, body: { error: "insert_failed", message: "We couldn't save your inquiry. Please try again." } };
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return json(res, 405, { error: "method_not_allowed" });
  }

  const auth = await requireUser(req);
  if (!auth.ok) {
    return json(res, auth.status, { error: auth.error, message: auth.message });
  }

  let body;
  try {
    body = await getBody(req);
  } catch (error) {
    if (error && error.code === "body_too_large") {
      return json(res, 413, { error: "body_too_large" });
    }
    return json(res, 400, { error: "invalid_json" });
  }

  // Honeypot. Pretend success so bots learn nothing.
  if (body.website && String(body.website).trim()) {
    console.warn("[inquiries] honeypot triggered");
    return json(res, 200, { ok: true, skipped: true });
  }

  // A human needs at least a moment to fill the form.
  const startedAt = Number(body.form_started_at || 0);
  if (startedAt && Date.now() - startedAt < 1500) {
    console.warn("[inquiries] submitted too quickly; ignored");
    return json(res, 200, { ok: true, skipped: true });
  }

  const validation = validateInquiry(body);
  if (!validation.ok) {
    return json(res, 400, {
      error: "validation_failed",
      message: validation.message,
      fields: validation.fields,
    });
  }

  const since = new Date(Date.now() - RATE_WINDOW_MINUTES * 60 * 1000).toISOString();
  let recentCount = 0;
  try {
    const { count, error } = await auth.client
      .from("inquiries")
      .select("id", { count: "exact", head: true })
      .eq("user_id", auth.user.id)
      .gte("created_at", since);

    if (error) throw error;
    recentCount = count || 0;
  } catch (error) {
    console.error("[inquiries] rate limit check failed:", error && error.message);
    return json(res, 500, { error: "rate_limit_check_failed", message: "Please try again in a moment." });
  }

  if (recentCount >= RATE_MAX) {
    res.setHeader("Retry-After", String(RATE_WINDOW_MINUTES * 60));
    return json(res, 429, {
      error: "rate_limited",
      message:
        "You have sent several inquiries recently. Please wait a few minutes, or reply to our latest email and we'll help from there.",
    });
  }

  // Re-check availability on the server so a tampered form cannot book a
  // blocked date. Missing rows mean the date is available by default.
  try {
    const { data: availability, error } = await auth.client.rpc("get_availability");
    if (error) throw error;
    const blocked = (availability || []).find(function (row) {
      return row.day === validation.data.preferred_date && row.status !== "available";
    });
    if (blocked) {
      return json(res, 409, {
        error: "date_unavailable",
        message: "That date is no longer available. Please choose another date.",
        fields: { preferred_date: "That date is no longer available." },
      });
    }
  } catch (error) {
    console.error("[inquiries] availability check failed:", error && error.message);
    return json(res, 503, {
      error: "availability_unavailable",
      message: "We couldn't verify availability just now. Please try again in a moment.",
    });
  }

  const payload = Object.assign({}, validation.data, {
    user_id: auth.user.id,
    status: "pending",
  });

  let inquiry;
  try {
    const { data, error } = await auth.client
      .from("inquiries")
      .insert(payload)
      .select("id, service_type, preferred_date, location, group_size, phone, message, payment_preference, referral_source, status, created_at")
      .single();

    if (error) throw error;
    inquiry = data;
  } catch (error) {
    console.error("[inquiries] insert failed:", (error && error.code) || "unknown", (error && error.message) || "");
    const friendly = friendlyInsertError(error);
    return json(res, friendly.status, friendly.body);
  }

  let customer = {
    id: auth.user.id,
    email: auth.user.email || "",
    full_name:
      (auth.user.user_metadata && (auth.user.user_metadata.full_name || auth.user.user_metadata.name)) || "",
    phone: inquiry.phone || "",
  };

  try {
    const { data: profile } = await auth.client
      .from("profiles")
      .select("id, full_name, email, phone")
      .eq("id", auth.user.id)
      .maybeSingle();

    if (profile) {
      customer = {
        id: profile.id,
        email: profile.email || customer.email,
        full_name: profile.full_name || customer.full_name,
        phone: profile.phone || inquiry.phone || "",
      };
    }
  } catch (error) {
    console.warn("[inquiries] profile lookup failed; using auth user fallback:", error && error.message);
  }

  const mailStatus = getMailConfigStatus();
  const emailResults = { customer: false, admin: false };

  if (mailStatus.configured) {
    const customerEmail = inquiryReceivedEmail({ inquiry, customer });
    const adminEmail = adminNewInquiryEmail({ inquiry, customer });

    const results = await Promise.all([
      sendMail(customerEmail),
      sendMail(adminEmail),
    ]);

    emailResults.customer = Boolean(results[0] && results[0].ok);
    emailResults.admin = Boolean(results[1] && results[1].ok);

    if (!emailResults.customer) console.warn("[inquiries] customer confirmation email was not sent");
    if (!emailResults.admin) console.warn("[inquiries] admin notification email was not sent");
  } else {
    console.warn("[inquiries] SMTP not configured; inquiry saved without emails");
  }

  console.log("[inquiries] created", inquiry.id, "emails:", emailResults);

  return json(res, 201, {
    ok: true,
    inquiry: {
      id: inquiry.id,
      status: inquiry.status,
      preferred_date: inquiry.preferred_date,
      service_type: inquiry.service_type,
    },
    emails: emailResults,
  });
};
