import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserProvider, Contract, JsonRpcProvider, isAddress } from "ethers";
import qrcode from "qrcode-generator";
import contractInfo from "./contract.json";
import legacyInfo from "./contract.v2.json";

const CHAIN_ID = contractInfo.chainId;
const RPC = contractInfo.rpc;
const EXPLORER = contractInfo.explorer;
const ORGANIZER = "Masterstroke Technosoft Pvt. Ltd.";

const readContract = new Contract(contractInfo.address, contractInfo.abi, new JsonRpcProvider(RPC));

// ---------- certificate drawing (name + college are dynamic) ----------
function fitFont(ctx, text, weight, maxPx, family, maxWidth) {
  let size = maxPx;
  do { ctx.font = `${weight} ${size}px ${family}`; size -= 2; } while (ctx.measureText(text).width > maxWidth && size > 18);
}

// Template: public/certificate-templates/dsce.jpeg (2000x1414 design). Positions are
// ratios of the image size, so any resolution of the same design works.
const TEMPLATE_SRC = "/certificate-templates/dsce.png";
let templateImg = null;
const templateReady = new Promise((resolve) => {
  const img = new Image();
  img.onload = () => { templateImg = img; resolve(img); };
  img.onerror = () => resolve(null);
  img.src = TEMPLATE_SRC;
});

function drawOnTemplate(c, img) {
  // Design is used 100% as-is; only the student name is drawn, centred above the gold line.
  const W = img.naturalWidth, H = img.naturalHeight, s = W / 2000;
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0, W, H);
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#8a0a1a";
  fitFont(ctx, c.studentName, "700", 84 * s, "Georgia, 'Times New Roman', serif", 1080 * s);
  ctx.fillText(c.studentName, W / 2, 672 * s);

  // Small QR + certificate ID in the bottom-left corner, under the left ribbon
  const qr = qrcode(0, "M"); qr.addData(c.verifyText); qr.make();
  const n = qr.getModuleCount(), size = 130 * s, x0 = 75 * s, y0 = 1185 * s, m = size / n;
  ctx.fillStyle = "#fff"; ctx.fillRect(x0 - 6 * s, y0 - 6 * s, size + 12 * s, size + 12 * s);
  ctx.fillStyle = "#111";
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (qr.isDark(r, k)) ctx.fillRect(x0 + k * m, y0 + r * m, Math.ceil(m), Math.ceil(m));
  const cx = x0 + size / 2;
  ctx.fillStyle = "#fff"; ctx.font = `${12 * s}px Arial`;
  ctx.fillText("Scan to verify", cx, y0 + size + 24 * s);
  ctx.fillStyle = "#fff"; ctx.font = `700 ${13 * s}px Arial`;
  ctx.fillText(c.certificateId, cx, y0 + size + 44 * s);
  return canvas;
}

async function drawCertificate(c) {
  await templateReady;
  if (templateImg) return drawOnTemplate(c, templateImg);
  const W = 1600, H = 1131;
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d");

  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, "#fffaf0"); g.addColorStop(1, "#f3e7cf");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "#8a0000"; ctx.lineWidth = 14; ctx.strokeRect(36, 36, W - 72, H - 72);
  ctx.strokeStyle = "#c9a227"; ctx.lineWidth = 3; ctx.strokeRect(62, 62, W - 124, H - 124);

  ctx.textAlign = "center";
  ctx.fillStyle = "#8a0000";
  fitFont(ctx, c.collegeName.toUpperCase(), "700", 46, "Georgia", W - 260);
  ctx.fillText(c.collegeName.toUpperCase(), W / 2, 170);
  ctx.fillStyle = "#555"; ctx.font = "22px Arial";
  ctx.fillText(`College ID: ${c.collegeId}`, W / 2, 210);

  ctx.fillStyle = "#222"; ctx.font = "700 68px Georgia";
  ctx.fillText("Certificate of Participation", W / 2, 320);
  ctx.strokeStyle = "#c9a227"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(W / 2 - 220, 350); ctx.lineTo(W / 2 + 220, 350); ctx.stroke();

  ctx.fillStyle = "#444"; ctx.font = "28px Arial";
  ctx.fillText("This is to certify that", W / 2, 430);
  ctx.fillStyle = "#8a0000";
  fitFont(ctx, c.studentName, "700", 80, "Georgia", W - 300);
  ctx.fillText(c.studentName, W / 2, 530);
  ctx.strokeStyle = "#8a0000"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(W / 2 - 400, 555); ctx.lineTo(W / 2 + 400, 555); ctx.stroke();

  ctx.fillStyle = "#444"; ctx.font = "28px Arial";
  ctx.fillText(`Student ID: ${c.studentId}`, W / 2, 605);
  ctx.fillText("has successfully participated in the Blockchain Workshop conducted at", W / 2, 665);
  ctx.fillStyle = "#222"; fitFont(ctx, c.collegeName, "700", 36, "Arial", W - 300);
  ctx.fillText(c.collegeName, W / 2, 715);
  ctx.fillStyle = "#444"; ctx.font = "24px Arial";
  ctx.fillText(`Issued on ${c.issueDate}  |  by ${ORGANIZER}`, W / 2, 765);

  // QR
  const qr = qrcode(0, "M"); qr.addData(c.verifyText); qr.make();
  const n = qr.getModuleCount(), size = 220, x0 = 130, y0 = H - 340, m = size / n;
  ctx.fillStyle = "#fff"; ctx.fillRect(x0 - 12, y0 - 12, size + 24, size + 24);
  ctx.fillStyle = "#000";
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (qr.isDark(r, k)) ctx.fillRect(x0 + k * m, y0 + r * m, Math.ceil(m), Math.ceil(m));
  ctx.fillStyle = "#444"; ctx.font = "16px Arial"; ctx.fillText("Scan to verify", x0 + size / 2, y0 + size + 36);

  ctx.textAlign = "right"; ctx.fillStyle = "#333"; ctx.font = "20px Arial";
  const fx = W - 130; let fy = H - 300;
  [`Certificate ID: ${c.certificateId}`, `NFT Token ID: #${c.tokenId}`, `Contract: ${contractInfo.address}`, "Network: MST Blockchain (4646)"]
    .forEach((t) => { ctx.fillText(t, fx, fy); fy += 34; });
  return canvas;
}


