// Deploys WorkshopCertificateNFTV4 (gas-optimised: stores only the certificate record).
//   Admin  = ADMIN_ADDRESS, or the deployer (PRIVATE_KEY)  -> keep this key OFF Vercel
//   Issuer = address of RELAYER_PRIVATE_KEY (or ISSUER_ADDRESS) -> this key goes on Vercel
// Usage:  npx hardhat run scripts/deploy-v4.js --network mst
const fs = require("fs");
const path = require("path");
const hre = require("hardhat");

const NETWORKS = {
  4646: { rpc: "https://mariorpc.mstblockchain.com", explorer: "https://mstscan.com", networkName: "MST Mainnet", currency: "MSTC", publicSite: "https://mst-nft-minting.vercel.app" },
  31337: { rpc: "http://127.0.0.1:8545", explorer: "http://localhost", networkName: "Hardhat Local", currency: "ETH" }
};
const COLLEGES = ["Dayananda Sagar College of Engineering"];

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  const chainId = Number((await hre.ethers.provider.getNetwork()).chainId);
  const admin = process.env.ADMIN_ADDRESS || deployer.address;
  let issuer = process.env.ISSUER_ADDRESS;
  if (!issuer && process.env.RELAYER_PRIVATE_KEY) {
    const k = process.env.RELAYER_PRIVATE_KEY.trim();
    issuer = new hre.ethers.Wallet(k.startsWith("0x") ? k : "0x" + k).address;
  }
  if (!issuer) throw new Error("Set RELAYER_PRIVATE_KEY (or ISSUER_ADDRESS) — the relayer must be a separate wallet.");
  if (issuer.toLowerCase() === admin.toLowerCase()) throw new Error("Issuer must not be the admin wallet.");

  console.log(`Network ${hre.network.name} (${chainId}) | deployer ${deployer.address}`);
  console.log(`Admin  ${admin}\nIssuer ${issuer}`);

  const c = await (await hre.ethers.getContractFactory("WorkshopCertificateNFTV4")).deploy(admin, issuer);
  await c.waitForDeployment();
  const address = await c.getAddress();
  console.log("Deployed WorkshopCertificateNFTV4 at", address);

  if (admin.toLowerCase() === deployer.address.toLowerCase()) {
    for (const name of COLLEGES) {
      await (await c.registerCollege(name)).wait();
      console.log("Registered", name, "=>", (await c.getCollegeByName(name)).collegeId);
    }
  } else {
    console.log("Admin is a different wallet — register colleges from the admin panel.");
  }

  const art = await hre.artifacts.readArtifact("WorkshopCertificateNFTV4");
  const net = NETWORKS[chainId] || { rpc: hre.network.config.url, explorer: "", networkName: hre.network.name };
  const deployBlock = (await c.deploymentTransaction().wait()).blockNumber; // relayer scans events from here
  const info = { version: 4, address, chainId, ...net, deployBlock, abi: art.abi };
  fs.writeFileSync(path.join(__dirname, "..", "web", "src", "contract.json"), JSON.stringify(info, null, 2));
  fs.writeFileSync(path.join(__dirname, "..", "..", "abi", "WorkshopCertificateNFT.v4.json"), JSON.stringify(art.abi, null, 2));
  console.log("Wrote web/src/contract.json and abi/WorkshopCertificateNFT.v4.json");
}
main().catch((e) => { console.error(e); process.exit(1); });
