/* TWOCHAPTER — dashboard inquiry form and customer inquiry list. */
(function () {
  "use strict";

  var SERVICE_LABELS = {
    personal: "Personal",
    couple: "Couple",
    family: "Family",
    travel: "Travel",
    sports: "Sports",
    corporate_events: "Corporate & events",
  };

  var current = null;
  var availableDates = {};

  function $(selector, root) {
    return (root || document).querySelector(selector);
  }

  function setText(selector, value) {
    var el = $(selector);
    if (el) el.textContent = value;
  }

  function setFieldError(input, hasError) {
    if (!input) return;
    var field = input.closest(".field");
    if (field) field.classList.toggle("has-error", hasError);
    if (hasError) input.setAttribute("aria-invalid", "true");
    else input.removeAttribute("aria-invalid");
  }

  function clearErrors(form) {
    form.querySelectorAll(".field.has-error").forEach(function (field) {
      field.classList.remove("has-error");
    });
    form.querySelectorAll("[aria-invalid='true']").forEach(function (input) {
      input.removeAttribute("aria-invalid");
    });
  }

  function setStatus(selector, message, kind) {
    var el = $(selector);
    if (!el) return;
    el.textContent = message || "";
    el.className = "portal-status" + (kind ? " is-" + kind : "");
  }

  function setBusy(button, busy, label) {
    if (!button) return;
    if (busy) {
      if (!button.dataset.label) button.dataset.label = button.textContent;
      button.disabled = true;
      button.textContent = label;
    } else {
      button.disabled = false;
      if (button.dataset.label) {
        button.textContent = button.dataset.label;
        delete button.dataset.label;
      }
    }
  }

  function baliDate(offsetDays) {
    var shifted = new Date(Date.now() + 8 * 60 * 60 * 1000 + (offsetDays || 0) * 24 * 60 * 60 * 1000);
    return shifted.toISOString().slice(0, 10);
  }

  function formatOptionDate(date) {
    return date.toLocaleDateString("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  }

  function formatOptionMonth(date) {
    return date.toLocaleDateString("en-GB", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });
  }

  function parseDate(value) {
    if (!value) return null;
    var parts = String(value).split("-");
    if (parts.length !== 3) return null;
    var date = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    return isNaN(date.getTime()) ? null : date;
  }

  function formatDate(value) {
    var date = parseDate(value);
    if (!date) return "Date to be confirmed";
    return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  }

  function formatTimestamp(value) {
    if (!value) return "";
    var date = new Date(value);
    if (isNaN(date.getTime())) return "";
    return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  }

  function serviceLabel(value) {
    return SERVICE_LABELS[value] || "Photography session";
  }

  function statusLabel(value) {
    var label = String(value || "pending");
    return label.charAt(0).toUpperCase() + label.slice(1);
  }

  function badge(status) {
    var span = document.createElement("span");
    span.className = "badge badge--" + (status || "pending");
    span.textContent = statusLabel(status);
    return span;
  }

  function metaRow(values) {
    var row = document.createElement("div");
    row.className = "inquiry-meta";
    values.forEach(function (value) {
      if (!value) return;
      var item = document.createElement("span");
      item.textContent = value;
      row.appendChild(item);
    });
    return row;
  }

  function buildInquiryCard(item, options) {
    options = options || {};
    var card = document.createElement("article");
    card.className = "inquiry-item";

    var top = document.createElement("div");
    top.className = "inquiry-item__top";

    var title = document.createElement("h3");
    title.className = "inquiry-item__title";
    title.textContent = serviceLabel(item.service_type);

    top.appendChild(title);
    top.appendChild(badge(item.status));
    card.appendChild(top);

    card.appendChild(
      metaRow([
        formatDate(item.preferred_date),
        item.location,
        item.group_size ? item.group_size + (item.group_size === 1 ? " person" : " people") : "",
      ])
    );

    if (item.message && !options.compact) {
      var message = document.createElement("p");
      message.className = "inquiry-message";
      message.textContent = item.message;
      card.appendChild(message);
    }

    if (item.created_at) {
      var sent = document.createElement("p");
      sent.className = "inquiry-item__foot";
      sent.textContent = "Sent " + formatTimestamp(item.created_at);
      card.appendChild(sent);
    }

    return card;
  }

  function renderList(container, items, emptyEl, options) {
    if (!container) return;
    container.textContent = "";

    if (!items.length) {
      if (emptyEl) emptyEl.hidden = false;
      return;
    }

    if (emptyEl) emptyEl.hidden = true;
    items.forEach(function (item) {
      container.appendChild(buildInquiryCard(item, options));
    });
  }

  function loadInquiries(auth) {
    var loading = $("[data-inquiries-loading]");
    var list = $("[data-inquiry-list]");
    var empty = $("[data-inquiry-empty]");
    var bookingList = $("[data-booking-list]");
    var bookingEmpty = $("[data-booking-empty]");

    if (loading) loading.hidden = false;
    setStatus("[data-inquiries-status]", "", null);

    return auth.client
      .from("inquiries")
      .select("id, service_type, preferred_date, location, group_size, phone, message, status, created_at")
      .eq("user_id", auth.user.id)
      .order("created_at", { ascending: false })
      .then(function (result) {
        if (result.error) throw result.error;

        var items = result.data || [];
        renderList(list, items, empty);
        renderList(
          bookingList,
          items.filter(function (item) {
            return item.status === "confirmed";
          }),
          bookingEmpty,
          { compact: true }
        );
      })
      .catch(function (error) {
        console.warn("[inquiry] could not load inquiries:", error && error.message);
        setStatus(
          "[data-inquiries-status]",
          "We couldn't load your inquiries right now. Please refresh the page.",
          "error"
        );
        if (empty) empty.hidden = true;
      })
      .then(function () {
        if (loading) loading.hidden = true;
      });
  }

  function validate(form) {
    var service = $("#inq-service");
    var date = $("#inq-date");
    var location = $("#inq-location");
    var group = $("#inq-group");
    var phone = $("#inq-phone");
    var message = $("#inq-message");
    var payment = $("#inq-payment");
    var referral = $("#inq-referral");

    var invalid = [];

    function mark(input, condition, messageText) {
      setFieldError(input, condition);
      if (condition) invalid.push({ input: input, message: messageText });
      return !condition;
    }

    mark(service, !service.value, "Please choose a service type.");
    mark(
      date,
      !date.value || !availableDates[date.value],
      "Please choose an available date."
    );
    mark(location, location.value.trim().length < 2, "Please tell us the location.");
    var groupSize = Number(group.value);
    mark(
      group,
      !Number.isInteger(groupSize) || groupSize < 1 || groupSize > 50,
      "Please enter a number between 1 and 50."
    );
    mark(
      phone,
      !/^[+()0-9\s.-]{6,24}$/.test(phone.value.trim()),
      "Please enter a valid phone or WhatsApp number."
    );
    mark(
      message,
      message.value.trim().length < 10 || message.value.trim().length > 4000,
      "Please add at least 10 characters about your session."
    );
    mark(payment, !payment.value, "Please choose a payment method.");
    mark(referral, !referral.value, "Please tell us how you found us.");

    if (invalid.length) {
      setStatus("[data-inquiry-status]", invalid[0].message, "error");
      invalid[0].input.focus();
      return null;
    }

    return {
      service_type: service.value,
      preferred_date: date.value,
      location: location.value.trim(),
      group_size: groupSize,
      phone: phone.value.trim(),
      message: message.value.trim(),
      payment_preference: payment.value,
      referral_source: referral.value,
    };
  }

  function scrollToTarget() {
    var hash = location.hash;
    if (!hash) return;
    var target = document.getElementById(hash.slice(1));
    if (!target) return;
    var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.setTimeout(function () {
      target.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
    }, 80);
  }

  function prefillService() {
    var select = $("#inq-service");
    if (!select) return;
    var params = new URLSearchParams(location.search);
    var raw = params.get("session");
    if (!raw) return;

    var map = {
      "corporate-events": "corporate_events",
      corporate: "corporate_events",
    };
    var value = map[raw] || raw;
    var exists = Array.prototype.some.call(select.options, function (option) {
      return option.value === value;
    });
    if (exists) select.value = value;
  }

  function loadAvailability(auth) {
    var select = $("#inq-date");
    if (!select) return Promise.resolve();

    select.disabled = true;
    select.textContent = "";
    var loading = document.createElement("option");
    loading.value = "";
    loading.textContent = "Loading available dates…";
    select.appendChild(loading);

    return auth.client
      .rpc("get_availability")
      .then(function (result) {
        if (result.error) throw result.error;

        var blocked = {};
        (result.data || []).forEach(function (row) {
          if (row.day && row.status && row.status !== "available") blocked[row.day] = true;
        });

        availableDates = {};
        var groups = {};
        var start = new Date(baliDate(1) + "T00:00:00Z");
        var end = new Date(baliDate(366) + "T00:00:00Z");
        var count = 0;

        for (var cursor = new Date(start.getTime()); cursor <= end; cursor.setUTCDate(cursor.getUTCDate() + 1)) {
          var iso = cursor.toISOString().slice(0, 10);
          if (blocked[iso]) continue;

          availableDates[iso] = true;
          count += 1;

          var monthKey = iso.slice(0, 7);
          if (!groups[monthKey]) {
            groups[monthKey] = {
              label: formatOptionMonth(cursor),
              dates: [],
            };
          }
          groups[monthKey].dates.push(iso);
        }

        select.textContent = "";

        if (!count) {
          var none = document.createElement("option");
          none.value = "";
          none.textContent = "No available dates right now";
          select.appendChild(none);
          select.disabled = true;
          setStatus(
            "[data-inquiry-status]",
            "There are no open dates at the moment. Please reply to our latest email or check back shortly.",
            "error"
          );
          return;
        }

        var placeholder = document.createElement("option");
        placeholder.value = "";
        placeholder.textContent = "Choose an available date…";
        select.appendChild(placeholder);

        Object.keys(groups).forEach(function (key) {
          var group = document.createElement("optgroup");
          group.label = groups[key].label;
          groups[key].dates.forEach(function (iso) {
            var option = document.createElement("option");
            option.value = iso;
            option.textContent = formatOptionDate(new Date(iso + "T00:00:00Z"));
            group.appendChild(option);
          });
          select.appendChild(group);
        });

        select.disabled = false;
      })
      .catch(function (error) {
        console.warn("[inquiry] could not load availability:", error && error.message);
        select.textContent = "";
        var unavailable = document.createElement("option");
        unavailable.value = "";
        unavailable.textContent = "Availability unavailable";
        select.appendChild(unavailable);
        select.disabled = true;
        setStatus(
          "[data-inquiry-status]",
          "We couldn't load the available dates. Please refresh the page and try again.",
          "error"
        );
      });
  }

  function bindForm(auth) {
    var form = $("[data-inquiry-form]");
    if (!form) return;

    var submit = $("[data-inquiry-submit]", form);
    var phoneInput = $("#inq-phone");
    var groupInput = $("#inq-group");
    var formStartedAt = Date.now();

    if (phoneInput && !phoneInput.value && auth.profile && auth.profile.phone) {
      phoneInput.value = auth.profile.phone;
    }

    var FIELD_MAP = {
      service_type: "#inq-service",
      preferred_date: "#inq-date",
      location: "#inq-location",
      group_size: "#inq-group",
      phone: "#inq-phone",
      message: "#inq-message",
      payment_preference: "#inq-payment",
      referral_source: "#inq-referral",
    };

    function applyServerFields(fields) {
      if (!fields) return;
      var first = null;
      Object.keys(fields).forEach(function (key) {
        var input = FIELD_MAP[key] ? $(FIELD_MAP[key]) : null;
        if (!input) return;
        setFieldError(input, true);
        if (!first) first = input;
      });
      if (first) first.focus();
    }

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      if (submit && submit.disabled) return;

      var honeypot = $("#inq-website");
      if (honeypot && honeypot.value) return;

      clearErrors(form);
      setStatus("[data-inquiry-status]", "", null);

      var payload = validate(form);
      if (!payload) return;

      payload.website = honeypot ? honeypot.value : "";
      payload.form_started_at = formStartedAt;

      setBusy(submit, true, "Sending inquiry…");

      auth.client.auth
        .getSession()
        .then(function (sessionResult) {
          var session = sessionResult && sessionResult.data ? sessionResult.data.session : null;
          if (!session || !session.access_token) {
            location.replace("login.html?next=dashboard.html%23new-inquiry");
            return Promise.reject(new Error("missing_session"));
          }

          return fetch("/api/inquiries", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: "Bearer " + session.access_token,
            },
            body: JSON.stringify(payload),
          }).then(function (response) {
            return response.json().catch(function () {
              return {};
            }).then(function (body) {
              return { response: response, body: body };
            });
          });
        })
        .then(function (result) {
          if (!result || !result.response) return;
          var response = result.response;
          var body = result.body || {};

          if (!response.ok) {
            if (response.status === 401) {
              location.replace("login.html?next=dashboard.html%23new-inquiry");
              return;
            }

            applyServerFields(body.fields);

            var message = body.message || "We couldn't send your inquiry. Please try again in a moment.";
            if (response.status === 429) {
              message = body.message || "Please wait a few minutes before sending another inquiry.";
            } else if (response.status === 403) {
              message = body.message || "Your session is not allowed to send this inquiry. Please sign in again.";
            }
            setStatus("[data-inquiry-status]", message, "error");
            setBusy(submit, false);
            return;
          }

          form.reset();
          if (groupInput) groupInput.value = "1";
          if (phoneInput) phoneInput.value = (auth.profile && auth.profile.phone) || "";
          prefillService();
          formStartedAt = Date.now();
          loadAvailability(auth);

          var note = "Inquiry sent. We'll reply by email, usually within one working day.";
          if (body.emails && body.emails.customer === false) {
            note =
              "Inquiry saved. We couldn't send the confirmation email just now, but the studio can still see it and will reply manually.";
          }
          setStatus("[data-inquiry-status]", note, "success");
          setBusy(submit, false);
          loadInquiries(auth);
        })
        .catch(function (error) {
          if (error && error.message === "missing_session") return;
          console.warn("[inquiry] submit failed:", error && error.message);
          setStatus(
            "[data-inquiry-status]",
            "We couldn't send your inquiry. Check your connection and try again.",
            "error"
          );
          setBusy(submit, false);
        });
    });

    form.querySelectorAll("input, select, textarea").forEach(function (input) {
      var clear = function () {
        setFieldError(input, false);
      };
      input.addEventListener("input", clear);
      input.addEventListener("change", clear);
    });
  }

  function init() {
    if (!window.TC || !window.TC.auth) return;
    var form = $("[data-inquiry-form]");
    if (!form) return;

    window.TC.auth
      .require()
      .then(function (auth) {
        current = auth;
        var profile = auth.profile || {};
        var email = profile.email || (auth.user && auth.user.email) || "";
        var name = profile.full_name || (auth.user && auth.user.user_metadata && auth.user.user_metadata.full_name) || "your account";

        setText("[data-inquiry-name]", name);
        setText("[data-inquiry-email]", email);
        prefillService();
        bindForm(auth);
        loadAvailability(auth);
        return loadInquiries(auth).then(scrollToTarget);
      })
      .catch(function (error) {
        if (error && error.code === "redirected") return;
        console.warn("[inquiry] could not initialise:", error && error.message);
        setStatus(
          "[data-inquiry-status]",
          "We couldn't load the inquiry form. Please refresh the page or sign in again.",
          "error"
        );
      });
  }

  window.TC = window.TC || {};
  window.TC.inquiries = {
    reload: function () {
      return current ? loadInquiries(current) : Promise.resolve();
    },
  };

  document.addEventListener("DOMContentLoaded", init);
})();
