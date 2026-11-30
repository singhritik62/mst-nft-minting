import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { createRequire } from "module";

// In `npm run dev`, serve /api/* from api/*.js — the same handlers Vercel runs in production.
// Set RELAYER_PRIVATE_KEY, RELAYER_ACCESS_CODE and USN_SALT in the shell before starting.
const ROUTES = ["mint", "status", "health"];

const localApi = () => ({
  name: "local-api",
  configureServer(server) {
    const require = createRequire(import.meta.url);
    server.middlewares.use((req, res, next) => {
      const url = new URL(req.url, "http://localhost");
      const m = url.pathname.match(/^\/api\/([a-z]+)$/);
      if (!m || !ROUTES.includes(m[1])) return next();
      let raw = "";
      req.on("data", (c) => (raw += c));
      req.on("end", () => {
        let body = raw;
        try { body = raw ? JSON.parse(raw) : {}; } catch {}
        const handler = require(`./api/${m[1]}.js`);
        const out = {
          setHeader: (k, v) => res.setHeader(k, v),
          status(code) { res.statusCode = code; return this; },
          json(obj) { res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(obj)); }
        };
        handler({ method: req.method, headers: req.headers, body, query: Object.fromEntries(url.searchParams), socket: req.socket }, out);
      });
    });
  }
});

export default defineConfig({ plugins: [react(), localApi()], server: { port: 5173 } });
