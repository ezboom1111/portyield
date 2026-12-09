"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Anchor,
  ArrowRight,
  ArrowUpRight,
  Bell,
  BellRing,
  Check,
  CheckCircle2,
  Clock,
  Globe,
  RefreshCw,
  ShieldCheck,
  Ship,
  Sparkles,
  Wallet,
  X,
} from "lucide-react";
import {
  BENCHMARK_YIELDS,
  computeWaterfallExact,
  type CohortPool,
  type PortYieldStore,
  type UserPosition,
} from "@/lib/portyield-engine";

type Lang = "EN" | "KR";
type TabId = "MARKETS" | "INVEST" | "PORTFOLIO";

const STORAGE_KEY = "portyield_v1_store_cache";

function fmtUsd(v: number, digits = 0): string {
  return `$${v.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`;
}

function fmtCompactUsd(v: number): string {
  if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(2)}M`;
  if (v >= 1_000) return `$${(v / 1_000).toFixed(0)}K`;
  return fmtUsd(v);
}

function formatCountdown(sec: number): string {
  const s = Math.max(0, sec);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return `${d}d ${String(h).padStart(2, "0")}h ${String(m).padStart(2, "0")}m ${String(r).padStart(2, "0")}s`;
}

export default function PortYieldApp({ initialStore }: { initialStore: PortYieldStore }) {
  const [lang, setLang] = useState<Lang>("EN");
  const [activeTab, setActiveTab] = useState<TabId>("MARKETS");
  const [store, setStore] = useState<PortYieldStore>(initialStore);
  const [selectedCohortId, setSelectedCohortId] = useState<string>("COHORT-04");
  const [investAmount, setInvestAmount] = useState<number>(5000);
  const [autoRollover, setAutoRollover] = useState<boolean>(true);
  const [busy, setBusy] = useState<boolean>(false);
  const [tickSec, setTickSec] = useState<number>(0);
  const [walletModalOpen, setWalletModalOpen] = useState<boolean>(false);
  const [restrictedSim, setRestrictedSim] = useState<boolean>(false);
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const t = useCallback(
    (en: string, ko: string) => (lang === "EN" ? en : ko),
    [lang]
  );

  // Live 1-second countdown ticker for Cohort Drop feel
  useEffect(() => {
    const id = setInterval(() => setTickSec((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, []);

  // Restore localStorage cache on cold starts
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as PortYieldStore;
        if (parsed && Array.isArray(parsed.cohorts) && Array.isArray(parsed.positions)) {
          setStore(parsed);
        }
      }
    } catch {
      // ignore
    }
  }, []);

  const persistStore = useCallback((next: PortYieldStore) => {
    setStore(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }, []);

  const showToast = useCallback((type: "ok" | "err", text: string) => {
    setToast({ type, text });
  }, []);

  const liveCohorts = useMemo(
    () => store.cohorts.filter((c) => c.status === "LIVE"),
    [store.cohorts]
  );
  const upcomingCohorts = useMemo(
    () => store.cohorts.filter((c) => c.status === "UPCOMING"),
    [store.cohorts]
  );
  const settledCohorts = useMemo(
    () => store.cohorts.filter((c) => c.status === "SETTLED"),
    [store.cohorts]
  );

  const featuredCohort = liveCohorts[0] ?? store.cohorts[0];
  const selectedCohort: CohortPool = useMemo(
    () => store.cohorts.find((c) => c.id === selectedCohortId) ?? featuredCohort,
    [featuredCohort, selectedCohortId, store.cohorts]
  );

  const calc = useMemo(
    () =>
      computeWaterfallExact(
        Math.max(0, investAmount),
        selectedCohort.tenorDays,
        selectedCohort.waterfall,
        autoRollover
      ),
    [autoRollover, investAmount, selectedCohort.tenorDays, selectedCohort.waterfall]
  );

  const portfolioStats = useMemo(() => {
    let activePrincipal = 0;
    let accruedYield = 0;
    let claimableCount = 0;
    for (const p of store.positions) {
      if (p.status === "ACTIVE" || p.status === "MATURED_CLAIMABLE") {
        activePrincipal += p.principalUsd;
        accruedYield += p.accruedYieldUsd;
      }
      if (p.status === "MATURED_CLAIMABLE") claimableCount += 1;
    }
    return { activePrincipal, accruedYield, claimableCount };
  }, [store.positions]);

  const handleOpenCohort = (cohortId: string) => {
    setSelectedCohortId(cohortId);
    setActiveTab("INVEST");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/invest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cohortId: selectedCohort.id,
          amountUsd: investAmount,
          autoRollover,
          restrictedJurisdiction: restrictedSim,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        showToast("err", data.error || t("Subscription could not be completed.", "청약을 처리할 수 없습니다."));
      } else {
        persistStore(data.store);
        showToast(
          "ok",
          t(
            `Subscribed ${fmtUsd(investAmount)} USDC to ${selectedCohort.tokenSymbol} (${calc.effectiveApyPct.toFixed(2)}% APY).`,
            `${selectedCohort.tokenSymbol} 회차에 ${fmtUsd(investAmount)} USDC 청약을 완료했습니다 (연 ${calc.effectiveApyPct.toFixed(2)}%).`
          )
        );
        setActiveTab("PORTFOLIO");
      }
    } catch {
      showToast("err", t("Network error. Please try again.", "네트워크 오류가 발생했습니다."));
    } finally {
      setBusy(false);
    }
  };

  const handleClaim = async (pos: UserPosition) => {
    setBusy(true);
    try {
      const res = await fetch("/api/portfolio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "CLAIM", positionId: pos.id }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        persistStore(data.store);
        showToast(
          "ok",
          t(
            `Claimed ${fmtUsd(data.claimedUsd, 2)} USDC to your wallet.`,
            `${fmtUsd(data.claimedUsd, 2)} USDC 원리금이 지갑으로 입금되었습니다.`
          )
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleToggleRollover = async (posId: string) => {
    setBusy(true);
    try {
      const res = await fetch("/api/portfolio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "TOGGLE_ROLLOVER", positionId: posId }),
      });
      const data = await res.json();
      if (res.ok && data.store) {
        persistStore(data.store);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleNotify = async (cohortId: string) => {
    const res = await fetch("/api/invest", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "NOTIFY", cohortId }),
    });
    const data = await res.json();
    if (res.ok && data.store) {
      persistStore(data.store);
      const isOn = data.store.notifyCohortIds.includes(cohortId);
      showToast(
        "ok",
        isOn
          ? t("Drop reminder enabled. We will alert you before opening.", "회차 오픈 알림이 설정되었습니다.")
          : t("Drop reminder removed.", "알림 설정이 해제되었습니다.")
      );
    }
  };

  const handleResetDemo = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/store", { method: "DELETE" });
      if (res.ok) {
        const fresh = (await res.json()) as PortYieldStore;
        window.localStorage.removeItem(STORAGE_KEY);
        persistStore(fresh);
        setRestrictedSim(false);
        setWalletModalOpen(false);
        showToast("ok", t("Demo wallet reset to $50,000 USDC.", "데모 지갑이 $50,000 USDC로 초기화되었습니다."));
      }
    } finally {
      setBusy(false);
    }
  };

  const shortWallet = `${store.walletAddress.slice(0, 4)}...${store.walletAddress.slice(-4)}`;

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#06080D] text-[#E1E2EA]">
      {/* Subtle Top Ambient Emerald Horizon */}
      <div
        className="pointer-events-none fixed inset-x-0 top-0 h-[440px] opacity-60"
        style={{
          background:
            "radial-gradient(ellipse 65% 48% at 50% -12%, rgba(16, 229, 160, 0.11), transparent 72%)",
        }}
      />

      {/* ==================== PURE PRODUCT TOP NAV (56px, 3 Tabs Only, Zero Dev Clutter) ==================== */}
      <header className="sticky top-0 z-40 h-14 w-full border-b border-white/[0.07] bg-[#06080D]/88 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-[1280px] items-center justify-between gap-4 px-4 md:px-8">
          {/* Brand + 3 Clean Product Tabs */}
          <div className="flex items-center gap-8">
            <button
              type="button"
              onClick={() => setActiveTab("MARKETS")}
              className="group flex items-center gap-2.5 focus:outline-none"
            >
              <div className="flex h-7 w-7 items-center justify-center rounded-[8px] border border-white/[0.1] bg-[#0D1320] transition group-hover:border-[#10E5A0]/50">
                <Anchor className="h-3.5 w-3.5 text-[#10E5A0]" />
              </div>
              <span className="text-[17px] font-semibold tracking-[-0.02em] text-[#F1F5F9]">
                PortYield
              </span>
            </button>

            <nav className="hidden h-14 items-center gap-7 md:flex">
              {(
                [
                  { id: "MARKETS" as const, en: "Markets", ko: "회차 마켓" },
                  { id: "INVEST" as const, en: "Invest", ko: "청약하기" },
                  { id: "PORTFOLIO" as const, en: "Portfolio", ko: "내 자산" },
                ] as const
              ).map((tab) => {
                const isAct = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`relative flex h-14 items-center gap-2 text-[13.5px] font-medium transition-colors ${
                      isAct ? "text-[#70FFC0]" : "text-[#94A3B8] hover:text-[#F1F5F9]"
                    }`}
                  >
                    <span>{t(tab.en, tab.ko)}</span>
                    {tab.id === "PORTFOLIO" && portfolioStats.claimableCount > 0 && (
                      <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#10E5A0] px-1 font-mono text-[10px] font-bold text-[#042317]">
                        {portfolioStats.claimableCount}
                      </span>
                    )}
                    {isAct && (
                      <span className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[#10E5A0] shadow-[0_0_12px_rgba(16,229,160,0.8)]" />
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Right: EN/KR Toggle + Connected USDC Wallet Pill */}
          <div className="flex items-center gap-2.5">
            <div className="inline-flex items-center rounded-full border border-white/[0.08] bg-[#0B0F18] p-0.5 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setLang("EN")}
                className={`rounded-full px-2.5 py-1 transition ${
                  lang === "EN" ? "bg-white/[0.12] text-white" : "text-[#64748B] hover:text-[#CBD5E1]"
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLang("KR")}
                className={`rounded-full px-2.5 py-1 transition ${
                  lang === "KR" ? "bg-white/[0.12] text-white" : "text-[#64748B] hover:text-[#CBD5E1]"
                }`}
              >
                KR
              </button>
            </div>

            <button
              type="button"
              onClick={() => setWalletModalOpen(true)}
              className="inline-flex items-center gap-2 rounded-full border border-white/[0.12] bg-[#0D121D] px-3.5 py-1.5 text-[12px] font-medium text-[#F1F5F9] transition hover:border-[#10E5A0]/45"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  restrictedSim ? "bg-[#FF6B78]" : "bg-[#10E5A0]"
                }`}
              />
              <span className="font-mono font-semibold tabular-nums text-[#70FFC0]">
                {fmtUsd(store.walletUsdcBalance)}
              </span>
              <span className="hidden text-[#64748B] sm:inline">USDC</span>
              <span className="hidden h-3 w-px bg-white/10 sm:inline" />
              <span className="hidden font-mono text-[11px] text-[#94A3B8] sm:inline">
                {shortWallet}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Bottom-Style Top Subnav */}
      <div className="border-b border-white/[0.07] bg-[#080B12] md:hidden">
        <div className="grid grid-cols-3 gap-1 px-3 py-2">
          {(
            [
              { id: "MARKETS" as const, en: "Markets", ko: "회차 마켓" },
              { id: "INVEST" as const, en: "Invest", ko: "청약하기" },
              { id: "PORTFOLIO" as const, en: "Portfolio", ko: "내 자산" },
            ] as const
          ).map((tab) => {
            const isAct = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`rounded-full py-1.5 text-[12px] font-medium transition ${
                  isAct
                    ? "bg-[#10E5A0]/15 text-[#70FFC0] shadow-[inset_0_0_0_1px_rgba(16,229,160,0.4)]"
                    : "text-[#94A3B8]"
                }`}
              >
                {t(tab.en, tab.ko)}
              </button>
            );
          })}
        </div>
      </div>

      {/* Floating Glass Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 max-w-[420px]">
          <div
            className={`flex items-center justify-between gap-3 rounded-[14px] border px-4 py-3 text-[12.5px] font-medium shadow-[0_18px_48px_rgba(0,0,0,0.7)] backdrop-blur-xl ${
              toast.type === "ok"
                ? "border-[#10E5A0]/40 bg-[#071512]/95 text-[#70FFC0]"
                : "border-[#FF6B78]/45 bg-[#190A0D]/95 text-[#FF99A2]"
            }`}
          >
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{toast.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="shrink-0 text-[11px] font-semibold opacity-75 hover:opacity-100"
            >
              {t("Close", "닫기")}
            </button>
          </div>
        </div>
      )}

      {/* ==================== MAIN CONTENT ==================== */}
      <main className="relative z-10 mx-auto max-w-[1280px] px-4 py-7 md:px-8 md:py-9">
        {/* ==================== TAB 1: MARKETS (COHORT DROPS) ==================== */}
        {activeTab === "MARKETS" && (
          <div className="space-y-8">
            {/* Hero Featured Live Drop Banner (Nano Banana 3 Busan New Port Night Photo) */}
            <section className="glass-panel relative overflow-hidden rounded-[24px]">
              <div className="relative min-h-[370px] w-full overflow-hidden">
                <img
                  src="/images/busan-port-hero.jpg"
                  alt="Busan New Port Container Terminal"
                  className="absolute inset-0 h-full w-full object-cover opacity-85"
                />
                <div
                  className="absolute inset-0"
                  style={{
                    background:
                      "linear-gradient(90deg, rgba(6,8,13,0.96) 0%, rgba(6,8,13,0.88) 48%, rgba(6,8,13,0.35) 100%)",
                  }}
                />
                <div className="relative z-10 flex flex-col justify-between gap-6 p-6 sm:p-8 lg:flex-row lg:items-end lg:p-10">
                  <div className="max-w-[620px] space-y-4">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#10E5A0]/45 bg-[#10E5A0]/15 px-3 py-1 font-mono text-[11px] font-semibold text-[#70FFC0]">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#10E5A0] animate-pulse" />
                        {t("LIVE COHORT DROP · #04", "실시간 회차 드랍 · #04")}
                      </span>
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#06080D]/75 px-3 py-1 font-mono text-[11px] tabular-nums text-[#CBD5E1]">
                        <Clock className="h-3 w-3 text-[#10E5A0]" />
                        {t("Closes in", "마감까지")}{" "}
                        {formatCountdown(Math.max(0, featuredCohort.closesInSeconds - tickSec))}
                      </span>
                    </div>

                    <h1 className="text-[28px] font-semibold leading-[1.18] tracking-[-0.025em] text-[#F8FAFC] sm:text-[38px]">
                      {t(
                        "Earn 8.00% Net APY in USDC on Verified Busan Port Ship Stores.",
                        "부산신항 외항선 실물 달러 채권으로 연 8.00% USDC 수익을 받으세요."
                      )}
                    </h1>

                    <p className="text-[14px] leading-[1.65] text-[#CBD5E1]/90">
                      {t(
                        "Short-duration 60-day USD trade receivables backed by 12 ocean liners docked at Busan New Port. Zero KRW/USD FX risk, verified against Port-MIS & Customs loading records.",
                        "부산신항에 접안한 글로벌 정기선 12척의 60일 초단기 달러 선용품 매출채권 풀입니다. 환위험 없는 100% USD 현금흐름을 Port-MIS와 관세청 적재 기록으로 검증합니다."
                      )}
                    </p>

                    <div className="flex flex-wrap items-center gap-2 pt-1 text-[11.5px] font-medium text-[#CBD5E1]">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.05] px-3 py-1">
                        <ShieldCheck className="h-3.5 w-3.5 text-[#10E5A0]" />
                        Port-MIS Verified
                      </span>
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.05] px-3 py-1">
                        <Check className="h-3.5 w-3.5 text-[#10E5A0]" />
                        Customs Loaded
                      </span>
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.05] px-3 py-1">
                        <Ship className="h-3.5 w-3.5 text-[#5B9BFF]" />
                        Tier-1 Liners {featuredCohort.tier1LinerSharePct}%
                      </span>
                    </div>
                  </div>

                  {/* Right Hero Live Subscription Metric Card */}
                  <div className="w-full shrink-0 rounded-[18px] border border-white/[0.12] bg-[#080C15]/90 p-5 backdrop-blur-xl lg:w-[350px]">
                    <div className="flex items-baseline justify-between">
                      <div>
                        <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#94A3B8]">
                          {t("Target Net APY (Est.)", "목표 순수익률 (추정)")}
                        </div>
                        <div className="mt-1 font-mono text-[38px] font-semibold leading-none tracking-[-0.03em] tabular-nums text-[#10E5A0] ambient-emerald-text">
                          {featuredCohort.waterfall.netInvestorApyPct.toFixed(2)}%
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[11px] text-[#94A3B8]">{t("Duration", "만기")}</div>
                        <div className="mt-1 font-mono text-[22px] font-semibold tabular-nums text-white">
                          {featuredCohort.tenorDays}D
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-between text-[11.5px] text-[#94A3B8]">
                      <span>vs US Treasury RWA ({BENCHMARK_YIELDS.usTreasuryRwaPct}%)</span>
                      <span className="font-mono font-semibold text-[#70FFC0]">+447 bps</span>
                    </div>

                    {/* Fill Progress */}
                    <div className="mt-4">
                      <div className="flex items-center justify-between font-mono text-[11.5px] tabular-nums">
                        <span className="font-semibold text-[#F1F5F9]">
                          {fmtCompactUsd(featuredCohort.raisedUsd)}{" "}
                          <span className="font-normal text-[#64748B]">
                            / {fmtCompactUsd(featuredCohort.targetUsd)}
                          </span>
                        </span>
                        <span className="font-semibold text-[#70FFC0]">
                          {Math.round((featuredCohort.raisedUsd / featuredCohort.targetUsd) * 100)}%{" "}
                          {t("Filled", "모집")}
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-white/[0.08]">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#10E5A0] to-[#5B9BFF] transition-all duration-500"
                          style={{
                            width: `${Math.min(
                              100,
                              (featuredCohort.raisedUsd / featuredCohort.targetUsd) * 100
                            )}%`,
                          }}
                        />
                      </div>
                      <div className="mt-1.5 flex items-center justify-between text-[11px] text-[#64748B]">
                        <span>
                          {featuredCohort.participantsCount} {t("global investors", "글로벌 참여자")}
                        </span>
                        <span>
                          {t("Remaining", "잔여")}{" "}
                          {fmtCompactUsd(featuredCohort.targetUsd - featuredCohort.raisedUsd)}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleOpenCohort(featuredCohort.id)}
                      className="mt-5 flex w-full items-center justify-center gap-2 rounded-[12px] bg-[#10E5A0] py-3.5 text-[13.5px] font-semibold text-[#042317] shadow-[0_0_28px_rgba(16,229,160,0.25)] transition hover:brightness-110 active:scale-[0.99]"
                    >
                      <span>{t("Subscribe to Cohort #04", "Cohort #04 청약하기")}</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* Open & Upcoming Cohort Drops */}
            <section className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h2 className="text-[20px] font-semibold tracking-[-0.02em] text-[#F1F5F9]">
                    {t("Active & Upcoming Cohort Drops", "진행 중 · 예정 회차 드랍")}
                  </h2>
                  <p className="mt-0.5 text-[13px] text-[#94A3B8]">
                    {t(
                      "Bi-weekly fixed-maturity maritime receivable pools. Subscribe during the 48-hour window and redeem USDC automatically at maturity.",
                      "격주 화요일 열리는 정기 회차 청약 상품입니다. 48시간 청약 후 만기 시 원리금이 USDC로 자동 정산됩니다."
                    )}
                  </p>
                </div>
                <span className="font-mono text-[11px] text-[#64748B]">
                  {t("Min ticket $500 USDC · Auto-Rollover +0.35%p", "최소 $500 USDC · 자동 재예치 +0.35%p")}
                </span>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                {[...liveCohorts, ...upcomingCohorts].map((c) => {
                  const pct = Math.min(100, Math.round((c.raisedUsd / c.targetUsd) * 100));
                  const isLive = c.status === "LIVE";
                  const isNotified = store.notifyCohortIds.includes(c.id);
                  return (
                    <div
                      key={c.id}
                      className={`glass-panel flex flex-col justify-between rounded-[18px] p-5 transition hover:border-white/[0.16] ${
                        isLive ? "" : "opacity-90"
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] font-semibold ${
                                isLive
                                  ? "border-[#10E5A0]/40 bg-[#10E5A0]/12 text-[#70FFC0]"
                                  : "border-[#5B9BFF]/35 bg-[#5B9BFF]/10 text-[#AAC7FF]"
                              }`}
                            >
                              {isLive && <span className="h-1.5 w-1.5 rounded-full bg-[#10E5A0]" />}
                              {c.portHub} · {c.tokenSymbol}
                            </span>
                            <span className="text-[11.5px] text-[#94A3B8]">
                              {t(c.openScheduleLabelEn, c.openScheduleLabelKo)}
                            </span>
                          </div>
                          <span className="font-mono text-[12px] font-semibold text-[#CBD5E1]">
                            {c.tenorDays}D
                          </span>
                        </div>

                        <h3 className="mt-3 text-[17px] font-semibold text-[#F1F5F9]">
                          {t(c.titleEn, c.titleKo)}
                        </h3>
                        <p className="mt-1 text-[12.5px] leading-[1.55] text-[#94A3B8]">
                          {t(c.subtitleEn, c.subtitleKo)}
                        </p>

                        <div className="mt-4 grid grid-cols-3 gap-3 rounded-[12px] border border-white/[0.06] bg-[#070A11] p-3.5 font-mono">
                          <div>
                            <div className="font-sans text-[10.5px] text-[#64748B]">
                              {t("Target APY", "목표 연수익")}
                            </div>
                            <div className="mt-0.5 text-[18px] font-semibold tabular-nums text-[#70FFC0]">
                              {c.waterfall.netInvestorApyPct.toFixed(2)}%
                            </div>
                          </div>
                          <div>
                            <div className="font-sans text-[10.5px] text-[#64748B]">
                              {t("Pool Cap", "모집 한도")}
                            </div>
                            <div className="mt-0.5 text-[16px] font-semibold tabular-nums text-[#F1F5F9]">
                              {fmtCompactUsd(c.targetUsd)}
                            </div>
                          </div>
                          <div>
                            <div className="font-sans text-[10.5px] text-[#64748B]">
                              {t("Tier-1 Share", "Tier-1 비중")}
                            </div>
                            <div className="mt-0.5 text-[16px] font-semibold tabular-nums text-[#AAC7FF]">
                              {c.tier1LinerSharePct}%
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="mt-4">
                        {isLive ? (
                          <>
                            <div className="mb-3">
                              <div className="flex justify-between font-mono text-[11px] text-[#94A3B8]">
                                <span>
                                  {fmtCompactUsd(c.raisedUsd)} / {fmtCompactUsd(c.targetUsd)}
                                </span>
                                <span className="font-semibold text-[#70FFC0]">{pct}%</span>
                              </div>
                              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.07]">
                                <div
                                  className="h-full rounded-full bg-[#10E5A0]"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleOpenCohort(c.id)}
                              className="flex w-full items-center justify-center gap-1.5 rounded-[11px] border border-[#10E5A0]/40 bg-[#10E5A0]/12 py-2.5 text-[13px] font-semibold text-[#70FFC0] transition hover:bg-[#10E5A0] hover:text-[#042317]"
                            >
                              {t("Inspect Vessels & Subscribe", "기초 선박 보기 · 청약하기")}
                              <ArrowRight className="h-3.5 w-3.5" />
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleNotify(c.id)}
                            className={`flex w-full items-center justify-center gap-1.5 rounded-[11px] border py-2.5 text-[12.5px] font-semibold transition ${
                              isNotified
                                ? "border-[#10E5A0]/40 bg-[#10E5A0]/10 text-[#70FFC0]"
                                : "border-white/[0.1] bg-white/[0.03] text-[#CBD5E1] hover:border-white/25 hover:text-white"
                            }`}
                          >
                            {isNotified ? (
                              <>
                                <BellRing className="h-3.5 w-3.5" />
                                {t("Drop Alert Enabled", "오픈 알림 설정됨")}
                              </>
                            ) : (
                              <>
                                <Bell className="h-3.5 w-3.5" />
                                {t("Notify Me When Open", "회차 오픈 알림 받기")}
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Global Maritime Corridor Visual + Settled Track Record */}
            <section className="grid gap-6 lg:grid-cols-12">
              <div className="glass-panel relative overflow-hidden rounded-[20px] lg:col-span-7">
                <img
                  src="/images/maritime-corridor-map.jpg"
                  alt="Busan to Singapore to Rotterdam Maritime Corridor"
                  className="h-[260px] w-full object-cover opacity-85"
                />
                <div
                  className="absolute inset-0"
                  style={{
                    background:
                      "linear-gradient(180deg, rgba(6,8,13,0.18) 0%, rgba(6,8,13,0.88) 80%, rgba(6,8,13,0.98) 100%)",
                  }}
                />
                <div className="absolute inset-x-6 bottom-5">
                  <div className="inline-flex items-center gap-1.5 font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#70FFC0]">
                    <Globe className="h-3.5 w-3.5" />
                    {t("GLOBAL MARITIME CORRIDOR · BUSAN PILOT #1", "글로벌 항만 확장 · 부산 1호 허브")}
                  </div>
                  <h3 className="mt-1 text-[18px] font-semibold text-[#F1F5F9]">
                    {t(
                      "Starting at Busan (24.88M TEU) → Expanding to Singapore & Rotterdam",
                      "부산항(연 2,488만 TEU) 1호 검증 → 싱가포르 · 로테르담 5대 항만 직결"
                    )}
                  </h3>
                  <p className="mt-1 text-[12px] text-[#94A3B8]">
                    {t(
                      "Same Port-API + Customs verification engine replicates seamlessly across MPA Oceans-X and Rotterdam GDSC.",
                      "부산 Port-MIS·관세청 검증 엔진을 싱가포르 MPA Oceans-X 및 로테르담 GDSC로 그대로 복제합니다."
                    )}
                  </p>
                </div>
              </div>

              <div className="glass-panel flex flex-col justify-between rounded-[20px] p-5 lg:col-span-5">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#70FFC0]">
                      {t("SETTLED COHORTS (DEMO TRACK RECORD)", "만기 정시 상환 기록 (시연)")}
                    </span>
                    <span className="font-mono text-[11px] text-[#94A3B8]">0% Default</span>
                  </div>
                  <div className="mt-3 space-y-2.5">
                    {settledCohorts.map((sc) => (
                      <div
                        key={sc.id}
                        className="flex items-center justify-between rounded-[12px] border border-white/[0.06] bg-[#080C14] px-4 py-3"
                      >
                        <div>
                          <div className="text-[13px] font-semibold text-[#F1F5F9]">
                            {t(sc.titleEn, sc.titleKo)}
                          </div>
                          <div className="mt-0.5 font-mono text-[11px] text-[#64748B]">
                            {fmtCompactUsd(sc.raisedUsd)} · 100% Filled · {sc.tenorDays}D
                          </div>
                        </div>
                        <div className="text-right font-mono">
                          <div className="text-[14px] font-semibold text-[#70FFC0]">
                            {sc.realizedApyPct?.toFixed(2)}%
                          </div>
                          <div className="text-[10px] text-[#64748B]">
                            {t("Repaid", "상환 완료")}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                <p className="mt-3 text-[11px] text-[#64748B]">
                  {t(
                    "Illustrative cohort performance for hackathon demonstration. Target APY is estimated and subject to liner credit risk.",
                    "해커톤 시연용 예시 회차 기록입니다. 목표 수익률은 추정치이며 선사 신용위험이 존재합니다."
                  )}
                </p>
              </div>
            </section>
          </div>
        )}

        {/* ==================== TAB 2: INVEST (VESSEL PORTFOLIO + SUBSCRIPTION TICKET) ==================== */}
        {activeTab === "INVEST" && (
          <div className="grid items-start gap-7 lg:grid-cols-12">
            {/* Left 7 cols: Cohort Selector + Yield Waterfall + Underlying Verified Vessels */}
            <div className="space-y-6 lg:col-span-7">
              {/* Live Cohort Switcher Chips */}
              <div className="flex flex-wrap items-center gap-2">
                {liveCohorts.map((c) => {
                  const isSel = c.id === selectedCohort.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSelectedCohortId(c.id)}
                      className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-[12px] font-semibold transition ${
                        isSel
                          ? "border-[#10E5A0]/50 bg-[#10E5A0]/12 text-[#70FFC0]"
                          : "border-white/[0.08] bg-[#0B0F18] text-[#94A3B8] hover:text-white"
                      }`}
                    >
                      <span>{c.tokenSymbol}</span>
                      <span className="font-mono">{c.waterfall.netInvestorApyPct.toFixed(2)}%</span>
                      <span className="text-[#64748B]">· {c.tenorDays}D</span>
                    </button>
                  );
                })}
              </div>

              {/* Cohort Overview & Real Yield Waterfall */}
              <section className="glass-panel rounded-[20px] p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="font-mono text-[11px] font-semibold text-[#70FFC0]">
                      {selectedCohort.portHub} HUB · {selectedCohort.tokenSymbol} ·{" "}
                      {selectedCohort.tenorDays} DAYS
                    </div>
                    <h1 className="mt-1 text-[23px] font-semibold tracking-[-0.02em] text-[#F1F5F9]">
                      {t(selectedCohort.titleEn, selectedCohort.titleKo)}
                    </h1>
                    <p className="mt-1 text-[13px] text-[#94A3B8]">
                      {t(selectedCohort.subtitleEn, selectedCohort.subtitleKo)}
                    </p>
                  </div>
                </div>

                {/* Clean Yield Waterfall Strip */}
                <div className="mt-5 rounded-[14px] border border-white/[0.07] bg-[#070A11] p-4">
                  <div className="mb-3 flex items-center justify-between text-[11.5px]">
                    <span className="font-medium text-[#CBD5E1]">
                      {t("Transparent Yield Breakdown (Estimated Annualized)", "투명한 수익률 분해 (연율화 추정)")}
                    </span>
                    <span className="font-mono text-[#70FFC0]">
                      Net {selectedCohort.waterfall.netInvestorApyPct.toFixed(2)}% APY
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 font-mono text-[11.5px] sm:grid-cols-5">
                    <div className="rounded-[10px] bg-white/[0.04] p-2.5">
                      <div className="font-sans text-[10px] text-[#64748B]">
                        {t("Gross Invoice", "채권 총수익")}
                      </div>
                      <div className="mt-1 font-semibold text-[#F1F5F9]">
                        {selectedCohort.waterfall.grossAssetYieldPct.toFixed(2)}%
                      </div>
                    </div>
                    <div className="rounded-[10px] bg-white/[0.03] p-2.5">
                      <div className="font-sans text-[10px] text-[#64748B]">
                        {t("Loss Reserve", "대손 적립")}
                      </div>
                      <div className="mt-1 font-semibold text-[#94A3B8]">
                        -{selectedCohort.waterfall.lossReservePct.toFixed(2)}%
                      </div>
                    </div>
                    <div className="rounded-[10px] bg-white/[0.03] p-2.5">
                      <div className="font-sans text-[10px] text-[#64748B]">
                        {t("SPV · FX · Ops", "SPV·외환·검증")}
                      </div>
                      <div className="mt-1 font-semibold text-[#94A3B8]">
                        -{selectedCohort.waterfall.opsAndFxCostPct.toFixed(2)}%
                      </div>
                    </div>
                    <div className="rounded-[10px] bg-white/[0.03] p-2.5">
                      <div className="font-sans text-[10px] text-[#64748B]">
                        {t("Platform Fee", "플랫폼 수수료")}
                      </div>
                      <div className="mt-1 font-semibold text-[#94A3B8]">
                        -{selectedCohort.waterfall.protocolFeePct.toFixed(2)}%
                      </div>
                    </div>
                    <div className="rounded-[10px] border border-[#10E5A0]/35 bg-[#10E5A0]/10 p-2.5">
                      <div className="font-sans text-[10px] text-[#70FFC0]">
                        {t("Investor Net", "투자자 순수익")}
                      </div>
                      <div className="mt-1 font-semibold text-[#10E5A0]">
                        {selectedCohort.waterfall.netInvestorApyPct.toFixed(2)}%
                      </div>
                    </div>
                  </div>
                </div>
              </section>

              {/* Underlying Verified Vessels Table */}
              <section className="glass-panel rounded-[20px] p-6">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-[16px] font-semibold text-[#F1F5F9]">
                      {t("Verified Underlying Ship-Stores Receivables", "기초 선박 실물 채권 목록")}
                    </h2>
                    <p className="mt-0.5 text-[12px] text-[#64748B]">
                      {t(
                        "Every invoice is cross-checked against Port-MIS vessel calls, Customs permits, and signed Captain Delivery Receipts.",
                        "모든 인보이스는 Port-MIS 입출항 기록, 관세청 적재허가, 선장 인수증으로 3중 교차검증되었습니다."
                      )}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#10E5A0]/30 bg-[#10E5A0]/10 px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-[#70FFC0]">
                    <ShieldCheck className="h-3 w-3" /> 100% Port-MIS Matched
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[12px]">
                    <thead>
                      <tr className="border-b border-white/[0.07] font-mono text-[10.5px] uppercase text-[#64748B]">
                        <th className="py-2.5 pr-3">{t("Vessel / Liner", "선박 / 선사")}</th>
                        <th className="py-2.5 pr-3">{t("Category", "품목")}</th>
                        <th className="py-2.5 pr-3 text-right">{t("Invoice", "채권액")}</th>
                        <th className="py-2.5 pr-3 text-right">{t("Holdback", "보류금")}</th>
                        <th className="py-2.5 text-right">{t("Status", "검증")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.04]">
                      {selectedCohort.vessels.map((v) => (
                        <tr key={v.id} className="hover:bg-white/[0.02]">
                          <td className="py-3 pr-3">
                            <div className="font-semibold text-[#F1F5F9]">{v.vesselName}</div>
                            <div className="font-mono text-[10.5px] text-[#64748B]">
                              {v.liner} · {v.imoNumber}
                            </div>
                          </td>
                          <td className="py-3 pr-3">
                            <div className="text-[#CBD5E1]">{v.category}</div>
                            <div className="text-[10.5px] text-[#64748B]">{v.berth}</div>
                          </td>
                          <td className="py-3 pr-3 text-right font-mono font-semibold tabular-nums text-[#F1F5F9]">
                            {fmtUsd(v.invoiceUsd)}
                          </td>
                          <td className="py-3 pr-3 text-right font-mono tabular-nums text-[#94A3B8]">
                            {v.holdbackPct}%
                          </td>
                          <td className="py-3 text-right">
                            <span className="inline-flex items-center gap-1 rounded-full border border-[#10E5A0]/30 bg-[#10E5A0]/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#70FFC0]">
                              ✓ Port-MIS
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>

            {/* Right 5 cols: Sticky Real Subscription Ticket */}
            <aside className="lg:sticky lg:top-20 lg:col-span-5">
              <div className="glass-panel emerald-glow rounded-[22px] p-6">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#70FFC0]">
                      {t("SUBSCRIBE IN USDC", "USDC 회차 청약")}
                    </div>
                    <h2 className="mt-1 text-[20px] font-semibold text-[#F1F5F9]">
                      {selectedCohort.tokenSymbol} · {selectedCohort.tenorDays}D
                    </h2>
                  </div>
                  <div className="text-right font-mono">
                    <div className="text-[24px] font-semibold tabular-nums text-[#10E5A0]">
                      {calc.effectiveApyPct.toFixed(2)}%
                    </div>
                    <div className="text-[10px] text-[#94A3B8]">
                      {autoRollover
                        ? t("Incl. +0.35% Rollover", "자동 재예치 +0.35% 포함")
                        : t("Target Net APY", "목표 연수익률")}
                    </div>
                  </div>
                </div>

                <form onSubmit={handleSubscribe} className="mt-5 space-y-4">
                  {/* USDC Amount Input */}
                  <div>
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="text-[#94A3B8]">{t("Subscription Amount", "청약 금액")}</span>
                      <span className="font-mono text-[11.5px] tabular-nums text-[#94A3B8]">
                        {t("Balance", "보유 잔액")}:{" "}
                        <strong className="text-[#F1F5F9]">
                          {fmtUsd(store.walletUsdcBalance)} USDC
                        </strong>
                      </span>
                    </div>
                    <div className="mt-2 flex items-center rounded-[12px] border border-white/[0.1] bg-[#06080D] px-4 py-3 focus-within:border-[#10E5A0]/55">
                      <span className="font-mono text-[15px] text-[#64748B]">$</span>
                      <input
                        type="number"
                        min={selectedCohort.minTicketUsd}
                        max={store.walletUsdcBalance}
                        step={100}
                        value={investAmount}
                        onChange={(e) => setInvestAmount(Number(e.target.value))}
                        className="w-full bg-transparent text-right font-mono text-[22px] font-semibold tabular-nums text-[#F1F5F9] focus:outline-none"
                      />
                      <span className="ml-2 shrink-0 font-mono text-[12px] font-semibold text-[#94A3B8]">
                        USDC
                      </span>
                    </div>
                    <div className="mt-2 grid grid-cols-4 gap-1.5">
                      {[1000, 5000, 10000, 25000].map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => setInvestAmount(Math.min(v, store.walletUsdcBalance))}
                          className={`rounded-[9px] border py-1.5 font-mono text-[11.5px] font-medium transition ${
                            investAmount === v
                              ? "border-[#10E5A0]/45 bg-[#10E5A0]/12 text-[#70FFC0]"
                              : "border-white/[0.07] bg-[#0D111A] text-[#94A3B8] hover:text-white"
                          }`}
                        >
                          {fmtCompactUsd(v)}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Live Payout & Benchmark Comparison Box */}
                  <div className="space-y-2.5 rounded-[14px] border border-white/[0.07] bg-[#070B13] p-4">
                    <div className="flex items-baseline justify-between">
                      <span className="text-[12px] text-[#94A3B8]">
                        {t(
                          `Est. Payout in ${selectedCohort.tenorDays} Days`,
                          `${selectedCohort.tenorDays}일 만기 예상 수령액`
                        )}
                      </span>
                      <span className="font-mono text-[21px] font-semibold tabular-nums text-[#F1F5F9]">
                        {fmtUsd(calc.totalPayoutUsd, 2)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="text-[#64748B]">{t("Net USDC Interest", "순 이자 수익")}</span>
                      <span className="font-mono font-semibold text-[#70FFC0]">
                        +{fmtUsd(calc.netYieldUsd, 2)} USDC
                      </span>
                    </div>
                    <div className="h-px bg-white/[0.06]" />
                    <div className="flex items-center justify-between text-[11.5px] text-[#94A3B8]">
                      <span>vs US Treasury RWA ({BENCHMARK_YIELDS.usTreasuryRwaPct}%)</span>
                      <span className="font-mono font-semibold text-[#70FFC0]">
                        +{fmtUsd(calc.spreadOverTreasuryUsd, 2)} {t("extra", "추가")}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11.5px] text-[#94A3B8]">
                      <span>vs Maple syrupUSDC ({BENCHMARK_YIELDS.mapleSyrupUsdcPct}%)</span>
                      <span className="font-mono font-semibold text-[#AAC7FF]">
                        +{fmtUsd(calc.spreadOverMapleUsd, 2)} {t("extra", "추가")}
                      </span>
                    </div>
                  </div>

                  {/* Auto-Rollover Loyalty Boost Toggle */}
                  <label className="flex cursor-pointer items-center justify-between gap-3 rounded-[13px] border border-[#10E5A0]/25 bg-[#10E5A0]/[0.05] px-4 py-3">
                    <div>
                      <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[#F1F5F9]">
                        <Sparkles className="h-3.5 w-3.5 text-[#10E5A0]" />
                        {t("Auto-Rollover at Maturity", "만기 자동 재예치")}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#94A3B8]">
                        {t(
                          "Priority allocation into next drop + 0.35%p APY boost",
                          "다음 회차 우선 배정 + 연 0.35%p 우대 수익"
                        )}
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={autoRollover}
                      onChange={(e) => setAutoRollover(e.target.checked)}
                      className="h-4 w-4 accent-[#10E5A0]"
                    />
                  </label>

                  {/* Eligibility Quiet Status */}
                  <div className="flex items-center justify-between rounded-[11px] border border-white/[0.06] bg-[#080C14] px-3.5 py-2.5 text-[11.5px]">
                    <span className="text-[#94A3B8]">{t("Investor Eligibility", "투자자 적격 확인")}</span>
                    <span
                      className={`font-mono font-semibold ${
                        restrictedSim ? "text-[#FF8A95]" : "text-[#70FFC0]"
                      }`}
                    >
                      {restrictedSim
                        ? t("Restricted (US/KR)", "제한 관할 (US/KR)")
                        : t("Verified (Non-US/KR) ✓", "적격 인증 완료 ✓")}
                    </span>
                  </div>

                  {/* Primary CTA */}
                  <button
                    type="submit"
                    disabled={busy || selectedCohort.status !== "LIVE"}
                    className="flex w-full items-center justify-center gap-2 rounded-[12px] bg-[#10E5A0] py-3.5 text-[14px] font-semibold text-[#042317] shadow-[0_0_28px_rgba(16,229,160,0.24)] transition hover:brightness-110 active:scale-[0.99] disabled:opacity-40"
                  >
                    <span>
                      {t(
                        `Subscribe ${fmtUsd(investAmount)} USDC`,
                        `${fmtUsd(investAmount)} USDC 청약 확정`
                      )}
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </form>

                <p className="mt-3 text-center text-[10.5px] leading-[1.5] text-[#64748B]">
                  {t(
                    "Fixed-term receivables note backed by verified ocean-liner invoices. Non-deposit-insured; credit & settlement delay risks apply.",
                    "외항선 선용품 매출채권 기반 단기 상품이며 예금자보호 대상이 아닙니다. 선사 신용 및 정산 지연 위험이 존재합니다."
                  )}
                </p>
              </div>
            </aside>
          </div>
        )}

        {/* ==================== TAB 3: PORTFOLIO (HOLDINGS, VOYAGE TRACKER & USDC CLAIM) ==================== */}
        {activeTab === "PORTFOLIO" && (
          <div className="space-y-7">
            {/* Clean 3-Card Portfolio Summary */}
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="glass-panel rounded-[18px] p-5">
                <div className="text-[12px] text-[#94A3B8]">{t("Active Principal", "운용 중 원금")}</div>
                <div className="mt-1.5 font-mono text-[30px] font-semibold tabular-nums text-[#F1F5F9]">
                  {fmtUsd(portfolioStats.activePrincipal, 2)}
                </div>
                <div className="mt-1 text-[11.5px] text-[#64748B]">
                  {t("Across verified Busan Port cohorts", "검증된 부산항 회차 분산 운용")}
                </div>
              </div>

              <div className="glass-panel rounded-[18px] border-[#10E5A0]/25 p-5">
                <div className="text-[12px] text-[#94A3B8]">{t("Accrued Net Yield", "누적 발생 이자")}</div>
                <div className="mt-1.5 font-mono text-[30px] font-semibold tabular-nums text-[#10E5A0]">
                  +{fmtUsd(portfolioStats.accruedYield, 2)}
                </div>
                <div className="mt-1 text-[11.5px] text-[#70FFC0]/80">
                  {t("Accruing daily in USDC", "USDC 기준 매일 자동 적립")}
                </div>
              </div>

              <div className="glass-panel rounded-[18px] p-5">
                <div className="text-[12px] text-[#94A3B8]">{t("Available Wallet Balance", "청약 가능 지갑 잔액")}</div>
                <div className="mt-1.5 font-mono text-[30px] font-semibold tabular-nums text-[#F1F5F9]">
                  {fmtUsd(store.walletUsdcBalance, 2)}
                </div>
                <div className="mt-1 flex items-center justify-between text-[11.5px] text-[#64748B]">
                  <span className="font-mono">{shortWallet}</span>
                  <button
                    type="button"
                    onClick={() => setActiveTab("MARKETS")}
                    className="font-semibold text-[#70FFC0] hover:underline"
                  >
                    {t("Browse Drops →", "회차 보기 →")}
                  </button>
                </div>
              </div>
            </div>

            {/* Positions List with Voyage Milestone Tracker */}
            <section className="space-y-4">
              <h2 className="text-[19px] font-semibold text-[#F1F5F9]">
                {t("My Cohort Positions & Vessel Milestones", "내 보유 회차 및 선박 정산 트래커")}
              </h2>

              <div className="space-y-4">
                {store.positions.map((pos) => {
                  const isClaimable = pos.status === "MATURED_CLAIMABLE";
                  const isClaimed = pos.status === "CLAIMED";
                  const stepIdx =
                    pos.voyageStage === "LINER_PAID"
                      ? 2
                      : pos.voyageStage === "AT_SEA_ACCRUING"
                      ? 1
                      : 0;
                  return (
                    <div
                      key={pos.id}
                      className={`glass-panel rounded-[20px] p-6 ${
                        isClaimable ? "border-[#10E5A0]/45 emerald-glow" : ""
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-full border border-white/12 bg-white/[0.05] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#F1F5F9]">
                              {pos.tokenSymbol}
                            </span>
                            <span
                              className={`rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] font-semibold ${
                                isClaimable
                                  ? "border-[#10E5A0]/45 bg-[#10E5A0]/15 text-[#70FFC0]"
                                  : isClaimed
                                  ? "border-white/10 bg-white/[0.04] text-[#94A3B8]"
                                  : "border-[#5B9BFF]/35 bg-[#5B9BFF]/12 text-[#AAC7FF]"
                              }`}
                            >
                              {isClaimable
                                ? t("Matured · Ready to Claim", "만기 도래 · 원리금 수령 가능")
                                : isClaimed
                                ? t("Settled & Claimed", "원리금 수령 완료")
                                : t(`Active · Day ${pos.daysElapsed}/${pos.tenorDays}`, `운용 중 · ${pos.daysElapsed}/${pos.tenorDays}일차`)}
                            </span>
                            <span className="font-mono text-[11px] text-[#64748B]">
                              {t("Maturity", "만기")} {pos.maturityDate}
                            </span>
                          </div>
                          <h3 className="mt-2 text-[17px] font-semibold text-[#F1F5F9]">
                            {t(pos.titleEn, pos.titleKo)}
                          </h3>
                          <div className="mt-1 flex items-center gap-2 text-[12px] text-[#94A3B8]">
                            <Ship className="h-3.5 w-3.5 text-[#10E5A0]" />
                            <span>
                              {t("Lead Vessel:", "대표 선박:")}{" "}
                              <strong className="text-[#E1E2EA]">{pos.leadVessel}</strong> ({pos.leadImo})
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-6 font-mono">
                          <div>
                            <div className="font-sans text-[11px] text-[#64748B]">
                              {t("Principal", "예치 원금")}
                            </div>
                            <div className="mt-0.5 text-[18px] font-semibold tabular-nums text-[#F1F5F9]">
                              {fmtUsd(pos.principalUsd)}
                            </div>
                          </div>
                          <div>
                            <div className="font-sans text-[11px] text-[#64748B]">
                              {t("APY", "연 수익률")}
                            </div>
                            <div className="mt-0.5 text-[18px] font-semibold tabular-nums text-[#70FFC0]">
                              {pos.apyPct.toFixed(2)}%
                            </div>
                          </div>
                          <div>
                            <div className="font-sans text-[11px] text-[#64748B]">
                              {isClaimable || isClaimed
                                ? t("Realized Yield", "확정 이자")
                                : t("Est. Maturity Yield", "예상 만기 이자")}
                            </div>
                            <div className="mt-0.5 text-[18px] font-semibold tabular-nums text-[#10E5A0]">
                              +{fmtUsd(isClaimable || isClaimed ? pos.accruedYieldUsd : pos.expectedYieldUsd, 2)}
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* 3-Step Voyage & Settlement Progress Bar */}
                      <div className="mt-5 grid gap-2 sm:grid-cols-3">
                        {[
                          { en: "1. Loaded at Busan (Port-MIS ✓)", ko: "1. 부산항 적재 완료 (Port-MIS ✓)" },
                          { en: "2. At Sea · Accruing Daily Yield", ko: "2. 항해 중 · 일일 이자 적립" },
                          { en: "3. Liner Paid · USDC Distributed", ko: "3. 선사 상환 · USDC 정산 완료" },
                        ].map((st, idx) => {
                          const reached = idx <= stepIdx;
                          return (
                            <div
                              key={idx}
                              className={`rounded-[10px] border px-3 py-2 text-[11.5px] font-medium ${
                                reached
                                  ? "border-[#10E5A0]/30 bg-[#10E5A0]/[0.07] text-[#70FFC0]"
                                  : "border-white/[0.06] bg-[#080B12] text-[#64748B]"
                              }`}
                            >
                              {t(st.en, st.ko)}
                            </div>
                          );
                        })}
                      </div>

                      {/* Bottom Controls: Claim or Auto-Rollover Toggle */}
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-4">
                        <span className="font-mono text-[11px] text-[#64748B]">
                          Receipt Tx: {pos.txHash.slice(0, 14)}...{pos.txHash.slice(-6)}
                        </span>

                        {isClaimable ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleClaim(pos)}
                            className="inline-flex items-center gap-2 rounded-[10px] bg-[#10E5A0] px-5 py-2.5 text-[13px] font-semibold text-[#042317] shadow-[0_0_22px_rgba(16,229,160,0.28)] transition hover:brightness-110"
                          >
                            {t(
                              `Claim ${fmtUsd(pos.principalUsd + pos.accruedYieldUsd, 2)} USDC`,
                              `${fmtUsd(pos.principalUsd + pos.accruedYieldUsd, 2)} USDC 수령하기`
                            )}
                            <ArrowUpRight className="h-4 w-4" />
                          </button>
                        ) : !isClaimed ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleToggleRollover(pos.id)}
                            className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-[12px] font-semibold transition ${
                              pos.autoRollover
                                ? "border-[#10E5A0]/45 bg-[#10E5A0]/12 text-[#70FFC0]"
                                : "border-white/[0.1] bg-white/[0.03] text-[#94A3B8] hover:text-white"
                            }`}
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            {pos.autoRollover
                              ? t("Auto-Rollover ON (+0.35%p)", "자동 재예치 ON (+0.35%p)")
                              : t("Enable Auto-Rollover (+0.35%p)", "자동 재예치 켜기 (+0.35%p)")}
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[#70FFC0]">
                            <CheckCircle2 className="h-4 w-4" />
                            {t("Transferred to Wallet", "지갑 이체 완료")}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}
      </main>

      {/* ==================== MINIMAL PRODUCT FOOTER (Developer/Judge Sandbox Tucked Cleanly Aside) ==================== */}
      <footer className="mt-14 border-t border-white/[0.06] bg-[#05070B]/85">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-3 px-4 py-5 text-[11.5px] text-[#64748B] md:px-8">
          <span>
            {t(
              "PortYield · Offshore SPV Maritime Receivables · Non-US / Non-KR / Non-SG Retail Only · Hackathon Demo",
              "PortYield · 역외 SPV 해양 매출채권 RWA · 비미국·비한국·비싱가포르 리테일 전용 · 해커톤 데모"
            )}
          </span>
          <Link
            href="/sandbox"
            className="inline-flex items-center gap-1 font-mono text-[11px] text-[#94A3B8] transition hover:text-[#70FFC0]"
          >
            {t("Protocol Audit & Port-MIS Sandbox", "심사위원용 검증 샌드박스 (Port-MIS · Solana)")}
            <ArrowUpRight className="h-3 w-3" />
          </Link>
        </div>
      </footer>

      {/* ==================== CLEAN WALLET MODAL ==================== */}
      {walletModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
          onClick={(e) => {
            if (e.target === e.currentTarget) setWalletModalOpen(false);
          }}
        >
          <div className="w-full max-w-[420px] rounded-[22px] border border-white/[0.12] bg-[#0B0F18] p-6 text-[#F1F5F9] shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[15px] font-semibold">
                <Wallet className="h-4 w-4 text-[#10E5A0]" />
                {t("Connected Solana Wallet", "연결된 Solana 지갑")}
              </div>
              <button
                type="button"
                onClick={() => setWalletModalOpen(false)}
                className="flex h-7 w-7 items-center justify-center rounded-full border border-white/10 text-[#94A3B8] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 rounded-[14px] border border-white/[0.08] bg-[#06080D] p-4 font-mono">
              <div className="text-[11px] text-[#64748B]">Phantom · Solana Demo Wallet</div>
              <div className="mt-1 truncate text-[12.5px] text-[#CBD5E1]">{store.walletAddress}</div>
              <div className="mt-3 text-[24px] font-semibold tabular-nums text-[#70FFC0]">
                {fmtUsd(store.walletUsdcBalance, 2)} USDC
              </div>
            </div>

            <div className="mt-4 rounded-[14px] border border-white/[0.07] bg-[#080C14] p-3.5 text-[12px]">
              <div className="flex items-center justify-between">
                <span className="text-[#94A3B8]">{t("Jurisdiction Mode", "관할 인증 테스트")}</span>
                <button
                  type="button"
                  onClick={() => setRestrictedSim((v) => !v)}
                  className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold ${
                    restrictedSim
                      ? "bg-[#FF6B78]/15 text-[#FF8A95]"
                      : "bg-[#10E5A0]/15 text-[#70FFC0]"
                  }`}
                >
                  {restrictedSim ? "US/KR Restricted" : "EU/APAC Verified ✓"}
                </button>
              </div>
              <p className="mt-1.5 text-[11px] text-[#64748B]">
                {t(
                  "Toggle to test Solana SAS jurisdiction gating during subscription.",
                  "전환하면 청약 시 Solana SAS 관할 차단(US/KR)을 직접 테스트할 수 있습니다."
                )}
              </p>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={handleResetDemo}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-[11px] border border-white/[0.1] bg-white/[0.04] py-2.5 text-[12.5px] font-semibold text-[#CBD5E1] transition hover:border-white/25 hover:text-white"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {t("Reset Demo Wallet ($50,000 USDC)", "데모 지갑 초기화 ($50,000 USDC)")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
