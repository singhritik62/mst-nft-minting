import React from "react";
import { CopyToClipboard } from "react-copy-to-clipboard";
import { toast } from "react-hot-toast";
import { reactIcons } from "../../../utils/icons";

const InfoTile = ({ label, children, mono, className = "" }) => (
  <div
    className={`rounded-lg bg-[#0c0c0c] border border-white/10 px-4 py-3 hover:border-white/20 transition-colors ${className}`}
  >
    <div className="text-white/50 mb-1 text-xs uppercase tracking-wide">{label}</div>
    <div className={mono ? "font-mono text-sm" : "text-sm"}>{children}</div>
  </div>
);

const CertificatePreviewCard = ({ mintResult, event, onDownloadPng, onDownloadPdf }) => {
  const { tokenId, certificateId, studentId, collegeId, txHash, verificationUrl, issueDateLabel, canvasDataUrl } =
    mintResult;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col items-center text-center gap-3 pb-2">
        <div className="relative flex items-center justify-center h-16 w-16 rounded-full border border-green-500/40 bg-green-500/10">
          <div className="absolute inset-0 rounded-full bg-green-500/20 blur-lg" />
          <div className="relative text-3xl text-green-400">{reactIcons.badgeCheck}</div>
        </div>
        <div>
          <p className="text-lg font-bold text-white">Certificate minted successfully</p>
          <p className="text-white/50 text-sm">
            Your certificate is now permanently recorded on MST Blockchain.
          </p>
        </div>
      </div>

      <div className="rounded-xl overflow-hidden border border-white/10 shadow-lg shadow-black/40 relative group">
        <img src={canvasDataUrl} alt={`Certificate ${certificateId}`} className="w-full" />
        <div className="absolute top-3 right-3 flex items-center gap-1.5 bg-black/60 backdrop-blur border border-white/10 rounded-full px-3 py-1 text-xs font-semibold text-white/80">
          {reactIcons.trophy} NFT #{tokenId}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <InfoTile label="Certificate ID" mono>
          {certificateId}
        </InfoTile>
        <InfoTile label="NFT Token ID" mono>
          {tokenId}
        </InfoTile>
        {studentId && (
          <InfoTile label="Student ID" mono>
            {studentId}
          </InfoTile>
        )}
        {collegeId && (
          <InfoTile label="College ID" mono>
            {collegeId}
          </InfoTile>
        )}
        <InfoTile label="Event">{event?.name}</InfoTile>
        <InfoTile label="Issued On">{issueDateLabel}</InfoTile>
        {txHash && (
          <InfoTile label="Transaction Hash" mono className="md:col-span-2 break-all">
            <a href={`https://mstscan.com/tx/${txHash}`} target="_blank" rel="noreferrer" className="hover:text-red-300">
              {txHash}
            </a>
          </InfoTile>
        )}
        <InfoTile label="Verification URL" className="md:col-span-2">
          <div className="flex items-center justify-between gap-3">
            <span className="font-mono break-all text-white/80 text-sm">{verificationUrl}</span>
            <CopyToClipboard
              text={verificationUrl}
              onCopy={() => toast.success("Verification link copied!")}
            >
              <button className="shrink-0 text-white/60 hover:text-white flex items-center gap-1 text-xs border border-white/15 rounded-full px-3 py-1.5 hover:border-white/30 transition">
                {reactIcons.copy} Copy
              </button>
            </CopyToClipboard>
          </div>
        </InfoTile>
      </div>

      <div className="flex flex-col sm:flex-row gap-3 pt-2">
        <button
          onClick={onDownloadPng}
          className="flex items-center justify-center gap-2 px-6 py-3 rounded-full border border-red-600 button-gradient-bg text-white font-semibold shadow-md shadow-red-900/40 hover:shadow-lg hover:shadow-red-900/50 hover:-translate-y-0.5 transition-all"
        >
          {reactIcons.download} Download PNG
        </button>
        <button
          onClick={onDownloadPdf}
          className="flex items-center justify-center gap-2 px-6 py-3 rounded-full border border-white/30 text-white font-semibold transition hover:border-white hover:-translate-y-0.5"
        >
          {reactIcons.download} Download PDF
        </button>
        <a
          href={verificationUrl}
          target="_blank"
          rel="noreferrer"
          className="flex items-center justify-center gap-2 px-6 py-3 rounded-full border border-white/30 text-white font-semibold transition hover:border-white hover:-translate-y-0.5"
        >
          {reactIcons.qrCode} View Verification Page
        </a>
      </div>
    </div>
  );
};

export default CertificatePreviewCard;
