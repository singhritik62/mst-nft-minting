// POST /api/mint — gasless certificate claim.
// Body: { studentName, usn, collegeNumber, requestId (UUID), recipient (student wallet, required) }
//
// Responses:
//   200 { status: "confirmed", ...certificate }            minted (or this requestId was already minted)
//   202 { status: "pending", requestId, txHash }           sent; poll /api/status?requestId=…
//   409 { error, status: "already_claimed", certificate }  this USN already has a certificate
//   400/401/429/503                                        validation / access / rate limit / relayer state
//
// Guarantees (manager checklist):
//   * Idempotent: requestId -> dataHash; the contract refuses a second mint for the same dataHash,
//     and a retried request returns the existing certificate.
//   * One per student: HMAC(college, USN) studentKey enforced on-chain.
//   * One per wallet per college/event: checked from the contract's CertificateMinted events.
//   409 { status: "wallet_claimed", certificate }       this wallet already has one for this event
//   * Drain protection: per-IP and per-USN rate limits + on-chain daily cap
//     + refuses to send when the relayer balance is below MIN_RELAYER_BALANCE.
//   * Nonce-safe: sequential sending per instance, retry on nonce errors.
const { isAddress } = require("ethers");
const L = require("./_lib");

const inflight = new Map(); // requestId -> Promise<{code, body}> (same-instance duplicate submits share one mint)

// Claims for the same wallet + college run one after another (per instance), so two simultaneous
// requests with different USNs can't both pass the one-per-wallet check.
const walletLocks = new Map();
function withWalletLock(key, fn) {
  const prev = walletLocks.get(key) || Promise.resolve();
  const run = prev.then(fn, fn);
  const tail = run.catch(() => {});
  walletLocks.set(key, tail);
  tail.then(() => { if (walletLocks.get(key) === tail) walletLocks.delete(key); });
  return run;
}

async function processMint(b) {
  const { wallet, reader, contract } = L.getClients();
  const studentName = L.cleanName(b.studentName);
  const usn = L.normalizeUsn(b.usn);
  const collegeNumber = Number(b.collegeNumber);
  const dataHash = L.dataHashFor(b.requestId);
  const studentKey = L.studentKeyFor(collegeNumber, usn);

  // 1. Idempotency — this exact request already minted?
  const existing = Number(await reader.tokenIdByDataHash(dataHash));
  if (existing) return { code: 200, body: await L.certificateResponse(existing, { duplicateRequest: true }) };

  // 2. One per student.
  const claimed = Number(await reader.tokenIdByStudentKey(studentKey));
  if (claimed) {
    return {
      code: 409,
      body: { status: "already_claimed", error: "A certificate has already been issued for this USN.", certificate: await L.certificateResponse(claimed) }
    };
  }

  // 3. Relayer / contract state — fail fast with clear messages.
  const h = await L.health();
  if (h.paused) return { code: 503, body: { error: "Issuing is paused by the organiser." } };
  if (!h.authorized) return { code: 503, body: { error: "Relayer is not authorised to issue." } };
  if (h.lowBalance) return { code: 503, body: { error: "Relayer is low on gas — please contact the organiser." } };
  if (h.capReached) return { code: 503, body: { error: "Today's certificate limit has been reached. Please try again tomorrow." } };

  const college = await reader.getCollege(collegeNumber);
  if (Number(college.number) === 0) return { code: 400, body: { error: "Unknown college" } };
  if (!college.active) return { code: 400, body: { error: "College is not accepting certificates" } };

  const recipient = b.recipient;
  if (recipient.toLowerCase() === wallet.address.toLowerCase()) {
    return { code: 400, body: { error: "Enter your own wallet address, not the issuer's." } };
  }

  // 3b. One certificate per wallet per college/event (revoked ones don't count).
  const walletToken = await L.walletCertificateForCollege(recipient, college.collegeId);
  if (walletToken) {
    return {
      code: 409,
      body: {
        status: "wallet_claimed",
        error: "This wallet already has a certificate for this event. Each wallet can hold one certificate per event.",
        certificate: await L.certificateResponse(walletToken)
      }
    };
  }

  // v4 builds the NFT metadata on-chain from the stored record — nothing else to send.
  // 4. Send (nonce-safe), then wait briefly for confirmation.
  const tx = await L.sendWithRetry(() =>
    contract.issueCertificate(recipient, studentName, collegeNumber, studentKey, dataHash)
  );
  const receipt = await Promise.race([
    tx.wait(),
    new Promise((resolve) => setTimeout(() => resolve(null), L.cfg.receiptWaitMs))
  ]);
  if (!receipt) return { code: 202, body: { status: "pending", requestId: b.requestId, txHash: tx.hash } };

  const tokenId = Number(await reader.tokenIdByDataHash(dataHash));
  return { code: 200, body: await L.certificateResponse(tokenId, { txHash: tx.hash }) };
}

