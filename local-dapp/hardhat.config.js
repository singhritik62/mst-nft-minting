require("@nomicfoundation/hardhat-ethers");
require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });
// Deployer/admin for `--network mst`: the admin + relayer wallet 0xd39E… (RELAYER_PRIVATE_KEY).
const DEPLOYER_KEY = process.env.RELAYER_PRIVATE_KEY || "";
const pk = DEPLOYER_KEY ? [DEPLOYER_KEY.trim().startsWith("0x") ? DEPLOYER_KEY.trim() : "0x" + DEPLOYER_KEY.trim()] : [];
module.exports = {
  solidity: { version: "0.8.30", settings: { evmVersion: "osaka", optimizer: { enabled: true, runs: 200 }, viaIR: true } },
  mocha: { timeout: 60000 },
  networks: {
    hardhat: { hardfork: "osaka" },
    localhost: { url: "http://127.0.0.1:8545" },
    mst: { url: process.env.RPC_URL || "", chainId: Number(process.env.CHAIN_ID || 4646), accounts: pk }
  }
};
