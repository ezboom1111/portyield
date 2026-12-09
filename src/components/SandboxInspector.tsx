"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Anchor,
  ArrowLeft,
  ArrowUpRight,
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

interface DevnetProofStep {
  id: string;
  title: string;
  signature: string;
  url: string;
  status: "ok" | "expected_fail";
  errorCode?: string;
}

interface DevnetStatus {
  rpcEndpoint: string;
  rpcOnline: boolean;
  liveSlot: number | null;
  deployedOnDevnet: boolean;
  devnetMint: string | null;
  devnetProofs?: { cluster?: string; mint?: string; steps?: DevnetProofStep[] } | null;
  sasProgramId: string;
  token2022ProgramId: string;
  extensions: string[];
}

const PRESETS: Array<{ id: string; label: string; kind: "ok" | "warn" | "bad"; input: PortMisVerificationInput }> = [
  {
    id: "confirmed",
    label: "1단계 확인 등급: DEMO VESSEL 01 ($113K · 관리사 승인)",
    kind: "ok",
    input: {
      vesselName: "DEMO VESSEL 01",
      callSign: "DM01X",
      portMisBerthed: true,
      customsPermitValid: true,
      captainReceiptSigned: true,
      managerApproved: true,
      invoiceUsd: 113000,
      vesselGrossTonnage: 120000,
      duplicateHashFound: false,
    },
  },
  {
    id: "document",
    label: "2단계 서류 등급: 관리사 미승인 → 1단계 제외·2단계 분기",
    kind: "warn",
    input: {
      vesselName: "DEMO VESSEL 02",
      callSign: "DM02X",
      portMisBerthed: true,
      customsPermitValid: true,
      captainReceiptSigned: true,
      managerApproved: false,
      invoiceUsd: 80000,
      vesselGrossTonnage: 90000,
      duplicateHashFound: false,
    },
  },
  {
    id: "ghost",
    label: "차단: 미입항 허위 선박 (Port-MIS 불일치)",
    kind: "bad",
    input: {
      vesselName: "GHOST CARGO 99",
      callSign: "XXXX0",
      portMisBerthed: false,
      customsPermitValid: false,
      captainReceiptSigned: true,
      managerApproved: false,
      invoiceUsd: 95000,
      vesselGrossTonnage: 80000,
      duplicateHashFound: false,
    },
  },
  {
    id: "double",
    label: "차단: 이중 양도·이중 금융 해시 충돌",
    kind: "bad",
    input: {
      vesselName: "DEMO VESSEL 03",
      callSign: "DM03X",
      portMisBerthed: true,
      customsPermitValid: true,
      captainReceiptSigned: true,
      managerApproved: true,
      invoiceUsd: 90000,
      vesselGrossTonnage: 120000,
      duplicateHashFound: true,
    },
  },
  {
    id: "inflated",
    label: "차단: 톤수 대비 과다 청구 (이상탐지)",
    kind: "bad",
    input: {
      vesselName: "SMALL FEEDER 07",
      callSign: "DM09X",
      portMisBerthed: true,
      customsPermitValid: true,
      captainReceiptSigned: true,
      managerApproved: true,
      invoiceUsd: 450000,
      vesselGrossTonnage: 12000,
      duplicateHashFound: false,
    },
  },
];

