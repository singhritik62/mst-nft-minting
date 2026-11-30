const fs = require("fs");
const path = require("path");
const hre = require("hardhat");
async function main() {
  const F = await hre.ethers.getContractFactory("WorkshopCertificateNFT");
  const c = await F.deploy();
  await c.waitForDeployment();
  const address = await c.getAddress();
  await (await c.registerCollege("Dayananda Sagar College of Engineering")).wait();
  const col = await c.getCollegeByName("Dayananda Sagar College of Engineering");
  console.log("Deployed WorkshopCertificateNFT at", address);
  console.log("Registered", col.name, "=>", col.collegeId);
  const art = await hre.artifacts.readArtifact("WorkshopCertificateNFT");
  const out = path.join(__dirname, "..", "web", "src", "contract.json");
  fs.writeFileSync(out, JSON.stringify({ address, abi: art.abi }, null, 2));
  fs.writeFileSync(path.join(__dirname, "..", "..", "abi", "WorkshopCertificateNFT.v2.json"), JSON.stringify(art.abi, null, 2));
  console.log("Wrote", out);
}
main().catch((e) => { console.error(e); process.exit(1); });
