import React, { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "react-hot-toast";
import { useAccount, useDisconnect, usePublicClient } from "wagmi";
import { useAppKit } from "@reown/appkit/react";
import { reactIcons } from "../../utils/icons";
import certificateAbi from "./abi/WorkshopCertificateNFTV4.json";
import { CERT_CONTRACT } from "./config";

import { getActiveEvents, getEventById } from "./eventsConfig";
import { buildVerificationUrl } from "./utils/certificateUtils";
import { drawCertificate, downloadCanvasAsPdf, downloadCanvasAsPng } from "./utils/renderCertificate";
import { claimCertificate, waitForClaim } from "./utils/relayer";
import CertificatePreviewCard from "./child/CertificatePreviewCard";

// Certificates are issued on the v4 contract by a gasless relayer:
//  - the student connects a wallet (the NFT is sent there) and enters name + USN
//  - the relayer pays gas and mints; no faucet, no IPFS uploads, no wallet signature
//  - one certificate per USN per college (on-chain) and one per wallet per event (relayer)
//  - retries are safe: the same request ID never mints twice

const STEP = {
  CONNECT: "connect",
  FORM: "form",
  MINTING: "minting",
  DONE: "done"
};

const PHASES = [
  { key: "submitting", label: "Submitting request" },
  { key: "processing", label: "Processing on MST Blockchain" },
  { key: "confirmed", label: "Confirmed on-chain" },
  { key: "ready", label: "Certificate ready" }
];

const normalizeUsn = (s) => String(s || "").toUpperCase().replace(/[\s\-_/.]/g, "");
const cleanName = (s) => String(s || "").replace(/\s+/g, " ").trim();
const formatDate = (secs) =>
  new Date(Number(secs) * 1000).toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" });

const CertificateMinting = () => {
  const { address, isConnected } = useAccount();
  const { disconnect } = useDisconnect();
  const { open } = useAppKit();
  const publicClient = usePublicClient();

  const events = useMemo(() => getActiveEvents(), []);
  const [selectedEventId, setSelectedEventId] = useState(events[0]?.eventId || "");
  const [participantName, setParticipantName] = useState("");
  const [usn, setUsn] = useState("");
  const [formError, setFormError] = useState("");
  const [phase, setPhase] = useState("");
  const [txHash, setTxHash] = useState("");
  const [alreadyClaimed, setAlreadyClaimed] = useState(null);
  const [mintResult, setMintResult] = useState(null);
  const canvasRef = useRef(null);
  // Kept across retries so a retry is idempotent; reset when the inputs change.
  const requestIdRef = useRef(null);

  const selectedEvent = getEventById(selectedEventId);
  const eventEnabled = Boolean(selectedEvent?.collegeNumber);
  const isMinting = phase === "submitting" || phase === "processing" || phase === "confirmed";

  const step = !isConnected ? STEP.CONNECT : mintResult ? STEP.DONE : isMinting ? STEP.MINTING : STEP.FORM;

  useEffect(() => {
    if (isConnected) localStorage.setItem("certificateWalletAddress", address);
    else localStorage.removeItem("certificateWalletAddress");
  }, [isConnected, address]);

  useEffect(() => {
    setMintResult(null);
    setAlreadyClaimed(null);
    setFormError("");
  }, [selectedEventId, address]);

  useEffect(() => {
    requestIdRef.current = null;
  }, [participantName, usn, selectedEventId, address]);

  // Reads the certificate back from the chain and renders the artwork.
  const showCertificate = async (tokenId, hash) => {
    const cert = await publicClient.readContract({
      address: CERT_CONTRACT,
      abi: certificateAbi,
      functionName: "getCertificate",
      args: [BigInt(tokenId)]
    });
    const verificationUrl = buildVerificationUrl(cert.certificateId);
    const issueDateLabel = formatDate(cert.issueDate);
    const canvas = await drawCertificate({
      participantName: cert.studentName,
      event: selectedEvent,
      certificateId: cert.certificateId,
      tokenId: Number(tokenId),
      issueDate: issueDateLabel,
      verificationUrl,
      templateImageSrc: selectedEvent.templateImageSrc
    });
    canvasRef.current = canvas;
    setMintResult({
      tokenId: Number(tokenId),
      certificateId: cert.certificateId,
      studentId: cert.studentId,
      collegeId: cert.collegeId,
      txHash: hash || "",
      verificationUrl,
      issueDateLabel,
      revoked: cert.revoked,
      canvasDataUrl: canvas.toDataURL("image/png")
    });
  };

  const handleMint = async () => {
    setFormError("");
    setAlreadyClaimed(null);
    const name = cleanName(participantName);
    const usnNorm = normalizeUsn(usn);

    if (!selectedEvent) return setFormError("Please select an event.");
    if (!eventEnabled) return setFormError("Certificates for this event are not enabled yet.");
    if (!name) return setFormError("Please enter your full name.");
    if (name.length > 100) return setFormError("Name is too long (max 100 characters).");
    if (/["\\]/.test(name)) return setFormError('Name cannot contain " or \\ characters.');
    if (!/^[A-Z0-9]{5,20}$/.test(usnNorm)) return setFormError("Please enter a valid USN / Roll No. (5–20 letters and digits).");
    if (!address) return setFormError("Please connect your wallet.");

    if (!requestIdRef.current) requestIdRef.current = crypto.randomUUID();
    const requestId = requestIdRef.current;

    try {
      setPhase("submitting");
      toast.loading("Submitting your certificate request...", { id: "mint" });
      let result = await claimCertificate({
        studentName: name,
        usn: usnNorm,
        collegeNumber: selectedEvent.collegeNumber,
        recipient: address,
        requestId
      });

      if (result.status === "already_claimed" || result.status === "wallet_claimed") {
        toast.dismiss("mint");
        setPhase("");
        setAlreadyClaimed(result.certificate ? { ...result.certificate, reason: result.status } : null);
        return;
      }

      setTxHash(result.txHash || "");
      setPhase("processing");
      toast.loading("Minting your certificate NFT on MST Blockchain...", { id: "mint" });
      if (result.status === "pending") {
        result = await waitForClaim(requestId, result.txHash);
      }

      setPhase("confirmed");
      await showCertificate(result.tokenId, result.txHash || txHash);
      setPhase("ready");
      requestIdRef.current = null;
      toast.dismiss("mint");
      toast.success("Certificate minted successfully!");
    } catch (err) {
      toast.dismiss("mint");
      setPhase("");
      setFormError(err?.message || "Minting failed. Please try again — retrying will not issue twice.");
    }
  };

  const viewExisting = async () => {
    if (!alreadyClaimed) return;
    try {
      await showCertificate(alreadyClaimed.tokenId, "");
      setAlreadyClaimed(null);
    } catch (err) {
      setFormError(err?.message || "Could not load the certificate.");
    }
  };

  const handleDownload = async (format) => {
    if (!canvasRef.current) return;
    const fileBase = `${mintResult?.certificateId || "certificate"}`;
    if (format === "pdf") await downloadCanvasAsPdf(canvasRef.current, `${fileBase}.pdf`);
    else await downloadCanvasAsPng(canvasRef.current, `${fileBase}.png`);
  };

  const phaseIndex = PHASES.findIndex((p) => p.key === phase);

  return (
    <div className="relative text-white px-4 pt-32 pb-10 md:pt-40 md:pb-16 max-w-5xl mx-auto overflow-hidden">
      <div className="pointer-events-none absolute -top-20 left-1/2 -translate-x-1/2 w-[36rem] h-[36rem] rounded-full bg-red-700/20 blur-[120px]" />

      <div className="relative text-center mb-10">
        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full border border-red-600/40 bg-red-600/10 text-red-300 text-xs md:text-sm font-semibold tracking-wide uppercase mb-5">
          {reactIcons.trophy} On-Chain Certificates
        </div>
        <h1 className="text-3xl md:text-5xl font-bold mb-4 bg-gradient-to-b from-white to-white/70 bg-clip-text text-transparent">
          Certificate Minting
        </h1>
        <p className="text-white/70 max-w-2xl mx-auto text-sm md:text-lg">
          Connect your wallet, select your event, and mint your blockchain-backed
          participation certificate on MST Blockchain — no gas fees, no manual steps.
        </p>
      </div>

      <div className="relative rounded-2xl border border-white/10 bg-[#141416]/90 backdrop-blur p-6 md:p-10 shadow-2xl shadow-black/40">
        <div className="pointer-events-none absolute inset-x-0 -top-px h-px bg-gradient-to-r from-transparent via-red-600/70 to-transparent" />

        {step === STEP.CONNECT && (
          <div className="flex flex-col items-center gap-6 py-14">
            <div className="relative flex items-center justify-center h-24 w-24 rounded-full border border-red-600/40 bg-red-600/10">
              <div className="absolute inset-0 rounded-full bg-red-600/20 blur-xl" />
              <div className="relative text-4xl text-red-400">{reactIcons.wallet}</div>
            </div>
            <div className="text-center max-w-md">
              <h3 className="text-lg font-semibold mb-2">Connect your wallet to begin</h3>
              <p className="text-white/60 text-sm">
                Your certificate NFT is sent to this wallet. You never pay gas fees — minting is free.
                BridgeKey and other MST-compatible wallets are supported.
              </p>
            </div>
            <button
              onClick={() => open()}
              className="flex items-center gap-2 px-6 py-3 rounded-full border border-red-600 button-gradient-bg text-white font-semibold shadow-md shadow-red-900/40 hover:shadow-lg hover:shadow-red-900/50 hover:-translate-y-0.5 transition-all"
            >
              Connect Wallet {reactIcons.walletArrow}
            </button>
          </div>
        )}

        {step !== STEP.CONNECT && (
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-8 pb-6 border-b border-white/10">
            <div className="flex items-center gap-2 text-sm text-white/70 bg-white/5 border border-white/10 rounded-full px-3 py-1.5 w-fit">
              <span className="text-green-400">{reactIcons.dot}</span>
              {reactIcons.wallet}
              <span className="font-mono">
                {address?.slice(0, 6)}...{address?.slice(-4)}
              </span>
            </div>
            <button
              onClick={() => disconnect()}
              disabled={isMinting}
              className="flex items-center gap-2 text-sm text-white/60 hover:text-white transition disabled:opacity-40"
            >
              {reactIcons.disconnect} Disconnect
            </button>
          </div>
        )}

        {step === STEP.FORM && (
          <div className="flex flex-col gap-6">
            <div className="flex items-center gap-3 text-white/40 text-xs font-semibold uppercase tracking-wider">
              <span className="flex items-center justify-center h-6 w-6 rounded-full bg-red-600/20 text-red-400 text-[11px]">1</span>
              Certificate Details
            </div>

            <div>
              <label className="block mb-2 text-sm font-semibold text-white/80">Select Event</label>
              <select
                value={selectedEventId}
                onChange={(e) => setSelectedEventId(e.target.value)}
                className="w-full bg-[#0c0c0c] border border-white/20 rounded-lg px-4 py-3 text-white outline-none focus:border-red-600 transition-colors"
              >
                {events.map((ev) => (
                  <option key={ev.eventId} value={ev.eventId}>
                    {ev.name} — {ev.dateLabel}
                  </option>
                ))}
                {events.length === 0 && <option value="">No active events</option>}
              </select>
              {selectedEvent && (
                <div className="mt-3 flex flex-wrap gap-2 text-xs text-white/60">
                  <span className="flex items-center gap-1.5 rounded-full bg-white/5 border border-white/10 px-3 py-1">
                    {reactIcons.location} {selectedEvent.venue}
                  </span>
                  <span className="flex items-center gap-1.5 rounded-full bg-white/5 border border-white/10 px-3 py-1">
                    {reactIcons.user} {selectedEvent.organizer}
                  </span>
                </div>
              )}
            </div>

            <div>
              <label className="block mb-2 text-sm font-semibold text-white/80">Full Name</label>
              <input
                type="text"
                value={participantName}
                maxLength={100}
                onChange={(e) => setParticipantName(e.target.value)}
                placeholder="Enter your full name as it should appear on the certificate"
                className="w-full bg-[#0c0c0c] border border-white/20 rounded-lg px-4 py-3 text-white outline-none focus:border-red-600 transition-colors"
              />
            </div>

            <div>
              <label className="block mb-2 text-sm font-semibold text-white/80">USN / Roll No.</label>
              <input
                type="text"
                value={usn}
                maxLength={24}
                onChange={(e) => setUsn(e.target.value)}
                placeholder="e.g. 1DS21CS001"
                className="w-full bg-[#0c0c0c] border border-white/20 rounded-lg px-4 py-3 text-white uppercase outline-none focus:border-red-600 transition-colors"
              />
              <p className="mt-2 text-xs text-white/50">
                One certificate per USN. Your USN is never stored on the blockchain — only a secure fingerprint.
              </p>
            </div>

            {formError && (
              <div className="flex items-center gap-2 text-red-400 text-sm">
                {reactIcons.exclamation} {formError}
              </div>
            )}

            {alreadyClaimed && (
              <div className="rounded-lg border border-yellow-600/50 bg-yellow-600/10 text-yellow-200 text-sm px-4 py-3 flex flex-col gap-2">
                <span className="flex items-center gap-2 font-semibold">
                  {reactIcons.badgeCheck}{" "}
                  {alreadyClaimed.reason === "wallet_claimed"
                    ? "This wallet already has a certificate for this event (one per wallet per event)."
                    : "A certificate has already been issued for this USN."}
                </span>
                <span className="text-white/70">
                  {alreadyClaimed.studentName} · <span className="font-mono">{alreadyClaimed.certificateId}</span>
                </span>
                <button onClick={viewExisting} className="self-start text-xs border border-yellow-500/50 rounded-full px-3 py-1.5 hover:bg-yellow-500/10 transition">
                  View / download it
                </button>
                <span className="text-xs text-white/50">If the name is wrong, ask the organiser to revoke it so a corrected one can be issued.</span>
              </div>
            )}

            <button
              onClick={handleMint}
              disabled={!selectedEvent || !eventEnabled}
              className="flex items-center justify-center gap-2 px-6 py-3 rounded-full border border-red-600 button-gradient-bg text-white font-semibold shadow-md shadow-red-900/40 hover:shadow-lg hover:shadow-red-900/50 hover:-translate-y-0.5 transition-all disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:translate-y-0 disabled:hover:shadow-md"
            >
              {reactIcons.magic} {formError ? "Retry Mint (safe — no duplicates)" : "Mint Certificate"} {reactIcons.walletArrow}
            </button>
          </div>
        )}

        {step === STEP.MINTING && (
          <div className="flex flex-col items-center gap-6 py-14">
            <div className="relative h-16 w-16">
              <div className="absolute inset-0 rounded-full border-4 border-white/10" />
              <div className="absolute inset-0 rounded-full border-4 border-transparent border-t-red-600 animate-spin" />
              <div className="absolute inset-0 flex items-center justify-center text-red-400 text-lg">{reactIcons.reward}</div>
            </div>
            <div className="w-full max-w-md flex flex-col gap-2">
              {PHASES.map((p, i) => {
                const done = i < phaseIndex;
                const active = i === phaseIndex;
                return (
                  <div key={p.key} className={`flex items-center gap-3 text-sm ${done ? "text-green-400" : active ? "text-white font-semibold" : "text-white/30"}`}>
                    <span className="w-5 text-center">{done ? "✔" : active ? "◌" : "○"}</span>
                    <span>{p.label}{active ? "…" : ""}</span>
                    {p.key === "processing" && txHash && (
                      <a
                        href={`https://mstscan.com/tx/${txHash}`}
                        target="_blank"
                        rel="noreferrer"
                        className="ml-auto font-mono text-xs text-red-400 hover:text-red-300"
                      >
                        {txHash.slice(0, 10)}…{txHash.slice(-6)}
                      </a>
                    )}
                  </div>
                );
              })}
            </div>
            <p className="text-white/50 text-sm text-center">
              This may take a few moments — please don't close this tab. You won't be charged or issued twice.
            </p>
          </div>
        )}

        {step === STEP.DONE && mintResult && (
          <CertificatePreviewCard
            mintResult={mintResult}
            event={selectedEvent}
            onDownloadPng={() => handleDownload("png")}
            onDownloadPdf={() => handleDownload("pdf")}
          />
        )}
      </div>
    </div>
  );
};

export default CertificateMinting;
