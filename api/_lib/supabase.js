/* TWOCHAPTER — server-side Supabase helpers.
   Only /api functions import this file. Never bundled into the browser. */
const { createClient } = require("@supabase/supabase-js");

function getEnv() {
  return {
    url: process.env.SUPABASE_URL || "",
    anonKey: process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || "",
    serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY || "",
  };
}

function bearerToken(req) {
  const header = req.headers.authorization || req.headers.Authorization || "";
  const match = String(header).match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : "";
}

function createUserClient(token) {
  const env = getEnv();
  if (!env.url || !env.anonKey) {
    const error = new Error("Supabase is not configured on the server.");
    error.code = "config_missing";
    throw error;
  }
  return createClient(env.url, env.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: "Bearer " + token } },
  });
}

function getServiceClient() {
  const env = getEnv();
  if (!env.url || !env.serviceKey) return null;
  return createClient(env.url, env.serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

async function requireUser(req) {
  const token = bearerToken(req);
  if (!token) {
    return { ok: false, status: 401, error: "missing_token", message: "Please sign in again." };
  }

  let client;
  try {
    client = createUserClient(token);
  } catch (error) {
    return { ok: false, status: 500, error: "server_config", message: "Account service is not configured." };
  }

  try {
    const { data, error } = await client.auth.getUser(token);
    if (error || !data || !data.user) {
      return { ok: false, status: 401, error: "invalid_token", message: "Your session has expired. Please sign in again." };
    }
    return { ok: true, client, token, user: data.user };
  } catch (error) {
    console.error("[api] auth verification failed:", error && error.message);
    return { ok: false, status: 401, error: "invalid_token", message: "Your session has expired. Please sign in again." };
  }
}

async function requireAdmin(req) {
  const auth = await requireUser(req);
  if (!auth.ok) return auth;

  try {
    const { data, error } = await auth.client
      .from("profiles")
      .select("role")
      .eq("id", auth.user.id)
      .maybeSingle();

    if (error || !data || data.role !== "admin") {
      return { ok: false, status: 403, error: "forbidden", message: "Administrator access is required." };
    }
    return { ok: true, client: auth.client, token: auth.token, user: auth.user, profile: data };
  } catch (error) {
    console.error("[api] admin lookup failed:", error && error.message);
    return { ok: false, status: 403, error: "forbidden", message: "Administrator access is required." };
  }
}

module.exports = {
  getEnv,
  bearerToken,
  getServiceClient,
  requireUser,
  requireAdmin,
};