// ---------- wallet discovery ----------
// EIP-6963: wallets announce themselves; prefer BridgeKey (MST's native wallet) when several exist.
const announcedWallets = [];
if (typeof window !== "undefined") {
  window.addEventListener("eip6963:announceProvider", (e) => {
    const d = e.detail;
    if (d?.provider && !announcedWallets.some((w) => w.info?.uuid === d.info?.uuid)) announcedWallets.push(d);
  });
  window.dispatchEvent(new Event("eip6963:requestProvider"));
}
function getWalletProvider() {
  const bridgekey = announcedWallets.find((w) => /bridge\s*key/i.test(`${w.info?.name} ${w.info?.rdns}`));
  if (bridgekey) return bridgekey.provider;
  if (window.bridgekey?.request) return window.bridgekey;
  if (window.ethereum?.request) return window.ethereum;
  return announcedWallets[0]?.provider || null;
}
// Admin actions need a signer on MST Mainnet: switch (or add) the network first.
async function getAdminSigner() {
  const provider = getWalletProvider();
  if (!provider) throw new Error("No wallet found. Use the BridgeKey extension or MetaMask for admin actions.");
  const hexId = "0x" + Number(CHAIN_ID).toString(16);
  try {
    await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hexId }] });
  } catch (e) {
    if (e.code !== 4902) throw e;
    await provider.request({
      method: "wallet_addEthereumChain",
      params: [{ chainId: hexId, chainName: contractInfo.networkName, rpcUrls: [RPC],
        nativeCurrency: { name: "MSTC", symbol: "MSTC", decimals: 18 }, blockExplorerUrls: [EXPLORER] }]
    });
  }
  return new BrowserProvider(provider).getSigner();
}

// ---------- app ----------
const fmtDate = (secs) =>
  new Date(Number(secs) * 1000).toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" });
// QR / verify links always use the public site, so certificates drawn on localhost or a preview
// deployment still verify for anyone. Verification itself reads only from the chain.
// Set to true once mstblockchain.com runs the new CertificateMinting/Verify.js (its old page rejects v4 links).
const MAIN_SITE_VERIFY_LIVE = false;
const PUBLIC_SITE = contractInfo.publicSite || "https://mst-nft-minting.vercel.app";
const verifyUrl = (certId) => `${PUBLIC_SITE}/?verify=${encodeURIComponent(certId)}`;
const toData = (row) => ({
  tokenId: Number(row.tokenId),
  certificateId: row.certificateId,
  studentId: row.studentId,
  studentName: row.studentName,
  collegeId: row.collegeId,
  collegeName: row.collegeName,
  revoked: row.revoked,
  revokeReason: row.revokeReason,
  issueDate: row.issueDate ? fmtDate(row.issueDate) : "",
  verifyText: verifyUrl(row.certificateId)
});
const ERROR_TEXT = {
  Soulbound: "Certificates cannot be transferred.",
  EnforcedPause: "Issuing is paused.",
  AccessControlUnauthorizedAccount: "This wallet is not authorised for that action.",
  ERC721NonexistentToken: "Certificate not found."
};
// Decodes custom errors from revert data (ethers can't always do this on wallet sends).
const errText = (e) => {
  let name = e?.revert?.name;
  const data = e?.data || e?.info?.error?.data?.data || e?.error?.data;
  if (!name && typeof data === "string" && data.startsWith("0x")) {
    try { name = readContract.interface.parseError(data)?.name; } catch {}
  }
  if (name) return ERROR_TEXT[name] || name;
  if (e?.code === "ACTION_REJECTED") return "Transaction rejected in wallet.";
  return e?.reason || e?.shortMessage || e?.message || String(e);
};