async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (L.cors(req, res)) return;
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  const cfgErr = L.configError();
  if (cfgErr) {
    console.error("relayer config:", cfgErr);
    return res.status(503).json({ error: "Relayer not configured" });
  }

  const ip = L.clientIp(req);
  if (L.rateLimited(`ip:${ip}`)) return res.status(429).json({ error: "Too many requests — wait a minute and try again." });

  const b = L.parseBody(req);
  if (!b) return res.status(400).json({ error: "Invalid JSON" });

  const studentName = L.cleanName(b.studentName);
  if (!studentName || studentName.length > 100) return res.status(400).json({ error: "Student name required (max 100 characters)" });
  if (/["\\]/.test(studentName)) return res.status(400).json({ error: 'Name cannot contain " or \\ characters' });
  const usn = L.normalizeUsn(b.usn);
  if (!L.USN_RE.test(usn)) return res.status(400).json({ error: "Enter a valid USN / Roll No. (5–20 letters and digits)" });
  const collegeNumber = Number(b.collegeNumber);
  if (!Number.isInteger(collegeNumber) || collegeNumber < 1) return res.status(400).json({ error: "Select a college" });
  if (!L.REQUEST_ID_RE.test(String(b.requestId || ""))) return res.status(400).json({ error: "Invalid request ID" });
  if (!b.recipient || !isAddress(b.recipient) || /^0x0{40}$/i.test(b.recipient)) {
    return res.status(400).json({ error: "Enter your wallet address — the certificate NFT is sent there." });
  }

  // Per-USN cooldown: repeated hammering for one student (beyond normal retries) is throttled.
  if (L.rateLimited(`usn:${collegeNumber}:${usn}`, 5, 10 * 60_000)) {
    return res.status(429).json({ error: "Too many attempts for this USN — wait 10 minutes." });
  }

  const key = String(b.requestId).toLowerCase();
  if (!inflight.has(key)) {
    const lockKey = `${collegeNumber}:${String(b.recipient).toLowerCase()}`;
    inflight.set(key, withWalletLock(lockKey, () => processMint(b)).finally(() => setTimeout(() => inflight.delete(key), 60_000)));
  }

  try {
    const { code, body } = await inflight.get(key);
    return res.status(code).json(body);
  } catch (e) {
    inflight.delete(key);
    const name = L.errorName(e);
    const msg = `${name} ${e.shortMessage || e.reason || e.message || ""}`;
    console.error("relayer error:", msg); // details stay server-side
    // Lost a race with a parallel instance for the same request/student — report the real outcome.
    try {
      const { reader } = L.getClients();
      if (/Duplicate request/.test(msg)) {
        const t = Number(await reader.tokenIdByDataHash(L.dataHashFor(b.requestId)));
        if (t) return res.status(200).json(await L.certificateResponse(t, { duplicateRequest: true }));
        return res.status(202).json({ status: "pending", requestId: b.requestId });
      }
      if (/Already claimed/.test(msg)) {
        const t = Number(await reader.tokenIdByStudentKey(L.studentKeyFor(collegeNumber, usn)));
        return res.status(409).json({ status: "already_claimed", error: "A certificate has already been issued for this USN.", certificate: t ? await L.certificateResponse(t) : null });
      }
    } catch {}
    if (/insufficient funds/i.test(msg)) return res.status(503).json({ error: "Relayer is low on gas — please contact the organiser." });
    if (/EnforcedPause/.test(msg)) return res.status(503).json({ error: "Issuing is paused by the organiser." });
    if (/AccessControl/.test(msg)) return res.status(503).json({ error: "Relayer is not authorised to issue." });
    if (/Daily cap reached/.test(msg)) return res.status(503).json({ error: "Today's certificate limit has been reached. Please try again tomorrow." });
    if (/College inactive/.test(msg)) return res.status(400).json({ error: "College is not accepting certificates" });
    return res.status(500).json({ error: "Mint failed — please try again (your request will not be duplicated)." });
  }
}

module.exports = handler;
module.exports._resetForTests = () => { inflight.clear(); walletLocks.clear(); L.resetForTests(); };
