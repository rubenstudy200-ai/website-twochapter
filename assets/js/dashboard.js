/* TWOCHAPTER — customer dashboard (Phase 1: account details). */
(function () {
  "use strict";

  var current = null;

  function $(selector) {
    return document.querySelector(selector);
  }

  function setText(selector, value) {
    var el = $(selector);
    if (el) el.textContent = value;
  }

  function initials(name, email) {
    var source = (name || email || "").trim();
    if (!source) return "T";
    var parts = source.split(/\s+/).filter(Boolean);
    if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
    return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
  }

  function formatMonth(value) {
    if (!value) return "—";
    try {
      return new Date(value).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
    } catch (error) {
      return "—";
    }
  }

  function showNotice(message, kind) {
    var box = $("[data-dashboard-notice]");
    if (!box) return;
    if (!message) {
      box.hidden = true;
      box.textContent = "";
      return;
    }
    box.hidden = false;
    box.className = "notice " + (kind === "success" ? "notice--success" : "notice--error");
    box.textContent = message;
    box.setAttribute("role", kind === "success" ? "status" : "alert");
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

  function applyProfile(auth) {
    var profile = auth.profile || {};
    var email = profile.email || (auth.user && auth.user.email) || "";
    var metaName = auth.user && auth.user.user_metadata ? auth.user.user_metadata.full_name : "";
    var name = profile.full_name || metaName || (email ? email.split("@")[0] : "there");
    var role = profile.role || "user";

    setText("[data-account-name]", name);
    setText("[data-account-email]", email);
    setText("[data-account-since]", profile.created_at ? "Member since " + formatMonth(profile.created_at) : "Signed in");
    setText("[data-account-initials]", initials(name, email));
    setText("[data-first-name]", name.split(/\s+/)[0]);

    var roleEl = $("[data-account-role]");
    if (roleEl) {
      roleEl.textContent = role === "admin" ? "Admin access" : "Client account";
      roleEl.classList.toggle("account-role--admin", role === "admin");
    }

    var adminLink = $("[data-admin-link]");
    if (adminLink) adminLink.hidden = role !== "admin";

    var nameField = $("#profile-name");
    var phoneField = $("#profile-phone");
    var emailField = $("#profile-email");
    if (nameField) nameField.value = profile.full_name || metaName || "";
    if (phoneField) phoneField.value = profile.phone || "";
    if (emailField) emailField.value = email;

    var loading = $("[data-dashboard-loading]");
    if (loading) loading.hidden = true;

    if (!auth.profile) {
      showNotice(
        "We signed you in, but couldn't load your profile. The studio may still be finishing the database setup. Please try again later.",
        "error"
      );
    }
  }

  function bindProfileForm(auth) {
    var form = $("[data-profile-form]");
    if (!form) return;

    var status = $("[data-profile-status]");
    var saveStatus = $("[data-account-save-status]");
    var submit = $("[data-profile-submit]", form);
    var nameInput = $("#profile-name");
    var editButton = $("[data-account-edit]");
    var cancelButton = $("[data-account-cancel]");

    function currentName() {
      var profile = auth.profile || {};
      var metaName = auth.user && auth.user.user_metadata ? auth.user.user_metadata.full_name : "";
      return profile.full_name || metaName || "";
    }

    function setStatus(message, kind) {
      if (!status) return;
      status.textContent = message || "";
      status.className = "portal-status" + (kind ? " is-" + kind : "");
    }

    function setSaveStatus(message, kind) {
      if (!saveStatus) return;
      saveStatus.textContent = message || "";
      saveStatus.className = "portal-status" + (kind ? " is-" + kind : "");
    }

    function openEditor() {
      if (!nameInput) return;
      nameInput.value = currentName();
      form.hidden = false;
      if (editButton) editButton.hidden = true;
      setSaveStatus("", null);
      setStatus("", null);
      nameInput.focus();
      nameInput.select();
    }

    function closeEditor() {
      form.hidden = true;
      if (editButton) editButton.hidden = false;
      setStatus("", null);
      if (nameInput) {
        nameInput.value = currentName();
        var field = nameInput.closest(".field");
        if (field) field.classList.remove("has-error");
        nameInput.removeAttribute("aria-invalid");
      }
    }

    if (editButton) editButton.addEventListener("click", openEditor);
    if (cancelButton) cancelButton.addEventListener("click", closeEditor);

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      if (submit && submit.disabled) return;
      if (!nameInput) return;

      var name = nameInput.value.trim();

      if (!name) {
        nameInput.closest(".field").classList.add("has-error");
        nameInput.setAttribute("aria-invalid", "true");
        nameInput.focus();
        setStatus("Please enter your name.", "error");
        return;
      }
      nameInput.closest(".field").classList.remove("has-error");
      nameInput.removeAttribute("aria-invalid");

      setBusy(submit, true, "Saving…");
      setStatus("", null);
      setSaveStatus("", null);

      auth.client
        .from("profiles")
        .update({ full_name: name })
        .eq("id", auth.user.id)
        .select("id, full_name")
        .maybeSingle()
        .then(function (result) {
          if (result.error) throw result.error;
          if (!result.data) throw new Error("Profile could not be updated.");

          if (auth.profile) auth.profile.full_name = name;

          setText("[data-account-name]", name);
          setText("[data-first-name]", name.split(/\s+/)[0]);
          setText(
            "[data-account-initials]",
            initials(name, (auth.profile && auth.profile.email) || (auth.user && auth.user.email) || "")
          );
          setText("[data-inquiry-name]", name);

          form.hidden = true;
          if (editButton) editButton.hidden = false;
          if (nameInput) nameInput.value = name;
          setSaveStatus("Name saved.", "success");
          showNotice("", null);
          setBusy(submit, false);
        })
        .catch(function (error) {
          console.warn("[dashboard] profile update failed:", error && error.message);
          setStatus("We couldn't save your name. Please try again.", "error");
          setBusy(submit, false);
        });
    });

    form.querySelectorAll("input").forEach(function (input) {
      input.addEventListener("input", function () {
        var field = input.closest(".field");
        if (field) field.classList.remove("has-error");
        input.removeAttribute("aria-invalid");
      });
    });
  }

  function init() {
    if (!window.TC || !window.TC.auth) return;

    var params = new URLSearchParams(location.search);
    if (params.get("error") === "forbidden") {
      showNotice("You don't have access to the admin dashboard. You're signed in as a client.", "error");
    }

    window.TC.auth
      .require()
      .then(function (auth) {
        current = auth;
        applyProfile(auth);
        bindProfileForm(auth);
      })
      .catch(function (error) {
        if (error && error.code === "redirected") return;
        console.warn("[dashboard] could not load account:", error && error.message);
        var loading = $("[data-dashboard-loading]");
        if (loading) loading.hidden = true;
        showNotice("We couldn't load your account right now. Please refresh the page or sign in again.", "error");
      });
  }

  document.addEventListener("DOMContentLoaded", init);
})();