async function loadCertificate(tokenId) {
  const c = (await readContract.getCertificate(tokenId)).toObject();
  return { tokenId: Number(tokenId), ...c };
}

// ---------- verification page (/?verify=CERT-…) ----------
// Checks the live contract AND the legacy v2 contract (certificates issued before the upgrade).
// Old v2 QR codes point to MSTScan directly; this lookup covers IDs typed or pasted here.
const legacyContract = new Contract(legacyInfo.address, legacyInfo.abi, new JsonRpcProvider(RPC));

async function lookup(contract, certId, legacy) {
  const tokenId = Number(await contract.tokenIdByCertificateId(certId));
  if (!tokenId) return null;
  const [cert, owner] = await Promise.all([contract.getCertificate(tokenId), contract.ownerOf(tokenId)]);
  const c = cert.toObject();
  return {
    legacy,
    address: legacy ? legacyInfo.address : contractInfo.address,
    tokenId,
    owner,
    certificateId: c.certificateId,
    studentId: c.studentId,
    studentName: c.studentName,
    collegeId: c.collegeId,
    collegeName: c.collegeName,
    issueDate: c.issueDate,
    revoked: legacy ? false : c.revoked, // v2 had no revocation
    revokeReason: legacy ? "" : c.revokeReason
  };
}

function VerifyRecord({ rec, S, secondary, other }) {
  return (
    <div style={secondary ? { marginTop: 24, paddingTop: 18, borderTop: "1px solid #333" } : {}}>
      {secondary && (
        <div style={{ color: "#fc0", fontWeight: 700, marginBottom: 8 }}>
          {other && other.studentName.trim().toLowerCase() !== rec.studentName.trim().toLowerCase()
            ? "This ID also exists on the legacy (v2) contract as a DIFFERENT certificate — match the student name on the certificate:"
            : "Also found on the legacy (v2) contract:"}
        </div>
      )}
      {!rec.revoked && (
        <div style={{ color: "#8f8", fontSize: secondary ? 16 : 20, fontWeight: 700 }}>
          ✔ Authentic — issued on MST Blockchain{rec.legacy ? " (legacy v2 certificate)" : ""}
        </div>
      )}
      {rec.revoked && (
        <div style={{ color: "#f66", fontSize: 20, fontWeight: 700 }}>✕ REVOKED{rec.revokeReason ? ` — ${rec.revokeReason}` : ""}</div>
      )}
      {rec.legacy && (
        <div style={{ fontSize: 12, color: "#aaa", marginTop: 4 }}>
          Issued before the contract upgrade. Legacy certificates remain permanently valid on-chain.
        </div>
      )}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 16, fontSize: 14 }}>
        <div>Student: <b>{rec.studentName}</b></div>
        <div>Student ID: <b style={S.mono}>{rec.studentId}</b></div>
        <div>College: <b>{rec.collegeName}</b></div>
        <div>College ID: <b style={S.mono}>{rec.collegeId}</b></div>
        <div>Issued: <b>{fmtDate(rec.issueDate)}</b></div>
        <div>NFT Token:{" "}
          <a style={{ color: "#f66" }} target="_blank" rel="noreferrer" href={`${EXPLORER}/token/${rec.address}/instance/${rec.tokenId}`}>#{rec.tokenId}</a>
        </div>
        <div style={{ gridColumn: "1 / -1" }}>Holder: <span style={S.mono}>{rec.owner}</span></div>
        <div style={{ gridColumn: "1 / -1" }}>
          Contract{rec.legacy ? " (legacy v2)" : ""}:{" "}
          <a style={{ ...S.mono, color: "#f66" }} target="_blank" rel="noreferrer" href={`${EXPLORER}/address/${rec.address}`}>{rec.address}</a>
        </div>
      </div>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 18 }}>
        <a style={{ ...S.btn, textDecoration: "none", display: "inline-block" }} target="_blank" rel="noreferrer"
          href={`${EXPLORER}/token/${rec.address}/instance/${rec.tokenId}`}>
          Verify on MSTScan ↗
        </a>
        {MAIN_SITE_VERIFY_LIVE && !rec.legacy && (
          <a style={{ ...S.btn, background: "transparent", border: "1px solid #666", textDecoration: "none", display: "inline-block" }}
            target="_blank" rel="noreferrer"
            href={`https://mstblockchain.com/nft-minting/verify/${encodeURIComponent(rec.certificateId)}`}>
            Verify on mstblockchain.com ↗
          </a>
        )}
      </div>
    </div>
  );
}

