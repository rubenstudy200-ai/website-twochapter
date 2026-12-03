/* TWOCHAPTER — Google-only sign-in.
   First sign-in creates the profile via the Supabase auth trigger. */
(function () {
  "use strict";

  var NEXT_KEY = "tc:next";
  var ALLOWED_NEXT = [
    "index.html",
    "portfolio.html",
    "info.html",
    "services.html",
    "about.html",
    "reviews.html",
    "dashboard.html",
    "admin.html",
    "schedule.html",
  ];

  var client = null;
  var next = "";
  var redirecting = false;

  function $(selector) {
    return document.querySelector(selector);
  }

  function safeNext(raw) {
    if (!raw) return "";
    try {
      var url = new URL(raw, location.origin);
      if (url.origin !== location.origin) return "";
      var file = url.pathname.split("/").pop();
      if (ALLOWED_NEXT.indexOf(file) === -1 || file === "login.html") return "";
      return file + url.search + url.hash;
    } catch (error) {
      return "";
    }
  }

  function resolveNext() {
    var params = new URLSearchParams(location.search);
    var fromQuery = safeNext(params.get("next"));
    if (fromQuery) return fromQuery;

    try {
      var stored = safeNext(sessionStorage.getItem(NEXT_KEY));
      if (stored) return stored;
    } catch (error) {
      /* sessionStorage may be blocked */
    }

    return "dashboard.html";
  }

  function storeNext(value) {
    try {
      sessionStorage.setItem(NEXT_KEY, value);
    } catch (error) {
      /* ignore */
    }
  }

  function showNotice(message, kind) {
    var notice = $("[data-auth-notice]");
    if (!notice) return;
    if (!message) {
      notice.hidden = true;
      notice.textContent = "";
      return;
    }
    notice.hidden = false;
    var modifier = kind === "success" ? "notice--success" : kind === "info" ? "" : "notice--error";
    notice.className = "notice " + modifier;
    notice.textContent = message;
    notice.setAttribute("role", kind === "success" ? "status" : "alert");
  }

  function redirectAfterAuth() {
    if (redirecting) return;
    redirecting = true;

    var destination = next || resolveNext();
    if (!destination || destination === "login.html") destination = "dashboard.html";

    try {
      sessionStorage.removeItem(NEXT_KEY);
    } catch (error) {
      /* ignore */
    }
    location.replace(destination);
  }

  function friendlyError(error) {
    var message = String((error && error.message) || "").toLowerCase();

    if (message.indexOf("provider is not enabled") !== -1 || message.indexOf("unsupported provider") !== -1) {
      return "Google sign-in isn't enabled on the studio's account service yet. Please contact the studio directly for now.";
    }
    if (message.indexOf("access denied") !== -1 || message.indexOf("access_denied") !== -1) {
      return "Google sign-in was cancelled. You can try again whenever you're ready.";
    }
    if (message.indexOf("redirect") !== -1 && message.indexOf("not allowed") !== -1) {
      return "This sign-in redirect isn't allowed yet. Please contact the studio.";
    }
    if (message.indexOf("popup") !== -1) {
      return "Your browser blocked the sign-in window. Allow pop-ups for this site and try again.";
    }
    if (message.indexOf("failed to fetch") !== -1 || message.indexOf("network") !== -1) {
      return "We couldn't reach Google sign-in. Check your connection and try again.";
    }
    return "Google sign-in couldn't be completed. Please try again in a moment.";
  }

  function oauthErrorFromUrl() {
    var params = new URLSearchParams(location.search);
    var hash = new URLSearchParams(location.hash.replace(/^#/, ""));
    var code = params.get("error") || hash.get("error");
    var description = params.get("error_description") || hash.get("error_description");

    if (code === "config") {
      return "Sign-in is temporarily unavailable. The studio needs to finish connecting Google sign-in.";
    }
    if (description) return description.replace(/\+/g, " ");
    if (code) return "Sign-in was cancelled or could not be completed. Please try again.";
    return "";
  }

  function bindGoogle() {
    var button = $("[data-google]");
    if (!button) return;

    button.addEventListener("click", function () {
      if (button.disabled) return;

      if (!client) {
        showNotice(
          "Google sign-in isn't connected in this environment yet. Add the Supabase credentials and enable Google in Supabase.",
          "error"
        );
        return;
      }

      showNotice("", null);
      storeNext(next || resolveNext());
      button.disabled = true;
      button.dataset.label = button.textContent;
      button.textContent = "Connecting to Google…";

      client.auth
        .signInWithOAuth({
          provider: "google",
          options: {
            redirectTo: location.origin + "/login.html",
            skipBrowserRedirect: true,
            queryParams: { prompt: "select_account" },
          },
        })
        .then(function (result) {
          if (result.error) throw result.error;
          if (!result.data || !result.data.url) throw new Error("Could not start Google sign-in.");
          location.assign(result.data.url);
        })
        .catch(function (error) {
          button.disabled = false;
          if (button.dataset.label) {
            button.textContent = button.dataset.label;
            delete button.dataset.label;
          }
          showNotice(friendlyError(error), "error");
        });
    });
  }

  function checkGoogleProvider() {
    var button = $("[data-google]");
    return window.TC.getConfig()
      .then(function (config) {
        return fetch(config.supabaseUrl + "/auth/v1/settings", {
          headers: { apikey: config.supabaseAnonKey },
        });
      })
      .then(function (response) {
        if (!response.ok) return true;
        return response.json();
      })
      .then(function (settings) {
        if (settings && settings.external && settings.external.google === true) return true;
        if (settings && settings.external) {
          if (button) {
            button.disabled = true;
            button.textContent = "Google sign-in unavailable";
          }
          console.warn(
            "[login] Google provider is not enabled in Supabase. Enable it under Authentication → Providers → Google."
          );
          showNotice(
            "Google sign-in is temporarily unavailable. Please try again shortly, or contact the studio directly and we'll help you book.",
            "info"
          );
          return false;
        }
        return true;
      })
      .catch(function () {
        // If the settings check fails, let the normal OAuth flow handle it.
        return true;
      });
  }

  function init() {
    next = resolveNext();
    bindGoogle();

    var pageError = oauthErrorFromUrl();
    if (pageError) showNotice(pageError, "error");

    window.TC.getClient()
      .then(function (supabase) {
        client = supabase;

        supabase.auth.onAuthStateChange(function (event, session) {
          if (!session) return;
          if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
            redirectAfterAuth();
          }
        });

        return supabase.auth.getUser().then(function (result) {
          if (result.data && result.data.user) {
            redirectAfterAuth();
            return;
          }
          return checkGoogleProvider();
        });
      })
      .catch(function (error) {
        console.warn("[login] configuration error:", error && error.message);
        var isLocal = location.hostname === "localhost" || location.hostname === "127.0.0.1";
        showNotice(
          isLocal
            ? "Preview mode: the account service isn't connected yet. Add Supabase credentials to .env.local and enable Google in Supabase."
            : "Sign-in is temporarily unavailable while we finish connecting Google sign-in. Please contact the studio directly.",
          "info"
        );
      });
  }

  document.addEventListener("DOMContentLoaded", init);
})();
