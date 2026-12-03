/* Local preview server (no dependencies).
   Serves the static site and /api/config so the login page can boot.
   Production runs on Vercel, which also provides /api functions, middleware
   and SMTP. Use `vercel dev` if you need those locally.
   Usage: npm run dev  (http://localhost:3000) */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

const apiHandlers = {
  "/api/inquiries": require("./api/inquiries.js"),
  "/api/admin/inquiry-status": require("./api/admin/inquiry-status.js"),
  "/api/mail-test": require("./api/mail-test.js"),
};

const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || "::";

/* Minimal .env.local loader (no dependency). */
const envFile = path.join(root, ".env.local");
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

function sendJson(res, status, body) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(body));
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let raw = "";
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        const error = new Error("body_too_large");
        error.status = 413;
        reject(error);
        req.destroy();
        return;
      }
      raw += chunk.toString("utf8");
    });
    req.on("end", () => resolve(raw));
    req.on("error", reject);
  });
}

function augmentResponse(res) {
  res.status = function (code) {
    res.statusCode = code;
    return res;
  };
  res.json = function (body) {
    if (res.writableEnded) return res;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.end(JSON.stringify(body));
    return res;
  };
}

function hasAuthCookie(req) {
  const raw = req.headers.cookie || "";
  return raw
    .split(";")
    .map((part) => part.trim().split("=")[0])
    .some((name) => name === "tc-auth" || name.startsWith("tc-auth."));
}

const server = http.createServer(async (req, res) => {
  const requestUrl = new URL(req.url || "/", "http://localhost");
  let pathname;

  try {
    pathname = decodeURIComponent(requestUrl.pathname);
  } catch {
    return sendJson(res, 400, { error: "bad_request" });
  }

  if (pathname === "/api/config") {
    const supabaseUrl = process.env.SUPABASE_URL || "";
    const supabaseAnonKey =
      process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || "";
    return sendJson(res, 200, {
      configured: Boolean(supabaseUrl && supabaseAnonKey),
      supabaseUrl,
      supabaseAnonKey,
    });
  }

  if (pathname.startsWith("/api/")) {
    const handler = apiHandlers[pathname];
    if (!handler) {
      return sendJson(res, 501, {
        error: "not_available_in_dev_server",
        message: "Run `vercel dev` to use this API route locally.",
      });
    }

    augmentResponse(res);
    try {
      const raw = await readBody(req, 100 * 1024);
      if (raw) {
        const contentType = String(req.headers["content-type"] || "");
        if (contentType.includes("application/json")) {
          try {
            req.body = JSON.parse(raw);
          } catch {
            return sendJson(res, 400, { error: "invalid_json" });
          }
        } else {
          req.body = raw;
        }
      }
      await handler(req, res);
    } catch (error) {
      console.error("[dev-api]", pathname, error && error.message);
      if (!res.writableEnded) {
        sendJson(res, error && error.status ? error.status : 500, {
          error: error && error.status === 413 ? "body_too_large" : "internal_error",
        });
      }
    }
    return;
  }

  if (pathname === "/contact" || pathname === "/contact.html") {
    res.writeHead(302, {
      Location: "/dashboard.html#new-inquiry",
      "Cache-Control": "no-store",
    });
    return res.end();
  }

  const protectedPages = ["/dashboard.html", "/admin.html", "/schedule.html"];
  if (protectedPages.includes(pathname) && !hasAuthCookie(req)) {
    res.writeHead(302, {
      Location: "/login.html?next=" + encodeURIComponent(pathname + requestUrl.search),
      "Cache-Control": "no-store",
    });
    return res.end();
  }

  if (pathname.endsWith("/")) pathname += "index.html";

  const filePath = path.resolve(root, "." + pathname);
  if (!filePath.startsWith(root + path.sep)) {
    return sendJson(res, 403, { error: "forbidden" });
  }

  fs.stat(filePath, (statError, stat) => {
    if (statError || !stat.isFile()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "Cache-Control": "no-store",
    });

    if (req.method === "HEAD") {
      res.end();
      return;
    }

    fs.createReadStream(filePath).pipe(res);
  });
});

server.listen(port, host, () => {
  console.log("TWOCHAPTER dev preview → http://" + host + ":" + port + "/");
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_ANON_KEY) {
    console.log("Supabase env not set: login UI works, sign-in is disabled.");
    console.log("Add SUPABASE_URL + SUPABASE_ANON_KEY to .env.local and restart.");
  }
});
