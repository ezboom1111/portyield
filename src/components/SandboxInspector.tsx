"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Anchor,
  ArrowLeft,
  CheckCircle2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  XCircle,
} from "lucide-react";
import {
  computeWaterfallExact,
  type PortMisVerificationInput,
  type PortMisVerificationResult,
} from "@/lib/portyield-engine";

interface DevnetStatus {
  rpcEndpoint: string;
  rpcOnline: boolean;
  liveSlot: number | null;
  sasProgramId: string;
  token2022ProgramId: string;
  extensions: string[];
}

const PRESETS: Array<{ id: string; label: string; bad?: boolean; input: PortMisVerificationInput }> = [
  {
    id: "valid",
    label: "정상: MSC AURORA 선박부품 ($385K)",
    input: {
      vesselName: "MSC AURORA",
      callSign: "3FKR8",
      portMisBerthed: true,
      customsPermitValid: true,
      captainReceiptSigned: true,
      invoiceUsd: 385000,
      vesselGrossTonnage: 232000,
      duplicateHashFound: false,
    },
  },
  {
    id: "ghost",
    label: "차단: 미입항 허위 선박 (Port-MIS 불일치)",
    bad: true,
    input: {
      vesselName: "GHOST CARGO 99",
      callSign: "XXXX0",
      portMisBerthed: false,
      customsPermitValid: false,
      captainReceiptSigned: true,
      invoiceUsd: 180000,
      vesselGrossTonnage: 80000,
      duplicateHashFound: false,
    },
  },
  {
    id: "double",
    label: "차단: 이중 양도·이중 금융 해시 충돌",
    bad: true,
    input: {
      vesselName: "HMM ALGECIRAS",
      callSign: "D7PQ9",
      portMisBerthed: true,
      customsPermitValid: true,
      captainReceiptSigned: true,
      invoiceUsd: 440000,
      vesselGrossTonnage: 228283,
      duplicateHashFound: true,
    },
  },
  {
    id: "inflated",
    label: "차단: 톤수 대비 과다 청구 (이상탐지)",
    bad: true,
    input: {
      vesselName: "SMALL FEEDER 07",
      callSign: "D9AB2",
      portMisBerthed: true,
      customsPermitValid: true,
      captainReceiptSigned: true,
      invoiceUsd: 450000,
      vesselGrossTonnage: 12000,
      duplicateHashFound: false,
    },
  },
];