function VerifyView({ certId, S }) {
  const [state, setState] = useState({ status: "loading" });
  useEffect(() => {
    (async () => {
      const [current, legacy] = await Promise.allSettled([lookup(readContract, certId, false), lookup(legacyContract, certId, true)]);
      const cur = current.status === "fulfilled" ? current.value : null;
      const leg = legacy.status === "fulfilled" ? legacy.value : null;
      if (cur || leg) return setState({ status: "found", primary: cur || leg, secondary: cur && leg ? leg : null });
      if (current.status === "rejected" && legacy.status === "rejected") {
        return setState({ status: "error", error: errText(current.reason) });
      }
      setState({ status: "notfound" });
    })();
  }, [certId]);

  return (
    <div style={S.card}>
      <h2 style={{ marginTop: 0 }}>Certificate Verification</h2>
      <div style={{ ...S.mono, color: "#aaa", marginBottom: 16 }}>{certId}</div>
      {state.status === "loading" && <div>Checking MST Blockchain…</div>}
      {state.status === "notfound" && <div style={{ color: "#f66", fontSize: 18 }}>✕ No certificate with this ID exists on-chain.</div>}
      {state.status === "error" && <div style={{ color: "#f66" }}>Could not verify: {state.error}</div>}
      {state.primary && <VerifyRecord rec={state.primary} S={S} />}
      {state.secondary && <VerifyRecord rec={state.secondary} S={S} secondary other={state.primary} />}
      {state.primary && (
        <div style={{ fontSize: 12, color: "#888", marginTop: 14 }}>
          All details above are read live from the {contractInfo.networkName} contracts — nothing comes from this website's server.
        </div>
      )}
      <div style={{ marginTop: 20 }}><a href="/" style={{ color: "#f66" }}>← Back to minting</a></div>
    </div>
  );
}

// ---------- admin panel (wallets with DEFAULT_ADMIN_ROLE / ISSUER_ROLE) ----------
function AdminPanel({ roles, S, onChange }) {
  const [newCollege, setNewCollege] = useState("");
  const [revokeId, setRevokeId] = useState("");
  const [reason, setReason] = useState("");
  const [cap, setCap] = useState("");
  const [health, setHealth] = useState(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const loadHealth = async () => {
    try {
      const r = await fetch("/api/health");
      setHealth(await r.json());
    } catch { setHealth({ error: "Relayer unreachable" }); }
  };
  useEffect(() => { loadHealth(); const t = setInterval(loadHealth, 30_000); return () => clearInterval(t); }, []);

  const run = async (label, fn) => {
    setMsg(""); setBusy(true);
    try {
      const signer = await getAdminSigner();
      const c = new Contract(contractInfo.address, contractInfo.abi, signer);
      const tx = await fn(c);
      setMsg(`${label}: waiting for confirmation…`);
      await tx.wait();
      setMsg(`✔ ${label} done`);
      onChange();
      loadHealth();
    } catch (e) {
      setMsg(`✕ ${label} failed: ${errText(e)}`);
    } finally { setBusy(false); }
  };

  const revoke = async () => {
    const id = revokeId.trim();
    const tokenId = /^\d+$/.test(id) ? Number(id) : Number(await readContract.tokenIdByCertificateId(id));
    if (!tokenId) return setMsg("✕ Certificate not found");
    run(`Revoke #${tokenId}`, (c) => c.revokeCertificate(tokenId, reason.trim()));
  };

  const H = health;
  return (
    <div style={{ ...S.card, borderColor: "#6a5200" }}>
      <h3 style={{ marginTop: 0, color: "#fc0" }}>Admin {roles.admin && roles.issuer ? "& Issuer" : roles.admin ? "" : "(Issuer)"}</h3>

      <div style={{ background: "#0c0c0c", border: `1px solid ${H?.ok ? "#2d5" : "#a33"}`, borderRadius: 10, padding: 14, fontSize: 14 }}>
        <b>Relayer health</b>{" "}
        {!H ? "loading…" : H.error && !H.relayer ? <span style={{ color: "#f66" }}>{H.error}</span> : (
          <>
            {H.ok ? <span style={{ color: "#8f8" }}>● OK</span> : <span style={{ color: "#f66" }}>● ATTENTION</span>}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, marginTop: 8 }}>
              <div>Wallet: <span style={S.mono}>{H.relayer}</span></div>
              <div>Balance: <b style={{ color: H.lowBalance ? "#f66" : "#fff" }}>{Number(H.balance).toFixed(4)} {contractInfo.currency || "MSTC"}</b>
                {H.lowBalance && <b style={{ color: "#f66" }}> — LOW (min {H.minBalance}), top up now</b>}</div>
              <div>Issued today: <b>{H.issuedToday} / {H.dailyCap}</b>{H.capReached && <b style={{ color: "#f66" }}> — cap reached</b>}</div>
              <div>Status: <b style={{ color: H.paused ? "#f66" : "#8f8" }}>{H.paused ? "PAUSED" : "ACTIVE"}</b>
                {!H.authorized && <b style={{ color: "#f66" }}> — relayer lacks ISSUER_ROLE</b>}</div>
            </div>
          </>
        )}
      </div>

      {roles.admin && (
        <>
          <label style={S.label}>Register a college (gets the next College ID)</label>
          <div style={{ display: "flex", gap: 8 }}>
            <input style={S.input} value={newCollege} onChange={(e) => setNewCollege(e.target.value)} placeholder="e.g. RV College of Engineering" />
            <button style={S.btn} disabled={busy || !newCollege.trim()} onClick={() => run("Register college", (c) => c.registerCollege(newCollege.trim()))}>Register</button>
          </div>

          <label style={S.label}>Daily certificate cap (protects the relayer wallet)</label>
          <div style={{ display: "flex", gap: 8 }}>
            <input style={S.input} value={cap} onChange={(e) => setCap(e.target.value.replace(/\D/g, ""))} placeholder={H?.dailyCap != null ? `Current: ${H.dailyCap}` : "e.g. 500"} />
            <button style={S.btn} disabled={busy || cap === ""} onClick={() => run("Set daily cap", (c) => c.setDailyCap(Number(cap)))}>Set cap</button>
          </div>
        </>
      )}

      <label style={S.label}>Revoke a certificate (Certificate ID or token number) — frees the USN for a corrected re-issue</label>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <input style={{ ...S.input, flex: 2 }} value={revokeId} onChange={(e) => setRevokeId(e.target.value)} placeholder="CERT-COL0001-000001" />
        <input style={{ ...S.input, flex: 2 }} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (shown on verification page)" />
        <button style={S.btn} disabled={busy || !revokeId.trim()} onClick={revoke}>Revoke</button>
      </div>

      {roles.admin && H && !H.error && (
        <div style={{ marginTop: 16 }}>
          <button style={{ ...S.btn, padding: "8px 18px", fontSize: 13 }} disabled={busy}
            onClick={() => run(H.paused ? "Unpause" : "Pause", (c) => (H.paused ? c.unpause() : c.pause()))}>
            {H.paused ? "Resume issuing" : "Pause issuing (emergency stop)"}
          </button>
        </div>
      )}
      {msg && <div style={{ marginTop: 12, fontSize: 14 }}>{msg}</div>}
    </div>
  );
}

