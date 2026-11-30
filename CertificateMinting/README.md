# Certificate Minting — mstblockchain.com/nft-minting

Source for the **certificate minting page** (`/nft-minting`) and the **verification page**
(`/nft-minting/verify/:certificateId`) on [mstblockchain.com](https://mstblockchain.com/nft-minting/).

Students connect a wallet, pick their event, enter their name and USN, and receive a soulbound
certificate NFT on **MST Mainnet** — free, with no gas and no wallet signature. A relayer pays the
gas and mints on the v4 certificate contract. The certificate image is drawn in the browser on the
event's template and can be downloaded as PNG or PDF.

---

## Contents

1. [Install into the site](#1-install-into-the-site)
2. [How it works](#2-how-it-works)
3. [Rules and protections](#3-rules-and-protections)
4. [Files](#4-files)
5. [Events and colleges](#5-events-and-colleges)
6. [Adding a new event](#6-adding-a-new-event)
7. [Verification](#7-verification)
8. [Operations](#8-operations)
9. [Testing checklist](#9-testing-checklist)
10. [Troubleshooting](#10-troubleshooting)
11. [What changed from the old page](#11-what-changed-from-the-old-page)

---

## 1. Install into the site

```
CertificateMinting/
├── CertificateMinting/            → copy over the page folder in the site repo
│   ├── index.js                     (/nft-minting)
│   ├── Verify.js                    (/nft-minting/verify/:certificateId)
│   ├── config.js
│   ├── eventsConfig.js
│   ├── abi/
│   ├── child/CertificatePreviewCard.js
│   └── utils/
└── public/certificate-templates/  → copy into the site's public/certificate-templates/
    └── dsce.png
```

1. Replace the page folder in the site repo with `CertificateMinting/CertificateMinting/`.
2. Copy `public/certificate-templates/dsce.png` into the site's `public/certificate-templates/`
   (the other events' templates are already there).
3. **Delete** the old `utils/faucet.js` and `utils/ipfsUpload.js` if they still exist in the site,
   and remove the env vars `REACT_APP_FAUCET_API` and `REACT_APP_PINATA_JWT` — no longer used.
4. Deploy to **staging**, run the [testing checklist](#9-testing-checklist), then production.

**Requirements already present in the site** (unchanged): React, `wagmi` with the public client on
MST Mainnet (chain 4646), `@reown/appkit` for the connect modal, `react-router-dom`, `react-hot-toast`,
`qrcode-generator`, `jspdf`, `react-copy-to-clipboard`, and `../../utils/icons`.

No new environment variables are needed in the site. All secrets live in the relayer (Vercel).

---

## 2. How it works

```
Student (mstblockchain.com)          Relayer (mst-nft-minting.vercel.app)        v4 contract (MST Mainnet)
───────────────────────────          ────────────────────────────────────        ─────────────────────────
connect wallet (BridgeKey, …)
name + USN + event  ── POST /api/mint ─► validate · rate-limit · checks ─────────► issueCertificate(
                                        studentKey = HMAC(salt, college:USN)        wallet, name, college,
                                        dataHash   = hash(requestId)                studentKey, dataHash)
                    ◄── 200 confirmed ─ or 202 pending → poll /api/status            · IDs generated on-chain
read certificate from chain                                                          · metadata built on-chain
draw on template → PNG / PDF
```

**Claim progress shown to the student:** Submitting request → Processing on MST Blockchain (with
transaction link) → Confirmed on-chain → Certificate ready.

**IDs** are generated on-chain:

| ID | Example | Scope |
|---|---|---|
| College ID | `COL-0001` | one per college/venue |
| Student ID | `STU-COL0001-000004` | sequence within the college |
| Certificate ID | `CERT-COL0001-000004` | global token number |

---

## 3. Rules and protections

| Rule | Enforced by |
|---|---|
| One certificate **per USN** per event | Contract (on-chain) |
| One certificate **per wallet** per event | Relayer (checks the wallet's certificates on-chain) |
| Same request never mints twice (safe retries, double clicks, refresh) | Contract (`dataHash` from the request ID) |
| Max certificates per day (default **500**) | Contract (`dailyCap`, admin-adjustable) |
| Rate limits: 10 claims/min per IP, 5 tries/10 min per USN | Relayer |
| Relayer stops below **0.05 MSTC** balance | Relayer |
| Certificates cannot be transferred (soulbound) | Contract |
| Wrong certificate → revoke (frees the USN and wallet for a corrected one) | Contract (admin panel) |
| Emergency stop | Contract `pause()` (admin panel) |

The **USN is never stored on-chain** — only a keyed fingerprint, so USNs can't be read or guessed
from the chain. Names may not contain `"` or `\` (they would break the on-chain metadata).

> These rules stop repeat claims. They do **not** prove attendance: someone with a new wallet and a
> made-up USN can still claim once per event. For that, add an attendance USN allowlist or an event
> access code to the relayer.

---

## 4. Files

| File | Purpose |
|---|---|
| `config.js` | v4 contract address, legacy contracts, relayer URL, site URL, explorer URL |
| `eventsConfig.js` | Event list shown in the dropdown. Each event has a `collegeNumber` (v4), template and optional `templateLayout` |
| `index.js` | Minting page: wallet connect, form (event, name, USN), relayer claim, progress states, already-claimed handling, download |
| `Verify.js` | Verification page: looks the ID up on v4, the original contract and v2 (see [§7](#7-verification)) |
| `child/CertificatePreviewCard.js` | Result card: certificate image, Certificate / Student / College / token IDs, transaction, verify link, downloads |
| `utils/relayer.js` | `claimCertificate()` → `POST /api/mint`; `waitForClaim()` → polls `/api/status`; `relayerHealth()` |
| `utils/renderCertificate.js` | Draws the certificate on the event template; `templateLayout` positions name + QR; PNG/PDF export |
| `utils/certificateUtils.js` | `buildVerificationUrl()` (short link); legacy helpers for old `?d=` links |
| `abi/WorkshopCertificateNFTV4.json` | Current contract ABI |
| `abi/MSTCertificateNFT.json` | Original contract ABI (read-only, for verification) |
| `abi/WorkshopCertificateNFTV2.json` | v2 contract ABI (read-only, for verification) |

### Addresses (`config.js`)

| | Address |
|---|---|
| **v4 certificate contract (current)** | [`0xc7978f708596974f5b65fCC3D616a55AFBde7Ea5`](https://mstscan.com/address/0xc7978f708596974f5b65fCC3D616a55AFBde7Ea5) |
| Admin + relayer wallet | `0xd39E77422301B8D5f4e7a55aB316295E588881c5` |
| Original contract (legacy, 569 certificates) | [`0x870B140B075d8Cf62529711D91832fdFA2741e5f`](https://mstscan.com/address/0x870B140B075d8Cf62529711D91832fdFA2741e5f) |
| v2 contract (legacy, 112 certificates) | [`0xfd18C1d78D44239c2337158Bd4BeaECad76C660c`](https://mstscan.com/address/0xfd18C1d78D44239c2337158Bd4BeaECad76C660c) |
| Relayer | `https://mst-nft-minting.vercel.app` (`/api/mint`, `/api/status`, `/api/health`) |

---

## 5. Events and colleges

Each event points at a college/venue registered on the v4 contract:

| collegeNumber | College ID | Event (`eventId`) |
|---|---|---|
| 1 | COL-0001 | Dayananda Sagar College of Engineering (`campusverse-dsce-2026`) |
| 2 | COL-0002 | BLOCKTALK Tirupati, Andhra Pradesh (`blocktalk-tirupati-2026`) |
| 3 | COL-0003 | Jaywant College of Engineering and Polytechnic (`campusverse-jaywant-2026`) |
| 4 | COL-0004 | BLOCKTALK Kollam, Kerala (`blocktalk-2026`) |
| 5 | COL-0005 | TKM College of Engineering (`campusverse-tkm-2026`) |
| 6 | COL-0006 | Amal Jyothi College of Engineering (`campusverse-amaljyothi-2026`) |
| 7 | COL-0007 | St Joseph's College Of Engineering (`campusverse-stjosephs-2026`) |
| 8 | COL-0008 | College of Engineering Karunagappally (`campusverse-cek-2026`) |
| 9 | COL-0009 | Viswajyothi College of Engineering and Technology (`campusverse-viswajyothi-2026`) |
| 10 | COL-0010 | Rajarambapu Institute of Technology (`campusverse-rit-2026`) |

An event without a `collegeNumber` stays in the dropdown but its Mint button is disabled.
Set `status: "inactive"` to hide a finished event.

---

## 6. Adding a new event

1. **Register the college on v4.** Open the admin panel at https://mst-nft-minting.vercel.app,
   connect the admin wallet `0xd39E…81c5`, and use *Register a college*. Note the new College ID
   (e.g. `COL-0011` → `collegeNumber: 11`). Names are case/space-insensitive, so a college can't be
   registered twice by accident.
2. **Add the template** image to `public/certificate-templates/` (blank name line).
3. **Add the event** to `eventsConfig.js`:

```js
{
  eventId: "campusverse-newcollege-2027",   // never change once live
  collegeNumber: 11,                        // from step 1
  name: "CampusVerse Workshop — New College",
  date: "2027-01-20",
  dateLabel: "20 January 2027",
  venue: "New College, City, State",
  organizer: "Masterstroke Academy",
  certificateType: "Certificate of Completion",
  status: "active",
  templateImageSrc: "/certificate-templates/newcollege.png",
  // Optional — place name and QR precisely (fractions of the template size):
  templateLayout: {
    nameY: 0.4752,          // baseline of the name (fraction of height)
    nameMaxWidth: 0.54,     // long names shrink to fit (fraction of width)
    nameSize: 0.042,        // starting font size (fraction of width)
    nameColor: "#8a0a1a",
    nameFont: "700 {size}px Georgia, 'Times New Roman', serif",
    qr: { x: 0.0375, y: 0.838, size: 0.065 },  // QR position/size (fractions)
    footerColor: "#ffffff"  // colour of "Scan to verify" + certificate ID under the QR
  },
  theme: MST_THEME
}
```

Without `templateLayout`, the template keeps the original layout (name at 49% height, QR at
bottom-left, compact footer). Without `templateImageSrc`, a generated red/black certificate is used.

4. Deploy, then claim one test certificate and **revoke it** from the admin panel.

---

## 7. Verification

QR codes on new certificates open `https://mstblockchain.com/nft-minting/verify/<Certificate ID>`.
The page reads everything live from the chain — there is nothing in the link to tamper with.

`Verify.js` looks the ID up on all three contracts:

| Contract | What is shown |
|---|---|
| **v4** (current) | ✔ Authentic or ✕ Revoked (with reason), name, Student / College IDs, college, date, wallet |
| **Original** `0x870B…` | ✔ Authentic (legacy), event, venue, date, wallet. The student name comes from the old `?d=` link data and is shown only if it matches the on-chain hash; otherwise a notice says the on-chain details are authoritative |
| **v2** `0xfd18…` | ✔ Authentic (legacy), full record |

The same Certificate ID can exist on more than one contract (v4 numbering restarted at 1). The page
then shows every match, flags them as **different certificates** when the names differ, and tells the
verifier to match the student name printed on the certificate.

Old certificates keep working: original-contract links (`…/verify/<id>?d=…`) still verify, and v2
QR codes point straight to MSTScan.

---

## 8. Operations

**Admin panel** — https://mst-nft-minting.vercel.app with wallet `0xd39E…81c5` connected:
relayer health (balance, issued today / cap, paused), register college, set daily cap, revoke a
certificate (by Certificate ID or token number, with a reason), pause / resume issuing.

**Relayer health** — `GET https://mst-nft-minting.vercel.app/api/health` returns `200` with
`"ok": true` when healthy, and `503` when the balance is low, issuing is paused, the relayer lacks the
issuer role, or today's cap is reached. Point an uptime monitor at it.

**Gas** — each certificate costs ~**0.00027 MSTC** (first of the day ~0.00032), paid by
`0xd39E…81c5`. The relayer refuses to mint below 0.05 MSTC. Top-up guide:

| Top-up | Certificates (approx.) |
|---|---|
| 0.1 MSTC | ~180 |
| 0.5 MSTC | ~1,800 |
| 1 MSTC | ~3,500 |

**Before each event:** top up the relayer, check `/api/health`, confirm the event and template are
live, and lower the daily cap in the admin panel if you expect few claims.

**Wrong name on a certificate:** revoke it in the admin panel with a reason. The student can then
claim again (same USN and wallet) with the correct name. The revoked certificate stays on-chain and
shows as **Revoked** on the verify page and in its NFT metadata.

**Security:** `0xd39E…81c5` is the only admin and its key is stored on Vercel. If it is ever exposed,
the contract cannot be recovered — keep an offline backup of the key and limit access to the Vercel
project.

---

## 9. Testing checklist

Run on staging before going live (use a test name like "Staging Test", then revoke):

- [ ] `/nft-minting` loads; event dropdown lists Dayananda Sagar first
- [ ] Connect Wallet works with **BridgeKey** (in-app browser and extension) and MetaMask
- [ ] Claim with name + USN → progress steps → certificate image with the name on the line, QR and
      Certificate ID bottom-left
- [ ] PNG and PDF downloads work
- [ ] Press Mint again after a failure → no duplicate (same certificate returned)
- [ ] Same USN again → "already issued for this USN" + View/download
- [ ] Same wallet, different USN, same event → "wallet already has a certificate for this event"
- [ ] Same wallet, **different** event → allowed
- [ ] Scan the QR with a phone → verify page shows ✔ Authentic with the right name
- [ ] Verify an old certificate: an original-contract link (`?d=`) and a v2 ID (e.g. `CERT-COL0001-000037`)
- [ ] Revoke the test certificate in the admin panel → verify page shows ✕ Revoked

---

## 10. Troubleshooting

| Message / symptom | Cause | Fix |
|---|---|---|
| "Relayer is low on gas — please contact the organiser." | Relayer below 0.05 MSTC | Send MSTC to `0xd39E…81c5` |
| "Today's certificate limit has been reached." | Daily cap hit | Raise the cap in the admin panel |
| "Issuing is paused by the organiser." | Contract paused | Resume in the admin panel |
| "Certificates for this event are not enabled yet." | Event has no `collegeNumber` | Register the college and add `collegeNumber` |
| "A certificate has already been issued for this USN." | USN already claimed for this event | Expected. If the name is wrong, revoke and re-claim |
| "This wallet already has a certificate for this event." | Wallet already claimed this event | Expected. Use the existing certificate |
| "Too many requests — wait a minute" | Per-IP limit (10/min) — common on shared campus Wi-Fi | Wait a minute, or raise the limit in the relayer |
| "Name cannot contain \" or \\ characters." | Name has a double quote or backslash | Remove the character |
| "Still processing after 3 minutes" | Network congestion | Press Mint again — it returns the same certificate, never a second one |
| Name or QR in the wrong place on a template | `templateLayout` values | Adjust the fractions in `eventsConfig.js` |
| Browser console: CORS error on `/api/mint` | Site served from an origin not on the relayer's allowlist | Add the origin to `ALLOWED_ORIGINS` in the relayer (`local-dapp/web/api/_lib.js`) and redeploy it |

---

## 11. What changed from the old page

| Before (original contract `0x870B…1e5f`) | Now (v4 + gasless relayer) |
|---|---|
| One certificate per wallet per event; shared wallets failed on-chain (~71 failed transactions) | One per USN **and** one per wallet per event, with a clear message — no failed transactions |
| Certificate ID predicted in the browser; simultaneous mints collided (10 failed transactions) | IDs generated on-chain — no collisions |
| Student signed and paid gas; faucet only funded wallets with exactly 0 balance | Relayer pays gas; the student only connects a wallet |
| Image + metadata pinned to Pinata (500-pin free-plan cap) | Metadata built on-chain; image drawn in the browser — no Pinata |
| QR carried the whole certificate payload (dense, failed scans; "data mismatch" on edited links) | Short QR link; the verify page reads the chain |
| Contract owner was the faucet hot wallet | Separate admin/relayer wallet with on-chain roles |

Related code (in the same repository): the v4 contract `local-dapp/contracts/WorkshopCertificateNFTV4.sol`,
the relayer `local-dapp/web/api/`, and the project README at the repository root.
