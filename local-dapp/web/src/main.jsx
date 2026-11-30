import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserProvider, Contract, JsonRpcProvider, keccak256, toUtf8Bytes, isAddress } from "ethers";
import qrcode from "qrcode-generator";
import contractInfo from "./contract.json";

const CHAIN_ID = 4646;
const RPC = "https://mariorpc.mstblockchain.com";
const EXPLORER = "https://mstscan.com";
const DEFAULT_COLLEGE = "Dayananda Sagar College of Engineering";
const ORGANIZER = "Masterstroke Technosoft Pvt. Ltd.";

const readContract = new Contract(contractInfo.address, contractInfo.abi, new JsonRpcProvider(RPC));

// ---------- certificate drawing (name + college are dynamic) ----------
function fitFont(ctx, text, weight, maxPx, family, maxWidth) {
  let size = maxPx;
  do { ctx.font = `${weight} ${size}px ${family}`; size -= 2; } while (ctx.measureText(text).width > maxWidth && size > 18);
}

// Template: public/certificate-templates/dsce.jpeg (2000x1414 design). Positions are
// ratios of the image size, so any resolution of the same design works.
const TEMPLATE_SRC = "/certificate-templates/dsce.jpeg";
let templateImg = null;
const templateReady = new Promise((resolve) => {
  const img = new Image();
  img.onload = () => { templateImg = img; resolve(img); };
  img.onerror = () => resolve(null);
  img.src = TEMPLATE_SRC;
});

function drawOnTemplate(c, img) {
  const W = img.naturalWidth, H = img.naturalHeight, s = W / 2000;
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0, W, H);
  ctx.textAlign = "center";

  // Student name on the gold line
  ctx.fillStyle = "#8a0a1a";
  fitFont(ctx, c.studentName, "italic 700", 92 * s, "Georgia", 1100 * s);
  ctx.fillText(c.studentName, W / 2, 680 * s);

  // Dynamic college name replaces the "DSCE, Bangalore" pill text
  ctx.fillStyle = "#8a0a1a";
  ctx.fillRect(770 * s, 909 * s, 460 * s, 60 * s);
  ctx.fillStyle = "#fff";
  fitFont(ctx, c.collegeShort || c.collegeName, "700", 36 * s, "Arial", 430 * s);
  ctx.fillText(c.collegeShort || c.collegeName, W / 2, 951 * s);

  // IDs line
  ctx.fillStyle = "#333";
  ctx.font = `600 ${20 * s}px Arial`;
  ctx.fillText(`Certificate ID: ${c.certificateId}   |   Student ID: ${c.studentId}   |   College ID: ${c.collegeId}   |   NFT #${c.tokenId}`, W / 2, 1012 * s);

  // QR between signature and medal
  const qr = qrcode(0, "M"); qr.addData(c.verifyText); qr.make();
  const n = qr.getModuleCount(), size = 170 * s, x0 = 1300 * s, y0 = 880 * s, m = size / n;
  ctx.fillStyle = "#fff"; ctx.fillRect(x0 - 8 * s, y0 - 8 * s, size + 16 * s, size + 16 * s);
  ctx.fillStyle = "#000";
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (qr.isDark(r, k)) ctx.fillRect(x0 + k * m, y0 + r * m, Math.ceil(m), Math.ceil(m));
  ctx.fillStyle = "#333"; ctx.font = `${15 * s}px Arial`;
  ctx.fillText("Scan to verify", x0 + size / 2, y0 + size + 26 * s);
  return canvas;
}

