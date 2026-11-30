require("@nomicfoundation/hardhat-ethers");
require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });
const pk = process.env.PRIVATE_KEY ? [process.env.PRIVATE_KEY.startsWith("0x") ? process.env.PRIVATE_KEY : "0x" + process.env.PRIVATE_KEY] : [];
module.exports = {
  solidity: { version: "0.8.30", settings: { evmVersion: "osaka", optimizer: { enabled: true, runs: 200 }, viaIR: true } },
  mocha: { timeout: 60000 },
  networks: {
    hardhat: { hardfork: "osaka" },
    localhost: { url: "http://127.0.0.1:8545" },
    mst: { url: process.env.RPC_URL || "", chainId: Number(process.env.CHAIN_ID || 4646), accounts: pk }
  }
};
