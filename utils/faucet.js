// Funds a wallet with a small amount of native gas token via the (temporary,
// unauthenticated) faucet service so first-time participants don't need to
// already hold tMST/MSTC before they can mint. The service itself holds the
// funding wallet's private key server-side — this file only ever talks to it
// over HTTP, never touches a key.
const FAUCET_API = process.env.REACT_APP_FAUCET_API;

export const faucetConfigured = Boolean(FAUCET_API);

// Resolves to the funding tx hash on success, or null if the claim was
// rejected (e.g. already claimed in the last 24h, or the faucet is down) —
// callers should treat null as "couldn't fund, let the mint attempt proceed
// and fail naturally on insufficient gas" rather than as a hard error.
export const claimFaucet = async (wallet) => {
  if (!FAUCET_API || !wallet) return null;
  try {
    const res = await fetch(`${FAUCET_API}/api/faucet/claim`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ wallet })
    });
    if (!res.ok) return null;
    const { txHash } = await res.json();
    return txHash || null;
  } catch {
    return null;
  }
};
