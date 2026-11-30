// GET /api/health — relayer wallet balance, low-balance flag, pause/cap state.
// Shown in the admin panel; can also be watched by an uptime monitor (alert when lowBalance=true
// or HTTP status 503).
const L = require("./_lib");

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (L.cors(req, res)) return;
  if (L.configError()) return res.status(503).json({ ok: false, error: "Relayer not configured" });
  if (L.rateLimited(`health:${L.clientIp(req)}`, 30)) return res.status(429).json({ error: "Too many requests" });
  try {
    const h = await L.health();
    const ok = !h.lowBalance && !h.paused && h.authorized && !h.capReached;
    return res.status(ok ? 200 : 503).json({ ok, ...h });
  } catch (e) {
    console.error("health error:", e.shortMessage || e.message);
    return res.status(500).json({ ok: false, error: "Health check failed" });
  }
};