// Claim progress shown to the student (manager: clear pending → processing → done states).
const STEPS = [
  { key: "submitting", label: "Submitting request" },
  { key: "processing", label: "Processing on MST Blockchain" },
  { key: "confirmed", label: "Confirmed on-chain" },
  { key: "ready", label: "Certificate ready" }
];
function ClaimProgress({ phase, txHash, S }) {
  if (!phase) return null;
  const idx = STEPS.findIndex((s) => s.key === phase);
  return (
    <div style={{ background: "#0c0c0c", border: "1px solid #333", borderRadius: 10, padding: 16, marginTop: 16 }}>
      {STEPS.map((s, i) => {
        const done = i < idx || phase === "ready";
        const active = i === idx && phase !== "ready";
        return (
          <div key={s.key} style={{ display: "flex", alignItems: "center", gap: 10, padding: "5px 0", color: done ? "#8f8" : active ? "#fff" : "#666" }}>
            <span style={{ width: 22, textAlign: "center" }}>{done ? "✔" : active ? "◌" : "○"}</span>
            <span style={{ fontWeight: active ? 700 : 400 }}>{s.label}{active ? "…" : ""}</span>
            {s.key === "processing" && txHash && (
              <a style={{ ...S.mono, color: "#f66", marginLeft: "auto", fontSize: 12 }} target="_blank" rel="noreferrer" href={`${EXPLORER}/tx/${txHash}`}>
                {txHash.slice(0, 10)}…{txHash.slice(-6)}
              </a>
            )}
          </div>
        );
      })}
      {phase === "processing" && <div style={{ color: "#999", fontSize: 13, marginTop: 6 }}>Please keep this page open. If the network is busy this can take a minute — you won't be charged or issued twice.</div>}
    </div>
  );
}

function App() {
  const [account, setAccount] = useState("");
  const [roles, setRoles] = useState({ admin: false, issuer: false });
  const [colleges, setColleges] = useState([]);
  const [collegeNumber, setCollegeNumber] = useState("");
  const [studentName, setStudentName] = useState("");
  const [usn, setUsn] = useState("");
  const [recipient, setRecipient] = useState("");
  const [phase, setPhase] = useState("");        // "", submitting, processing, confirmed, ready
  const [txHash, setTxHash] = useState("");
  const [error, setError] = useState("");
  const [claimed, setClaimed] = useState(null);  // existing certificate when USN already claimed
  const [result, setResult] = useState(null);
  const [history, setHistory] = useState([]);
  // One request ID per claim attempt. Kept across retries so a retry is idempotent
  // (the relayer returns the same certificate instead of minting again); reset when inputs change.
  const requestIdRef = useRef(null);
  const verifyId = new URLSearchParams(window.location.search).get("verify");
  const busy = phase === "submitting" || phase === "processing" || phase === "confirmed";

  useEffect(() => { requestIdRef.current = null; }, [studentName, usn, collegeNumber, recipient]);

  const loadColleges = async () => {
    try {
      const count = Number(await readContract.collegeCount());
      const list = [];
      for (let i = 1; i <= count; i++) list.push((await readContract.getCollege(i)).toObject());
      const active = list.filter((c) => c.active);
      setColleges(active);
      setCollegeNumber((cur) => (cur && active.some((c) => String(c.number) === cur) ? cur : active[0] ? String(active[0].number) : ""));
    } catch (e) { console.warn(e); }
  };

  const loadHistory = async () => {
    try {
      const total = Number(await readContract.totalMinted());
      const ids = [];
      for (let i = total; i >= Math.max(1, total - 9); i--) ids.push(i);
      setHistory(await Promise.all(ids.map(loadCertificate)));
    } catch (e) { console.warn(e); }
  };

  const refresh = () => { loadColleges(); loadHistory(); };
  useEffect(() => { if (!verifyId) refresh(); }, []);

  useEffect(() => {
    (async () => {
      if (!account) return setRoles({ admin: false, issuer: false });
      try {
        const [adminRole, issuerRole] = await Promise.all([readContract.DEFAULT_ADMIN_ROLE(), readContract.ISSUER_ROLE()]);
        const [admin, issuer] = await Promise.all([readContract.hasRole(adminRole, account), readContract.hasRole(issuerRole, account)]);
        setRoles({ admin, issuer });
      } catch { setRoles({ admin: false, issuer: false }); }
    })();
  }, [account]);

  // Only reads the address — claiming is gasless, so no network switch is needed here.
  const connect = async () => {
    setError("");
    const provider = getWalletProvider();
    if (!provider) {
      return setError("No wallet found in this browser. Open this site in the BridgeKey app's browser, add the BridgeKey extension, or paste your wallet address.");
    }
    try {
      const [a] = await provider.request({ method: "eth_requestAccounts" });
      if (!a) return setError("The wallet did not share an address. Paste your address instead.");
      setAccount(a);
      setRecipient((cur) => cur || a); // fill the wallet field with the connected account
    } catch (e) {
      setError(e?.code === 4001 ? "Connection request was rejected in the wallet." : errText(e));
    }
  };

  const showResult = async (row, hash) => {
    const data = { ...toData(row), txHash: hash };
    const canvas = await drawCertificate(data);
    setResult({ ...data, image: canvas.toDataURL("image/png") });
  };

  const finish = async (tokenId, hash) => {
    setPhase("confirmed");
    await showResult(await loadCertificate(tokenId), hash);
    setPhase("ready");
    requestIdRef.current = null;
    setStudentName(""); setUsn(""); setRecipient("");
    refresh();
  };

  const pollStatus = async (requestId, hash) => {
    const deadline = Date.now() + 3 * 60_000;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 3000));
      try {
        const r = await fetch(`/api/status?requestId=${requestId}${hash ? `&txHash=${hash}` : ""}`);
        const j = await r.json();
        if (j.status === "confirmed") return j;
        if (j.status === "failed") throw new Error("The transaction failed on-chain. Please press Claim again — it is safe to retry.");
      } catch (e) {
        if (/failed on-chain/.test(e.message)) throw e;
      }
    }
    throw new Error("Still processing after 3 minutes. Press Claim again to check — it will not issue twice.");
  };

  const claim = async () => {
    setError(""); setResult(null); setClaimed(null); setTxHash("");
    const name = studentName.replace(/\s+/g, " ").trim();
    const usnNorm = usn.toUpperCase().replace(/[\s\-_/.]/g, "");
    if (!name) return setError("Enter the student name.");
    if (name.length > 100) return setError("Name is too long (max 100 characters).");
    if (/["\\]/.test(name)) return setError('Name cannot contain " or \\ characters.');
    if (!/^[A-Z0-9]{5,20}$/.test(usnNorm)) return setError("Enter a valid USN / Roll No. (5–20 letters and digits).");
    if (!collegeNumber) return setError("Select a college.");
    if (!recipient.trim()) return setError("Enter your wallet address (or click Connect Wallet) — your certificate NFT is sent there.");
    if (!isAddress(recipient.trim())) return setError("That wallet address is not valid. It should start with 0x and be 42 characters long.");

    if (!requestIdRef.current) requestIdRef.current = crypto.randomUUID();
    const requestId = requestIdRef.current;
    try {
      setPhase("submitting");
      const res = await fetch("/api/mint", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studentName: name, usn: usnNorm, collegeNumber: Number(collegeNumber), recipient: recipient.trim(), requestId })
      });
      const j = await res.json().catch(() => ({ error: `Relayer error ${res.status}` }));
      if (res.status === 409 && (j.status === "already_claimed" || j.status === "wallet_claimed")) {
        setPhase("");
        setClaimed(j.certificate ? { ...j.certificate, reason: j.status } : null);
        return;
      }
      if (!res.ok && res.status !== 202) throw new Error(j.error || `Relayer error ${res.status}`);

      if (j.status === "pending") {
        setTxHash(j.txHash || "");
        setPhase("processing");
        const done = await pollStatus(requestId, j.txHash);
        return finish(done.tokenId, j.txHash);
      }
      setTxHash(j.txHash || "");
      setPhase("processing");
      await finish(j.tokenId, j.txHash);
    } catch (e) {
      setPhase("");
      setError(errText(e));
    }
  };

  const download = () => {
    const a = document.createElement("a");
    a.href = result.image; a.download = `${result.certificateId}.png`; a.click();
  };

  const S = {
    card: { background: "#141416", border: "1px solid #333", borderRadius: 16, padding: 28, marginBottom: 24 },
    input: { width: "100%", boxSizing: "border-box", background: "#0c0c0c", color: "#fff", border: "1px solid #444", borderRadius: 8, padding: "12px 14px", fontSize: 15, marginBottom: 6 },
    label: { display: "block", fontSize: 13, color: "#bbb", margin: "14px 0 6px", fontWeight: 600 },
    btn: { background: "#c00", color: "#fff", border: 0, borderRadius: 999, padding: "12px 26px", fontWeight: 700, fontSize: 15, cursor: "pointer", whiteSpace: "nowrap" },
    mono: { fontFamily: "monospace", fontSize: 13, wordBreak: "break-all" }
  };

  return (
    <div style={{ maxWidth: 960, margin: "0 auto", padding: "40px 16px" }}>
      <h1 style={{ textAlign: "center", marginBottom: 4 }}>On-Chain Certificate Minting</h1>
      <p style={{ textAlign: "center", color: "#999", marginTop: 0 }}>
        Contract{" "}
        <a style={{ color: "#f66" }} href={`${EXPLORER}/address/${contractInfo.address}`} target="_blank" rel="noreferrer">{contractInfo.address}</a>
        {" "}· {contractInfo.networkName} ({CHAIN_ID})
      </p>

      {verifyId ? <VerifyView certId={verifyId} S={S} /> : (
        <>
          <div style={S.card}>
            <div style={{ fontSize: 13, marginBottom: 6 }}>
              {account
                ? <span style={{ color: "#8f8" }}>● Connected <span style={S.mono}>{account}</span>{" "}
                    {roles.admin && <b style={{ color: "#fc0" }}>(Admin)</b>} {roles.issuer && <b style={{ color: "#fc0" }}>(Issuer)</b>}</span>
                : <span style={{ color: "#aaa" }}>Free to claim — no gas needed. Your certificate NFT is sent to your wallet.</span>}
            </div>

            <label style={S.label}>Student Full Name</label>
            <input style={S.input} value={studentName} maxLength={100} disabled={busy} onChange={(e) => setStudentName(e.target.value)} placeholder="e.g. Ananya Rao" />

            <label style={S.label}>USN / Roll No.</label>
            <input style={{ ...S.input, textTransform: "uppercase" }} value={usn} maxLength={24} disabled={busy} onChange={(e) => setUsn(e.target.value)} placeholder="e.g. 1DS21CS001" />
            <div style={{ fontSize: 12, color: "#888" }}>One certificate per USN. Your USN is never stored on the blockchain — only a secure fingerprint.</div>

            <label style={S.label}>College</label>
            <select style={S.input} value={collegeNumber} disabled={busy} onChange={(e) => setCollegeNumber(e.target.value)}>
              {colleges.length === 0 && <option value="">Loading colleges…</option>}
              {colleges.map((c) => (
                <option key={String(c.number)} value={String(c.number)}>{c.name} — {c.collegeId}</option>
              ))}
            </select>

            <label style={S.label}>Your Wallet Address (required — your certificate NFT is sent here)</label>
            <div style={{ display: "flex", gap: 8 }}>
              <input style={{ ...S.input, ...S.mono, fontSize: 15 }} value={recipient} disabled={busy} onChange={(e) => setRecipient(e.target.value)} placeholder="0x…" />
              {!account && (
                <button style={{ ...S.btn, background: "transparent", border: "1px solid #666", padding: "0 18px", fontSize: 14 }} disabled={busy} onClick={connect}>
                  Connect Wallet
                </button>
              )}
            </div>
            <div style={{ fontSize: 12, color: "#888" }}>No gas needed. Copy your address from the BridgeKey app (Receive → copy) and paste it, or open this site in BridgeKey's browser and tap Connect Wallet. Any MST-compatible wallet works.</div>

            <ClaimProgress phase={phase} txHash={txHash} S={S} />

            {error && <div style={{ color: "#f66", margin: "12px 0" }}>{error}</div>}
            {claimed && (
              <div style={{ background: "#2a1a00", border: "1px solid #a70", borderRadius: 10, padding: 14, marginTop: 14 }}>
                <b style={{ color: "#fc0" }}>
                  {claimed.reason === "wallet_claimed"
                    ? "This wallet already has a certificate for this college (one per wallet per event)."
                    : "A certificate has already been issued for this USN."}
                </b>
                <div style={{ fontSize: 14, marginTop: 6 }}>
                  {claimed.studentName} · <span style={S.mono}>{claimed.certificateId}</span> · {claimed.collegeName}
                </div>
                <button style={{ ...S.btn, marginTop: 10, padding: "8px 18px", fontSize: 13 }}
                  onClick={async () => { const row = await loadCertificate(claimed.tokenId); await showResult(row); setClaimed(null); }}>
                  View / download it
                </button>
                <div style={{ fontSize: 12, color: "#aaa", marginTop: 8 }}>If the name is wrong, ask the organiser to revoke it so a corrected one can be issued.</div>
              </div>
            )}

            <div style={{ marginTop: 18 }}>
              <button style={{ ...S.btn, opacity: busy ? 0.5 : 1 }} disabled={busy} onClick={claim}>
                {busy ? "Please wait…" : error ? "Retry claim (safe — no duplicates)" : "Claim Certificate (Gasless)"}
              </button>
            </div>
          </div>

          {result && (
            <div style={S.card}>
              <h3 style={{ marginTop: 0, color: result.revoked ? "#f66" : "#8f8" }}>
                {result.revoked ? `✕ Revoked${result.revokeReason ? ` — ${result.revokeReason}` : ""}` : "✔ Certificate on-chain"}
              </h3>
              <img src={result.image} alt={result.certificateId} style={{ width: "100%", borderRadius: 8 }} />
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 16, fontSize: 14 }}>
                <div>Certificate ID: <b style={S.mono}>{result.certificateId}</b></div>
                <div>Student ID: <b style={S.mono}>{result.studentId}</b></div>
                <div>College ID: <b style={S.mono}>{result.collegeId}</b></div>
                <div>NFT Token: <b>#{result.tokenId}</b></div>
                {result.txHash && (
                  <div style={{ gridColumn: "1 / -1" }}>Tx:{" "}
                    <a style={{ ...S.mono, color: "#f66" }} target="_blank" rel="noreferrer" href={`${EXPLORER}/tx/${result.txHash}`}>{result.txHash}</a>
                  </div>
                )}
                <div style={{ gridColumn: "1 / -1" }}>Verify:{" "}
                  <a style={{ ...S.mono, color: "#f66" }} target="_blank" rel="noreferrer" href={result.verifyText}>{result.verifyText}</a>
                </div>
              </div>
              <button style={{ ...S.btn, marginTop: 16 }} onClick={download}>Download PNG</button>
            </div>
          )}

          {(roles.admin || roles.issuer) && <AdminPanel roles={roles} S={S} onChange={refresh} />}

          <div style={S.card}>
            <h3 style={{ marginTop: 0 }}>Recent certificates (read from chain)</h3>
            {history.length === 0 && <div style={{ color: "#888" }}>None yet.</div>}
            {history.map((h) => (
              <div key={h.tokenId}
                onClick={async () => { await showResult(h); window.scrollTo({ top: 0, behavior: "smooth" }); }}
                style={{ cursor: "pointer", padding: "10px 0", borderBottom: "1px solid #2a2a2a", fontSize: 14, opacity: h.revoked ? 0.55 : 1 }}>
                <b>#{h.tokenId}</b> · {h.studentName} · <span style={S.mono}>{h.certificateId}</span> · {h.collegeName} (<span style={S.mono}>{h.collegeId}</span>)
                {h.revoked && <b style={{ color: "#f66" }}> · REVOKED</b>}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

createRoot(document.getElementById("root")).render(<App />);
