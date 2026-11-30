# MST NFT Certificate Minting

On-chain, soulbound participation certificates on **MST Mainnet** (chain ID `4646`, gas token **MSTC**).
Students claim a certificate themselves — name, USN, college and **their wallet address** — and a relayer
mints it straight to their wallet, paying the gas. No admin action is needed per student. The certificate
image is generated from the official template with the student's name.

**Live:** https://mst-nft-minting.vercel.app

## Deployed contract (v4)

| | |
|---|---|
| Contract | [`0xc7978f708596974f5b65fCC3D616a55AFBde7Ea5`](https://mstscan.com/address/0xc7978f708596974f5b65fCC3D616a55AFBde7Ea5) |
| Network | MST Mainnet · chain ID 4646 · RPC `https://mariorpc.mstblockchain.com` · explorer https://mstscan.com |
| Standard | ERC-721 (soulbound) · `Workshop Certificate` / `WCCERT` |
| Admin + issuer (relayer) | `0xd39E77422301B8D5f4e7a55aB316295E588881c5` — signs every claim (key on Vercel) **and** administers (colleges, cap, pause, roles) |
| Backup admin | `0x9B18dAF9b545Bf77eE2Fc699251c40D69C3a3e3e` — keep offline; can remove the relayer's roles if its key is ever exposed |
| Compiler | Solidity 0.8.30 · EVM `osaka` · OpenZeppelin Contracts 5.6.1 |
| ABI | [`abi/WorkshopCertificateNFT.v4.json`](abi/WorkshopCertificateNFT.v4.json) |

Registered colleges: `COL-0001` — Dayananda Sagar College of Engineering.

### Gas per certificate (MST Mainnet, 1 gwei)

| | Gas | Cost |
|---|---|---|
| **v4 mint (current)** | ~271,000 (first of the day ~318,000) | **~0.00027 MSTC** |
| v3 mint (retired) | ~985,000 | ~0.00098 MSTC |
| Revoke (admin/issuer) | ~110,000–130,000 | ~0.00012 MSTC |

v4 stores only the certificate record — certificate ID, student ID, student name, a USN fingerprint, and
one packed slot `{college number, issue date, revoked}`. College ID/name are read from the college record,
the ERC-721 metadata JSON is built on read by `tokenURI()`, and `tokenIdByCertificateId()` parses the ID
instead of storing a lookup. ~0.5 MSTC covers ~1,800 certificates.

> **Retired contracts:** v3 `0x4a840Aa52276b8d33baB7D17F9235E70b6127865` (2 revoked test certificates only) and
> v2 `0xfd18C1d78D44239c2337158Bd4BeaECad76C660c` (anyone could mint). v2 source is in `local-dapp/legacy/`.

## How it works

```
Student (browser)                      Relayer (Vercel /api)                   Contract (MST Mainnet)
name + USN + college + wallet + code ►  validate, rate-limit, check balance ─►  issueCertificate()
                                        studentKey = HMAC(USN_SALT, college:USN)  · one per studentKey
                                        dataHash   = hash(requestId)              · one per request
◄── progress: submitting → processing → confirmed → certificate ready           · daily cap, pausable
```

IDs are generated on-chain:

| ID | Format | Scope |
|---|---|---|
| College ID | `COL-0001` | per college |
| Student ID | `STU-COL0001-000001` | per college sequence |
| Certificate ID | `CERT-COL0001-000001` | global token sequence |

The certificate image is drawn in the browser on `web/public/certificate-templates/dsce.png`:
only the student's name changes, plus a small verification QR and certificate ID in the bottom-left
corner. The QR opens `/?verify=CERT-…`, which reads the chain and shows **Authentic** or **REVOKED**.

## Security model

| Risk | Protection |
|---|---|
| Forged certificates | Only `ISSUER_ROLE` can mint; there is no public mint |
| Leaked relayer key | The relayer wallet is also an admin (by choice), so a leak is serious: use the backup admin `0x9B18…` to revoke its roles and pause. Daily cap limits damage until then |
| Double claim / retries | Request ID → `dataHash`, unique on-chain; a retry returns the existing certificate |
| One student, many claims | `studentKey = HMAC(USN_SALT, college:USN)`, unique on-chain. The USN itself is never stored on-chain |
| Bots draining the relayer | Per-IP limit (10/min), per-USN cooldown (5 / 10 min), on-chain daily cap (default 500) |
| Relayer running out of gas | Refuses to send below `MIN_RELAYER_BALANCE`; `/api/health` returns 503 and the admin panel shows a red alert |
| Nonce collisions | Transactions are sent one at a time per instance; nonce errors are retried with a fresh nonce |
| Slow network | `/api/mint` returns `202 pending`; the UI polls `/api/status` and shows progress |
| Wrongly issued certificate | `revokeCertificate(tokenId, reason)` — stays on-chain marked revoked, frees the USN for a corrected re-issue |
| Certificate trading | Soulbound: transfers and approvals revert |
| NFT not reaching the student | Wallet address is required; the relayer refuses empty, invalid, zero or issuer addresses |
| Emergency | Admin `pause()` stops all issuing |

Not professionally audited. Reviewed in-house, 65 contract tests (v3 + v4) and a 38-check relayer
end-to-end suite pass, and Slither reports only intentional timestamp use (daily cap).

## Repository layout

```
abi/                         contract ABIs (v4 is current)
local-dapp/
  contracts/                 WorkshopCertificateNFTV4.sol (current), V3 (retired)
  legacy/                    retired v2 source (not compiled)
  scripts/deploy-v4.js       deploy + register colleges + write web/src/contract.json
  scripts/gas-compare.js     v3 vs v4 mint gas on the local Hardhat network
  test/v4.test.js, v3.test.js  contract test suites
  hardhat.config.js          solc 0.8.30, evm osaka, network "mst"
  web/                       Vite + React site (deployed to Vercel)
    api/mint.js              POST  claim (relayer)
    api/status.js            GET   poll a pending claim
    api/health.js            GET   relayer balance / pause / cap
    api/_lib.js              shared relayer helpers
    src/main.jsx             claim UI, verify page, admin panel, certificate renderer
    src/contract.json        deployed address + ABI + network (written by deploy script)
    public/certificate-templates/dsce.png
index.js, Verify.js, utils/, child/   original frontend integration (uses the retired v2 interface)
```

## Configuration

### `.env` (repo root, never committed)

```
RPC_URL=https://mariorpc.mstblockchain.com
CHAIN_ID=4646
PRIVATE_KEY=            # admin / deployer — keep OFF Vercel
RELAYER_PRIVATE_KEY=    # issuer wallet, must differ from PRIVATE_KEY
USN_SALT=               # random secret, 16+ chars — NEVER change after launch
```

### Vercel (project `mst-nft-minting`)

Deploy with the CLI from `local-dapp/web` (`vercel deploy --prod`). Build settings are pinned in
`local-dapp/web/vercel.json`, and automatic Git deployments are disabled (`git.deploymentEnabled: false`)
so a push can never replace production with a build of the wrong folder.

| Variable | Required | Notes |
|---|---|---|
| `RELAYER_PRIVATE_KEY` | yes | issuer wallet key |
| `USN_SALT` | yes | same value as `.env`; changing it breaks one-per-USN |
| `MIN_RELAYER_BALANCE` | no | default `0.05` MSTC |
| `RECEIPT_WAIT_MS` | no | default `8000` |

The admin key (`PRIVATE_KEY`) must **not** be set on Vercel.

## Commands

```bash
cd local-dapp
npm install --legacy-peer-deps
npx hardhat test                                    # contract tests
npx hardhat run scripts/deploy-v4.js --network mst  # deploy to MST Mainnet (spends MSTC)

cd web
npm install
# local site + relayer (reads env from the shell)
RELAYER_PRIVATE_KEY=... USN_SALT=... npm run dev   # http://localhost:5173
npm run build
vercel deploy --prod
```

For a free full test, run `npx hardhat node`, deploy with `--network localhost`, and point the dev
server at it (the deploy script rewrites `web/src/contract.json`; redeploy to `mst` afterwards).

## Operating an event

1. **Admin panel** (connect the admin wallet in MetaMask): register the college if new, check relayer health.
2. Top up the relayer wallet (`0xd39E…81c5`) — ~0.5 MSTC covers ~1,800 claims (it stops below 0.05 MSTC).
3. Share the site link with students (lower the daily cap in the admin panel if you expect fewer claims).
4. Students open the site, enter name + USN + **wallet address** (or tap Connect Wallet).
   The NFT is minted to their wallet and they download the certificate image. No admin action needed.
   Recommended wallet: **BridgeKey** (MST's native wallet) — copy the address from the app, or open the
   site in BridgeKey's built-in browser / extension and tap *Connect Wallet* (EIP-6963 discovery prefers BridgeKey).
5. Wrong name? Revoke it in the admin panel with a reason; the student can claim again.
6. Problem? **Pause issuing** in the admin panel.
