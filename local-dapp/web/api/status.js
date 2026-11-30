// GET /api/status?requestId=<uuid>[&txHash=0x…]
// Lets the UI poll a claim that /api/mint returned as "pending" (slow block / RPC congestion).
//   { status: "confirmed", ...certificate } | { status: "pending" } | { status: "failed" }
const L = require("./_lib");

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (L.cors(req, res)) return;
  if (req.method !== "GET") return res.status(405).json({ error: "GET only" });
  if (L.configError()) return res.status(503).json({ error: "Relayer not configured" });
  if (L.rateLimited(`status:${L.clientIp(req)}`, 60)) return res.status(429).json({ error: "Too many requests" });

  const q = req.query || {};
  const requestId = String(q.requestId || "");
  const txHash = String(q.txHash || "");
  if (!L.REQUEST_ID_RE.test(requestId)) return res.status(400).json({ error: "Invalid request ID" });

  try {
    const { reader, provider } = L.getClients();
    const tokenId = Number(await reader.tokenIdByDataHash(L.dataHashFor(requestId)));
    if (tokenId) return res.status(200).json(await L.certificateResponse(tokenId));
    if (/^0x[0-9a-fA-F]{64}$/.test(txHash)) {
      const receipt = await provider.getTransactionReceipt(txHash);
      if (receipt && receipt.status === 0) return res.status(200).json({ status: "failed" });
    }
    return res.status(200).json({ status: "pending" });
  } catch (e) {
    console.error("status error:", e.shortMessage || e.message);
    return res.status(500).json({ error: "Could not check status" });
  }
};
