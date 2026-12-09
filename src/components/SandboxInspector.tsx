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
    <div className="min-h-screen bg-[#F6F7F9] text-[#0E1726]">
      <header className="border-b border-[#E4E7EC] bg-white">
        <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between px-4 md:px-8">
          <div className="flex items-center gap-4">
            <Link
              href="/"
              className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-[#D0D5DD] bg-white px-3 text-[13px] font-medium text-[#344054] transition hover:border-[#98A2B3] hover:text-[#0E1726]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to PortYield
            </Link>
            <span className="text-[13px] font-semibold text-[#0E1726]">
              Protocol Audit &amp; Rule Simulation Sandbox
            </span>
          </div>
          <div className="flex items-center gap-2 text-[12.5px] text-[#667085]">
            <Anchor className="h-3.5 w-3.5 text-[#0B6E4F]" />
            <span className="font-mono">
              {devnet?.liveSlot ? `Devnet RPC #${devnet.liveSlot.toLocaleString()}` : "Devnet RPC"}
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1200px] space-y-6 px-4 py-8 md:px-8">
        <div>
          <h1 className="text-[24px] font-semibold tracking-[-0.02em] text-[#0E1726]">
            심사위원 · 기술 감사 전용 검증 시뮬레이션 콘솔
          </h1>
          <p className="mt-1 text-[14px] text-[#667085]">
            검증 규칙을 입력값으로 시뮬레이션하는 콘솔입니다. Port-MIS·관세청·SAS 실데이터 연동은 아직 없고,
            솔라나는 데브넷 슬롯 조회만 실제입니다. BigInt 정산 배분은 실제 계산입니다.
          </p>
        </div>

        {/* 1. Rule Engine Simulation (5 Presets) */}
        <section className="inst-card rounded-[16px] p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[12px] font-semibold text-[#0B6E4F]">
                RULE ENGINE (SIMULATED INPUTS) · POST /api/sandbox/verify
              </div>
              <h2 className="mt-1 text-[18px] font-semibold text-[#0E1726]">
                기항 선용품 인보이스 6단계 규칙 시뮬레이션 (1단계 확인 등급 vs 2단계 서류 등급 vs 차단)
              </h2>
            </div>
            {result && (
              <span
                className={`inline-flex items-center gap-1.5 rounded-[6px] px-3 py-1 text-[12px] font-semibold ${
                  result.tier === "CONFIRMED"
                    ? "bg-[#E6F4EE] text-[#064E3B]"
                    : result.tier === "DOCUMENT"
                    ? "bg-[#FFF6E5] text-[#B54708]"
                    : "bg-[#FDECEC] text-[#C8323B]"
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
                className={`rounded-[8px] border px-3.5 py-1.5 text-[12.5px] font-medium transition ${
                  activePreset === p.id
                    ? p.kind === "bad"
                      ? "border-[#C8323B] bg-[#FDECEC] text-[#C8323B]"
                      : p.kind === "warn"
                      ? "border-[#B54708] bg-[#FFF6E5] text-[#B54708]"
                      : "border-[#0E121B] bg-[#0E121B] text-white"
                    : "border-[#D0D5DD] bg-white text-[#344054] hover:border-[#98A2B3]"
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
                  className={`rounded-[12px] border p-3.5 ${
                    c.pass
                      ? "border-[#A7F3D0] bg-[#F4FBF7]"
                      : "border-[#FECACA] bg-[#FEF5F5]"
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-[12px] font-semibold">
                    {c.pass ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#0B6E4F]" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 shrink-0 text-[#C8323B]" />
                    )}
                    <span className={c.pass ? "text-[#064E3B]" : "text-[#C8323B]"}>{c.label}</span>
                  </div>
                  <p className="mt-1.5 text-[11.5px] leading-[1.5] text-[#344054]">{c.detail}</p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 2. Exact Micro-USDC Waterfall + Solana Status */}
        <div className="grid gap-6 lg:grid-cols-12">
          <section className="inst-card rounded-[16px] p-6 lg:col-span-6">
            <div className="text-[12px] font-semibold text-[#0B6E4F]">
              BIGINT MICRO-USDC ALLOCATION (FEE-RESIDUAL INTEGER RULE)
            </div>
            <h2 className="mt-1 text-[17px] font-semibold text-[#0E1726]">
              1단계 기관 ($1.0M · 60일) &amp; 2단계 미리보기 ($2.0M · 60일) 검산
            </h2>
            <div className="mt-4 space-y-2 text-[13px]">
              <div className="text-[11.5px] font-semibold text-[#667085]">STAGE 1 · VERIFIED TIER ($1,000,000 · 60D)</div>
              <div className="flex justify-between rounded-[8px] bg-[#F6F7F9] px-3.5 py-2.5">
                <span className="text-[#667085]">Supplier Discount (9.00%)</span>
                <span className="tnum font-semibold text-[#0E1726]">+${fmt2(stage1Proof.grossYieldUsd)}</span>
              </div>
              <div className="flex justify-between rounded-[8px] bg-[#F6F7F9] px-3.5 py-2.5">
                <span className="text-[#667085]">Loss Reserve (-1.20%) · Servicing (-0.80%)</span>
                <span className="tnum text-[#344054]">
                  -${fmt2(stage1Proof.lossReserveUsd)} / -${fmt2(stage1Proof.opsCostUsd)}
                </span>
              </div>
              <div className="flex justify-between rounded-[8px] bg-[#F6F7F9] px-3.5 py-2.5">
                <span className="text-[#667085]">Platform Fee, Subordinated (-1.00%)</span>
                <span className="tnum text-[#344054]">-${fmt2(stage1Proof.protocolFeeUsd)}</span>
              </div>
              <div className="flex justify-between rounded-[8px] border border-[#0B6E4F]/30 bg-[#E6F4EE] px-3.5 py-2.5">
                <span className="font-semibold text-[#064E3B]">Senior Investor Net (6.00% APY)</span>
                <span className="tnum font-semibold text-[#0B6E4F]">+${fmt2(stage1Proof.netYieldUsd)}</span>
              </div>

              <div className="pt-2 text-[11.5px] font-semibold text-[#667085]">
                STAGE 2 PREVIEW · DOCUMENT TIER ($2,000,000 · 60D)
              </div>
              <div className="flex justify-between rounded-[8px] bg-[#F6F7F9] px-3.5 py-2.5">
                <span className="text-[#667085]">11.50% − 1.80% − 0.90% − 0.80%</span>
                <span className="tnum font-semibold text-[#2459D6]">
                  +${fmt2(stage2Proof.grossYieldUsd)} → +${fmt2(stage2Proof.netYieldUsd)} (8.00%)
                </span>
              </div>
              <div className="flex justify-between px-1 pt-1 text-[12px] text-[#0B6E4F]">
                <span>Rounding Remainder (fee-residual rule)</span>
                <span className="tnum font-semibold">{stage1Proof.exactDiffMicroUsdc} atoms</span>
              </div>
            </div>
          </section>

          <section className="inst-card rounded-[16px] p-6 lg:col-span-6">
            <div className="flex items-center justify-between">
              <div className="text-[12px] font-semibold text-[#0B6E4F]">
                SOLANA ATTESTATION SERVICE (SAS) + TOKEN-2022 · 설계안
              </div>
              <button
                type="button"
                onClick={fetchDevnet}
                className="inline-flex items-center gap-1 rounded-[6px] border border-[#D0D5DD] bg-white px-2.5 py-1 text-[11.5px] font-medium text-[#344054] hover:border-[#98A2B3]"
              >
                <RefreshCw className="h-3 w-3" /> RPC Refresh
              </button>
            </div>
            <h2 className="mt-1 text-[17px] font-semibold text-[#0E1726]">
              Solana Devnet RPC 실연동 및 온체인 배포 현황
            </h2>

            <div className="mt-4 space-y-3 text-[13px]">
              <div className="flex items-center justify-between rounded-[8px] bg-[#F6F7F9] px-3.5 py-2.5">
                <span className="text-[#667085]">Devnet Live Slot (Real RPC)</span>
                <span className="font-mono font-semibold text-[#0B6E4F]">
                  {devnet?.liveSlot ? `#${devnet.liveSlot.toLocaleString()}` : "Connecting..."}
                </span>
              </div>

              {devnet?.deployedOnDevnet && proofSteps.length > 0 ? (
                <div className="space-y-1.5 rounded-[10px] border border-[#A7F3D0] bg-[#E6F4EE] p-3.5">
                  <div className="text-[11.5px] font-semibold text-[#064E3B]">
                    DEPLOYED ON SOLANA DEVNET · MINT {devnet.devnetMint?.slice(0, 10)}...
                  </div>
                  {proofSteps.map((st) => (
                    <a
                      key={st.id}
                      href={st.url}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between rounded px-2 py-1 text-[12px] text-[#0E1726] hover:bg-white/60"
                    >
                      <span>{st.title}</span>
                      <span className="inline-flex items-center gap-1 font-mono text-[#0B6E4F]">
                        {st.status === "expected_fail" ? st.errorCode : "OK"}
                        <ArrowUpRight className="h-3 w-3" />
                      </span>
                    </a>
                  ))}
                </div>
              ) : (
                <div className="rounded-[10px] border border-[#FDE68A] bg-[#FFF6E5] px-4 py-3 text-[12.5px] text-[#B54708]">
                  <div className="font-semibold">Planned (not deployed on devnet)</div>
                  <p className="mt-1 text-[#7A3506]">
                    Devnet RPC faucet returns HTTP 410 (operator balance 0 SOL). Token-2022 mint &amp; freeze/pause
                    extensions below are target architecture specifications; only the Devnet RPC slot call above is live.
                  </p>
                </div>
              )}

              <ul className="space-y-2 pt-1 text-[12.5px] text-[#344054]">
                {(devnet?.extensions || []).map((ex, i) => (
                  <li key={i} className="flex items-center gap-2">
                    <Terminal className="h-3.5 w-3.5 shrink-0 text-[#2459D6]" />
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
