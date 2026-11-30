// Shared relayer helpers (files starting with "_" are not exposed as Vercel routes).
//
// Env (Vercel → Project → Settings → Environment Variables):
//   RELAYER_PRIVATE_KEY   required  wallet holding ISSUER_ROLE (NOT the admin wallet)
//   USN_SALT              required  secret (>= 16 chars) used to hash USNs. NEVER change it after
//                                   launch, or "one certificate per student" stops recognising USNs.
//   MIN_RELAYER_BALANCE   optional  stop issuing below this many MSTC (default 0.05)
//   RECEIPT_WAIT_MS       optional  how long /api/mint waits for confirmation before returning
//                                   "pending" (default 8000; the client then polls /api/status)
//   RPC_URL               optional
const crypto = require("crypto");
const { JsonRpcProvider, Wallet, NonceManager, Contract, parseEther, formatEther, keccak256, toUtf8Bytes } = require("ethers");
const contractInfo = require("../src/contract.json");

const cfg = {
  rpc: process.env.RPC_URL || contractInfo.rpc,
  minBalance: parseEther(process.env.MIN_RELAYER_BALANCE || "0.05"),
  receiptWaitMs: Number(process.env.RECEIPT_WAIT_MS || 8000)
};

function configError() {
  if (!process.env.RELAYER_PRIVATE_KEY) return "RELAYER_PRIVATE_KEY missing";
  if (!process.env.USN_SALT || process.env.USN_SALT.length < 16) return "USN_SALT missing or shorter than 16 characters";
  return null;
}

let clients;
function getClients() {
  if (!clients) {
    const pk = process.env.RELAYER_PRIVATE_KEY.trim();
    const provider = new JsonRpcProvider(cfg.rpc, undefined, { staticNetwork: true });
    const wallet = new Wallet(pk.startsWith("0x") ? pk : "0x" + pk, provider);
    const signer = new NonceManager(wallet);
    clients = {
      provider,
      wallet,
      signer,
      contract: new Contract(contractInfo.address, contractInfo.abi, signer),
      reader: new Contract(contractInfo.address, contractInfo.abi, provider)
    };
  }
  return clients;
}

// ---------------------------------------------------------------- input helpers
const cleanName = (s) => String(s || "").replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim();
// "1ds21 cs-001" -> "1DS21CS001"
const normalizeUsn = (s) => String(s || "").toUpperCase().replace(/[\s\-_/.]/g, "");
const USN_RE = /^[A-Z0-9]{5,20}$/;
const REQUEST_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Keyed hash: the USN never goes on-chain, and without the salt nobody can brute-force
// USN patterns (e.g. 1DS21CS001..999) against the public studentKey values.
const studentKeyFor = (collegeNumber, usn) =>
  "0x" + crypto.createHmac("sha256", process.env.USN_SALT).update(`${collegeNumber}:${usn}`).digest("hex");
const dataHashFor = (requestId) => keccak256(toUtf8Bytes(`request:${String(requestId).toLowerCase()}`));


// ---------------------------------------------------------------- rate limit (per instance)
const hits = new Map();
function rateLimited(key, max = 10, windowMs = 60_000) {
  const now = Date.now();
  const list = (hits.get(key) || []).filter((t) => now - t < windowMs);
  list.push(now);
  hits.set(key, list);
  if (hits.size > 5000) hits.clear();
  return list.length > max;
}
const clientIp = (req) =>
  String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "unknown").split(",")[0].trim();

// ---------------------------------------------------------------- nonce-safe sending
// One instance sends strictly one transaction at a time (no nonce collisions between
// concurrent requests); nonce errors caused by other instances are retried with a fresh nonce.
let queue = Promise.resolve();
const serialize = (fn) => {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
};
const isNonceError = (e) =>
  ["NONCE_EXPIRED", "REPLACEMENT_UNDERPRICED"].includes(e?.code) || /nonce/i.test(e?.shortMessage || e?.message || "");

async function sendWithRetry(send, attempts = 3) {
  const { signer } = getClients();
  for (let i = 1; ; i++) {
    try {
      return await serialize(send);
    } catch (e) {
      if (i >= attempts || !isNonceError(e)) throw e;
      signer.reset();
    }
  }
}

