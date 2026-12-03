/* TWOCHAPTER — Supabase browser client.
   Loads public config from /api/config, then creates one cookie-based client
   (via @supabase/ssr bundle) so the Edge middleware can read the session too. */
(function () {
  "use strict";

  var config = null;
  var configPromise = null;
  var client = null;

  function getConfig(force) {
    if (force) {
      config = null;
      configPromise = null;
    }
    if (config) return Promise.resolve(config);
    if (configPromise) return configPromise;

    configPromise = fetch("/api/config", {
      headers: { Accept: "application/json" },
      credentials: "same-origin",
    })
      .then(function (res) {
        if (!res.ok) {
          var httpError = new Error("Could not load site configuration.");
          httpError.code = "config_http";
          throw httpError;
        }
        return res.json();
      })
      .then(function (data) {
        if (!data || !data.supabaseUrl || !data.supabaseAnonKey) {
          var missing = new Error("Supabase is not configured.");
          missing.code = "config_missing";
          throw missing;
        }
        config = data;
        return config;
      })
      .catch(function (error) {
        configPromise = null;
        throw error;
      });

    return configPromise;
  }

  function getClient() {
    if (client) return Promise.resolve(client);

    return getConfig().then(function (cfg) {
      if (!window.TCSupabase || typeof window.TCSupabase.createBrowserClient !== "function") {
        var bundleError = new Error("Supabase bundle failed to load.");
        bundleError.code = "bundle_missing";
        throw bundleError;
      }

      client = window.TCSupabase.createBrowserClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
        cookieOptions: { name: "tc-auth", path: "/" },
      });
      return client;
    });
  }

  function getSession() {
    return getClient().then(function (supabase) {
      return supabase.auth.getSession();
    });
  }

  function getUser() {
    return getClient()
      .then(function (supabase) {
        return supabase.auth.getUser();
      })
      .then(function (result) {
        if (result.error && result.error.name !== "AuthSessionMissingError") {
          throw result.error;
        }
        return { user: result.data ? result.data.user : null, error: result.error || null };
      });
  }

  function getProfile(userId) {
    return getClient().then(function (supabase) {
      return supabase
        .from("profiles")
        .select("id, full_name, email, phone, role, created_at")
        .eq("id", userId)
        .maybeSingle()
        .then(function (result) {
          if (result.error) throw result.error;
          return result.data;
        });
    });
  }

  function signOut() {
    return getClient().then(function (supabase) {
      return supabase.auth.signOut();
    });
  }

  window.TC = {
    getConfig: getConfig,
    getClient: getClient,
    getSession: getSession,
    getUser: getUser,
    getProfile: getProfile,
    signOut: signOut,
  };
})();
