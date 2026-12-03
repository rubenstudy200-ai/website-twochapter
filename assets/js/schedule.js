/* TWOCHAPTER — availability calendar.
   Customers read date + status through get_availability(). Admins read the
   schedule table (notes included) and can edit dates. */
(function () {
  "use strict";

  var STATUS_LABELS = {
    available: "Available",
    booked: "Booked",
    unavailable: "Unavailable",
    past: "Past",
  };

  var auth = null;
  var isAdmin = false;
  var calendar = null;
  var grid = null;
  var dialog = null;
  var dataMap = {};
  var monthCursor = null;
  var currentDate = "";
  var today = "";

  function $(selector, root) {
    return (root || document).querySelector(selector);
  }

  function setText(selector, value) {
    var el = $(selector);
    if (el) el.textContent = value;
  }

  function setStatus(message, kind) {
    var el = $("[data-schedule-status]");
    if (!el) return;
    el.textContent = message || "";
    el.className = "portal-status" + (kind ? " is-" + kind : "");
  }

  function baliNow() {
    return new Date(Date.now() + 8 * 60 * 60 * 1000);
  }

  function isoDate(year, month, day) {
    return (
      year +
      "-" +
      String(month + 1).padStart(2, "0") +
      "-" +
      String(day).padStart(2, "0")
    );
  }

  function todayISO() {
    var now = baliNow();
    return isoDate(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  }

  function parseISO(value) {
    var parts = String(value).split("-");
    if (parts.length !== 3) return null;
    var date = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));
    return Number.isNaN(date.getTime()) ? null : date;
  }

  function formatFull(value) {
    var date = parseISO(value);
    if (!date) return value;
    return date.toLocaleDateString("en-GB", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });
  }

  function formatMonth(date) {
    return date.toLocaleDateString("en-GB", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });
  }

  function statusFor(date) {
    if (date < today) return "past";
    var row = dataMap[date];
    return row && row.status ? row.status : "available";
  }

  function setMonth(date) {
    monthCursor = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
  }

  function render() {
    if (!grid) return;
    var year = monthCursor.getUTCFullYear();
    var month = monthCursor.getUTCMonth();

    setText("[data-schedule-month]", formatMonth(monthCursor));
    grid.textContent = "";

    var first = new Date(Date.UTC(year, month, 1));
    var offset = (first.getUTCDay() + 6) % 7; // Monday first
    var daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

    for (var i = 0; i < offset; i += 1) {
      var blank = document.createElement("span");
      blank.className = "calendar-day calendar-day--empty";
      blank.setAttribute("aria-hidden", "true");
      grid.appendChild(blank);
    }

    for (var day = 1; day <= daysInMonth; day += 1) {
      var date = isoDate(year, month, day);
      var status = statusFor(date);
      var editable = isAdmin && date >= today;

      var cell;
      if (editable) {
        cell = document.createElement("button");
        cell.type = "button";
        cell.setAttribute("data-schedule-date", date);
      } else {
        cell = document.createElement("div");
        cell.setAttribute("role", "listitem");
      }

      cell.className = "calendar-day is-" + status;
      if (date === today) cell.classList.add("is-today");
      cell.setAttribute(
        "aria-label",
        formatFull(date) + ", " + (STATUS_LABELS[status] || status) + (editable ? ", edit availability" : "")
      );

      var number = document.createElement("span");
      number.className = "calendar-day__number";
      number.textContent = String(day);
      cell.appendChild(number);

      if (status === "booked" || status === "unavailable") {
        var dot = document.createElement("span");
        dot.className = "calendar-day__dot";
        dot.setAttribute("aria-hidden", "true");
        cell.appendChild(dot);
      }

      if (editable && dataMap[date] && dataMap[date].note) {
        cell.setAttribute("data-has-note", "true");
        cell.setAttribute("title", "Internal note");
      }

      grid.appendChild(cell);
    }

  }

  function loadData(showLoading) {
    if (showLoading) setStatus("Loading availability…", null);

    var query;
    if (isAdmin) {
      query = auth.client
        .from("schedule")
        .select("date, status, note, inquiry_id")
        .then(function (result) {
          if (result.error) throw result.error;
          return result.data || [];
        });
    } else {
      query = auth.client.rpc("get_availability").then(function (result) {
        if (result.error) throw result.error;
        return result.data || [];
      });
    }

    return query
      .then(function (rows) {
        dataMap = {};
        rows.forEach(function (row) {
          var date = row.date || row.day;
          if (!date) return;
          dataMap[date] = {
            status: row.status || "available",
            note: row.note || "",
            inquiry_id: row.inquiry_id || null,
          };
        });
        render();
        setStatus("", null);
      })
      .catch(function (error) {
        console.warn("[schedule] could not load availability:", error && error.message);
        setStatus("We couldn't load the availability calendar. Please refresh the page.", "error");
      });
  }

  function ensureDialog() {
    if (dialog) return;
    dialog = document.createElement("dialog");
    dialog.className = "admin-dialog schedule-dialog";
    dialog.setAttribute("aria-labelledby", "schedule-dialog-title");
    dialog.innerHTML = `
      <div class="admin-dialog__head">
        <h2 class="panel__title" id="schedule-dialog-title" data-schedule-dialog-title>Date</h2>
        <button class="admin-dialog__close" type="button" data-schedule-dialog-close>Close <span aria-hidden="true">✕</span></button>
      </div>
      <div class="admin-dialog__body">
        <form data-schedule-form novalidate>
          <div class="field">
            <label for="schedule-status">Availability</label>
            <select id="schedule-status" name="status">
              <option value="available">Available</option>
              <option value="booked">Booked</option>
              <option value="unavailable">Unavailable</option>
            </select>
          </div>
          <div class="field">
            <label for="schedule-note">Internal note (admin only)</label>
            <textarea id="schedule-note" maxlength="500" placeholder="e.g. Held for a wedding, travel day…"></textarea>
            <p class="field__hint">Never shown to customers.</p>
          </div>
          <p class="portal-status" data-schedule-linked hidden></p>
          <p class="portal-status" data-schedule-dialog-status role="status" aria-live="polite"></p>
          <div class="form__foot">
            <button class="btn btn--solid" type="submit" data-schedule-save>Save date</button>
            <button class="btn" type="button" data-schedule-reset>Reset to available</button>
          </div>
        </form>
      </div>`;
    document.body.appendChild(dialog);

    $("[data-schedule-dialog-close]", dialog).addEventListener("click", closeEditor);

    $("[data-schedule-form]", dialog).addEventListener("submit", function (event) {
      event.preventDefault();
      saveDate();
    });

    $("[data-schedule-reset]", dialog).addEventListener("click", function () {
      resetDate();
    });

    dialog.addEventListener("click", function (event) {
      if (event.target === dialog) closeEditor();
    });
  }

  function setDialogStatus(message, kind) {
    var el = $("[data-schedule-dialog-status]", dialog);
    if (!el) return;
    el.textContent = message || "";
    el.className = "portal-status" + (kind ? " is-" + kind : "");
  }

  function openEditor(date) {
    if (!isAdmin || !auth) return;
    ensureDialog();

    currentDate = date;
    var existing = dataMap[date] || null;

    setText("[data-schedule-dialog-title]", formatFull(date));
    $("#schedule-status", dialog).value = existing ? existing.status : "available";
    $("#schedule-note", dialog).value = (existing && existing.note) || "";
    setDialogStatus("", null);

    var linked = $("[data-schedule-linked]", dialog);
    if (linked) {
      if (existing && existing.inquiry_id) {
        linked.hidden = false;
        linked.className = "notice";
        linked.textContent =
          "This date is linked to a confirmed inquiry. Changing it here does not change the inquiry status.";
      } else {
        linked.hidden = true;
        linked.textContent = "";
      }
    }

    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
  }

  function closeEditor() {
    if (!dialog) return;
    if (typeof dialog.close === "function") dialog.close();
    else dialog.removeAttribute("open");
  }

  function saveDate() {
    if (!currentDate) return;

    var status = $("#schedule-status", dialog).value;
    var note = $("#schedule-note", dialog).value.trim().slice(0, 500);
    var existing = dataMap[currentDate] || null;
    var saveButton = $("[data-schedule-save]", dialog);

    if (saveButton) saveButton.disabled = true;
    setDialogStatus("Saving…", null);

    var action;
    if (status === "available" && !note) {
      action = auth.client.from("schedule").delete().eq("date", currentDate);
    } else {
      action = auth.client.from("schedule").upsert(
        {
          date: currentDate,
          status: status,
          note: note || null,
          inquiry_id: status === "available" ? null : (existing && existing.inquiry_id) || null,
        },
        { onConflict: "date" }
      );
    }

    action
      .then(function (result) {
        if (result.error) throw result.error;
        closeEditor();
        return loadData(false).then(function () {
          setStatus(
            "Availability updated for " + formatFull(currentDate) + ".",
            "success"
          );
        });
      })
      .catch(function (error) {
        console.warn("[schedule] save failed:", error && error.message);
        setDialogStatus("We couldn't save this date. Please try again.", "error");
      })
      .then(function () {
        if (saveButton) saveButton.disabled = false;
      });
  }

  function resetDate() {
    if (!currentDate) return;
    var resetButton = $("[data-schedule-reset]", dialog);
    if (resetButton) resetButton.disabled = true;
    setDialogStatus("Resetting…", null);

    auth.client
      .from("schedule")
      .delete()
      .eq("date", currentDate)
      .then(function (result) {
        if (result.error) throw result.error;
        closeEditor();
        return loadData(false).then(function () {
          setStatus("Date reset to available.", "success");
        });
      })
      .catch(function (error) {
        console.warn("[schedule] reset failed:", error && error.message);
        setDialogStatus("We couldn't reset this date. Please try again.", "error");
      })
      .then(function () {
        if (resetButton) resetButton.disabled = false;
      });
  }

  function bindControls() {
    var prev = $("[data-schedule-prev]");
    var next = $("[data-schedule-next]");
    var todayButton = $("[data-schedule-today]");

    if (prev) {
      prev.addEventListener("click", function () {
        monthCursor = new Date(Date.UTC(monthCursor.getUTCFullYear(), monthCursor.getUTCMonth() - 1, 1));
        render();
      });
    }
    if (next) {
      next.addEventListener("click", function () {
        monthCursor = new Date(Date.UTC(monthCursor.getUTCFullYear(), monthCursor.getUTCMonth() + 1, 1));
        render();
      });
    }
    if (todayButton) {
      todayButton.addEventListener("click", function () {
        var now = baliNow();
        setMonth(now);
        render();
      });
    }

    grid.addEventListener("click", function (event) {
      var cell = event.target.closest("[data-schedule-date]");
      if (cell) openEditor(cell.getAttribute("data-schedule-date"));
    });
  }

  function init() {
    calendar = $("[data-schedule-calendar]");
    if (!calendar) return;
    grid = $("[data-schedule-grid]", calendar);
    if (!grid) return;

    today = todayISO();
    setMonth(baliNow());

    if (!window.TC || !window.TC.auth) return;

    bindControls();

    window.TC.auth
      .require()
      .then(function (session) {
        auth = session;
        isAdmin = Boolean(session.profile && session.profile.role === "admin");

        setText("[data-schedule-role-label]", isAdmin ? "Admin controls" : "Members only");
        var hint = $("[data-schedule-hint]");
        if (hint) {
          hint.textContent = isAdmin
            ? "Click a date to set availability or add an internal note. Notes are never shown to customers."
            : "Dates marked available can be requested from your dashboard. Booked and unavailable dates cannot.";
        }

        render();
        return loadData(true);
      })
      .catch(function (error) {
        if (error && error.code === "redirected") return;
        console.warn("[schedule] initialisation failed:", error && error.message);
        setStatus("We couldn't load the availability calendar. Please refresh or sign in again.", "error");
      });
  }

  document.addEventListener("DOMContentLoaded", init);
})();
