// On-chain configuration for the certificate minting page.
//
// New certificates are issued on the v4 contract by the gasless relayer
// (https://mst-nft-minting.vercel.app/api/*). Students never sign or pay gas.
// Older contracts are read-only here so their certificates keep verifying.
export const CERT_CONTRACT = "0xc7978f708596974f5b65fCC3D616a55AFBde7Ea5"; // v4 (current)
export const LEGACY_CONTRACTS = [
  { address: "0x870B140B075d8Cf62529711D91832fdFA2741e5f", kind: "original", label: "Original contract (Aug–Nov 2026)" },
  { address: "0xfd18C1d78D44239c2337158Bd4BeaECad76C660c", kind: "v2", label: "v2 contract (30 Nov 2026)" }
];
export const RELAYER_URL = "https://mst-nft-minting.vercel.app";
export const SITE_URL = "https://mstblockchain.com";
export const EXPLORER_URL = "https://mstscan.com";
