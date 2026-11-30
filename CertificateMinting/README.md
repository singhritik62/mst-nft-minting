# CertificateMinting — mstblockchain.com/nft-minting

Source for the certificate minting page and verification page on **mstblockchain.com**.
Copy `CertificateMinting/` over the page's folder in the main site repo, and copy
`public/certificate-templates/dsce.png` into the site's `public/certificate-templates/`.

## What changed (v4 upgrade)

| Before (original contract `0x870B…1e5f`) | Now (v4 `0xc7978f70…7Ea5` + gasless relayer) |
|---|---|
| One certificate **per wallet per event** only, and failures were opaque (~71 failed tx) | One per **USN** per event (on-chain) **and** one per **wallet** per event (relayer) — clear message instead of a failed tx |
| Certificate ID predicted in the browser — concurrent mints collided (10 failed tx) | IDs generated **on-chain** (`CERT-COL0001-000001`, `STU-…`, `COL-…`) |
| Student signs + pays gas; faucet drip only for 0-balance wallets | **Relayer pays gas**; student only connects a wallet (NFT goes there) |
| Image + metadata pinned to Pinata (500-pin free cap) | Metadata built **on-chain**; image drawn in the browser — no Pinata |
| QR carried the whole payload (dense, failed scans; "data mismatch" on edited links) | QR = short link `/nft-minting/verify/<certificate ID>`; verify reads the chain |
| Contract owner = faucet hot wallet | Single admin + relayer wallet `0xd39E…81c5` |

New field on the form: **USN / Roll No.** (never stored on-chain — only an HMAC fingerprint).
Retries are safe: the same request never mints twice. If a USN already has a certificate, the
page shows it and offers the download.

## Files

| File | Purpose |
|---|---|
| `config.js` | v4 address, legacy contracts, relayer URL, site URL |
| `eventsConfig.js` | Events. Each needs a `collegeNumber` registered on v4 (see below). DSCE added with its template layout |
| `index.js` | Minting page — wallet connect (wagmi/AppKit), name + USN, relayer claim with progress states |
| `Verify.js` | Verification — checks v4, then the original contract (old `?d=` links still verified) and v2 |
| `utils/relayer.js` | Calls `https://mst-nft-minting.vercel.app/api/mint` and `/api/status` |
| `utils/renderCertificate.js` | Draws the certificate; `templateLayout` places name + QR per template |
| `utils/certificateUtils.js` | Short verify URL; legacy helpers kept for old links |
| `abi/` | `WorkshopCertificateNFTV4.json` (current), `MSTCertificateNFT.json` (original), `WorkshopCertificateNFTV2.json` |
| `utils/faucet.js`, `utils/ipfsUpload.js` | **Removed** — env vars `REACT_APP_FAUCET_API`, `REACT_APP_PINATA_JWT` are no longer used |

## Colleges registered on v4

| collegeNumber | College ID | Event |
|---|---|---|
| 1 | COL-0001 | Dayananda Sagar College of Engineering |
| 2 | COL-0002 | BLOCKTALK Tirupati, Andhra Pradesh |
| 3 | COL-0003 | Jaywant College of Engineering and Polytechnic |
| 4 | COL-0004 | BLOCKTALK Kollam, Kerala |
| 5 | COL-0005 | TKM College of Engineering |
| 6 | COL-0006 | Amal Jyothi College of Engineering |
| 7 | COL-0007 | St Joseph's College Of Engineering |
| 8 | COL-0008 | College of Engineering Karunagappally |
| 9 | COL-0009 | Viswajyothi College of Engineering and Technology |
| 10 | COL-0010 | Rajarambapu Institute of Technology |

**Adding a new event:** register the college in the admin panel at https://mst-nft-minting.vercel.app
(connect `0xd39E…81c5`), then add the event here with the new `collegeNumber` and its template image.

## Requirements in the main site

- Routes: `/nft-minting` → `index.js`, `/nft-minting/verify/:certificateId` → `Verify.js` (unchanged).
- wagmi's public client must be on MST Mainnet (chain 4646) — unchanged from before.
- The relayer allows CORS from `https://mstblockchain.com` and `https://www.mstblockchain.com`.
