import React, { useEffect, useState } from "react";
import { useParams, useSearchParams, Link } from "react-router-dom";
import { usePublicClient } from "wagmi";
import { reactIcons } from "../../utils/icons";
import v4Abi from "./abi/WorkshopCertificateNFTV4.json";
import originalAbi from "./abi/MSTCertificateNFT.json";
import v2Abi from "./abi/WorkshopCertificateNFTV2.json";
import { CERT_CONTRACT, LEGACY_CONTRACTS, EXPLORER_URL } from "./config";
import { getEventById } from "./eventsConfig";
import { decodeVerificationData, hashCertificatePayload } from "./utils/certificateUtils";

// Verifies a certificate ID against every contract that has issued certificates:
//   1. v4 (current)          — full record on-chain, revocation supported
//   2. original (0x870B…)    — record on-chain; student name lives in the old ?d= link data,
//                              which is checked against the on-chain hash when present
//   3. v2 (0xfd18…)          — full record on-chain
// Everything shown is read live from MST Blockchain.

const ORIGINAL = LEGACY_CONTRACTS.find((c) => c.kind === "original");
const V2 = LEGACY_CONTRACTS.find((c) => c.kind === "v2");

const fmtDate = (secs) =>
  new Date(Number(secs) * 1000).toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" });

async function lookupV4(client, certificateId) {
  const tokenId = await client.readContract({ address: CERT_CONTRACT, abi: v4Abi, functionName: "tokenIdByCertificateId", args: [certificateId] });
  if (!tokenId || Number(tokenId) === 0) return null;
  const [c, owner] = await Promise.all([
    client.readContract({ address: CERT_CONTRACT, abi: v4Abi, functionName: "getCertificate", args: [tokenId] }),
    client.readContract({ address: CERT_CONTRACT, abi: v4Abi, functionName: "ownerOf", args: [tokenId] })
  ]);
  return {
    source: "v4", label: "", address: CERT_CONTRACT, tokenId: Number(tokenId), owner,
    certificateId: c.certificateId, studentName: c.studentName, studentId: c.studentId,
    collegeName: c.collegeName, collegeId: c.collegeId, issueDate: c.issueDate,
    revoked: c.revoked, revokeReason: c.revokeReason
  };
}

async function lookupV2(client, certificateId) {
  const tokenId = await client.readContract({ address: V2.address, abi: v2Abi, functionName: "tokenIdByCertificateId", args: [certificateId] });
  if (!tokenId || Number(tokenId) === 0) return null;
  const [c, owner] = await Promise.all([
    client.readContract({ address: V2.address, abi: v2Abi, functionName: "getCertificate", args: [tokenId] }),
    client.readContract({ address: V2.address, abi: v2Abi, functionName: "ownerOf", args: [tokenId] })
  ]);
  return {
    source: "v2", label: V2.label, address: V2.address, tokenId: Number(tokenId), owner,
    certificateId: c.certificateId, studentName: c.studentName, studentId: c.studentId,
    collegeName: c.collegeName, collegeId: c.collegeId, issueDate: c.issueDate, revoked: false
  };
}

async function lookupOriginal(client, certificateId, payload) {
  const tokenId = await client.readContract({ address: ORIGINAL.address, abi: originalAbi, functionName: "tokenIdByCertificateId", args: [certificateId] });
  if (!tokenId || Number(tokenId) === 0) return null;
  const [dataHash, eventId, certId, issueDate, mintedTo] = await client.readContract({
    address: ORIGINAL.address, abi: originalAbi, functionName: "getCertificate", args: [tokenId]
  });
  const event = getEventById(eventId);
  // The original contract stores only a hash of the certificate data; the name/venue come from the
  // ?d= link data and are shown only if they match that hash exactly.
  let linkData = "absent";
  if (payload) linkData = hashCertificatePayload(payload)?.toLowerCase() === dataHash?.toLowerCase() ? "match" : "mismatch";
  return {
    source: "original", label: ORIGINAL.label, address: ORIGINAL.address, tokenId: Number(tokenId), owner: mintedTo,
    certificateId: certId,
    studentName: linkData === "match" ? payload.n : "",
    eventName: (linkData === "match" && payload.en) || event?.name || eventId,
    venue: (linkData === "match" && payload.v) || event?.venue || "",
    organizer: (linkData === "match" && payload.o) || event?.organizer || "",
    issueDate, revoked: false, linkData
  };
}

