/* TWOCHAPTER — admin dashboard: customers, inquiries, status, CSV. */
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

  var STATUS_LABELS = {
    pending: "Pending",
    confirmed: "Confirmed",
    cancelled: "Cancelled",
  };

  var auth = null;
  var profiles = [];
  var inquiries = [];
  var customerMap = {};
  var inquiryCounts = {};

  var inquirySearch = "";
  var inquiryStatus = "";
  var customerSearch = "";

  var inquirySort = { key: "created_at", dir: "desc" };
  var customerSort = { key: "created_at", dir: "desc" };

  function $(selector, root) {
    return (root || document).querySelector(selector);
  }

  function $all(selector, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(selector));
  }

  function setText(selector, value) {
    var el = $(selector);
    if (el) el.textContent = value;
  }

  function showNotice(message, kind) {
    var box = $("[data-admin-notice]");
    if (!box) return;
    if (!message) {
      box.hidden = true;
      box.textContent = "";
      return;
    }
    box.hidden = false;
    box.className =
      "notice " + (kind === "success" ? "notice--success" : kind === "info" ? "" : "notice--error");
    box.textContent = message;
    box.setAttribute("role", kind === "success" ? "status" : "alert");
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

  function parseDate(value) {
    if (!value) return null;
    var parts = String(value).split("-");
    if (parts.length !== 3) return null;
    var date = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    return Number.isNaN(date.getTime()) ? null : date;
  }

  function formatDate(value) {
    var date = parseDate(value);
    return date
      ? date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
      : "—";
  }

  function formatTimestamp(value) {
    if (!value) return "—";
    var date = new Date(value);
    return Number.isNaN(date.getTime())
      ? "—"
      : date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  }

  function serviceLabel(value) {
    return SERVICE_LABELS[value] || "Session";
  }

  function statusLabel(value) {
    return STATUS_LABELS[value] || "Pending";
  }

  function customerOf(inquiry) {
    return customerMap[inquiry.user_id] || null;
  }

  function customerName(inquiry) {
    var customer = customerOf(inquiry);
    return (customer && customer.full_name) || "Unknown customer";
  }

  function customerEmail(inquiry) {
    var customer = customerOf(inquiry);
    return (customer && customer.email) || "";
  }

  function initials(name, email) {
    var source = (name || email || "C").trim();
    var parts = source.split(/\s+/).filter(Boolean);
    if (!parts.length) return "C";
    if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
    return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
  }

  function compareValues(a, b, direction) {
    var result;
    if (typeof a === "number" && typeof b === "number") {
      result = a - b;
    } else {
      result = String(a || "").localeCompare(String(b || ""), "en", { sensitivity: "base" });
    }
    return direction === "asc" ? result : -result;
  }

  function sortRows(rows, key, direction, getter) {
    return rows.slice().sort(function (a, b) {
      return compareValues(getter(a, key), getter(b, key), direction);
    });
  }

  function inquirySortValue(item, key) {
    switch (key) {
      case "customer":
        return customerName(item) + " " + customerEmail(item);
      case "service":
        return serviceLabel(item.service_type);
      case "preferred_date":
        return item.preferred_date || "";
      case "location":
        return item.location || "";
      case "group_size":
        return Number(item.group_size) || 0;
      case "status":
        return item.status || "";
      case "created_at":
      default:
        return item.created_at || "";
    }
  }

  function filteredInquiries() {
    var haystack = inquirySearch.trim().toLowerCase();
    var rows = inquiries.filter(function (item) {
      if (inquiryStatus && item.status !== inquiryStatus) return false;
      if (!haystack) return true;
      var text = [
        customerName(item),
        customerEmail(item),
        serviceLabel(item.service_type),
        item.location,
        item.status,
        item.message,
      ]
        .join(" ")
        .toLowerCase();
      return text.indexOf(haystack) !== -1;
    });
    return sortRows(rows, inquirySort.key, inquirySort.dir, inquirySortValue);
  }

  function filteredCustomers() {
    var haystack = customerSearch.trim().toLowerCase();
    var rows = profiles
      .filter(function (profile) {
        return profile.role === "user";
      })
      .filter(function (profile) {
        if (!haystack) return true;
        var text = [profile.full_name, profile.email, profile.phone].join(" ").toLowerCase();
        return text.indexOf(haystack) !== -1;
      });

    return sortRows(rows, customerSort.key, customerSort.dir, function (profile, key) {
      if (key === "inquiries") return inquiryCounts[profile.id] || 0;
      if (key === "name") return profile.full_name || "";
      if (key === "email") return profile.email || "";
      if (key === "phone") return profile.phone || "";
      return profile.created_at || "";
    });
  }

  function renderStats() {
    var customers = profiles.filter(function (profile) {
      return profile.role === "user";
    }).length;
    var weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    var newCount = inquiries.filter(function (item) {
      return new Date(item.created_at).getTime() >= weekAgo;
    }).length;
    var pending = inquiries.filter(function (item) {
      return item.status === "pending";
    }).length;
    var confirmed = inquiries.filter(function (item) {
      return item.status === "confirmed";
    }).length;

    setText('[data-count="customers"]', String(customers));
    setText('[data-count="new"]', String(newCount));
    setText('[data-count="pending"]', String(pending));
    setText('[data-count="confirmed"]', String(confirmed));
  }

  function statusBadge(status) {
    var span = document.createElement("span");
    span.className = "badge badge--" + (status || "pending");
    span.textContent = statusLabel(status);
    return span;
  }

  function inquiryRow(item) {
    var tr = document.createElement("tr");
    tr.setAttribute("data-inquiry-row", item.id);

    var customerCell = document.createElement("td");
    var customerStack = document.createElement("div");
    customerStack.className = "cell-stack";
    var name = document.createElement("strong");
    name.textContent = customerName(item);
    var email = document.createElement("span");
    email.className = "cell-muted";
    email.textContent = customerEmail(item);
    customerStack.appendChild(name);
    if (customerEmail(item)) customerStack.appendChild(email);
    customerCell.appendChild(customerStack);

    var serviceCell = document.createElement("td");
    serviceCell.textContent = serviceLabel(item.service_type);

    var dateCell = document.createElement("td");
    dateCell.textContent = formatDate(item.preferred_date);

    var locationCell = document.createElement("td");
    locationCell.textContent = item.location || "—";

    var groupCell = document.createElement("td");
    groupCell.textContent = item.group_size
      ? item.group_size + (Number(item.group_size) === 1 ? " person" : " people")
      : "—";

    var statusCell = document.createElement("td");
    var statusStack = document.createElement("div");
    statusStack.className = "cell-stack";
    statusStack.appendChild(statusBadge(item.status));

    var select = document.createElement("select");
    select.className = "status-select";
    select.setAttribute("data-status-inquiry", item.id);
    select.setAttribute("aria-label", "Status for " + customerName(item));
    ["pending", "confirmed", "cancelled"].forEach(function (status) {
      var option = document.createElement("option");
      option.value = status;
      option.textContent = statusLabel(status);
      if (item.status === status) option.selected = true;
      select.appendChild(option);
    });
    statusStack.appendChild(select);
    statusCell.appendChild(statusStack);

    var createdCell = document.createElement("td");
    createdCell.textContent = formatTimestamp(item.created_at);

    var actionCell = document.createElement("td");
    var details = document.createElement("button");
    details.className = "btn btn--tiny";
    details.type = "button";
    details.setAttribute("data-view-inquiry", item.id);
    details.setAttribute("aria-label", "View details for " + customerName(item));
    details.textContent = "Details";
    actionCell.appendChild(details);

    tr.appendChild(customerCell);
    tr.appendChild(serviceCell);
    tr.appendChild(dateCell);
    tr.appendChild(locationCell);
    tr.appendChild(groupCell);
    tr.appendChild(statusCell);
    tr.appendChild(createdCell);
    tr.appendChild(actionCell);
    return tr;
  }

  function setSortHeaders(scope, activeKey) {
    $all("[data-sort-" + scope + "]").forEach(function (button) {
      var th = button.closest("th");
      if (!th) return;
      if (button.getAttribute("data-sort-" + scope) === activeKey) {
        th.setAttribute(
          "aria-sort",
          (scope === "inquiries" ? inquirySort : customerSort).dir === "asc" ? "ascending" : "descending"
        );
      } else {
        th.setAttribute("aria-sort", "none");
      }
    });
  }

  function renderInquiries() {
    var tbody = $("[data-inquiry-rows]");
    var wrap = tbody ? tbody.closest(".table-wrap") : null;
    var empty = $("[data-inquiry-empty]");
    var rows = filteredInquiries();

    setText("[data-inquiry-count]", String(inquiries.length));
    setSortHeaders("inquiries", inquirySort.key);

    if (!tbody) return;
    tbody.textContent = "";

    if (!rows.length) {
      if (wrap) wrap.hidden = true;
      if (empty) empty.hidden = false;
      return;
    }

    if (wrap) wrap.hidden = false;
    if (empty) empty.hidden = true;
    rows.forEach(function (item) {
      tbody.appendChild(inquiryRow(item));
    });
  }

  function customerRow(profile) {
    var tr = document.createElement("tr");

    var nameCell = document.createElement("td");
    var nameStack = document.createElement("div");
    nameStack.className = "cell-stack";
    var name = document.createElement("strong");
    name.textContent = profile.full_name || "—";
    var role = document.createElement("span");
    role.className = "cell-muted";
    role.textContent = profile.role === "admin" ? "Admin" : "Customer";
    nameStack.appendChild(name);
    nameStack.appendChild(role);
    nameCell.appendChild(nameStack);

    var emailCell = document.createElement("td");
    emailCell.textContent = profile.email || "—";

    var phoneCell = document.createElement("td");
    phoneCell.textContent = profile.phone || "—";

    var registeredCell = document.createElement("td");
    registeredCell.textContent = formatTimestamp(profile.created_at);

    var countCell = document.createElement("td");
    countCell.textContent = String(inquiryCounts[profile.id] || 0);

    tr.appendChild(nameCell);
    tr.appendChild(emailCell);
    tr.appendChild(phoneCell);
    tr.appendChild(registeredCell);
    tr.appendChild(countCell);
    return tr;
  }

  function renderCustomers() {
    var tbody = $("[data-customer-rows]");
    var wrap = tbody ? tbody.closest(".table-wrap") : null;
    var empty = $("[data-customer-empty]");
    var rows = filteredCustomers();

    setText(
      "[data-customer-count]",
      String(
        profiles.filter(function (profile) {
          return profile.role === "user";
        }).length
      )
    );
    setSortHeaders("customers", customerSort.key);

    if (!tbody) return;
    tbody.textContent = "";

    if (!rows.length) {
      if (wrap) wrap.hidden = true;
      if (empty) empty.hidden = false;
      return;
    }

    if (wrap) wrap.hidden = false;
    if (empty) empty.hidden = true;
    rows.forEach(function (profile) {
      tbody.appendChild(customerRow(profile));
    });
  }

  function renderAll() {
    renderStats();
    renderInquiries();
    renderCustomers();
  }

  function setTab(name, focus) {
    var order = ["inquiries", "customers", "schedule"];
    var target = order.indexOf(name) === -1 ? "inquiries" : name;

    $all("[data-admin-tab]").forEach(function (button) {
      var selected = button.getAttribute("data-admin-tab") === target;
      button.setAttribute("aria-selected", selected ? "true" : "false");
      button.tabIndex = selected ? 0 : -1;
      if (selected && focus) button.focus();
    });

    $all("[data-admin-panel]").forEach(function (panel) {
      var selected = panel.getAttribute("data-admin-panel") === target;
      panel.hidden = !selected;
    });
  }

  function uuid() {
    return "";
  }

  function openDialog(item) {
    var dialog = $("#admin-inquiry-dialog");
    var body = $("[data-dialog-body]");
    if (!dialog || !body) return;

    var customer = customerOf(item) || {};
    setText("#admin-dialog-title", "Inquiry — " + customerName(item));
    body.textContent = "";

    var grid = document.createElement("div");
    grid.className = "detail-grid";

    function addRow(label, value) {
      var row = document.createElement("div");
      row.className = "detail-row";
      var labelEl = document.createElement("span");
      labelEl.className = "detail-label";
      labelEl.textContent = label;
      var valueEl = document.createElement("span");
      valueEl.className = "detail-value";
      valueEl.textContent = value || "—";
      row.appendChild(labelEl);
      row.appendChild(valueEl);
      grid.appendChild(row);
    }

    addRow("Customer", customerName(item));
    addRow("Email", customer.email || "—");
    addRow("Phone / WhatsApp", item.phone || customer.phone || "—");
    addRow("Service", serviceLabel(item.service_type));
    addRow("Preferred date", formatDate(item.preferred_date));
    addRow("Location", item.location || "—");
    addRow("Group size", item.group_size ? String(item.group_size) : "—");
    addRow("Status", statusLabel(item.status));
    addRow("Submitted", formatTimestamp(item.created_at));
    addRow("Reference", String(item.id).slice(0, 8).toUpperCase());

    body.appendChild(grid);

    var messageLabel = document.createElement("p");
    messageLabel.className = "detail-label";
    messageLabel.textContent = "Message";
    var message = document.createElement("p");
    message.className = "detail-message";
    message.textContent = item.message || "—";
    body.appendChild(messageLabel);
    body.appendChild(message);

    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
  }

  function closeDialog() {
    var dialog = $("#admin-inquiry-dialog");
    if (!dialog) return;
    if (typeof dialog.close === "function") dialog.close();
    else dialog.removeAttribute("open");
  }

  function csvCell(value) {
    var text = value === null || value === undefined ? "" : String(value);
    if (/^[=+\-@]/.test(text)) text = "'" + text;
    return '"' + text.replace(/"/g, '""') + '"';
  }

  function downloadCsv(filename, rows) {
    var csv = "\uFEFF" + rows.map(function (row) {
      return row.map(csvCell).join(",");
    }).join("\r\n");

    var blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    var url = URL.createObjectURL(blob);
    var link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  function todayFile() {
    return new Date().toISOString().slice(0, 10);
  }

  function exportInquiries() {
    var rows = [["Reference", "Customer", "Email", "Phone", "Service", "Preferred date", "Location", "Group size", "Status", "Message", "Submitted"]];
    filteredInquiries().forEach(function (item) {
      var customer = customerOf(item) || {};
      rows.push([
        String(item.id).slice(0, 8).toUpperCase(),
        customerName(item),
        customer.email || "",
        item.phone || customer.phone || "",
        serviceLabel(item.service_type),
        item.preferred_date || "",
        item.location || "",
        item.group_size || "",
        item.status || "",
        item.message || "",
        item.created_at || "",
      ]);
    });
    downloadCsv("twochapter-inquiries-" + todayFile() + ".csv", rows);
  }

  function exportCustomers() {
    var rows = [["Name", "Email", "Phone", "Registered", "Inquiries"]];
    filteredCustomers().forEach(function (profile) {
      rows.push([
        profile.full_name || "",
        profile.email || "",
        profile.phone || "",
        profile.created_at || "",
        inquiryCounts[profile.id] || 0,
      ]);
    });
    downloadCsv("twochapter-customers-" + todayFile() + ".csv", rows);
  }

  function handleStatusChange(select) {
    var id = select.getAttribute("data-status-inquiry");
    var item = inquiries.find(function (row) {
      return row.id === id;
    });
    if (!item) return;

    var previous = item.status;
    var next = select.value;
    if (next === previous) return;

    select.disabled = true;
    setStatus("[data-inquiry-list-status]", "Updating status…", null);

    auth.client.auth
      .getSession()
      .then(function (sessionResult) {
        var session = sessionResult && sessionResult.data ? sessionResult.data.session : null;
        if (!session || !session.access_token) {
          location.replace("login.html?next=admin.html");
          return Promise.reject(new Error("missing_session"));
        }

        return fetch("/api/admin/inquiry-status", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + session.access_token,
          },
          body: JSON.stringify({ inquiry_id: id, status: next }),
        }).then(function (response) {
          return response.json().catch(function () { return {}; }).then(function (body) {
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
            location.replace("login.html?next=admin.html");
            return;
          }
          if (response.status === 403) {
            location.replace("dashboard.html?error=forbidden");
            return;
          }

          select.value = previous;
          select.disabled = false;
          var message = body.message || "We couldn't update the status. Please try again.";
          showNotice(message, "error");
          setStatus("[data-inquiry-list-status]", message, "error");
          return;
        }

        item.status = (body.inquiry && body.inquiry.status) || next;
        select.disabled = false;
        renderAll();
        setStatus("[data-inquiry-list-status]", "", null);

        if (body.emailSent) {
          showNotice(
            "Status updated to " + statusLabel(item.status) + ". The customer has been emailed.",
            "success"
          );
        } else {
          showNotice(
            "Status updated to " +
              statusLabel(item.status) +
              ", but the customer email couldn't be sent. Check the SMTP/Brevo settings.",
            "error"
          );
        }
      })
      .catch(function (error) {
        if (error && error.message === "missing_session") return;
        console.warn("[admin] status update failed:", error && error.message);
        select.value = previous;
        select.disabled = false;
        showNotice("We couldn't update the status. Check your connection and try again.", "error");
        setStatus("[data-inquiry-list-status]", "", null);
      });
  }

  function bindTabs() {
    $all("[data-admin-tab]").forEach(function (button) {
      button.addEventListener("click", function () {
        setTab(button.getAttribute("data-admin-tab"), false);
      });
      button.addEventListener("keydown", function (event) {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        var order = ["inquiries", "customers", "schedule"];
        var current = button.getAttribute("data-admin-tab");
        var index = order.indexOf(current);
        var nextIndex =
          event.key === "ArrowRight"
            ? (index + 1) % order.length
            : (index - 1 + order.length) % order.length;
        setTab(order[nextIndex], true);
      });
    });
  }

  function bindSorting() {
    $all("[data-sort-inquiries]").forEach(function (button) {
      button.addEventListener("click", function () {
        var key = button.getAttribute("data-sort-inquiries");
        if (inquirySort.key === key) {
          inquirySort.dir = inquirySort.dir === "asc" ? "desc" : "asc";
        } else {
          inquirySort.key = key;
          inquirySort.dir = key === "created_at" ? "desc" : "asc";
        }
        renderInquiries();
      });
    });

    $all("[data-sort-customers]").forEach(function (button) {
      button.addEventListener("click", function () {
        var key = button.getAttribute("data-sort-customers");
        if (customerSort.key === key) {
          customerSort.dir = customerSort.dir === "asc" ? "desc" : "asc";
        } else {
          customerSort.key = key;
          customerSort.dir = key === "created_at" ? "desc" : "asc";
        }
        renderCustomers();
      });
    });
  }

  function bindToolbar() {
    var inquirySearchInput = $("[data-inquiry-search]");
    var inquiryFilter = $("[data-inquiry-filter]");
    var customerSearchInput = $("[data-customer-search]");

    if (inquirySearchInput) {
      inquirySearchInput.addEventListener("input", function () {
        inquirySearch = inquirySearchInput.value;
        renderInquiries();
      });
    }
    if (inquiryFilter) {
      inquiryFilter.addEventListener("change", function () {
        inquiryStatus = inquiryFilter.value;
        renderInquiries();
      });
    }
    if (customerSearchInput) {
      customerSearchInput.addEventListener("input", function () {
        customerSearch = customerSearchInput.value;
        renderCustomers();
      });
    }
  }

  function bindActions() {
    var inquiryBody = $("[data-inquiry-rows]");
    if (inquiryBody) {
      inquiryBody.addEventListener("change", function (event) {
        var select = event.target.closest("[data-status-inquiry]");
        if (select) handleStatusChange(select);
      });
      inquiryBody.addEventListener("click", function (event) {
        var button = event.target.closest("[data-view-inquiry]");
        if (!button) return;
        var item = inquiries.find(function (row) {
          return row.id === button.getAttribute("data-view-inquiry");
        });
        if (item) openDialog(item);
      });
    }

    $all("[data-export-inquiries]").forEach(function (button) {
      button.addEventListener("click", exportInquiries);
    });
    $all("[data-export-customers]").forEach(function (button) {
      button.addEventListener("click", exportCustomers);
    });

    var dialog = $("#admin-inquiry-dialog");
    if (dialog) {
      $all("[data-dialog-close]", dialog).forEach(function (button) {
        button.addEventListener("click", closeDialog);
      });
      dialog.addEventListener("click", function (event) {
        if (event.target === dialog) closeDialog();
      });
    }
  }

  function loadData() {
    var loading = $("[data-admin-loading]");
    if (loading) loading.hidden = false;

    return Promise.all([
      auth.client
        .from("profiles")
        .select("id, full_name, email, phone, role, created_at")
        .order("created_at", { ascending: false }),
      auth.client
        .from("inquiries")
        .select("id, user_id, service_type, preferred_date, location, group_size, phone, message, status, created_at")
        .order("created_at", { ascending: false }),
    ])
      .then(function (results) {
        var profileResult = results[0];
        var inquiryResult = results[1];
        if (profileResult.error) throw profileResult.error;
        if (inquiryResult.error) throw inquiryResult.error;

        profiles = profileResult.data || [];
        inquiries = inquiryResult.data || [];

        customerMap = {};
        profiles.forEach(function (profile) {
          customerMap[profile.id] = profile;
        });

        inquiryCounts = {};
        inquiries.forEach(function (item) {
          inquiryCounts[item.user_id] = (inquiryCounts[item.user_id] || 0) + 1;
        });

        renderAll();
      })
      .catch(function (error) {
        console.warn("[admin] could not load data:", error && error.message);
        showNotice(
          "We couldn't load the studio data. Check the database grants and try refreshing.",
          "error"
        );
      })
      .then(function () {
        if (loading) loading.hidden = true;
      });
  }

  function init() {
    if (!window.TC || !window.TC.auth) return;

    bindTabs();
    bindSorting();
    bindToolbar();
    bindActions();

    window.TC.auth
      .require({ admin: true })
      .then(function (session) {
        auth = session;
        var profile = session.profile || {};
        var email = profile.email || (session.user && session.user.email) || "";
        setText("[data-admin-name]", profile.full_name || email || "Admin");
        setText("[data-admin-email]", email);
        return loadData();
      })
      .catch(function (error) {
        if (error && error.code === "redirected") return;
        console.warn("[admin] initialisation failed:", error && error.message);
        var loading = $("[data-admin-loading]");
        if (loading) loading.hidden = true;
        showNotice("We couldn't load the admin dashboard. Please refresh or sign in again.", "error");
      });
  }

  document.addEventListener("DOMContentLoaded", init);
})();
