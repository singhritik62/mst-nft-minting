// Migrates v2 certificates (listed in exports/migration-plan.json) to the live v4 contract.
//
//   node scripts/migrate-v2-to-v4.js            (run from local-dapp; uses RELAYER_PRIVATE_KEY = admin + issuer 0xd39E…)
//
// - Admin temporarily grants itself ISSUER_ROLE, issues, then renounces the role.
// - Idempotent: dataHash = keccak("migrate-v2:<contract>:<v2 tokenId>") — the contract refuses a
//   second mint for the same hash, so re-running only issues what is missing.
// - studentKey = keccak("legacy-v2:<normalised name>") — one v4 certificate per migrated student.
// - All go to college 1 (DSCE); v2's duplicate "COL-0002" (same college, different capitals) is merged.
// - Writes exports/migration-map.csv (old v2 ID -> new v4 ID).
require("dotenv").config({ path: require("path").join(__dirname, "..", "..", ".env"), quiet: true });
const fs = require("fs");
const path = require("path");
const { Contract, JsonRpcProvider, Wallet, NonceManager, keccak256, toUtf8Bytes, formatEther } = require("ethers");

const info = require("../web/src/contract.json");
const V2 = "0xfd18C1d78D44239c2337158Bd4BeaECad76C660c";
const exportsDir = path.join(__dirname, "..", "..", "exports");
const plan = require(path.join(exportsDir, "migration-plan.json"));
const norm = (s) => s.replace(/\s+/g, " ").trim().toLowerCase();

async function main() {
  const provider = new JsonRpcProvider(info.rpc, undefined, { staticNetwork: true });
  const pk = process.env.RELAYER_PRIVATE_KEY.trim();
  const wallet = new Wallet(pk.startsWith("0x") ? pk : "0x" + pk, provider);
  const signer = new NonceManager(wallet);
  const c = new Contract(info.address, info.abi, signer);
  const ISSUER = await c.ISSUER_ROLE();

  if (!(await c.hasRole(await c.DEFAULT_ADMIN_ROLE(), wallet.address))) throw new Error("RELAYER_PRIVATE_KEY is not a v4 admin");
  const startBal = await provider.getBalance(wallet.address);
  console.log(`v4 ${info.address} | admin ${wallet.address} | balance ${formatEther(startBal)} MSTC | ${plan.length} to migrate`);

  let granted = false;
  if (!(await c.hasRole(ISSUER, wallet.address))) {
    await (await c.grantRole(ISSUER, wallet.address)).wait();
    granted = true;
    console.log("granted temporary ISSUER_ROLE to admin");
  }

  const map = [];
  try {
    for (const r of plan) {
      const dataHash = keccak256(toUtf8Bytes(`migrate-v2:${V2.toLowerCase()}:${r.tokenId}`));
      const studentKey = keccak256(toUtf8Bytes(`legacy-v2:${norm(r.studentName)}`));
      const name = r.studentName.replace(/\s+/g, " ").trim();
      let tokenId = Number(await c.tokenIdByDataHash(dataHash));
      let status = "already migrated";
      let txHash = "";
      if (!tokenId) {
        const existing = Number(await c.tokenIdByStudentKey(studentKey));
        if (existing) {
          tokenId = existing;
          status = "student already has a migrated certificate";
        } else {
          const tx = await c.issueCertificate(r.currentOwner, name, 1, studentKey, dataHash);
          await tx.wait();
          txHash = tx.hash;
          tokenId = Number(await c.tokenIdByDataHash(dataHash));
          status = "migrated";
        }
      }
      const cert = await c.getCertificate(tokenId);
      map.push({ studentName: name, wallet: r.currentOwner, v2TokenId: r.tokenId, v2CertificateId: r.certificateId,
                 v4TokenId: tokenId, v4CertificateId: cert.certificateId, v4StudentId: cert.studentId, status, txHash });
      console.log(`v2 #${r.tokenId} ${r.certificateId} -> v4 #${tokenId} ${cert.certificateId}  ${name}  [${status}]`);
    }
  } finally {
    if (granted) {
      await (await c.renounceRole(ISSUER, wallet.address)).wait();
      console.log("renounced temporary ISSUER_ROLE");
    }
    const cols = ["studentName", "wallet", "v2TokenId", "v2CertificateId", "v4TokenId", "v4CertificateId", "v4StudentId", "status", "txHash"];
    fs.writeFileSync(path.join(exportsDir, "migration-map.csv"),
      [cols.join(",")].concat(map.map((m) => cols.map((k) => `"${String(m[k]).replace(/"/g, '""')}"`).join(","))).join("\n"));
    const endBal = await provider.getBalance(wallet.address);
    console.log(`wrote exports/migration-map.csv (${map.length} rows) | spent ${formatEther(startBal - endBal)} MSTC`);
  }
}
main().catch((e) => { console.error("FAILED:", e.shortMessage || e.message); process.exit(1); });