const SHORT_NAMES = { "dayananda sagar college of engineering": "DSCE, Bangalore" };
function drawCertificate(c) {
  c = { ...c, collegeShort: SHORT_NAMES[String(c.collegeName).toLowerCase()] };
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

// ---------- app ----------
function App() {
  const [account, setAccount] = useState("");
  const [owner, setOwner] = useState("");
  const [studentName, setStudentName] = useState("");
  const [collegeName, setCollegeName] = useState(DEFAULT_COLLEGE);
  const [recipient, setRecipient] = useState("");
  const [collegePreview, setCollegePreview] = useState(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [history, setHistory] = useState([]);
  const canvasRef = useRef(null);
  const isOwner = account && owner && account.toLowerCase() === owner.toLowerCase();

  const loadHistory = async () => {
    try {
      const total = Number(await readContract.totalMinted());
      const rows = [];
      for (let i = total; i >= Math.max(1, total - 9); i--) rows.push({ tokenId: i, ...(await readContract.getCertificate(i)).toObject() });
      setHistory(rows);
    } catch (e) { console.warn(e); }
  };

  useEffect(() => { readContract.owner().then(setOwner); loadHistory(); }, []);

  useEffect(() => {
    const t = setTimeout(async () => {
      if (!collegeName.trim()) return setCollegePreview(null);
      try {
        const col = await readContract.getCollegeByName(collegeName.trim());
        const count = Number(await readContract.collegeCount());
        setCollegePreview(Number(col.number) > 0
          ? { id: col.collegeId, students: Number(col.studentCount), isNew: false }
          : { id: `COL-${String(count + 1).padStart(4, "0")}`, students: 0, isNew: true });
      } catch { setCollegePreview(null); }
    }, 400);
    return () => clearTimeout(t);
  }, [collegeName, result]);

  const connect = async () => {
    setError("");
    if (!window.ethereum) return setError("MetaMask not found. Install MetaMask in this browser.");
    try {
      await window.ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0x" + CHAIN_ID.toString(16) }] });
    } catch (e) {
      if (e.code === 4902) {
        await window.ethereum.request({ method: "wallet_addEthereumChain", params: [{
          chainId: "0x" + CHAIN_ID.toString(16), chainName: "MST Testnet", rpcUrls: [RPC],
          nativeCurrency: { name: "tMST", symbol: "tMST", decimals: 18 }, blockExplorerUrls: [EXPLORER] }] });
      } else return setError(e.message);
    }
    const [a] = await window.ethereum.request({ method: "eth_requestAccounts" });
    setAccount(a);
  };

  const mint = async (viaRelayer = true) => {
    setError(""); setResult(null);
    const name = studentName.trim(), college = collegeName.trim();
    if (!name) return setError("Enter the student name.");
    if (!college) return setError("Enter the college name.");
    if (recipient && !isAddress(recipient)) return setError("Recipient wallet address is invalid.");
    try {
      const eventId = "workshop-" + keccak256(toUtf8Bytes(college.toLowerCase())).slice(2, 10);
      const issuedAt = new Date().toISOString();
      const dataHash = keccak256(toUtf8Bytes(JSON.stringify({ name, college, eventId, issuedAt })));
      const meta = (extra = {}) => "data:application/json;base64," + btoa(unescape(encodeURIComponent(JSON.stringify({
        name: `Certificate — ${name}`, description: `Participation certificate for ${name}, ${college}`,
        attributes: [{ trait_type: "Student", value: name }, { trait_type: "College", value: college }, ...Object.entries(extra).map(([k, v]) => ({ trait_type: k, value: v }))]
      }))));

      let a, txHash;
      if (viaRelayer) {
        setBusy("Minting on MST Blockchain (gasless)…");
        const res = await fetch("/api/mint", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ studentName: name, collegeName: college, eventId, dataHash, tokenURI: meta(), recipient: recipient || account || "" })
        });
        const j = await res.json().catch(() => ({ error: `Relayer error ${res.status}` }));
        if (!res.ok) throw new Error(j.error || `Relayer error ${res.status}`);
        a = j; txHash = j.txHash;
      } else {
        const signer = await new BrowserProvider(window.ethereum).getSigner();
        const c = new Contract(contractInfo.address, contractInfo.abi, signer);
        setBusy("Confirm the transaction in MetaMask…");
        const tx = isOwner
          ? await c.issueCertificate(recipient || account, name, college, eventId, dataHash, meta())
          : await c.mintCertificate(name, college, eventId, dataHash, meta());
        setBusy("Minting on MST Blockchain…");
        const receipt = await tx.wait();
        a = receipt.logs.map((l) => { try { return c.interface.parseLog(l); } catch { return null; } }).find((l) => l?.name === "CertificateMinted").args;
        txHash = tx.hash;
      }
      const data = {
        tokenId: Number(a.tokenId), certificateId: a.certificateId, studentId: a.studentId,
        studentName: a.studentName, collegeId: a.collegeId, collegeName: a.collegeName,
        issueDate: new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" }),
        txHash
      };
      data.verifyText = `${EXPLORER}/token/${contractInfo.address}?a=${data.tokenId} | ${data.certificateId}`;
      const canvas = drawCertificate(data);
      canvasRef.current = canvas;
      setResult({ ...data, image: canvas.toDataURL("image/png") });
      setStudentName(""); setRecipient("");
      loadHistory();
    } catch (e) {
      setError(e.shortMessage || e.reason || e.message);
    } finally { setBusy(""); }
  };

  const download = () => {
    const a = document.createElement("a");
    a.href = result.image; a.download = `${result.certificateId}.png`; a.click();
  };

  const regenerate = async (row) => {
    const data = { ...row, tokenId: Number(row.tokenId), issueDate: new Date(Number(row.issueDate) * 1000).toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" }) };
    data.verifyText = `${EXPLORER}/token/${contractInfo.address}?a=${data.tokenId} | ${data.certificateId}`;
    setResult({ ...data, image: drawCertificate(data).toDataURL("image/png") });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const S = {
    card: { background: "#141416", border: "1px solid #333", borderRadius: 16, padding: 28, marginBottom: 24 },
    input: { width: "100%", boxSizing: "border-box", background: "#0c0c0c", color: "#fff", border: "1px solid #444", borderRadius: 8, padding: "12px 14px", fontSize: 15, marginBottom: 6 },
    label: { display: "block", fontSize: 13, color: "#bbb", margin: "14px 0 6px", fontWeight: 600 },
    btn: { background: "#c00", color: "#fff", border: 0, borderRadius: 999, padding: "12px 26px", fontWeight: 700, fontSize: 15, cursor: "pointer" },
    mono: { fontFamily: "monospace", fontSize: 13, wordBreak: "break-all" }
  };

  return (
    <div style={{ maxWidth: 960, margin: "0 auto", padding: "40px 16px" }}>
      <h1 style={{ textAlign: "center", marginBottom: 4 }}>On-Chain Certificate Minting</h1>
      <p style={{ textAlign: "center", color: "#999", marginTop: 0 }}>
        Contract <a style={{ color: "#f66" }} href={`${EXPLORER}/address/${contractInfo.address}`} target="_blank">{contractInfo.address}</a> · MST Blockchain (4646)
      </p>

      <div style={S.card}>
        <div style={{ fontSize: 13, marginBottom: 6 }}>
          {account
            ? <span style={{ color: "#8f8" }}>● Connected <span style={S.mono}>{account}</span> {isOwner && <b style={{ color: "#fc0" }}>(Issuer / Owner)</b>}</span>
            : <span style={{ color: "#aaa" }}>No wallet needed — minting is gasless via relayer. <a href="#" style={{ color: "#f66" }} onClick={(e) => { e.preventDefault(); connect(); }}>Connect MetaMask</a> to receive the NFT in your wallet.</span>}
        </div>

        <label style={S.label}>Student Full Name</label>
        <input style={S.input} value={studentName} onChange={(e) => setStudentName(e.target.value)} placeholder="e.g. Ananya Rao" />

        <label style={S.label}>College Name</label>
        <input style={S.input} value={collegeName} onChange={(e) => setCollegeName(e.target.value)} />
        {collegePreview && (
          <div style={{ fontSize: 13, color: "#aaa" }}>
            College ID: <b style={{ color: "#fff" }}>{collegePreview.id}</b>{" "}
            {collegePreview.isNew ? "(new — will be registered on-chain)" : `(registered · ${collegePreview.students} students certified)`}
          </div>
        )}

        <label style={S.label}>Student Wallet (optional — NFT is sent here)</label>
        <input style={S.input} value={recipient} onChange={(e) => setRecipient(e.target.value)} placeholder={account || "0x… (leave empty to keep with issuer)"} />

        {error && <div style={{ color: "#f66", margin: "12px 0" }}>{error}</div>}
        <div style={{ marginTop: 18, display: "flex", gap: 12, flexWrap: "wrap" }}>
          <button style={{ ...S.btn, opacity: busy ? 0.5 : 1 }} disabled={!!busy} onClick={() => mint(true)}>{busy || "Mint Certificate (Gasless)"}</button>
          {account && !busy && <button style={{ ...S.btn, background: "transparent", border: "1px solid #666" }} onClick={() => mint(false)}>Mint with my wallet (pay gas)</button>}
        </div>
      </div>

      {result && (
        <div style={S.card}>
          <h3 style={{ marginTop: 0, color: "#8f8" }}>✔ Certificate on-chain</h3>
          <img src={result.image} style={{ width: "100%", borderRadius: 8 }} />
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 16, fontSize: 14 }}>
            <div>Certificate ID: <b style={S.mono}>{result.certificateId}</b></div>
            <div>Student ID: <b style={S.mono}>{result.studentId}</b></div>
            <div>College ID: <b style={S.mono}>{result.collegeId}</b></div>
            <div>NFT Token: <b>#{result.tokenId}</b></div>
            {result.txHash && <div style={{ gridColumn: "1 / -1" }}>Tx: <a style={{ ...S.mono, color: "#f66" }} target="_blank" href={`${EXPLORER}/tx/${result.txHash}`}>{result.txHash}</a></div>}
          </div>
          <button style={{ ...S.btn, marginTop: 16 }} onClick={download}>Download PNG</button>
        </div>
      )}

      <div style={S.card}>
        <h3 style={{ marginTop: 0 }}>Recent certificates (read from chain)</h3>
        {history.length === 0 && <div style={{ color: "#888" }}>None yet.</div>}
        {history.map((h) => (
          <div key={h.tokenId} onClick={() => regenerate(h)} style={{ cursor: "pointer", padding: "10px 0", borderBottom: "1px solid #2a2a2a", fontSize: 14 }}>
            <b>#{h.tokenId}</b> · {h.studentName} · <span style={S.mono}>{h.certificateId}</span> · {h.collegeName} (<span style={S.mono}>{h.collegeId}</span>)
          </div>
        ))}
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")).render(<App />);
