/* TWOCHAPTER — server-side inquiry validation.
   Never trust the browser: every field is checked here before insert. */

const SERVICE_TYPES = ["personal", "couple", "family", "travel", "sports", "corporate_events"];
const PAYMENT_PREFERENCES = ["bank", "card", "paypal", "other"];
const REFERRAL_SOURCES = ["instagram", "google", "friend", "other"];
const PHONE_RE = /^[+()0-9\s.\-]{6,24}$/;

function cleanText(value, maxLength) {
  return String(value === null || value === undefined ? "" : value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .trim()
    .slice(0, maxLength);
}

function cleanMultiline(value, maxLength) {
  return String(value === null || value === undefined ? "" : value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .replace(/\r\n?/g, "\n")
    .trim()
    .slice(0, maxLength);
}

function baliDate(offsetDays) {
  const shifted = new Date(Date.now() + 8 * 60 * 60 * 1000 + (offsetDays || 0) * 24 * 60 * 60 * 1000);
  return shifted.toISOString().slice(0, 10);
}

function isValidDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  if (Number.isNaN(date.getTime())) return false;
  return date.toISOString().slice(0, 10) === value;
}

/**
 * @returns {{ok: boolean, data?: object, fields?: object, message?: string}}
 */
function validateInquiry(body) {
  body = body && typeof body === "object" ? body : {};
  const fields = {};

  const serviceType = cleanText(body.service_type, 40);
  if (SERVICE_TYPES.indexOf(serviceType) === -1) {
    fields.service_type = "Please choose a valid service type.";
  }

  const preferredDate = cleanText(body.preferred_date, 10);
  const minDate = baliDate(1);
  const maxDate = baliDate(366);
  if (!isValidDate(preferredDate)) {
    fields.preferred_date = "Please choose a valid date.";
  } else if (preferredDate < minDate) {
    fields.preferred_date = "Please choose a date from tomorrow onwards.";
  } else if (preferredDate > maxDate) {
    fields.preferred_date = "Please choose a date within the next year.";
  }

  const location = cleanText(body.location, 120);
  if (location.length < 2) {
    fields.location = "Please tell us the location.";
  }

  const groupSize = Number(body.group_size);
  if (!Number.isInteger(groupSize) || groupSize < 1 || groupSize > 50) {
    fields.group_size = "Please enter a group size between 1 and 50.";
  }

  const phone = cleanText(body.phone, 24);
  if (!PHONE_RE.test(phone)) {
    fields.phone = "Please enter a valid phone or WhatsApp number.";
  }

  const message = cleanMultiline(body.message, 4000);
  if (message.length < 10) {
    fields.message = "Please add at least 10 characters about your session.";
  }

  const paymentPreference = cleanText(body.payment_preference, 20);
  if (paymentPreference && PAYMENT_PREFERENCES.indexOf(paymentPreference) === -1) {
    fields.payment_preference = "Please choose a valid payment method.";
  }

  const referralSource = cleanText(body.referral_source, 20);
  if (referralSource && REFERRAL_SOURCES.indexOf(referralSource) === -1) {
    fields.referral_source = "Please choose a valid referral source.";
  }

  if (Object.keys(fields).length > 0) {
    return { ok: false, fields, message: "Please check the highlighted fields." };
  }

  return {
    ok: true,
    data: {
      service_type: serviceType,
      preferred_date: preferredDate,
      location,
      group_size: groupSize,
      phone,
      message,
      payment_preference: paymentPreference || null,
      referral_source: referralSource || null,
    },
  };
}

module.exports = {
  SERVICE_TYPES,
  PAYMENT_PREFERENCES,
  REFERRAL_SOURCES,
  validateInquiry,
  baliDate,
  isValidDate,
  cleanText,
  cleanMultiline,
};
