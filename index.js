import React, { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "react-hot-toast";
import { useAccount, useConnectorClient, useDisconnect, usePublicClient } from "wagmi";
import { useAppKit } from "@reown/appkit/react";
import { writeContract, waitForTransactionReceipt } from "viem/actions";
import { decodeEventLog } from "viem";
import { reactIcons } from "../../utils/icons";
import { handleBlockChainError } from "../../components/handleBlockChainError";
import certificateAbi from "./abi/MSTCertificateNFT.json";

import { getActiveEvents, getEventById } from "./eventsConfig";
import {
  buildCertificateId,
  buildCertificatePayload,
  buildVerificationUrl,
  hashCertificatePayload
} from "./utils/certificateUtils";
import { drawCertificate, downloadCanvasAsPdf, downloadCanvasAsPng } from "./utils/renderCertificate";
import {
  ipfsUploadConfigured,
  uploadCertificateImage,
  uploadCertificateMetadata,
  unpinCertificateUploads
} from "./utils/ipfsUpload";
import { claimFaucet } from "./utils/faucet";
import CertificatePreviewCard from "./child/CertificatePreviewCard";

const STEP = {
  CONNECT: "connect",
  FORM: "form",
  MINTING: "minting",
  DONE: "done"
};

const certificateNFTAddress = "0x870B140B075d8Cf62529711D91832fdFA2741e5f";

const CertificateMinting = () => {
  const { address, isConnected } = useAccount();
  const { disconnect } = useDisconnect();
  const { open } = useAppKit();
  const publicClient = usePublicClient();
  const { data: walletClient } = useConnectorClient();

  const events = useMemo(() => getActiveEvents(), []);
  const [selectedEventId, setSelectedEventId] = useState(events[0]?.eventId || "");
  const [participantName, setParticipantName] = useState("");
  const [formError, setFormError] = useState("");
  const [isMinting, setIsMinting] = useState(false);
  const [alreadyMinted, setAlreadyMinted] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [mintResult, setMintResult] = useState(null);
  const canvasRef = useRef(null);

  const selectedEvent = getEventById(selectedEventId);
  const contractConfigured =
    certificateNFTAddress && certificateNFTAddress !== "0x0000000000000000000000000000000000000000";

  const step = !isConnected
    ? STEP.CONNECT
    : mintResult
    ? STEP.DONE
    : isMinting
    ? STEP.MINTING
    : STEP.FORM;

  useEffect(() => {
    if (isConnected) {
      localStorage.setItem("certificateWalletAddress", address);
    } else {
      localStorage.removeItem("certificateWalletAddress");
    }
  }, [isConnected, address]);

  // Reset the form's mint result whenever the participant switches events or wallet.
  useEffect(() => {
    setMintResult(null);
  }, [selectedEventId, address]);

  useEffect(() => {
    const checkDuplicate = async () => {
      if (!isConnected || !address || !selectedEventId || !contractConfigured || !publicClient) {
        setAlreadyMinted(false);
        return;
      }
      try {
        setCheckingStatus(true);
        const minted = await publicClient.readContract({
          address: certificateNFTAddress,
          abi: certificateAbi,
          functionName: "hasMinted",
          args: [selectedEventId, address]
        });
        setAlreadyMinted(Boolean(minted));
      } catch (err) {
        setAlreadyMinted(false);
      } finally {
        setCheckingStatus(false);
      }
    };
    checkDuplicate();
  }, [isConnected, address, selectedEventId, publicClient, contractConfigured]);

  const handleMint = async () => {
    setFormError("");
    if (!selectedEvent) {
      setFormError("Please select an event.");
      return;
    }
    if (!participantName.trim()) {
      setFormError("Please enter your full name.");
      return;
    }
    if (!contractConfigured) {
      toast.error("Certificate contract is not configured yet. Please try again later.");
      return;
    }
    if (!ipfsUploadConfigured) {
      toast.error("Certificate artwork storage is not configured yet. Please try again later.");
      return;
    }
    if (alreadyMinted) {
      toast.error("This wallet has already minted a certificate for this event.");
      return;
    }

    // Tracks any files pinned to IPFS during this attempt so they can be
    // unpinned if the mint doesn't end up completing (rejected signature,
    // reverted tx, thrown error, etc.) — otherwise every abandoned attempt
    // permanently consumes pins from the connected Pinata accounts' 500-pin
    // free-tier caps with no corresponding minted NFT.
    const uploadedRecords = [];
    let minted = false;

    try {
      setIsMinting(true);

      // Fund first-time wallets with a small gas drip before asking them to
      // sign anything, so they never need to already hold tMST to mint. Only
      // wallets with zero balance are eligible (the faucet also enforces a
      // 24h per-wallet cooldown server-side) — skip the round trip otherwise.
      const balance = await publicClient.getBalance({ address });
      if (balance === 0n) {
        toast.loading("Funding your wallet with gas...", { id: "mint" });
        const faucetTxHash = await claimFaucet(address);
        if (faucetTxHash) {
          await waitForTransactionReceipt(walletClient, { hash: faucetTxHash });
        }
      }

      const issueDateIso = new Date().toISOString();
      // certificateId is finalized once we know the tokenId (see below);
      // the hash bound on-chain uses that same final id.
      const provisionalPayload = buildCertificatePayload({
        participantName: participantName.trim(),
        eventId: selectedEvent.eventId,
        eventName: selectedEvent.name,
        venue: selectedEvent.venue,
        organizer: selectedEvent.organizer,
        certificateId: "",
        issueDate: issueDateIso,
        wallet: address
      });

      // certificateId is derived only from (eventId, wallet) — the same pair hasMinted()
      // enforces on-chain — never from a predicted tokenId. Two concurrent mints from
      // different wallets can no longer collide on certificateId just because they both
      // read the same totalMinted() value. predictedTokenId below is display-only (it's
      // baked into the artwork as a label) and reconciled with the real tokenId after mint.
      const certificateId = buildCertificateId(selectedEvent.eventId, address);
      const totalMinted = await publicClient.readContract({
        address: certificateNFTAddress,
        abi: certificateAbi,
        functionName: "totalMinted"
      });
      const predictedTokenId = Number(totalMinted) + 1;
      const finalPayload = { ...provisionalPayload, c: certificateId };
      const dataHash = hashCertificatePayload(finalPayload);
      const verificationUrl = buildVerificationUrl(certificateId, finalPayload);
      const issueDateLabel = new Date(issueDateIso).toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "long",
        year: "numeric"
      });

      // The image/metadata must exist on IPFS before we mint, since tokenURI is
      // set once inside mintCertificate() and never updated afterwards. tokenId
      // is only a prediction here, but that's fine — it's just embedded as a
      // display label on the certificate image, not used for on-chain identity.
      toast.loading("Preparing certificate artwork...", { id: "mint" });
      const canvas = await drawCertificate({
        participantName: participantName.trim(),
        event: selectedEvent,
        certificateId,
        tokenId: predictedTokenId,
        issueDate: issueDateLabel,
        verificationUrl,
        templateImageSrc: selectedEvent.templateImageSrc
      });
      canvasRef.current = canvas;

      toast.loading("Uploading certificate to IPFS...", { id: "mint" });
      const imageUpload = await uploadCertificateImage(
        canvas.toDataURL("image/png"),
        `${certificateId}.png`
      );
      uploadedRecords.push(imageUpload);
      const metadataUpload = await uploadCertificateMetadata({
        imageIpfsUri: imageUpload.uri,
        eventName: selectedEvent.name,
        certificateId,
        eventId: selectedEvent.eventId,
        issueDateIso,
        organizer: selectedEvent.organizer
      });
      uploadedRecords.push(metadataUpload);
      const metadataURI = metadataUpload.uri;

      const { request } = await publicClient.simulateContract({
        account: address,
        address: certificateNFTAddress,
        abi: certificateAbi,
        functionName: "mintCertificate",
        args: [selectedEvent.eventId, certificateId, dataHash, metadataURI]
      });

      const txHash = await writeContract(walletClient, request);
      toast.loading("Minting your certificate NFT...", { id: "mint" });
      const receipt = await waitForTransactionReceipt(walletClient, { hash: txHash });

      if (receipt.status !== "success") {
        toast.dismiss("mint");
        toast.error("Mint transaction failed.");
        return;
      }

      minted = true;

      // predictedTokenId is only a best-effort label baked into the artwork before
      // minting — it can be stale if another mint landed first. The event log is the
      // on-chain source of truth for which tokenId this mint actually got.
      let tokenId = predictedTokenId;
      for (const log of receipt.logs) {
        try {
          const decoded = decodeEventLog({
            abi: certificateAbi,
            eventName: "CertificateMinted",
            data: log.data,
            topics: log.topics
          });
          if (decoded.args.certificateId === certificateId) {
            tokenId = Number(decoded.args.tokenId);
            break;
          }
        } catch {
          // not the event we're looking for, skip
        }
      }

      toast.dismiss("mint");
      toast.success("Certificate minted successfully!");

      setMintResult({
        tokenId,
        certificateId,
        txHash,
        verificationUrl,
        issueDateLabel,
        canvasDataUrl: canvas.toDataURL("image/png")
      });
      setAlreadyMinted(true);
    } catch (err) {
      toast.dismiss("mint");
      handleBlockChainError(err, "Minting failed. Please try again.");
    } finally {
      if (!minted && uploadedRecords.length > 0) {
        unpinCertificateUploads(...uploadedRecords);
      }
      setIsMinting(false);
    }
  };

  const handleDownload = async (format) => {
    if (!canvasRef.current) return;
    const fileBase = `${mintResult?.certificateId || "certificate"}`;
    if (format === "pdf") {
      await downloadCanvasAsPdf(canvasRef.current, `${fileBase}.pdf`);
    } else {
      await downloadCanvasAsPng(canvasRef.current, `${fileBase}.png`);
    }
  };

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

      {!contractConfigured && (
        <div className="relative mb-8 rounded-xl border border-yellow-600/50 bg-yellow-600/10 text-yellow-300 text-sm px-4 py-3 text-center flex items-center justify-center gap-2">
          {reactIcons.exclamation}
          The certificate NFT contract address hasn't been configured yet
          (see <code>src/utils/env.js</code>). Minting is disabled until it is deployed and set.
        </div>
      )}

      {contractConfigured && !ipfsUploadConfigured && (
        <div className="relative mb-8 rounded-xl border border-yellow-600/50 bg-yellow-600/10 text-yellow-300 text-sm px-4 py-3 text-center flex items-center justify-center gap-2">
          {reactIcons.exclamation}
          Certificate artwork storage hasn't been configured yet
          (set <code>REACT_APP_PINATA_JWT</code>). Minting is disabled until it is set.
        </div>
      )}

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
                You will never be asked to pay gas fees — first-time wallets are topped up automatically.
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
              className="flex items-center gap-2 text-sm text-white/60 hover:text-white transition"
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
              <label className="block mb-2 text-sm font-semibold text-white/80">
                Select Event
              </label>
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
              <label className="block mb-2 text-sm font-semibold text-white/80">
                Full Name
              </label>
              <input
                type="text"
                value={participantName}
                onChange={(e) => setParticipantName(e.target.value)}
                placeholder="Enter your full name as it should appear on the certificate"
                className="w-full bg-[#0c0c0c] border border-white/20 rounded-lg px-4 py-3 text-white outline-none focus:border-red-600 transition-colors"
              />
            </div>

            {formError && (
              <div className="flex items-center gap-2 text-red-400 text-sm">
                {reactIcons.exclamation} {formError}
              </div>
            )}

            {checkingStatus && (
              <div className="flex items-center gap-2 text-white/50 text-sm">
                <span className="h-3 w-3 border-2 border-white/20 border-t-red-600 rounded-full animate-spin" />
                Checking mint status for this wallet...
              </div>
            )}
            {!checkingStatus && alreadyMinted && (
              <div className="rounded-lg border border-red-600/40 bg-red-600/10 text-red-300 text-sm px-4 py-3 flex items-center gap-2">
                {reactIcons.badgeCheck}
                This wallet has already minted a certificate for this event. Each wallet may
                mint one certificate per event.
              </div>
            )}

            <button
              onClick={handleMint}
              disabled={
                !contractConfigured ||
                !ipfsUploadConfigured ||
                alreadyMinted ||
                checkingStatus ||
                !selectedEvent
              }
              className="flex items-center justify-center gap-2 px-6 py-3 rounded-full border border-red-600 button-gradient-bg text-white font-semibold shadow-md shadow-red-900/40 hover:shadow-lg hover:shadow-red-900/50 hover:-translate-y-0.5 transition-all disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:translate-y-0 disabled:hover:shadow-md"
            >
              {reactIcons.magic} Mint Certificate {reactIcons.walletArrow}
            </button>
          </div>
        )}

        {step === STEP.MINTING && (
          <div className="flex flex-col items-center gap-5 py-20">
            <div className="relative h-16 w-16">
              <div className="absolute inset-0 rounded-full border-4 border-white/10" />
              <div className="absolute inset-0 rounded-full border-4 border-transparent border-t-red-600 animate-spin" />
              <div className="absolute inset-0 flex items-center justify-center text-red-400 text-lg">
                {reactIcons.reward}
              </div>
            </div>
            <div className="text-center">
              <p className="text-white font-semibold mb-1">Minting your certificate</p>
              <p className="text-white/50 text-sm">This may take a few moments — please don't close this tab.</p>
            </div>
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
