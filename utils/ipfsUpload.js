// Uploads certificate images/metadata to IPFS via Pinata's REST API so each
// minted token can have its own tokenURI (image + attributes) instead of the
// single fixed URL every token used to share.
//
// Each Pinata account is capped at 500 pins on the free tier, which isn't enough
// for a large batch of mints on its own. REACT_APP_PINATA_JWT / _2 / _3 (all
// Pinata API JWTs, generated from the Pinata dashboard's API Keys page) let
// uploads be split across multiple accounts: each upload starts at a random
// key so usage spreads evenly across users' browsers (see note below), and a
// key that fails (e.g. quota exceeded) is retried on the next key before the
// upload is considered failed.
const PINATA_UPLOAD_URL = "https://api.pinata.cloud/pinning/pinFileToIPFS";
const PINATA_GATEWAY = "https://gateway.pinata.cloud/ipfs";

const pinataJwts = [
  process.env.REACT_APP_PINATA_JWT,
].filter(Boolean);

export const ipfsUploadConfigured = pinataJwts.length > 0;

const toIpfsUri = (cid) => `ipfs://${cid}`;
export const toIpfsGatewayUrl = (ipfsUri) =>
  ipfsUri?.startsWith("ipfs://") ? `${PINATA_GATEWAY}/${ipfsUri.slice("ipfs://".length)}` : ipfsUri;

const dataUrlToBlob = async (dataUrl) => (await fetch(dataUrl)).blob();

// Picks a random starting key on every call so uploads spread evenly across
// accounts; on failure the remaining keys are tried in turn before giving up.
// This is a browser app with no shared backend, so every user's tab runs its
// own copy of this module — a simple incrementing counter (whether in-memory
// or in localStorage) only rotates within one browser and restarts at key 1
// for every other user/device. Randomizing the start index avoids that: with
// many users each picking independently, usage still averages out evenly
// across all configured keys.
const randomJwtStartIndex = () => Math.floor(Math.random() * pinataJwts.length);

const uploadWithJwt = async (jwt, blob, fileName) => {
  const form = new FormData();
  form.append("file", blob, fileName);

  const res = await fetch(PINATA_UPLOAD_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${jwt}` },
    body: form
  });
  if (!res.ok) {
    throw new Error(`Pinata upload failed: ${res.status} ${await res.text()}`);
  }
  const { IpfsHash } = await res.json();
  return toIpfsUri(IpfsHash);
};

const uploadToPinata = async (blob, fileName) => {
  if (pinataJwts.length === 0) {
    throw new Error("IPFS upload is not configured (missing REACT_APP_PINATA_JWT).");
  }

  const startIndex = randomJwtStartIndex();

  let lastError;
  for (let attempt = 0; attempt < pinataJwts.length; attempt += 1) {
    const jwt = pinataJwts[(startIndex + attempt) % pinataJwts.length];
    try {
      const uri = await uploadWithJwt(jwt, blob, fileName);
      return { uri, jwt };
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError;
};

// Removes a pin created earlier in a mint attempt that ultimately didn't finish
// (e.g. the on-chain tx was rejected or reverted after the artwork/metadata had
// already been uploaded). Best-effort: failures are swallowed since there's
// nothing more we can do here besides leak the pin, and we don't want an unpin
// failure to mask the original mint error shown to the user.
const unpinFromPinata = async ({ uri, jwt }) => {
  if (!uri || !jwt) return;
  const cid = uri.startsWith("ipfs://") ? uri.slice("ipfs://".length) : uri;
  try {
    await fetch(`https://api.pinata.cloud/pinning/unpin/${cid}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${jwt}` }
    });
  } catch {
    // best-effort cleanup only
  }
};

// Unpins any successful uploads from a mint attempt that ultimately failed
// after the artwork/metadata had already been pinned (e.g. tx rejected or
// reverted), so a single failed attempt doesn't permanently consume 1-2 pins
// out of the connected Pinata accounts' 500-pin free-tier caps.
export const unpinCertificateUploads = async (...records) => {
  await Promise.all(records.filter(Boolean).map(unpinFromPinata));
};

/// Uploads the certificate PNG (as a data URL) to IPFS. Returns { uri, jwt } —
/// uri is the ipfs:// URI for use in metadata/tokenURI, jwt identifies which
/// Pinata account holds the pin so it can be unpinned via unpinCertificateUploads
/// if the mint doesn't end up completing.
export const uploadCertificateImage = async (canvasDataUrl, fileName) => {
  const blob = await dataUrlToBlob(canvasDataUrl);
  return uploadToPinata(blob, fileName);
};

/// Uploads the ERC-721 metadata JSON (pointing at the image above) to IPFS.
/// Returns { uri, jwt } — see uploadCertificateImage above.
export const uploadCertificateMetadata = async ({
  imageIpfsUri,
  eventName,
  certificateId,
  eventId,
  issueDateIso,
  organizer
}) => {
  const metadata = {
    name: `${eventName} — Certificate of Participation`,
    description: `Certificate of participation issued by ${organizer} for ${eventName}. Verify authenticity via MST Blockchain.`,
    image: imageIpfsUri,
    attributes: [
      { trait_type: "Event", value: eventName },
      { trait_type: "Event ID", value: eventId },
      { trait_type: "Certificate ID", value: certificateId },
      { trait_type: "Issued On", value: issueDateIso },
      { trait_type: "Organizer", value: organizer }
    ]
  };

  const blob = new Blob([JSON.stringify(metadata)], { type: "application/json" });
  return uploadToPinata(blob, `${certificateId}.json`);
};
