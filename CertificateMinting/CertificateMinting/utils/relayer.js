// Client for the gasless certificate relayer (see local-dapp/web/api in the NFT MST repo).
//   claimCertificate() -> { status: "confirmed", ...certificate } | { status: "pending", txHash }
//                         | { status: "already_claimed" | "wallet_claimed", certificate }
import { RELAYER_URL } from "../config";

async function readJson(res) {
  try { return await res.json(); } catch { return { error: `Relayer error ${res.status}` }; }
}

export async function claimCertificate({ studentName, usn, collegeNumber, recipient, requestId }) {
  const res = await fetch(`${RELAYER_URL}/api/mint`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ studentName, usn, collegeNumber, recipient, requestId })
  });
  const body = await readJson(res);
  if (res.status === 409 && (body.status === "already_claimed" || body.status === "wallet_claimed")) return body;
  if (res.status === 202) return { status: "pending", ...body };
  if (!res.ok) throw new Error(body.error || `Relayer error ${res.status}`);
  return body;
}

// Polls a pending claim until it is confirmed (or fails / times out).
export async function waitForClaim(requestId, txHash, { timeoutMs = 180000, intervalMs = 3000 } = {}) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, intervalMs));
    try {
      const qs = new URLSearchParams({ requestId, ...(txHash ? { txHash } : {}) });
      const body = await readJson(await fetch(`${RELAYER_URL}/api/status?${qs}`));
      if (body.status === "confirmed") return body;
      if (body.status === "failed") throw new Error("The transaction failed on-chain. Press Mint again — it is safe to retry.");
    } catch (e) {
      if (/failed on-chain/.test(e.message)) throw e;
    }
  }
  throw new Error("Still processing after 3 minutes. Press Mint again to check — it will not issue twice.");
}

export async function relayerHealth() {
  const body = await readJson(await fetch(`${RELAYER_URL}/api/health`));
  return body;
}
