// Compares mint gas of v3 vs v4 on the in-process Hardhat network (osaka).
const hre = require("hardhat");
const { ethers } = hre;
const DSCE = "Dayananda Sagar College of Engineering";
const k = (s) => ethers.keccak256(ethers.toUtf8Bytes(s));

async function main() {
  const [admin, issuer, ...students] = await ethers.getSigners();
  const name = "Ananya Krishnamurthy Rao";
  const metadata = {
    name: `Certificate — ${name}`,
    description: `Certificate of completion for ${name}, ${DSCE}. Issued on MST Blockchain.`,
    attributes: [
      { trait_type: "Student", value: name }, { trait_type: "College", value: DSCE },
      { trait_type: "College ID", value: "COL-0001" }, { trait_type: "Event", value: "campusverse-2026" },
      { trait_type: "Issued On", value: new Date().toISOString() }
    ]
  };
  const uri = "data:application/json;base64," + Buffer.from(JSON.stringify(metadata)).toString("base64");

  const v3 = await (await ethers.getContractFactory("WorkshopCertificateNFTV3")).deploy(admin.address, issuer.address);
  const v4 = await (await ethers.getContractFactory("WorkshopCertificateNFTV4")).deploy(admin.address, issuer.address);
  await v3.registerCollege(DSCE); await v4.registerCollege(DSCE);

  const rows = [];
  for (let i = 0; i < 3; i++) {
    const to = students[i].address;
    const r3 = await (await v3.connect(issuer).issueCertificate(to, name, 1, k("s3" + i), "campusverse-2026", k("r3" + i), uri)).wait();
    const r4 = await (await v4.connect(issuer).issueCertificate(to, name, 1, k("s4" + i), k("r4" + i))).wait();
    rows.push([i === 0 ? "1st mint of the day" : `mint #${i + 1}`, r3.gasUsed, r4.gasUsed]);
  }
  const fmt = (g) => `${g.toString().padStart(9)} gas = ${ethers.formatUnits(g, 9).padEnd(11)} MSTC`;
  console.log("@ 1 gwei (current MST gas price)\n");
  console.log("".padEnd(22), "v3 (live)".padEnd(36), "v4");
  for (const [l, a, b] of rows) console.log(l.padEnd(22), fmt(a).padEnd(36), fmt(b), `  (${(Number(a) / Number(b)).toFixed(1)}x cheaper)`);

  const meta = JSON.parse(Buffer.from((await v4.tokenURI(1)).split(",")[1], "base64").toString());
  console.log("\nv4 tokenURI (built on read) parses OK:", meta.name, "|", meta.attributes.map((a) => a.trait_type).join(", "));
  const deploy3 = (await v3.deploymentTransaction().wait()).gasUsed, deploy4 = (await v4.deploymentTransaction().wait()).gasUsed;
  console.log(`deploy: v3 ${deploy3} gas, v4 ${deploy4} gas`);
}
main().catch((e) => { console.error(e); process.exit(1); });