// ---------------------------------------------------------------- errors
function errorName(e) {
  if (e?.revert?.name) return e.revert.name;
  const data = e?.data || e?.info?.error?.data?.data || e?.error?.data;
  if (typeof data === "string" && data.startsWith("0x") && clients) {
    try { return clients.reader.interface.parseError(data)?.name || ""; } catch {}
  }
  return "";
}

// ---------------------------------------------------------------- reads
async function certificateResponse(tokenId, extra = {}) {
  const { reader } = getClients();
  const [c, owner] = await Promise.all([reader.getCertificate(tokenId), reader.ownerOf(tokenId)]);
  return {
    status: "confirmed",
    tokenId: Number(tokenId),
    certificateId: c.certificateId,
    studentId: c.studentId,
    studentName: c.studentName,
    collegeId: c.collegeId,
    collegeName: c.collegeName,
    recipient: owner,
    revoked: c.revoked,
    ...extra
  };
}

async function health() {
  const { provider, wallet, reader } = getClients();
  const [balance, paused, issuerRole, dailyCap, issuedToday] = await Promise.all([
    provider.getBalance(wallet.address),
    reader.paused(),
    reader.ISSUER_ROLE(),
    reader.dailyCap(),
    reader.issuedToday()
  ]);
  const authorized = await reader.hasRole(issuerRole, wallet.address);
  const lowBalance = balance < cfg.minBalance;
  if (lowBalance) console.error(`LOW BALANCE ALERT: relayer ${wallet.address} has ${formatEther(balance)} MSTC`);
  return {
    relayer: wallet.address,
    balance: formatEther(balance),
    minBalance: formatEther(cfg.minBalance),
    lowBalance,
    paused,
    authorized,
    dailyCap: Number(dailyCap),
    issuedToday: Number(issuedToday),
    capReached: Number(issuedToday) >= Number(dailyCap)
  };
}

function parseBody(req) {
  if (typeof req.body === "string") {
    try { return JSON.parse(req.body); } catch { return null; }
  }
  return req.body || {};
}

const resetForTests = () => { clients = undefined; hits.clear(); queue = Promise.resolve(); };

// ---------------------------------------------------------------- one per wallet per college
// v4 emits CertificateMinted(tokenId, recipient indexed, certificateId). The relayer looks up the
// wallet's certificates through those events (fast: indexed topic) and refuses a second, non-revoked
// certificate for the same college. Certificates are soulbound, so the recipient still holds them.
const LOG_CHUNK = 500000;
async function walletCertificateForCollege(recipient, collegeId) {
  const { provider, reader } = getClients();
  const ev = reader.interface.getEvent("CertificateMinted");
  const topicWallet = "0x" + recipient.toLowerCase().replace(/^0x/, "").padStart(64, "0");
  const head = await provider.getBlockNumber();
  const ids = [];
  for (let from = Number(contractInfo.deployBlock || 0); from <= head; from += LOG_CHUNK) {
    const logs = await provider.getLogs({
      address: contractInfo.address,
      fromBlock: from,
      toBlock: Math.min(from + LOG_CHUNK - 1, head),
      topics: [ev.topicHash, null, topicWallet]
    });
    for (const l of logs) ids.push(BigInt(l.topics[1]));
  }
  for (const id of ids) {
    const c = await reader.getCertificate(id);
    if (!c.revoked && c.collegeId === collegeId) return Number(id);
  }
  return 0;
}

// ---------------------------------------------------------------- CORS
// The live page on mstblockchain.com calls this relayer cross-origin.
const ALLOWED_ORIGINS = new Set([
  "https://mstblockchain.com",
  "https://www.mstblockchain.com",
  "https://mst-nft-minting.vercel.app",
  "http://localhost:3000",
  "http://localhost:5173"
]);
// Sets CORS headers; returns true if the request was a preflight that has been answered.
function cors(req, res) {
  const origin = req.headers?.origin;
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.setHeader("Access-Control-Max-Age", "86400");
  }
  if (req.method === "OPTIONS") {
    res.status(204);
    if (typeof res.end === "function") res.end(); else res.json({});
    return true;
  }
  return false;
}

module.exports = {
  walletCertificateForCollege, cors, cfg, configError, getClients, cleanName, normalizeUsn, USN_RE, REQUEST_ID_RE, studentKeyFor, dataHashFor,
  rateLimited, clientIp, sendWithRetry, errorName, certificateResponse, health, parseBody, resetForTests
};
