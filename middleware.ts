import { createServerClient } from "@supabase/ssr";
import { next } from "@vercel/edge";
import { parse, serialize } from "cookie";

/* Hard gate for member pages. Runs before the static HTML is served, so a
   logged-out visitor never receives dashboard/admin markup. Role checks are
   repeated by RLS and the /api functions; this is defense in depth, not the
   only line of defense. */

export const config = {
  matcher: ["/dashboard.html", "/admin.html", "/schedule.html"],
};

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_ANON_KEY =
  process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY;

function withAuthHeaders(base: HeadersInit | undefined, setCookies: string[], authHeaders: Record<string, string>) {
  const headers = new Headers(base);
  for (const cookie of setCookies) headers.append("Set-Cookie", cookie);
  for (const [key, value] of Object.entries(authHeaders)) {
    if (key.toLowerCase() === "set-cookie") continue;
    headers.set(key, value);
  }
  headers.set("Cache-Control", "private, no-store, max-age=0");
  return headers;
}

function redirectToLogin(request: Request, setCookies: string[], authHeaders: Record<string, string>) {
  const requestUrl = new URL(request.url);
  const loginUrl = new URL("/login.html", requestUrl.origin);
  loginUrl.searchParams.set("next", requestUrl.pathname + requestUrl.search);
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) loginUrl.searchParams.set("error", "config");
  return new Response(null, {
    status: 302,
    headers: withAuthHeaders({ Location: loginUrl.toString() }, setCookies, authHeaders),
  });
}

function redirectToDashboard(request: Request, setCookies: string[], authHeaders: Record<string, string>) {
  const requestUrl = new URL(request.url);
  const dashboardUrl = new URL("/dashboard.html", requestUrl.origin);
  dashboardUrl.searchParams.set("error", "forbidden");
  return new Response(null, {
    status: 302,
    headers: withAuthHeaders({ Location: dashboardUrl.toString() }, setCookies, authHeaders),
  });
}

export default async function middleware(request: Request) {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    return redirectToLogin(request, [], {});
  }

  const requestCookies = parse(request.headers.get("cookie") || "");
  const setCookies: string[] = [];
  let authHeaders: Record<string, string> = {};

  const supabase = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookieOptions: { name: "tc-auth", path: "/" },
    cookies: {
      getAll() {
        return Object.entries(requestCookies).map(([name, value]) => ({ name, value }));
      },
      setAll(cookiesToSet, headers) {
        authHeaders = { ...authHeaders, ...(headers || {}) };
        for (const { name, value, options } of cookiesToSet) {
          try {
            setCookies.push(serialize(name, value, options));
          } catch {
            /* ignore malformed cookie options — the browser client will refresh */
          }
        }
      },
    },
  });

  let user = null;
  try {
    const { data, error } = await supabase.auth.getUser();
    if (!error) user = data.user;
  } catch (error) {
    console.error("[middleware] auth lookup failed", error);
  }

  if (!user) {
    return redirectToLogin(request, setCookies, authHeaders);
  }

  const path = new URL(request.url).pathname;
  if (path === "/admin.html" || path === "/schedule.html") {
    try {
      const { data: profile, error } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .maybeSingle();

      if (error) console.error("[middleware] profile lookup failed", error.message);

      // The schedule is readable by any signed-in member; only admin.html is
      // restricted to admins.
      if (path === "/admin.html" && profile?.role !== "admin") {
        return redirectToDashboard(request, setCookies, authHeaders);
      }
    } catch (error) {
      console.error("[middleware] profile lookup crashed", error);
      if (path === "/admin.html") {
        return redirectToDashboard(request, setCookies, authHeaders);
      }
    }
  }

  return next({
    headers: withAuthHeaders(undefined, setCookies, authHeaders),
  });
}
