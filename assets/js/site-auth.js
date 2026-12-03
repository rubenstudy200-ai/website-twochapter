/* TWOCHAPTER — auth-aware header + member page guard.
   The real gate is the Edge middleware + RLS; this is UX and a local fallback. */
(function () {
  "use strict";

  var MEMBER_PAGES = ["dashboard.html", "admin.html", "schedule.html"];
  var PUBLIC_PAGES = [
    "index.html",
    "portfolio.html",
    "info.html",
    "services.html",
    "about.html",
    "reviews.html",
    "contact.html",
  ];

  var authPromise = null;

  function currentFile() {
    return location.pathname.split("/").pop() || "index.html";
  }

  function currentRelative() {
    return currentFile() + location.search + location.hash;
  }

  function isMemberPage() {
    return MEMBER_PAGES.indexOf(currentFile()) !== -1;
  }

  function isPublicPage() {
    return PUBLIC_PAGES.indexOf(currentFile()) !== -1;
  }

  function redirectError(code) {
    var error = new Error("Redirecting");
    error.code = code || "redirected";
    return error;
  }

  function go(url) {
    location.replace(url);
  }

  function loginUrl(extra) {
    var params = new URLSearchParams();
    if (extra && extra.next) params.set("next", extra.next);
    if (extra && extra.error) params.set("error", extra.error);
    var query = params.toString();
    return "login.html" + (query ? "?" + query : "");
  }

  function getAuth(force) {
    if (force) authPromise = null;
    if (authPromise) return authPromise;

    authPromise = window.TC.getClient()
      .then(function (client) {
        return client.auth.getUser().then(function (result) {
          if (result.error && result.error.name !== "AuthSessionMissingError") {
            throw result.error;
          }
          var user = result.data ? result.data.user : null;
          if (!user) return { client: client, user: null, profile: null };

          return client
            .from("profiles")
            .select("id, full_name, email, phone, role, created_at")
            .eq("id", user.id)
            .maybeSingle()
            .then(function (profileResult) {
              if (profileResult.error) {
                console.warn("[auth] profile lookup failed:", profileResult.error.message);
              }
              return { client: client, user: user, profile: profileResult.data || null };
            });
        });
      })
      .catch(function (error) {
        authPromise = null;
        throw error;
      });

    return authPromise;
  }

  function applyNav(auth) {
    var signedIn = Boolean(auth && auth.user);
    var hideLoginOnMemberPage = isMemberPage();

    document.querySelectorAll("[data-auth-login]").forEach(function (el) {
      el.hidden = signedIn || hideLoginOnMemberPage;
    });

    document.querySelectorAll("[data-auth-dashboard]").forEach(function (el) {
      el.hidden = !signedIn;
      if (signedIn) el.setAttribute("href", "dashboard.html");
    });

    document.querySelectorAll("[data-auth-logout]").forEach(function (el) {
      el.hidden = !signedIn;
    });
  }

  function setInitialLinkTargets() {
    if (!isPublicPage()) return;
    var next = currentRelative();
    document.querySelectorAll("[data-auth-login]").forEach(function (el) {
      el.setAttribute("href", loginUrl({ next: next }));
    });
  }

  function requireAuth(options) {
    options = options || {};

    return getAuth().then(function (auth) {
      if (!auth.user) {
        var next = isMemberPage() ? currentRelative() : "dashboard.html";
        go(loginUrl({ next: next }));
        throw redirectError("auth_required");
      }

      if (options.admin && (!auth.profile || auth.profile.role !== "admin")) {
        go("dashboard.html?error=forbidden");
        throw redirectError("forbidden");
      }

      applyNav(auth);
      return auth;
    }).catch(function (error) {
      if (error && error.code === "redirected") throw error;

      if (error && (error.code === "config_missing" || error.code === "config_http")) {
        go(loginUrl({ next: currentRelative(), error: "config" }));
        throw redirectError("config");
      }

      throw error;
    });
  }

  function refreshNav() {
    return getAuth().then(applyNav).catch(function (error) {
      if (error && error.code === "config_missing") {
        console.info("[auth] Supabase is not configured yet; showing signed-out nav.");
        return;
      }
      console.warn("[auth] could not refresh nav:", error && error.message);
    });
  }

  function handleLogout(button) {
    if (button.disabled) return;
    button.disabled = true;
    var original = button.textContent;
    button.textContent = "Logging out…";

    window.TC.signOut()
      .catch(function (error) {
        console.warn("[auth] sign-out failed:", error && error.message);
      })
      .then(function () {
        authPromise = null;
        go("index.html");
      })
      .catch(function () {
        button.disabled = false;
        button.textContent = original;
      });
  }

  document.addEventListener("click", function (event) {
    var logout = event.target.closest("[data-auth-logout]");
    if (!logout) return;
    event.preventDefault();
    handleLogout(logout);
  });

  document.addEventListener("DOMContentLoaded", function () {
    setInitialLinkTargets();
    applyNav(null);

    refreshNav().then(function () {
      return window.TC.getClient();
    }).then(function (client) {
      client.auth.onAuthStateChange(function (event) {
        if (event === "SIGNED_OUT") {
          authPromise = null;
          applyNav(null);
          return;
        }
        if (event === "SIGNED_IN" || event === "USER_UPDATED") {
          authPromise = null;
          // Defer: calling other Supabase methods inside this callback can deadlock.
          setTimeout(refreshNav, 0);
        }
      });
    }).catch(function () {
      /* Config missing or bundle failed: keep the signed-out nav. */
    });
  });

  window.TC = window.TC || {};
  window.TC.auth = {
    get: getAuth,
    require: requireAuth,
    refreshNav: refreshNav,
    apply: applyNav,
    isMemberPage: isMemberPage,
  };
})();