export default function SandboxInspector() {
  const [devnet, setDevnet] = useState<DevnetStatus | null>(null);
  const [activePreset, setActivePreset] = useState<string>("valid");
  const [result, setResult] = useState<PortMisVerificationResult | null>(null);
  const [loading, setLoading] = useState<boolean>(false);

  const runVerify = async (presetId: string, input: PortMisVerificationInput) => {
    setActivePreset(presetId);
    setLoading(true);
    try {
      const res = await fetch("/api/sandbox/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      if (res.ok) {
        const data = await res.json();
        setResult(data.result);
      }
    } finally {
      setLoading(false);
    }
  };

  const fetchDevnet = async () => {
    try {
      const res = await fetch("/api/devnet/status", { cache: "no-store" });
      if (res.ok) setDevnet(await res.json());
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    fetchDevnet();
    runVerify(PRESETS[0].id, PRESETS[0].input);
  }, []);

  const exactProof = computeWaterfallExact(
    2_000_000,
    60,
    {
      grossAssetYieldPct: 11.5,
      lossReservePct: 1.2,
      opsAndFxCostPct: 0.9,
      protocolFeePct: 1.4,
      netInvestorApyPct: 8.0,
      rolloverBoostPct: 0.35,
    },
    false
  );

  return (
    <div className="min-h-screen bg-[#06080D] text-[#E1E2EA]">
      <header className="border-b border-white/[0.08] bg-[#06080D]/90 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-[1200px] items-center justify-between px-4 md:px-8">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.1] bg-white/[0.04] px-3 py-1 text-[12px] font-medium text-[#CBD5E1] transition hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to PortYield App
            </Link>
            <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#70FFC0]">
              PROTOCOL AUDIT &amp; PORT-MIS SANDBOX
            </span>
          </div>
          <div className="flex items-center gap-2 font-mono text-[11px] text-[#94A3B8]">
            <Anchor className="h-3.5 w-3.5 text-[#10E5A0]" />
            {devnet?.liveSlot ? `Solana Devnet #${devnet.liveSlot.toLocaleString()}` : "Devnet RPC"}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1200px] space-y-6 px-4 py-8 md:px-8">
        <div>
          <h1 className="text-[24px] font-semibold tracking-[-0.02em] text-[#F1F5F9]">
            심사위원 · 기술 감사 전용 검증 샌드박스
          </h1>
          <p className="mt-1 text-[13px] text-[#94A3B8]">
            실제 투자자 화면(/)과 완전히 분리된 프로토콜 검증 콘솔입니다. Port-MIS 5중 교차검증,
            BigInt 정산 보존(오차 0.000000), Solana SAS · Token-2022 아키텍처를 실시간으로 검증합니다.
          </p>
        </div>

        {/* 1. Port-MIS 5-Layer Cross Verification */}
        <section className="glass-panel rounded-[20px] p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-mono text-[11px] font-semibold text-[#70FFC0]">
                PORT-MIS 2.0 × CUSTOMS × MARINACHAIN AI · POST /api/sandbox/verify
              </div>
              <h2 className="mt-1 text-[18px] font-semibold text-[#F1F5F9]">
                기항 선용품 인보이스 5중 자동 교차검증
              </h2>
            </div>
            {result && (
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[11.5px] font-semibold ${
                  result.verdict === "APPROVED"
                    ? "border-[#10E5A0]/40 bg-[#10E5A0]/12 text-[#70FFC0]"
                    : "border-[#FF6B78]/40 bg-[#FF6B78]/12 text-[#FF8A95]"
                }`}
              >
                {result.verdict === "APPROVED" ? (
                  <ShieldCheck className="h-3.5 w-3.5" />
                ) : (
                  <ShieldAlert className="h-3.5 w-3.5" />
                )}
                {result.verdict} · Max Advance {result.maxAdvancePct}%
              </span>
            )}
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                disabled={loading}
                onClick={() => runVerify(p.id, p.input)}
                className={`rounded-full border px-3.5 py-1.5 text-[12px] font-medium transition ${
                  activePreset === p.id
                    ? p.bad
                      ? "border-[#FF6B78]/50 bg-[#FF6B78]/12 text-[#FF99A2]"
                      : "border-[#10E5A0]/45 bg-[#10E5A0]/12 text-[#70FFC0]"
                    : "border-white/[0.08] bg-[#0B0F18] text-[#94A3B8] hover:text-white"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {result && (
            <div className="mt-4 grid gap-3 sm:grid-cols-5">
              {result.checks.map((c) => (
                <div
                  key={c.code}
                  className={`rounded-[14px] border p-3.5 ${
                    c.pass
                      ? "border-[#10E5A0]/25 bg-[#10E5A0]/[0.05]"
                      : "border-[#FF6B78]/35 bg-[#FF6B78]/[0.06]"
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-[11.5px] font-semibold">
                    {c.pass ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#10E5A0]" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 shrink-0 text-[#FF6B78]" />
                    )}
                    <span className={c.pass ? "text-[#70FFC0]" : "text-[#FF8A95]"}>{c.label}</span>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-[1.5] text-[#CBD5E1]">{c.detail}</p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 2. Exact Micro-USDC Waterfall Proof & Solana Stack */}
        <div className="grid gap-6 lg:grid-cols-12">
          <section className="glass-panel rounded-[20px] p-6 lg:col-span-6">
            <div className="font-mono text-[11px] font-semibold text-[#70FFC0]">
              BIGINT MICRO-USDC SETTLEMENT INVARIANT ($2.0M · 60 DAYS)
            </div>
            <h2 className="mt-1 text-[17px] font-semibold text-[#F1F5F9]">
              워터폴 정수 보존 검증 (오차 {exactProof.conservationErrorUsd.toFixed(6)} USDC)
            </h2>
            <div className="mt-4 space-y-2.5 font-mono text-[12px]">
              <div className="flex justify-between rounded-[10px] bg-[#070A11] px-3.5 py-2.5">
                <span className="text-[#94A3B8]">Gross Asset Yield (11.50%)</span>
                <span className="font-semibold text-[#F1F5F9]">+${exactProof.grossYieldUsd.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
              </div>
              <div className="flex justify-between rounded-[10px] bg-[#070A11] px-3.5 py-2.5">
                <span className="text-[#94A3B8]">Loss Reserve (-1.20%)</span>
                <span className="text-[#CBD5E1]">-${exactProof.lossReserveUsd.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
              </div>
              <div className="flex justify-between rounded-[10px] bg-[#070A11] px-3.5 py-2.5">
                <span className="text-[#94A3B8]">SPV · FX · Oracle Ops (-0.90%)</span>
                <span className="text-[#CBD5E1]">-${exactProof.opsCostUsd.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
              </div>
              <div className="flex justify-between rounded-[10px] bg-[#070A11] px-3.5 py-2.5">
                <span className="text-[#94A3B8]">Platform &amp; Partner Fee (-1.40%)</span>
                <span className="text-[#CBD5E1]">-${exactProof.protocolFeeUsd.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
              </div>
              <div className="flex justify-between rounded-[10px] border border-[#10E5A0]/35 bg-[#10E5A0]/10 px-3.5 py-2.5">
                <span className="font-semibold text-[#70FFC0]">Net Investor Yield (8.00% APY)</span>
                <span className="font-semibold text-[#10E5A0]">+${exactProof.netYieldUsd.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
              </div>
              <div className="flex justify-between px-1 pt-1 text-[11px] text-[#70FFC0]">
                <span>Exact Conservation Remainder (micro-USDC)</span>
                <span>{exactProof.exactDiffMicroUsdc} atoms</span>
              </div>
            </div>
          </section>

          <section className="glass-panel overflow-hidden rounded-[20px] lg:col-span-6">
            <div className="relative h-40 w-full bg-[#06080D]">
              <img
                src="/images/portyield-container-3d.jpg"
                alt="PortYield Container Token-2022 3D"
                className="h-full w-full object-cover"
              />
              <div
                className="absolute inset-0"
                style={{
                  background:
                    "linear-gradient(180deg, rgba(6,8,13,0.1) 0%, rgba(12,16,24,0.92) 85%, rgba(12,16,24,1) 100%)",
                }}
              />
              <div className="absolute bottom-3 left-6 right-6 flex items-center justify-between">
                <div className="font-mono text-[11px] font-semibold text-[#70FFC0]">
                  SOLANA ATTESTATION SERVICE (SAS) + TOKEN-2022
                </div>
                <button
                  type="button"
                  onClick={fetchDevnet}
                  className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-[#06080D]/80 px-2.5 py-1 font-mono text-[10px] text-[#CBD5E1] hover:text-white"
                >
                  <RefreshCw className="h-3 w-3" /> RPC
                </button>
              </div>
            </div>
            <div className="space-y-3 p-6 pt-3 font-mono text-[11.5px]">
              <div className="flex items-center justify-between rounded-[10px] bg-[#070A11] px-3.5 py-2">
                <span className="text-[#64748B]">Devnet Live Slot</span>
                <span className="font-semibold text-[#70FFC0]">
                  {devnet?.liveSlot ? `#${devnet.liveSlot.toLocaleString()}` : "Connecting..."}
                </span>
              </div>
              <div className="rounded-[10px] bg-[#070A11] px-3.5 py-2">
                <div className="text-[10px] text-[#64748B]">SAS Program ID</div>
                <div className="mt-0.5 truncate text-[#CBD5E1]">
                  {devnet?.sasProgramId || "22zoJMtdu4tQc2PzL74ZUT7FrwgB1Udec8DdW4yw4BdG"}
                </div>
              </div>
              <ul className="space-y-1.5 font-sans text-[12px] text-[#94A3B8]">
                {(devnet?.extensions || []).map((ex, i) => (
                  <li key={i} className="flex items-center gap-2">
                    <Terminal className="h-3.5 w-3.5 shrink-0 text-[#5B9BFF]" />
                    <span>{ex}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