const fmt2 = (v: number) =>
  v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function SandboxInspector() {
  const [devnet, setDevnet] = useState<DevnetStatus | null>(null);
  const [activePreset, setActivePreset] = useState<string>("confirmed");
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

  const stage1Proof = computeWaterfallExact(
    1_000_000,
    60,
    {
      grossAssetYieldPct: 9.0,
      lossReservePct: 1.2,
      opsAndFxCostPct: 0.8,
      protocolFeePct: 1.0,
      netInvestorApyPct: 6.0,
      rolloverBoostPct: 0,
    },
    false
  );

  const stage2Proof = computeWaterfallExact(
    2_000_000,
    60,
    {
      grossAssetYieldPct: 11.5,
      lossReservePct: 1.8,
      opsAndFxCostPct: 0.9,
      protocolFeePct: 0.8,
      netInvestorApyPct: 8.0,
      rolloverBoostPct: 0.35,
    },
    false
  );

  const proofSteps = devnet?.devnetProofs?.steps ?? [];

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
              PROTOCOL AUDIT &amp; SIMULATION SANDBOX
            </span>
          </div>
          <div className="flex items-center gap-2 font-mono text-[11px] text-[#94A3B8]">
            <Anchor className="h-3.5 w-3.5 text-[#10E5A0]" />
            {devnet?.liveSlot ? `Solana Devnet RPC #${devnet.liveSlot.toLocaleString()}` : "Devnet RPC"}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1200px] space-y-6 px-4 py-8 md:px-8">
        <div>
          <h1 className="text-[24px] font-semibold tracking-[-0.02em] text-[#F1F5F9]">
            심사위원 · 기술 감사 전용 검증 시뮬레이션 콘솔
          </h1>
          <p className="mt-1 text-[13px] text-[#94A3B8]">
            검증 규칙을 입력값으로 시뮬레이션하는 콘솔입니다. Port-MIS·관세청·SAS 실데이터 연동은 아직 없고,
            솔라나는 데브넷 슬롯 조회만 실제입니다. BigInt 정산 배분은 실제 계산입니다.
          </p>
        </div>

        {/* 1. Rule Engine Simulation (5 Presets) */}
        <section className="glass-panel rounded-[20px] p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-mono text-[11px] font-semibold text-[#70FFC0]">
                RULE ENGINE (SIMULATED INPUTS) · POST /api/sandbox/verify
              </div>
              <h2 className="mt-1 text-[18px] font-semibold text-[#F1F5F9]">
                기항 선용품 인보이스 6단계 규칙 시뮬레이션 (1단계 확인 등급 vs 2단계 서류 등급 vs 차단)
              </h2>
            </div>
            {result && (
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[11.5px] font-semibold ${
                  result.tier === "CONFIRMED"
                    ? "border-[#10E5A0]/40 bg-[#10E5A0]/12 text-[#70FFC0]"
                    : result.tier === "DOCUMENT"
                    ? "border-[#F59E0B]/45 bg-[#F59E0B]/12 text-[#FCD34D]"
                    : "border-[#FF6B78]/40 bg-[#FF6B78]/12 text-[#FF8A95]"
                }`}
              >
                {result.tier === "BLOCKED" ? (
                  <ShieldAlert className="h-3.5 w-3.5" />
                ) : (
                  <ShieldCheck className="h-3.5 w-3.5" />
                )}
                {result.verdict} · {result.tier} ({result.poolRoute}) · Max Advance {result.maxAdvancePct}%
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
                    ? p.kind === "bad"
                      ? "border-[#FF6B78]/50 bg-[#FF6B78]/12 text-[#FF99A2]"
                      : p.kind === "warn"
                      ? "border-[#F59E0B]/50 bg-[#F59E0B]/12 text-[#FCD34D]"
                      : "border-[#10E5A0]/45 bg-[#10E5A0]/12 text-[#70FFC0]"
                    : "border-white/[0.08] bg-[#0B0F18] text-[#94A3B8] hover:text-white"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {result && (
            <div className="mt-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {result.checks.map((c) => (
                <div
                  key={c.code}
                  className={`rounded-[14px] border p-3.5 ${
                    c.pass
                      ? "border-[#10E5A0]/25 bg-[#10E5A0]/[0.05]"
                      : "border-[#FF6B78]/35 bg-[#FF6B78]/[0.06]"
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold">
                    {c.pass ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#10E5A0]" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 shrink-0 text-[#FF6B78]" />
                    )}
                    <span className={c.pass ? "text-[#70FFC0]" : "text-[#FF8A95]"}>{c.label}</span>
                  </div>
                  <p className="mt-1.5 text-[10.5px] leading-[1.48] text-[#CBD5E1]">{c.detail}</p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 2. Exact Micro-USDC Waterfall (Stage 1 & Stage 2) + Solana Status */}
        <div className="grid gap-6 lg:grid-cols-12">
          <section className="glass-panel rounded-[20px] p-6 lg:col-span-6">
            <div className="font-mono text-[11px] font-semibold text-[#70FFC0]">
              BIGINT MICRO-USDC ALLOCATION (FEE-RESIDUAL INTEGER RULE)
            </div>
            <h2 className="mt-1 text-[17px] font-semibold text-[#F1F5F9]">
              1단계 기관 ($1.0M · 60일) &amp; 2단계 미리보기 ($2.0M · 60일) 검산
            </h2>
            <div className="mt-4 space-y-2 font-mono text-[11.5px]">
              <div className="text-[10.5px] font-semibold text-[#70FFC0]">STAGE 1 · VERIFIED TIER ($1,000,000 · 60D)</div>
              <div className="flex justify-between rounded-[9px] bg-[#070A11] px-3 py-2">
                <span className="text-[#94A3B8]">Supplier Discount (9.00%)</span>
                <span className="font-semibold text-[#F1F5F9]">+${fmt2(stage1Proof.grossYieldUsd)}</span>
              </div>
              <div className="flex justify-between rounded-[9px] bg-[#070A11] px-3 py-2">
                <span className="text-[#94A3B8]">Loss Reserve (-1.20%) · Servicing (-0.80%)</span>
                <span className="text-[#CBD5E1]">
                  -${fmt2(stage1Proof.lossReserveUsd)} / -${fmt2(stage1Proof.opsCostUsd)}
                </span>
              </div>
              <div className="flex justify-between rounded-[9px] bg-[#070A11] px-3 py-2">
                <span className="text-[#94A3B8]">Platform Fee, Subordinated (-1.00%)</span>
                <span className="text-[#CBD5E1]">-${fmt2(stage1Proof.protocolFeeUsd)}</span>
              </div>
              <div className="flex justify-between rounded-[9px] border border-[#10E5A0]/35 bg-[#10E5A0]/10 px-3 py-2">
                <span className="font-semibold text-[#70FFC0]">Senior Investor Net (6.00% APY)</span>
                <span className="font-semibold text-[#10E5A0]">+${fmt2(stage1Proof.netYieldUsd)}</span>
              </div>

              <div className="pt-2 text-[10.5px] font-semibold text-[#93C5FD]">
                STAGE 2 PREVIEW · DOCUMENT TIER ($2,000,000 · 60D)
              </div>
              <div className="flex justify-between rounded-[9px] bg-[#070A11] px-3 py-2">
                <span className="text-[#94A3B8]">11.50% − 1.80% res − 0.90% ops − 0.80% fee</span>
                <span className="font-semibold text-[#93C5FD]">
                  +${fmt2(stage2Proof.grossYieldUsd)} → +${fmt2(stage2Proof.netYieldUsd)} (8.00%)
                </span>
              </div>
              <div className="flex justify-between px-1 pt-1 text-[10.5px] text-[#70FFC0]">
                <span>Rounding Remainder (fee-residual rule)</span>
                <span>{stage1Proof.exactDiffMicroUsdc} atoms</span>
              </div>
            </div>
          </section>

          <section className="glass-panel overflow-hidden rounded-[20px] lg:col-span-6">
            <div className="relative h-36 w-full bg-[#06080D]">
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
                  SOLANA ATTESTATION SERVICE (SAS) + TOKEN-2022 · 설계안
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
                <span className="text-[#64748B]">Devnet Live Slot (Real RPC)</span>
                <span className="font-semibold text-[#70FFC0]">
                  {devnet?.liveSlot ? `#${devnet.liveSlot.toLocaleString()}` : "Connecting..."}
                </span>
              </div>

              {devnet?.deployedOnDevnet && proofSteps.length > 0 ? (
                <div className="space-y-1.5 rounded-[10px] border border-[#10E5A0]/30 bg-[#10E5A0]/[0.06] p-3">
                  <div className="text-[10.5px] font-semibold text-[#70FFC0]">
                    DEPLOYED ON SOLANA DEVNET · MINT {devnet.devnetMint?.slice(0, 10)}...
                  </div>
                  {proofSteps.map((st) => (
                    <a
                      key={st.id}
                      href={st.url}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between rounded px-2 py-1 text-[11px] text-[#CBD5E1] hover:bg-white/[0.06]"
                    >
                      <span>{st.title}</span>
                      <span className="inline-flex items-center gap-1 text-[#70FFC0]">
                        {st.status === "expected_fail" ? st.errorCode : "OK"}
                        <ArrowUpRight className="h-3 w-3" />
                      </span>
                    </a>
                  ))}
                </div>
              ) : (
                <div className="rounded-[10px] border border-[#F59E0B]/30 bg-[#F59E0B]/[0.06] px-3.5 py-2.5 font-sans text-[11.5px] text-[#FDE68A]">
                  <div className="font-mono text-[10.5px] font-semibold uppercase text-[#FCD34D]">
                    Planned (not deployed on devnet)
                  </div>
                  <p className="mt-1 text-[#CBD5E1]">
                    Devnet RPC faucet returns HTTP 410 (operator balance 0 SOL). Token-2022 mint &amp; freeze/pause
                    extensions below are target architecture specifications; only the Devnet RPC slot call above is live.
                  </p>
                </div>
              )}

              <ul className="space-y-1.5 font-sans text-[11.5px] text-[#94A3B8]">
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
