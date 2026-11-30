// Gasless relayer: signs issueCertificate() with the owner key held in Vercel env vars.
// Env: PRIVATE_KEY, RPC_URL (optional, defaults to MST testnet)
const { JsonRpcProvider, Wallet, Contract, isAddress, isHexString } = require("ethers");
const contractInfo = require("../src/contract.json");

const RPC = process.env.RPC_URL || "https://mariorpc.mstblockchain.com";

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  if (!process.env.PRIVATE_KEY) return res.status(500).json({ error: "Relayer not configured" });
  try {
    const b = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const studentName = String(b.studentName || "").trim();
    const collegeName = String(b.collegeName || "").trim();
    const eventId = String(b.eventId || "").trim();
    const tokenURI = String(b.tokenURI || "");
    if (!studentName || studentName.length > 80) return res.status(400).json({ error: "Student name required (max 80 chars)" });
    if (!collegeName || collegeName.length > 150) return res.status(400).json({ error: "College name required (max 150 chars)" });
    if (!eventId || eventId.length > 64) return res.status(400).json({ error: "Invalid event" });
    if (!isHexString(b.dataHash, 32)) return res.status(400).json({ error: "Invalid data hash" });
    if (!tokenURI.startsWith("data:application/json;base64,") || tokenURI.length > 4000) return res.status(400).json({ error: "Invalid token URI" });

    const pk = process.env.PRIVATE_KEY.startsWith("0x") ? process.env.PRIVATE_KEY : "0x" + process.env.PRIVATE_KEY;
    const wallet = new Wallet(pk, new JsonRpcProvider(RPC));
    const recipient = b.recipient && isAddress(b.recipient) ? b.recipient : wallet.address;
    const c = new Contract(contractInfo.address, contractInfo.abi, wallet);

    const tx = await c.issueCertificate(recipient, studentName, collegeName, eventId, b.dataHash, tokenURI);
    const receipt = await tx.wait();
    const ev = receipt.logs.map((l) => { try { return c.interface.parseLog(l); } catch { return null; } })
      .find((l) => l && l.name === "CertificateMinted");
    const a = ev.args;
    return res.status(200).json({
      txHash: tx.hash, tokenId: Number(a.tokenId), certificateId: a.certificateId, studentId: a.studentId,
      studentName: a.studentName, collegeId: a.collegeId, collegeName: a.collegeName, recipient
    });
  } catch (e) {
    return res.status(500).json({ error: e.shortMessage || e.reason || e.message });
  }
};
