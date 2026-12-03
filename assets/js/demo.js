/* TWOCHAPTER — presentation demo interactions only (no backend). */
(function () {
  "use strict";

  function initials(name) {
    var parts = String(name || "").trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return "T";
    if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
    return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
  }

  function setTab(name, scroll) {
    var buttons = Array.prototype.slice.call(document.querySelectorAll("[data-demo-tab]"));
    var panels = Array.prototype.slice.call(document.querySelectorAll("[data-demo-panel]"));

    buttons.forEach(function (button) {
      var selected = button.getAttribute("data-demo-tab") === name;
      button.setAttribute("aria-selected", selected ? "true" : "false");
      button.tabIndex = selected ? 0 : -1;
    });

    panels.forEach(function (panel) {
      panel.hidden = panel.getAttribute("data-demo-panel") !== name;
    });

    if (scroll) {
      var panel = document.querySelector('[data-demo-panel="' + name + '"]');
      if (panel) {
        var header = document.querySelector(".demo-header");
        var offset = (header ? header.offsetHeight : 0) + 12;
        var top = panel.getBoundingClientRect().top + window.pageYOffset - offset;
        window.scrollTo({ top: top, behavior: "smooth" });
      }
    }
  }

  document.addEventListener("DOMContentLoaded", function () {
    var buttons = Array.prototype.slice.call(document.querySelectorAll("[data-demo-tab]"));
    buttons.forEach(function (button) {
      button.addEventListener("click", function () {
        setTab(button.getAttribute("data-demo-tab"), true);
      });
      button.addEventListener("keydown", function (event) {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        var names = buttons.map(function (item) {
          return item.getAttribute("data-demo-tab");
        });
        var index = names.indexOf(button.getAttribute("data-demo-tab"));
        var next = event.key === "ArrowRight" ? (index + 1) % names.length : (index - 1 + names.length) % names.length;
        setTab(names[next]);
        buttons[next].focus();
      });
    });

    var requested = new URLSearchParams(location.search).get("tab");
    if (requested === "dashboard" || requested === "admin" || requested === "schedule") {
      setTab(requested, true);
    }

    document.querySelectorAll("[data-demo-form]").forEach(function (form) {
      form.addEventListener("submit", function (event) {
        event.preventDefault();
      });
    });

    var accountForm = document.querySelector("[data-demo-account-form]");
    var accountEdit = document.querySelector("[data-demo-account-edit]");
    var accountCancel = document.querySelector("[data-demo-account-cancel]");
    var accountInput = document.querySelector("#demo-profile-name");
    var accountName = document.querySelector("[data-demo-account-name]");
    var accountInitials = document.querySelector("[data-demo-account-initials]");
    var accountStatus = document.querySelector("[data-demo-account-status]");

    if (accountForm && accountEdit && accountInput && accountName) {
      accountEdit.addEventListener("click", function () {
        accountInput.value = accountName.textContent.trim();
        accountForm.hidden = false;
        accountEdit.hidden = true;
        if (accountStatus) accountStatus.textContent = "";
        accountInput.focus();
        accountInput.select();
      });

      if (accountCancel) {
        accountCancel.addEventListener("click", function () {
          accountForm.hidden = true;
          accountEdit.hidden = false;
          if (accountStatus) accountStatus.textContent = "";
        });
      }

      accountForm.addEventListener("submit", function (event) {
        event.preventDefault();
        var name = accountInput.value.trim();
        if (!name) {
          accountInput.focus();
          return;
        }
        accountName.textContent = name;
        if (accountInitials) accountInitials.textContent = initials(name);
        accountForm.hidden = true;
        accountEdit.hidden = false;
        if (accountStatus) accountStatus.textContent = "Name saved.";
      });
    }

    document.querySelectorAll("[data-demo-status]").forEach(function (select) {
      select.addEventListener("change", function () {
        var stack = select.closest(".cell-stack");
        var badge = stack ? stack.querySelector(".badge") : null;
        if (!badge) return;
        var value = select.value.toLowerCase();
        badge.className = "badge badge--" + value;
        badge.textContent = select.value;
      });
    });
  });
})();
