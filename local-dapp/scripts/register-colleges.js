// Registers the colleges/venues used by mstblockchain.com/nft-minting events on the v4 contract.
// Idempotent: names already registered (case/spacing-insensitive) are skipped.
//   node scripts/register-colleges.js
require("dotenv").config({ path: require("path").join(__dirname, "..", "..", ".env"), quiet: true });
const { Contract, JsonRpcProvider, Wallet, NonceManager, formatEther } = require("ethers");
const info = require("../web/src/contract.json");

// eventId (CertificateMinting/eventsConfig.js) -> college name registered on-chain
const COLLEGES = [
  ["campusverse-dsce-2026", "Dayananda Sagar College of Engineering"],
  ["blocktalk-tirupati-2026", "BLOCKTALK Tirupati, Andhra Pradesh"],
  ["campusverse-jaywant-2026", "Jaywant College of Engineering and Polytechnic"],
  ["blocktalk-2026", "BLOCKTALK Kollam, Kerala"],
  ["campusverse-tkm-2026", "TKM College of Engineering"],
  ["campusverse-amaljyothi-2026", "Amal Jyothi College of Engineering"],
  ["campusverse-stjosephs-2026", "St Joseph's College Of Engineering"],
  ["campusverse-cek-2026", "College of Engineering Karunagappally"],
  ["campusverse-viswajyothi-2026", "Viswajyothi College of Engineering and Technology"],
  ["campusverse-rit-2026", "Rajarambapu Institute of Technology"]
];

(async () => {
  const provider = new JsonRpcProvider(info.rpc, undefined, { staticNetwork: true });
  const pk = process.env.RELAYER_PRIVATE_KEY.trim(); // 0xd39E… (admin + issuer)
  const wallet = new Wallet(pk.startsWith("0x") ? pk : "0x" + pk, provider);
  const c = new Contract(info.address, info.abi, new NonceManager(wallet));
  const start = await provider.getBalance(wallet.address);
  for (const [eventId, name] of COLLEGES) {
    let col = await c.getCollegeByName(name);
    if (Number(col.number) === 0) {
      await (await c.registerCollege(name)).wait();
      col = await c.getCollegeByName(name);
      console.log(`registered ${col.collegeId}  #${col.number}  ${name}  (${eventId})`);
    } else {
      console.log(`exists     ${col.collegeId}  #${col.number}  ${name}  (${eventId})`);
    }
  }
  console.log("spent", formatEther(start - (await provider.getBalance(wallet.address))), "MSTC");
})().catch((e) => { console.error("FAILED:", e.shortMessage || e.message); process.exit(1); });