const CertificateVerify = () => {
  const { certificateId } = useParams();
  const [searchParams] = useSearchParams();
  const publicClient = usePublicClient();
  const [state, setState] = useState({ status: "loading", results: [] });

  const encodedData = searchParams.get("d");
  const payload = encodedData ? decodeVerificationData(encodedData) : null;

  useEffect(() => {
    if (!publicClient) return;
    (async () => {
      if (!certificateId) return setState({ status: "bad_link", results: [] });
      const id = decodeURIComponent(certificateId);
      const settled = await Promise.allSettled([
        lookupV4(publicClient, id),
        lookupOriginal(publicClient, id, payload),
        lookupV2(publicClient, id)
      ]);
      const results = settled.filter((r) => r.status === "fulfilled" && r.value).map((r) => r.value);
      if (results.length) return setState({ status: "found", results });
      if (settled.every((r) => r.status === "rejected")) return setState({ status: "error", results: [] });
      setState({ status: "not_found", results: [] });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [certificateId, encodedData, publicClient]);

  return (
    <div className="text-white px-4 pt-32 pb-10 md:pt-40 md:pb-16 max-w-3xl mx-auto">
      <div className="text-center mb-10">
        <h1 className="text-3xl md:text-4xl font-bold mb-3">Certificate Verification</h1>
        <p className="text-white/60 text-sm">MST Blockchain Certificate Registry</p>
      </div>

      <div className="rounded-2xl border border-white/10 bg-[#141416] p-6 md:p-10 shadow-xl">
        {state.status === "loading" && (
          <div className="flex flex-col items-center gap-4 py-16">
            <div className="h-10 w-10 border-4 border-white/20 border-t-red-600 rounded-full animate-spin" />
            <p className="text-white/70">Verifying certificate on-chain...</p>
          </div>
        )}

        {state.status === "bad_link" && (
          <Message title="Invalid Verification Link" text="This link is missing the certificate ID." />
        )}

        {state.status === "error" && (
          <Message title="Could Not Verify" text="MST Blockchain could not be reached. Please try again in a moment." />
        )}

        {state.status === "not_found" && (
          <Message
            title="Certificate Not Found"
            text={<>No certificate with ID <span className="font-mono">{certificateId}</span> exists on-chain.</>}
          />
        )}

        {state.status === "found" &&
          state.results.map((rec, i) => (
            <Record key={rec.source} rec={rec} secondary={i > 0} first={state.results[0]} />
          ))}

        <div className="mt-10 pt-6 border-t border-white/10 text-center">
          <Link to="/nft-minting" className="text-white/50 hover:text-white text-sm">
            Mint your own certificate on MST Blockchain →
          </Link>
        </div>
      </div>
    </div>
  );
};

const Message = ({ title, text }) => (
  <div className="text-center py-16">
    <div className="text-5xl mb-4 text-red-500">✕</div>
    <h2 className="text-2xl font-bold mb-2">{title}</h2>
    <p className="text-white/60">{text}</p>
  </div>
);

const Record = ({ rec, secondary, first }) => {
  const differs =
    secondary && first?.studentName && rec.studentName &&
    first.studentName.trim().toLowerCase() !== rec.studentName.trim().toLowerCase();

  return (
    <div className={`flex flex-col gap-6 ${secondary ? "mt-10 pt-8 border-t border-white/10" : ""}`}>
      {secondary && (
        <div className="text-yellow-300 text-sm font-semibold">
          {differs
            ? `This ID also exists on the ${rec.label} as a DIFFERENT certificate — match the student name printed on the certificate.`
            : `Also found on the ${rec.label}:`}
        </div>
      )}

      {rec.revoked ? (
        <div className="flex items-center gap-2 text-red-400 font-semibold">
          <span className="text-2xl">✕</span>
          Certificate Revoked{rec.revokeReason ? ` — ${rec.revokeReason}` : ""}
        </div>
      ) : (
        <div className="flex items-center gap-2 text-green-400 font-semibold">
          <span className="text-2xl">{reactIcons.badgeCheck}</span>
          Certificate Verified — Authentic{rec.label ? ` (${rec.label})` : ""}
        </div>
      )}

      {rec.source === "original" && rec.linkData === "mismatch" && (
        <div className="rounded-lg border border-yellow-600/50 bg-yellow-600/10 text-yellow-300 text-sm px-4 py-3">
          The certificate exists on-chain, but the extra details in this link don't match it (the link may have been
          shortened or edited). The on-chain details below are authoritative.
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
        {rec.studentName && <Field label="Participant Name" value={rec.studentName} />}
        {rec.studentId && <Field label="Student ID" value={rec.studentId} mono />}
        {rec.collegeName && <Field label="College / Venue" value={rec.collegeName} />}
        {rec.collegeId && <Field label="College ID" value={rec.collegeId} mono />}
        {rec.eventName && <Field label="Event Name" value={rec.eventName} />}
        {rec.venue && <Field label="Venue" value={rec.venue} />}
        {rec.organizer && <Field label="Organizer" value={rec.organizer} />}
        <Field label="Certificate ID" value={rec.certificateId} mono />
        <Field label="NFT Token ID" value={rec.tokenId} mono />
        <Field label="Issue Date" value={fmtDate(rec.issueDate)} />
        <Field label="Wallet Address" value={rec.owner} mono full />
        <Field label="Smart Contract Address" value={rec.address} mono full />
      </div>

      <a
        href={`${EXPLORER_URL}/token/${rec.address}/instance/${rec.tokenId}`}
        target="_blank"
        rel="noreferrer"
        className="flex items-center justify-center gap-2 px-6 py-3 rounded-full border border-red-600 button-gradient-bg text-white font-semibold shadow-md transition self-start"
      >
        Verify on MSTScan {reactIcons.walletArrow}
      </a>
    </div>
  );
};

const Field = ({ label, value, mono, full }) => (
  <div className={`rounded-lg bg-[#0c0c0c] border border-white/10 px-4 py-3 ${full ? "md:col-span-2" : ""}`}>
    <div className="text-white/50 mb-1">{label}</div>
    <div className={`break-all ${mono ? "font-mono" : ""}`}>{value ?? "—"}</div>
  </div>
);

export default CertificateVerify;
