"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Anchor,
  ArrowRight,
  ArrowUpRight,
  Bell,
  BellRing,
  Check,
  CheckCircle2,
  Download,
  RefreshCw,
  ShieldCheck,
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

const STORAGE_KEY = "portyield_v2_store_cache";

function fmtUsd(v: number, digits = 0): string {
  const abs = Math.abs(v);
  const str = `$${abs.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`;
  return v < 0 ? `-${str}` : str;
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
  return `${d}d ${String(h).padStart(2, "0")}h ${String(m).padStart(2, "0")}m`;
}

export default function PortYieldApp({ initialStore }: { initialStore: PortYieldStore }) {
  const [lang, setLang] = useState<Lang>("EN");
  const [activeTab, setActiveTab] = useState<TabId>("MARKETS");
  const [store, setStore] = useState<PortYieldStore>(initialStore);
  const [selectedCohortId, setSelectedCohortId] = useState<string>("INST-01");
  const [investAmount, setInvestAmount] = useState<number>(100000);
  const [autoRollover, setAutoRollover] = useState<boolean>(false);
  const [busy, setBusy] = useState<boolean>(false);
  const [tickSec, setTickSec] = useState<number>(0);
  const [walletModalOpen, setWalletModalOpen] = useState<boolean>(false);
  const [restrictedSim, setRestrictedSim] = useState<boolean>(false);
  const [demoNoticeOpen, setDemoNoticeOpen] = useState<boolean>(true);
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const t = useCallback((en: string, ko: string) => (lang === "EN" ? en : ko), [lang]);

  useEffect(() => {
    const id = setInterval(() => setTickSec((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, []);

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

  const liveCohorts = useMemo(() => store.cohorts.filter((c) => c.status === "LIVE"), [store.cohorts]);
  const upcomingCohorts = useMemo(() => store.cohorts.filter((c) => c.status === "UPCOMING"), [store.cohorts]);
  const settledCohorts = useMemo(() => store.cohorts.filter((c) => c.status === "SETTLED"), [store.cohorts]);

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

  const featuredCalc = useMemo(
    () =>
      computeWaterfallExact(
        featuredCohort.minTicketUsd,
        featuredCohort.tenorDays,
        featuredCohort.waterfall,
        false
      ),
    [featuredCohort]
  );

  const portfolioStats = useMemo(() => {
    let activePrincipal = 0;
    let accruedYield = 0;
    let weightedApySum = 0;
    let claimableCount = 0;
    for (const p of store.positions) {
      if (p.status === "ACTIVE" || p.status === "MATURED_CLAIMABLE") {
        activePrincipal += p.principalUsd;
        accruedYield += p.accruedYieldUsd;
        weightedApySum += p.principalUsd * p.apyPct;
      }
      if (p.status === "MATURED_CLAIMABLE") claimableCount += 1;
    }
    const weightedApy = activePrincipal > 0 ? weightedApySum / activePrincipal : 0;
    return { activePrincipal, accruedYield, weightedApy, claimableCount };
  }, [store.positions]);

  const handleOpenCohort = (cohortId: string) => {
    const target = store.cohorts.find((c) => c.id === cohortId);
    setSelectedCohortId(cohortId);
    if (target) {
      setInvestAmount(Math.min(target.minTicketUsd, store.walletUsdcBalance));
      setAutoRollover(target.waterfall.rolloverBoostPct > 0);
    }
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
            `Claimed ${fmtUsd(data.claimedUsd, 2)} USDC to your demo wallet.`,
            `${fmtUsd(data.claimedUsd, 2)} USDC 원리금이 데모 지갑으로 입금되었습니다.`
          )
        );
      } else {
        showToast("err", data.error || t("Already claimed or unavailable.", "이미 수령했거나 처리할 수 없습니다."));
      }
    } catch {
      showToast("err", t("Network error. Please try again.", "네트워크 오류가 발생했습니다."));
    } finally {
      setBusy(false);
    }
  };

  const handleNotify = async (cohortId: string) => {
    try {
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
            ? t("Drop alert enabled for this tranche.", "회차 오픈 알림이 설정되었습니다.")
            : t("Drop alert removed.", "알림 설정이 해제되었습니다.")
        );
      }
    } catch {
      showToast("err", t("Network error. Please try again.", "네트워크 오류가 발생했습니다."));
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
        setSelectedCohortId("INST-01");
        setInvestAmount(100000);
        setAutoRollover(false);
        setRestrictedSim(false);
        setWalletModalOpen(false);
        showToast("ok", t("Demo wallet reset to $500,000 USDC.", "데모 지갑이 $500,000 USDC로 초기화되었습니다."));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleExportCsv = () => {
    const header = "PositionID,Pool,PrincipalUSD,APY,AccruedUSD,Status,MaturityDate,DemoReceipt\n";
    const rows = store.positions
      .map(
        (p) =>
          `${p.id},${p.tokenSymbol},${p.principalUsd},${p.apyPct.toFixed(2)}%,${p.accruedYieldUsd.toFixed(2)},${p.status},${p.maturityDate},${p.txHash}`
      )
      .join("\n");
    const blob = new Blob([header + rows], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "portyield-positions-demo.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const shortWallet = `${store.walletAddress.slice(0, 4)}...${store.walletAddress.slice(-4)}`;
  const featuredFillPct = Math.min(100, Math.round((featuredCohort.raisedUsd / featuredCohort.targetUsd) * 100));

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#F6F7F9] text-[#0E1726]">
      {/* Calm Institutional Demo Notice Bar (No dark neon ticker) */}
      {demoNoticeOpen && (
        <div className="border-b border-[#E4E7EC] bg-[#EFF1F5] px-4 py-2 text-[12.5px] text-[#344054]">
          <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-3 md:px-4">
            <div className="flex items-center gap-2">
              <span className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-[#B54708]" />
              <span>
                <strong className="font-semibold text-[#0E1726]">Demo Environment</strong>:{" "}
                {t(
                  "Simulated vessels, invoices, and permits. Stage 1 pilot design for non-US professional investors.",
                  "시연용 가상 선박·인보이스·허가번호입니다. 1단계 비미국 전문투자자 파일럿 설계를 시연합니다."
                )}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setDemoNoticeOpen(false)}
              className="shrink-0 text-[#667085] transition hover:text-[#0E1726]"
              aria-label="Dismiss notice"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* ==================== OPAQUE INSTITUTIONAL TOP HEADER (64px, Maple x Stripe x Ondo) ==================== */}
      <header className="sticky top-0 z-40 h-16 w-full border-b border-[#E4E7EC] bg-white">
        <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between gap-4 px-4 md:px-8">
          <div className="flex items-center gap-9">
            {/* Crisp Wordmark (No neon anchor box) */}
            <button
              type="button"
              onClick={() => setActiveTab("MARKETS")}
              className="flex items-center gap-2 text-left focus:outline-none"
            >
              <Anchor className="h-4 w-4 text-[#0B6E4F]" strokeWidth={2.2} />
              <span className="text-[18px] font-semibold tracking-[-0.02em] text-[#0E1726]">
                PortYield
              </span>
            </button>

            {/* Clean Architectural Tabs (Ink active underline, zero glow) */}
            <nav className="hidden h-16 items-center gap-7 md:flex">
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
                    className={`relative flex h-16 items-center gap-2 text-[14px] transition-colors ${
                      isAct ? "font-semibold text-[#0E1726]" : "font-medium text-[#667085] hover:text-[#0E1726]"
                    }`}
                  >
                    <span>{t(tab.en, tab.ko)}</span>
                    {tab.id === "PORTFOLIO" && portfolioStats.claimableCount > 0 && (
                      <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#0E121B] px-1.5 text-[10.5px] font-semibold text-white">
                        {portfolioStats.claimableCount}
                      </span>
                    )}
                    {isAct && <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#0E1726]" />}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Right Controls: Language Segmented Toggle + Clean Outline Wallet Button */}
          <div className="flex items-center gap-2.5">
            <div className="inline-flex items-center rounded-[8px] bg-[#EFF1F5] p-0.5 text-[12px] font-medium">
              <button
                type="button"
                onClick={() => setLang("EN")}
                className={`rounded-[6px] px-2.5 py-1 transition ${
                  lang === "EN" ? "bg-white font-semibold text-[#0E1726] shadow-card" : "text-[#667085] hover:text-[#0E1726]"
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLang("KR")}
                className={`rounded-[6px] px-2.5 py-1 transition ${
                  lang === "KR" ? "bg-white font-semibold text-[#0E1726] shadow-card" : "text-[#667085] hover:text-[#0E1726]"
                }`}
              >
                KR
              </button>
            </div>

            <button
              type="button"
              onClick={() => setWalletModalOpen(true)}
              className="inline-flex h-9 items-center gap-2 rounded-[8px] border border-[#D0D5DD] bg-white px-3 text-[13px] font-medium text-[#0E1726] transition hover:border-[#98A2B3] hover:bg-[#F9FAFB]"
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${restrictedSim ? "bg-[#C8323B]" : "bg-[#0B6E4F]"}`}
              />
              <span className="tnum font-semibold text-[#0E1726]">{fmtUsd(store.walletUsdcBalance)}</span>
              <span className="hidden text-[#667085] sm:inline">USDC</span>
              <span className="hidden h-3.5 w-px bg-[#E4E7EC] sm:inline" />
              <span className="hidden font-mono text-[11.5px] text-[#667085] sm:inline">{shortWallet}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Subnav */}
      <div className="border-b border-[#E4E7EC] bg-white md:hidden">
        <div className="grid grid-cols-3 gap-1 px-4 py-2">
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
                className={`rounded-[8px] py-2 text-[13px] transition ${
                  isAct
                    ? "bg-[#0E121B] font-semibold text-white"
                    : "bg-[#F6F7F9] font-medium text-[#667085]"
                }`}
              >
                {t(tab.en, tab.ko)}
              </button>
            );
          })}
        </div>
      </div>

      {/* Crisp Institutional Toast */}
      {toast && (
        <div className="fixed right-5 top-[76px] z-50 max-w-[420px]">
          <div
            className={`flex items-center justify-between gap-3 rounded-[12px] border px-4 py-3 text-[13px] font-medium shadow-pop ${
              toast.type === "ok"
                ? "border-[#A7F3D0] bg-white text-[#064E3B]"
                : "border-[#FECACA] bg-[#FDECEC] text-[#C8323B]"
            }`}
          >
            <div className="flex items-center gap-2">
              {toast.type === "ok" ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0B6E4F]" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0 text-[#C8323B]" />
              )}
              <span>{toast.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="shrink-0 text-[12px] font-semibold text-[#667085] hover:text-[#0E1726]"
            >
              {t("Close", "닫기")}
            </button>
          </div>
        </div>
      )}

      {/* ==================== MAIN CONTENT (1200px Architectural Container) ==================== */}
      <main className="mx-auto max-w-[1200px] px-4 py-8 md:px-8 md:py-11">
        {/* ==================== TAB 1: MARKETS (ONDO x MERCURY x MAPLE SPLIT HERO) ==================== */}
        {activeTab === "MARKETS" && (
          <div className="space-y-12">
            {/* Editorial Split Hero (Zero Dark Photo Cliché, Zero Neon) */}
            <section className="grid items-stretch gap-8 lg:grid-cols-12">
              {/* Left 7 cols: Architectural Copy + Ondo/RWA.xyz 4-col KPI Strip */}
              <div className="flex flex-col justify-between lg:col-span-7">
                <div className="space-y-5">
                  <div className="inline-flex flex-wrap items-center gap-2 text-[12.5px] font-medium text-[#667085]">
                    <span className="shrink-0 whitespace-nowrap rounded-[5px] bg-[#E6F4EE] px-2 py-0.5 font-semibold text-[#064E3B]">
                      {t("Stage 1 Pilot", "1단계 기관 파일럿")}
                    </span>
                    <span className="hidden sm:inline">·</span>
                    <span>{t("Busan Maritime Trade Receivables on Solana", "솔라나 기반 부산 항만 무역금융")}</span>
                  </div>

                  <h1 className="text-[34px] font-medium leading-[1.14] tracking-[-0.024em] text-[#0E1726] sm:text-[46px]">
                    {lang === "EN" ? (
                      <>
                        Senior maritime yield,{" "}
                        <span className="font-serif font-normal italic text-[#0B6E4F]">structured</span>{" "}
                        for institutional clarity.
                      </>
                    ) : (
                      <>
                        부산 선용품 실물 채권,
                        <br />
                        기관 선순위 연 6.00% 노트.
                      </>
                    )}
                  </h1>

                  <p className="max-w-[560px] text-[15.5px] leading-[1.65] text-[#344054]">
                    {t(
                      "Suppliers finance USD invoices at 9.0%/yr, below Korea's 14.6%+ private pre-settlement. Manager-approved invoices only, with a 10% single-obligor cap and 10% sponsor first-loss tranche.",
                      "부산 선용품 중소 법인은 민간 선정산(연 14.6%+)보다 낮은 연 9.0%로 현금화하고, 해외 전문투자자는 선순위 연 6.00%를 받습니다. 선박관리사 승인 송장만 편입하며 단일 채무자 10% 한도와 운영사 후순위 10%를 둡니다."
                    )}
                  </p>

                  <div className="flex flex-wrap items-center gap-4 pt-1">
                    <button
                      type="button"
                      onClick={() => handleOpenCohort(featuredCohort.id)}
                      className="inline-flex h-11 items-center gap-2 rounded-full bg-[#0E121B] px-6 text-[14px] font-medium text-white transition hover:bg-[#252B37]"
                    >
                      <span>{t("Explore Senior Pool", "1단계 풀 청약 시연")}</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                    <Link
                      href="/sandbox"
                      className="inline-flex items-center gap-1 text-[14px] font-medium text-[#344054] underline decoration-[#D0D5DD] underline-offset-4 transition hover:text-[#0E1726] hover:decoration-[#0E1726]"
                    >
                      <span>{t("Inspect Verification Rules", "검증 규칙 샌드박스 보기")}</span>
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>

                {/* Ondo / RWA.xyz 4-Column Institutional KPI Strip */}
                <div className="mt-9 border-t border-[#E4E7EC] pt-6">
                  <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
                    <div>
                      <div className="text-[12px] font-medium text-[#667085]">
                        {t("Senior Net APY", "선순위 목표 연수익")}
                      </div>
                      <div className="tnum mt-1 text-[28px] font-medium tracking-[-0.02em] text-[#0B6E4F]">
                        {featuredCohort.waterfall.netInvestorApyPct.toFixed(2)}%
                      </div>
                      <div className="mt-0.5 text-[11.5px] text-[#667085]">
                        vs T-bills 3.67% (+{featuredCalc.spreadOverTreasuryBps}bp)
                      </div>
                    </div>
                    <div>
                      <div className="text-[12px] font-medium text-[#667085]">
                        {t("Pool Cap (Advances)", "모집 한도 (선지급)")}
                      </div>
                      <div className="tnum mt-1 text-[28px] font-medium tracking-[-0.02em] text-[#0E1726]">
                        {fmtCompactUsd(featuredCohort.targetUsd)}
                      </div>
                      <div className="mt-0.5 text-[11.5px] text-[#667085]">
                        {featuredFillPct}% {t("filled (demo)", "모집 (시연)")}
                      </div>
                    </div>
                    <div>
                      <div className="text-[12px] font-medium text-[#667085]">
                        {t("Max Single Obligor", "단일 채무자 상한")}
                      </div>
                      <div className="tnum mt-1 text-[28px] font-medium tracking-[-0.02em] text-[#0E1726]">
                        ≤{featuredCohort.maxSingleObligorPct}%
                      </div>
                      <div className="mt-0.5 text-[11.5px] text-[#667085]">
                        {t("12 obligors · 52 invoices", "12개 채무자 · 52건")}
                      </div>
                    </div>
                    <div>
                      <div className="text-[12px] font-medium text-[#667085]">
                        {t("Sponsor First-Loss", "운영사 퍼스트로스")}
                      </div>
                      <div className="tnum mt-1 text-[28px] font-medium tracking-[-0.02em] text-[#0E1726]">
                        {featuredCohort.sponsorFirstLossPct}%
                      </div>
                      <div className="mt-0.5 text-[11.5px] text-[#667085]">
                        {t("+12% junior holdback", "+12% 후순위 보류금")}
                      </div>
                    </div>
                  </div>
                  <div className="mt-4 text-[11.5px] text-[#98A2B3]">
                    {t(
                      "Benchmarks as of 2026-12-09 (rwa.xyz 3.67%, Maple 5.0%, Huma 8.0%). Pool data below is simulated.",
                      "벤치마크 기준 2026-12-09 (rwa.xyz 3.67%, Maple 5.0%, Huma 8.0%). 아래 풀 수치는 시연 데이터입니다."
                    )}
                  </div>
                </div>
              </div>

              {/* Right 5 cols: Soft Ice-Tint Frame + Real Live Senior Note Card & 1px SVG Accrual Curve */}
              <div className="rounded-[20px] bg-[#EAF0FA] p-5 sm:p-6 lg:col-span-5">
                <div className="inst-card flex h-full flex-col justify-between rounded-[14px] p-5">
                  <div>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="rounded-[5px] bg-[#E6F4EE] px-2 py-0.5 text-[11.5px] font-semibold text-[#064E3B]">
                          {t("Open · Stage 1", "모집 중 · 1단계")}
                        </span>
                        <span className="text-[12px] font-medium text-[#667085]">{featuredCohort.tokenSymbol}</span>
                      </div>
                      <span className="tnum text-[12px] text-[#667085]">
                        {t("Closes in", "마감")} {formatCountdown(Math.max(0, featuredCohort.closesInSeconds - tickSec))}
                      </span>
                    </div>

                    <h2 className="mt-3 text-[18px] font-semibold tracking-[-0.01em] text-[#0E1726]">
                      {t(featuredCohort.titleEn, featuredCohort.titleKo)}
                    </h2>
                    <p className="mt-1 text-[12.5px] text-[#667085]">
                      {t(
                        "60D maturity + 30D grace (ISSA 1.5%/mo late fee) · Min $100,000",
                        "60일 만기 + 30일 유예 (ISSA 월 1.5% 연체이자) · 최소 $100,000"
                      )}
                    </p>

                    {/* Crisp 1px Line SVG Accrual & Benchmark Visual (Zero Fill Blobs) */}
                    <div className="mt-5 rounded-[10px] border border-[#EEF0F3] bg-[#F9FAFB] p-3.5">
                      <div className="mb-2 flex items-center justify-between text-[11.5px]">
                        <span className="font-medium text-[#344054]">
                          {t("60-Day Senior Note Accrual ($100K)", "60일 선순위 이자 누적 ($100K 기준)")}
                        </span>
                        <span className="tnum font-semibold text-[#0B6E4F]">+$986.30</span>
                      </div>
                      <svg viewBox="0 0 320 88" className="h-[80px] w-full">
                        <line x1="0" y1="74" x2="320" y2="74" stroke="#E4E7EC" strokeWidth="1" />
                        <line x1="0" y1="40" x2="320" y2="40" stroke="#EEF0F3" strokeWidth="1" strokeDasharray="3,3" />
                        {/* Tokenized T-Bills baseline (3.67%) */}
                        <path d="M 8 72 L 312 45" fill="none" stroke="#98A2B3" strokeWidth="1.25" strokeDasharray="4,3" />
                        {/* PortYield Senior 6.00% line */}
                        <path d="M 8 72 L 312 16" fill="none" stroke="#0E1726" strokeWidth="1.75" />
                        <circle cx="312" cy="16" r="3" fill="#0B6E4F" />
                        <text x="10" y="18" fill="#0E1726" fontSize="9.5" fontWeight="600">PortYield 6.00%</text>
                        <text x="242" y="66" fill="#667085" fontSize="9" fontWeight="500">T-Bills 3.67%</text>
                        <text x="8" y="85" fill="#98A2B3" fontSize="8.5">Day 0</text>
                        <text x="288" y="85" fill="#98A2B3" fontSize="8.5">Day 60</text>
                      </svg>
                    </div>

                    {/* Clean Progress Bar */}
                    <div className="mt-4">
                      <div className="flex items-center justify-between text-[12.5px]">
                        <span className="tnum font-semibold text-[#0E1726]">
                          {fmtCompactUsd(featuredCohort.raisedUsd)}{" "}
                          <span className="font-normal text-[#667085]">/ {fmtCompactUsd(featuredCohort.targetUsd)}</span>
                        </span>
                        <span className="tnum font-medium text-[#344054]">{featuredFillPct}%</span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#EFF1F5]">
                        <div className="h-full rounded-full bg-[#0E121B]" style={{ width: `${featuredFillPct}%` }} />
                      </div>
                      <div className="mt-1.5 flex justify-between text-[11.5px] text-[#667085]">
                        <span>{featuredCohort.participantsCount} {t("professional accounts", "전문기관")}</span>
                        <span className="tnum">
                          {t("Remaining", "잔여")} {fmtCompactUsd(featuredCohort.targetUsd - featuredCohort.raisedUsd)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-5 border-t border-[#EEF0F3] pt-4">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[11.5px] text-[#98A2B3]">
                        {t("Port-MIS · Customs doc (simulated)", "Port-MIS · 세관서류 (시뮬레이션)")}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleOpenCohort(featuredCohort.id)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-[8px] bg-[#0E121B] px-4 text-[13px] font-medium text-white transition hover:bg-[#252B37]"
                      >
                        <span>{t("Subscribe", "청약 시연")}</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Institutional Pool Cards Grid (2 Columns, Clean White Flat Surfaces) */}
            <section className="space-y-5">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h2 className="text-[22px] font-semibold tracking-[-0.015em] text-[#0E1726]">
                    {t("Available & Upcoming Tranches", "1단계 기관 풀 및 2단계 예정 회차")}
                  </h2>
                  <p className="mt-1 text-[14px] text-[#667085]">
                    {t(
                      "Stage 1 serves non-US professional investors ($100K min). Stage 2 retail pools open only after licensed issuer partnership.",
                      "1단계는 비미국 전문투자자(최소 $100K) 전용 사모 노트이며, 2단계 개인 풀은 인가 발행사 제휴 뒤 개방 예정입니다."
                    )}
                  </p>
                </div>
              </div>

              <div className="grid gap-5 md:grid-cols-2">
                {[...liveCohorts, ...upcomingCohorts].map((c) => {
                  const pct = Math.min(100, Math.round((c.raisedUsd / c.targetUsd) * 100));
                  const isLive = c.status === "LIVE";
                  const isNotified = store.notifyCohortIds.includes(c.id);
                  return (
                    <div key={c.id} className="inst-card-hover flex flex-col justify-between rounded-[16px] p-6">
                      <div>
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="flex items-center gap-2 text-[12px] font-medium text-[#667085]">
                              <span>{c.portHub}</span>
                              <span>·</span>
                              <span>{c.tokenSymbol}</span>
                            </div>
                            <h3 className="mt-1 text-[17px] font-semibold tracking-[-0.01em] text-[#0E1726]">
                              {t(c.titleEn, c.titleKo)}
                            </h3>
                          </div>
                          <span
                            className={`shrink-0 rounded-[6px] px-2.5 py-1 text-[11.5px] font-semibold ${
                              isLive ? "bg-[#E6F4EE] text-[#064E3B]" : "bg-[#EFF1F5] text-[#475467]"
                            }`}
                          >
                            {isLive ? t("Open", "모집 중") : t("Upcoming", "예정")}
                          </span>
                        </div>

                        <p className="mt-2 text-[13px] leading-[1.55] text-[#667085]">
                          {t(c.subtitleEn, c.subtitleKo)}
                        </p>

                        {/* Prominent APY Row */}
                        <div className="mt-5 flex items-baseline justify-between border-b border-[#EEF0F3] pb-4">
                          <div>
                            <div className="text-[12px] font-medium text-[#667085]">
                              {t("Target Net APY (Est.)", "목표 순수익률 (추정)")}
                            </div>
                            <div className="tnum mt-0.5 text-[34px] font-medium leading-none tracking-[-0.02em] text-[#0B6E4F]">
                              {c.waterfall.netInvestorApyPct.toFixed(2)}%
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-[12px] text-[#667085]">{t("Supplier Discount", "업체 할인료")}</div>
                            <div className="tnum mt-0.5 text-[15px] font-medium text-[#0E1726]">
                              {c.waterfall.grossAssetYieldPct.toFixed(2)}%/yr
                            </div>
                          </div>
                        </div>

                        {/* Crisp 3x2 Metadata Grid */}
                        <div className="mt-4 grid grid-cols-3 gap-y-3.5 text-[13px]">
                          <div>
                            <div className="text-[11.5px] text-[#667085]">{t("Pool Cap", "모집 한도")}</div>
                            <div className="tnum mt-0.5 font-medium text-[#0E1726]">{fmtCompactUsd(c.targetUsd)}</div>
                          </div>
                          <div>
                            <div className="text-[11.5px] text-[#667085]">{t("Min Ticket", "최소 청약")}</div>
                            <div className="tnum mt-0.5 font-medium text-[#0E1726]">{fmtCompactUsd(c.minTicketUsd)}</div>
                          </div>
                          <div>
                            <div className="text-[11.5px] text-[#667085]">{t("Term + Grace", "만기 + 유예")}</div>
                            <div className="tnum mt-0.5 font-medium text-[#0E1726]">
                              {c.tenorDays}D + {c.graceDays}D
                            </div>
                          </div>
                          <div>
                            <div className="text-[11.5px] text-[#667085]">{t("Max Obligor", "단일 채무자")}</div>
                            <div className="tnum mt-0.5 font-medium text-[#0E1726]">≤{c.maxSingleObligorPct}%</div>
                          </div>
                          <div>
                            <div className="text-[11.5px] text-[#667085]">{t("First-Loss", "퍼스트로스")}</div>
                            <div className="tnum mt-0.5 font-medium text-[#0E1726]">{c.sponsorFirstLossPct}%</div>
                          </div>
                          <div>
                            <div className="text-[11.5px] text-[#667085]">{t("Holdback", "후순위 보류금")}</div>
                            <div className="tnum mt-0.5 font-medium text-[#0E1726]">12% (dilution)</div>
                          </div>
                        </div>
                      </div>

                      <div className="mt-5 border-t border-[#EEF0F3] pt-4">
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-[12px] text-[#667085]">
                            {isLive
                              ? `${fmtCompactUsd(c.raisedUsd)} / ${fmtCompactUsd(c.targetUsd)} (${pct}%)`
                              : t(c.openScheduleLabelEn, c.openScheduleLabelKo)}
                          </span>
                          {isLive ? (
                            <button
                              type="button"
                              onClick={() => handleOpenCohort(c.id)}
                              className="inline-flex h-10 items-center gap-1.5 rounded-[8px] bg-[#0E121B] px-4 text-[13px] font-medium text-white transition hover:bg-[#252B37]"
                            >
                              <span>{t("Inspect & Subscribe", "상세 · 청약하기")}</span>
                              <ArrowRight className="h-3.5 w-3.5" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleNotify(c.id)}
                              className={`inline-flex h-10 items-center gap-1.5 rounded-[8px] border px-3.5 text-[13px] font-medium transition ${
                                isNotified
                                  ? "border-[#0B6E4F] bg-[#E6F4EE] text-[#064E3B]"
                                  : "border-[#D0D5DD] bg-white text-[#344054] hover:border-[#98A2B3] hover:text-[#0E1726]"
                              }`}
                            >
                              {isNotified ? <BellRing className="h-3.5 w-3.5" /> : <Bell className="h-3.5 w-3.5" />}
                              <span>{isNotified ? t("Alert Enabled", "알림 설정됨") : t("Notify Me", "오픈 알림")}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Bottom Two-Column Fact Summary: Pricing Window & Simulated Pilot Backtest */}
            <section className="grid gap-5 lg:grid-cols-12">
              <div className="inst-card rounded-[16px] p-6 lg:col-span-7">
                <div className="text-[12px] font-medium text-[#667085]">
                  {t("PRICING WINDOW · PRIMARY BENCHMARKS (2026-12-09)", "가격 창 · 국내외 실측 벤치마크 (2026-12-09)")}
                </div>
                <h3 className="mt-1 text-[17px] font-semibold text-[#0E1726]">
                  {t(
                    "Bridging Korea's 6.4% Bank Cap and 14.6%+ Private Pre-Settlement",
                    "은행 수출환어음(5.5~6.4%)과 민간 선정산(14.6~18.25%) 사이의 9.0% 공백"
                  )}
                </h3>
                <div className="mt-4 grid grid-cols-3 gap-3 text-[13px]">
                  <div className="rounded-[10px] bg-[#F6F7F9] p-3.5">
                    <div className="text-[11.5px] text-[#667085]">{t("Policy / Bank", "정책 · 시중은행")}</div>
                    <div className="tnum mt-1 text-[18px] font-semibold text-[#0E1726]">3.5~6.4%</div>
                    <div className="mt-0.5 text-[11px] text-[#667085]">
                      {t("Credit line & rating limits", "신보 3.5% · USD 네고 5.5~6.4%")}
                    </div>
                  </div>
                  <div className="rounded-[10px] border border-[#0B6E4F]/30 bg-[#E6F4EE] p-3.5">
                    <div className="text-[11.5px] font-medium text-[#064E3B]">{t("PortYield Stage 1", "PortYield 1단계")}</div>
                    <div className="tnum mt-1 text-[18px] font-semibold text-[#0B6E4F]">9.00%</div>
                    <div className="mt-0.5 text-[11px] text-[#064E3B]">
                      {t("6.00% net to senior investors", "선순위 투자자 연 6.00% 지급")}
                    </div>
                  </div>
                  <div className="rounded-[10px] bg-[#F6F7F9] p-3.5">
                    <div className="text-[11.5px] text-[#667085]">{t("Private B2B (Revn)", "민간 선정산 (레븐)")}</div>
                    <div className="tnum mt-1 text-[18px] font-semibold text-[#344054]">14.6~18.25%</div>
                    <div className="mt-0.5 text-[11px] text-[#667085]">
                      {t("0.04~0.05%/day (revn.co.kr)", "일 0.04~0.05% 공시")}
                    </div>
                  </div>
                </div>
              </div>

              <div className="inst-card flex flex-col justify-between rounded-[16px] p-6 lg:col-span-5">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-medium text-[#667085]">
                      {t("SIMULATED PILOT · BACKTEST", "시뮬레이션 파일럿 · 백테스트")}
                    </span>
                    <span className="rounded-[5px] bg-[#EFF1F5] px-2 py-0.5 text-[11px] font-medium text-[#475467]">
                      Not Actual
                    </span>
                  </div>
                  <div className="mt-3 space-y-2.5">
                    {settledCohorts.map((sc) => (
                      <div
                        key={sc.id}
                        className="flex items-center justify-between rounded-[10px] border border-[#EEF0F3] bg-[#F9FAFB] px-4 py-3"
                      >
                        <div>
                          <div className="text-[13.5px] font-semibold text-[#0E1726]">
                            {t(sc.titleEn, sc.titleKo)}
                          </div>
                          <div className="tnum mt-0.5 text-[12px] text-[#667085]">
                            {fmtCompactUsd(sc.raisedUsd)} · {sc.tenorDays}D+{sc.graceDays}D grace
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="tnum text-[15px] font-semibold text-[#0B6E4F]">
                            {sc.realizedApyPct?.toFixed(2)}%
                          </div>
                          <div className="text-[11px] text-[#667085]">{t("Simulated", "시뮬레이션")}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                <p className="mt-3 text-[11.5px] text-[#98A2B3]">
                  {t(
                    "Simulated backtest for hackathon demonstration, not historical returns. Subject to ship-owner credit and settlement delay risk.",
                    "실제 운용 실적이 아닌 해커톤 시연용 백테스트입니다. 선주 신용 및 정산 지연 위험이 존재합니다."
                  )}
                </p>
              </div>
            </section>
          </div>
        )}

        {/* ==================== TAB 2: INVEST (CLEAN WATERFALL + LEDGER TABLE + STICKY TICKET) ==================== */}
        {activeTab === "INVEST" && (
          <div className="grid items-start gap-7 lg:grid-cols-12">
            {/* Left 7 cols */}
            <div className="space-y-6 lg:col-span-7">
              {/* Cohort Switcher */}
              <div className="flex flex-wrap items-center gap-2">
                {liveCohorts.map((c) => {
                  const isSel = c.id === selectedCohort.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => handleOpenCohort(c.id)}
                      className={`inline-flex items-center gap-2 rounded-[8px] border px-3.5 py-2 text-[13px] font-medium transition ${
                        isSel
                          ? "border-[#0E121B] bg-[#0E121B] text-white"
                          : "border-[#D0D5DD] bg-white text-[#344054] hover:border-[#98A2B3]"
                      }`}
                    >
                      <span>{c.tokenSymbol}</span>
                      <span className="tnum">{c.waterfall.netInvestorApyPct.toFixed(2)}%</span>
                      <span className="opacity-70">· {c.tenorDays}D</span>
                    </button>
                  );
                })}
              </div>

              {/* Waterfall & Risk Architecture Card */}
              <section className="inst-card rounded-[16px] p-6">
                <div className="text-[12px] font-medium text-[#667085]">
                  {selectedCohort.portHub} · {selectedCohort.tokenSymbol} · {selectedCohort.tenorDays}D +{" "}
                  {selectedCohort.graceDays}D GRACE
                </div>
                <h1 className="mt-1 text-[22px] font-semibold tracking-[-0.015em] text-[#0E1726]">
                  {t(selectedCohort.titleEn, selectedCohort.titleKo)}
                </h1>
                <p className="mt-1 text-[13.5px] leading-[1.55] text-[#667085]">
                  {t(selectedCohort.subtitleEn, selectedCohort.subtitleKo)}
                </p>

                {/* Crisp 5-Column Yield Breakdown */}
                <div className="mt-5 rounded-[12px] border border-[#EEF0F3] bg-[#F9FAFB] p-4">
                  <div className="mb-3 flex items-center justify-between text-[12.5px]">
                    <span className="font-medium text-[#344054]">
                      {t("Annualized Yield Waterfall (Estimated)", "연율화 수익 워터폴 (설계 가정)")}
                    </span>
                    <span className="tnum font-semibold text-[#0B6E4F]">
                      Senior {selectedCohort.waterfall.netInvestorApyPct.toFixed(2)}% APY
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                    <div className="rounded-[8px] border border-[#E4E7EC] bg-white p-2.5">
                      <div className="text-[11px] text-[#667085]">{t("Supplier discount", "업체 할인료")}</div>
                      <div className="tnum mt-1 text-[15px] font-semibold text-[#0E1726]">
                        {selectedCohort.waterfall.grossAssetYieldPct.toFixed(2)}%
                      </div>
                    </div>
                    <div className="rounded-[8px] border border-[#E4E7EC] bg-white p-2.5">
                      <div className="text-[11px] text-[#667085]">{t("Loss reserve", "손실 적립")}</div>
                      <div className="tnum mt-1 text-[15px] font-medium text-[#344054]">
                        -{selectedCohort.waterfall.lossReservePct.toFixed(2)}%
                      </div>
                    </div>
                    <div className="rounded-[8px] border border-[#E4E7EC] bg-white p-2.5">
                      <div className="text-[11px] text-[#667085]">{t("Servicing·FX", "서비싱·외환")}</div>
                      <div className="tnum mt-1 text-[15px] font-medium text-[#344054]">
                        -{selectedCohort.waterfall.opsAndFxCostPct.toFixed(2)}%
                      </div>
                    </div>
                    <div className="rounded-[8px] border border-[#E4E7EC] bg-white p-2.5">
                      <div className="text-[11px] text-[#667085]">{t("Platform (sub.)", "플랫폼(후순위)")}</div>
                      <div className="tnum mt-1 text-[15px] font-medium text-[#344054]">
                        -{selectedCohort.waterfall.protocolFeePct.toFixed(2)}%
                      </div>
                    </div>
                    <div className="rounded-[8px] border border-[#0B6E4F]/35 bg-[#E6F4EE] p-2.5">
                      <div className="text-[11px] font-medium text-[#064E3B]">{t("Senior investor", "선순위 투자자")}</div>
                      <div className="tnum mt-1 text-[15px] font-semibold text-[#0B6E4F]">
                        {selectedCohort.waterfall.netInvestorApyPct.toFixed(2)}%
                      </div>
                    </div>
                  </div>
                  <div className="mt-3 border-t border-[#E4E7EC] pt-2.5 text-[11.5px] text-[#667085]">
                    {t(
                      "Junior 12% holdback (dilution only) · Sponsor first-loss 10% · Grace 30d, ISSA late fee 1.5%/mo, default at Day 91",
                      "후순위 12% 보류금(희석만 흡수) · 운영사 퍼스트로스 10% · 유예 30일(ISSA 월 1.5% 연체이자, 91일 부도 처리)"
                    )}
                  </div>
                </div>
              </section>

              {/* Institutional Underlying Receivables Table (Mercury x RWA.xyz Ledger) */}
              <section className="inst-card overflow-hidden rounded-[16px]">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4E7EC] px-6 py-4">
                  <div>
                    <h2 className="text-[16px] font-semibold text-[#0E1726]">
                      {t("Underlying receivables (demo data)", "기초 선박 매출채권 원장 (시연 데이터)")}
                    </h2>
                    <p className="mt-0.5 text-[12px] text-[#667085]">
                      {t(
                        "12 simulated obligors · 52 invoices (avg ~$21,850) · max single obligor 9.94%. Production checks Port-MIS, customs doc OCR, captain DR, and manager approval.",
                        "시연 채무자 12곳 · 송장 52건(평균 ~$21,850) · 단일 최대 9.94%. 실서비스에서는 Port-MIS·세관서류 OCR·선장 DR·관리사 승인을 대조합니다."
                      )}
                    </p>
                  </div>
                  <span className="rounded-[6px] bg-[#EFF1F5] px-2.5 py-1 text-[11.5px] font-medium text-[#475467]">
                    Simulated checks
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[13px]">
                    <thead>
                      <tr className="border-b border-[#E4E7EC] bg-[#F6F7F9] text-[12px] font-medium text-[#667085]">
                        <th className="px-5 py-3">{t("Vessel / Obligor", "선박 / 채무자")}</th>
                        <th className="px-3 py-3">{t("Category", "품목")}</th>
                        <th className="px-3 py-3 text-right">{t("Invoices", "송장수")}</th>
                        <th className="px-3 py-3 text-right">{t("Advance (88%)", "선지급액")}</th>
                        <th className="px-3 py-3 text-right">{t("Share", "비중")}</th>
                        <th className="px-5 py-3 text-right">{t("Tag", "구분")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF0F3]">
                      {selectedCohort.vessels.map((v) => (
                        <tr key={v.id} className="transition hover:bg-[#F9FAFB]">
                          <td className="px-5 py-3">
                            <div className="font-medium text-[#0E1726]">{v.vesselName}</div>
                            <div className="text-[11.5px] text-[#667085]">
                              {v.obligorLabel} · IMO: {v.imoNumber}
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <div className="text-[#344054]">{v.category}</div>
                            <div className="text-[11.5px] text-[#98A2B3]">{v.berth}</div>
                          </td>
                          <td className="tnum px-3 py-3 text-right text-[#344054]">{v.invoiceCount}</td>
                          <td className="tnum px-3 py-3 text-right font-medium text-[#0E1726]">
                            {fmtUsd(v.advanceUsd)}
                          </td>
                          <td className="tnum px-3 py-3 text-right font-medium text-[#0B6E4F]">
                            {v.poolSharePct.toFixed(2)}%
                          </td>
                          <td className="px-5 py-3 text-right">
                            <span className="rounded-[5px] bg-[#EFF1F5] px-2 py-0.5 text-[11px] font-medium text-[#475467]">
                              Demo
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>

            {/* Right 5 cols: Sticky Institutional Order Ticket (Maple x Stripe x Kamino) */}
            <aside className="lg:sticky lg:top-20 lg:col-span-5">
              <div className="inst-card rounded-[16px] p-6">
                <div className="flex items-start justify-between gap-3 border-b border-[#EEF0F3] pb-4">
                  <div>
                    <div className="text-[12px] font-medium text-[#667085]">
                      {t("Order Ticket (Demo)", "USDC 청약 티켓 (시연)")}
                    </div>
                    <h2 className="mt-0.5 text-[20px] font-semibold text-[#0E1726]">
                      {selectedCohort.tokenSymbol} · {selectedCohort.tenorDays}D
                    </h2>
                  </div>
                  <div className="text-right">
                    <div className="tnum text-[24px] font-semibold text-[#0B6E4F]">
                      {calc.effectiveApyPct.toFixed(2)}%
                    </div>
                    <div className="text-[11.5px] text-[#667085]">
                      {t("Senior Target APY", "선순위 목표 연수익")}
                    </div>
                  </div>
                </div>

                <form onSubmit={handleSubscribe} className="mt-5 space-y-5">
                  <div>
                    <div className="flex items-center justify-between text-[13px]">
                      <label className="font-medium text-[#344054]">{t("Subscription Amount", "청약 금액")}</label>
                      <span className="tnum text-[12px] text-[#667085]">
                        {t("Balance", "잔액")}:{" "}
                        <strong className="font-semibold text-[#0E1726]">
                          {fmtUsd(store.walletUsdcBalance)} USDC
                        </strong>
                      </span>
                    </div>
                    <div className="mt-2 flex items-center rounded-[10px] border border-[#D0D5DD] bg-white px-4 py-3 focus-within:border-[#0E1726]">
                      <span className="text-[16px] text-[#98A2B3]">$</span>
                      <input
                        type="number"
                        inputMode="decimal"
                        min={selectedCohort.minTicketUsd}
                        max={Math.min(selectedCohort.maxTicketUsd, store.walletUsdcBalance)}
                        step={1000}
                        value={investAmount}
                        onChange={(e) => setInvestAmount(Number(e.target.value))}
                        className="tnum w-full bg-transparent text-right text-[24px] font-semibold text-[#0E1726] focus:outline-none"
                      />
                      <span className="ml-2.5 shrink-0 text-[13px] font-semibold text-[#667085]">USDC</span>
                    </div>
                    <div className="mt-2 grid grid-cols-4 gap-1.5">
                      {[100000, 200000, 300000, 500000].map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => setInvestAmount(Math.min(v, store.walletUsdcBalance))}
                          className={`tnum rounded-[6px] py-1.5 text-[12px] font-medium transition ${
                            investAmount === v
                              ? "bg-[#0E121B] text-white"
                              : "bg-[#EFF1F5] text-[#344054] hover:bg-[#E4E7EC]"
                          }`}
                        >
                          {fmtCompactUsd(v)}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Right-Aligned Institutional Summary Breakdown */}
                  <div className="space-y-2.5 border-y border-[#EEF0F3] py-4 text-[13px]">
                    <div className="flex items-baseline justify-between">
                      <span className="text-[#667085]">
                        {t(`Est. Payout (${selectedCohort.tenorDays}D)`, `${selectedCohort.tenorDays}일 만기 예상 수령액`)}
                      </span>
                      <span className="tnum text-[18px] font-semibold text-[#0E1726]">
                        {fmtUsd(calc.totalPayoutUsd, 2)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[#667085]">{t("Net USDC Interest", "순 이자 수익")}</span>
                      <span className="tnum font-semibold text-[#0B6E4F]">+{fmtUsd(calc.netYieldUsd, 2)} USDC</span>
                    </div>
                    <div className="flex items-center justify-between text-[12.5px]">
                      <span className="text-[#667085]">vs US Treasury RWA ({BENCHMARK_YIELDS.usTreasuryRwaPct}%)</span>
                      <span className="tnum font-medium text-[#0B6E4F]">
                        +{fmtUsd(calc.spreadOverTreasuryUsd, 2)} (+{calc.spreadOverTreasuryBps}bp)
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[12.5px]">
                      <span className="text-[#667085]">vs Maple syrup ({BENCHMARK_YIELDS.mapleSyrupUsdcPct.toFixed(1)}%)</span>
                      <span className="tnum font-medium text-[#344054]">
                        {calc.spreadOverMapleUsd >= 0 ? "+" : ""}
                        {fmtUsd(calc.spreadOverMapleUsd, 2)} ({calc.spreadOverMapleBps >= 0 ? "+" : ""}
                        {calc.spreadOverMapleBps}bp)
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[12.5px]">
                      <span className="text-[#667085]">vs Huma Classic ({BENCHMARK_YIELDS.humaClassicPct.toFixed(1)}%)</span>
                      <span className="tnum font-medium text-[#667085]">
                        {calc.spreadOverHumaUsd >= 0 ? "+" : ""}
                        {fmtUsd(calc.spreadOverHumaUsd, 2)} ({calc.spreadOverHumaBps >= 0 ? "+" : ""}
                        {calc.spreadOverHumaBps}bp)
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[12.5px]">
                      <span className="text-[#667085]">{t("Settlement & Grace", "만기 · 유예 규칙")}</span>
                      <span className="tnum font-medium text-[#344054]">60D + 30D grace (1.5%/mo)</span>
                    </div>
                  </div>

                  {/* Inline Compliance Banner (Danger-soft if restricted, calm sunken if eligible) */}
                  {restrictedSim ? (
                    <div className="flex items-start gap-2.5 rounded-[10px] border border-[#FECACA] bg-[#FDECEC] p-3 text-[12.5px] text-[#C8323B]">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>
                        {t(
                          "Restricted jurisdiction (US/KR) simulated. Submitting will trigger allowlist block (0x11).",
                          "제한 관할(US/KR) 시뮬레이션 중입니다. 제출 시 허용목록 차단(0x11)이 발생합니다."
                        )}
                      </span>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between rounded-[10px] bg-[#F6F7F9] px-3.5 py-2.5 text-[12.5px]">
                      <span className="text-[#667085]">{t("Investor Eligibility (Sim)", "투자자 적격 (시뮬레이션)")}</span>
                      <span className="inline-flex items-center gap-1 font-semibold text-[#064E3B]">
                        <Check className="h-3.5 w-3.5" />
                        {t("Non-US Professional", "비미국 전문투자자")}
                      </span>
                    </div>
                  )}

                  {/* Solid Ink Black Full-Width CTA (Maple / Ondo Standard) */}
                  <button
                    type="submit"
                    disabled={busy || selectedCohort.status !== "LIVE"}
                    className="flex h-12 w-full items-center justify-center gap-2 rounded-[10px] bg-[#0E121B] text-[14px] font-medium text-white transition hover:bg-[#252B37] disabled:opacity-40"
                  >
                    <span>
                      {t(`Subscribe ${fmtUsd(investAmount)} USDC (Demo)`, `${fmtUsd(investAmount)} USDC 청약 시연`)}
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </button>

                  <div className="rounded-[8px] bg-[#FFF6E5] px-3 py-2 text-center text-[11.5px] text-[#B54708]">
                    {t(
                      "Simulation mode: no real funds move · Non-deposit-insured · Ship-owner credit & delay risk apply.",
                      "시뮬레이션 모드: 실제 자금 이동 없음 · 예금자보호 비대상 · 선주 신용·결제 지연 위험 존재"
                    )}
                  </div>
                </form>
              </div>
            </aside>
          </div>
        )}

        {/* ==================== TAB 3: PORTFOLIO (MERCURY x RWA.XYZ LEDGER) ==================== */}
        {activeTab === "PORTFOLIO" && (
          <div className="space-y-8">
            {/* Unified 4-Column Summary Strip Card + CSV Export */}
            <section className="inst-card rounded-[16px] p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EEF0F3] pb-4">
                <div>
                  <h1 className="text-[20px] font-semibold text-[#0E1726]">
                    {t("Portfolio Ledger", "포트폴리오 원장")}
                  </h1>
                  <p className="text-[12.5px] text-[#667085]">
                    {t("Simulated non-US professional account ·", "시연용 비미국 전문투자자 계정 ·")}{" "}
                    <span className="font-mono">{shortWallet}</span>
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-[#D0D5DD] bg-white px-3.5 text-[12.5px] font-medium text-[#344054] transition hover:border-[#98A2B3] hover:text-[#0E1726]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{t("Export CSV", "CSV 내보내기")}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("MARKETS")}
                    className="inline-flex h-9 items-center gap-1.5 rounded-[8px] bg-[#0E121B] px-3.5 text-[12.5px] font-medium text-white transition hover:bg-[#252B37]"
                  >
                    <span>{t("Browse Pools", "회차 보기")}</span>
                  </button>
                </div>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-4 sm:gap-6 sm:divide-x sm:divide-[#EEF0F3]">
                <div>
                  <div className="text-[12px] text-[#667085]">{t("Active Principal", "운용 중 원금")}</div>
                  <div className="tnum mt-1 whitespace-nowrap text-[20px] font-medium tracking-[-0.02em] text-[#0E1726] sm:text-[26px]">
                    {fmtUsd(portfolioStats.activePrincipal, 2)}
                  </div>
                </div>
                <div className="sm:pl-6">
                  <div className="text-[12px] text-[#667085]">{t("Accrued Net Yield", "누적 발생 이자")}</div>
                  <div className="tnum mt-1 whitespace-nowrap text-[20px] font-medium tracking-[-0.02em] text-[#0B6E4F] sm:text-[26px]">
                    +{fmtUsd(portfolioStats.accruedYield, 2)}
                  </div>
                </div>
                <div className="sm:pl-6">
                  <div className="text-[12px] text-[#667085]">{t("Weighted Net APY", "가중 평균 수익률")}</div>
                  <div className="tnum mt-1 whitespace-nowrap text-[20px] font-medium tracking-[-0.02em] text-[#0E1726] sm:text-[26px]">
                    {portfolioStats.weightedApy.toFixed(2)}%
                  </div>
                </div>
                <div className="sm:pl-6">
                  <div className="text-[12px] text-[#667085]">{t("Available USDC", "청약 가능 잔액")}</div>
                  <div className="tnum mt-1 whitespace-nowrap text-[20px] font-medium tracking-[-0.02em] text-[#0E1726] sm:text-[26px]">
                    {fmtUsd(store.walletUsdcBalance, 2)}
                  </div>
                </div>
              </div>
            </section>

            {/* Holdings & 5-Step Settlement Stepper */}
            <section className="space-y-4">
              <h2 className="text-[18px] font-semibold text-[#0E1726]">
                {t("Positions & 5-Step Settlement Tracker", "보유 회차 및 5단계 정산·유예 트래커")}
              </h2>

              <div className="space-y-4">
                {store.positions.map((pos) => {
                  const isClaimable = pos.status === "MATURED_CLAIMABLE";
                  const isClaimed = pos.status === "CLAIMED";
                  const stageMap: Record<string, number> = {
                    LOADED_BUSAN: 0,
                    MANAGER_APPROVED: 1,
                    DUE_D60: 2,
                    GRACE_D90: 3,
                    PAID_OR_WORKOUT: 4,
                  };
                  const stepIdx = stageMap[pos.voyageStage] ?? 0;

                  return (
                    <div
                      key={pos.id}
                      className={`inst-card rounded-[16px] p-6 ${isClaimable ? "border-[#0B6E4F]/50" : ""}`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div>
                          <div className="flex flex-wrap items-center gap-2 text-[12px]">
                            <span className="rounded-[5px] bg-[#EFF1F5] px-2 py-0.5 font-semibold text-[#0E1726]">
                              {pos.tokenSymbol}
                            </span>
                            <span
                              className={`rounded-[5px] px-2 py-0.5 font-semibold ${
                                isClaimable
                                  ? "bg-[#E6F4EE] text-[#064E3B]"
                                  : isClaimed
                                  ? "bg-[#EFF1F5] text-[#667085]"
                                  : "bg-[#EEF3FD] text-[#2459D6]"
                              }`}
                            >
                              {isClaimable
                                ? t("Matured · Ready to Claim", "만기 도래 · 원리금 수령 가능")
                                : isClaimed
                                ? t("Settled & Claimed", "원리금 수령 완료")
                                : t(`Active · Day ${pos.daysElapsed}/${pos.tenorDays}`, `운용 중 · ${pos.daysElapsed}/${pos.tenorDays}일차`)}
                            </span>
                            <span className="tnum text-[#667085]">
                              {t("Maturity", "만기")} {pos.maturityDate}
                            </span>
                          </div>
                          <h3 className="mt-2 text-[16.5px] font-semibold text-[#0E1726]">
                            {t(pos.titleEn, pos.titleKo)}
                          </h3>
                          <div className="mt-0.5 text-[12.5px] text-[#667085]">
                            {t("Lead Vessel (demo):", "대표 선박(시연):")} {pos.leadVessel} ({pos.leadImo})
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-7">
                          <div>
                            <div className="text-[11.5px] text-[#667085]">{t("Principal", "예치 원금")}</div>
                            <div className="tnum mt-0.5 text-[18px] font-semibold text-[#0E1726]">
                              {fmtUsd(pos.principalUsd)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[11.5px] text-[#667085]">{t("Net APY", "연 수익률")}</div>
                            <div className="tnum mt-0.5 text-[18px] font-semibold text-[#0B6E4F]">
                              {pos.apyPct.toFixed(2)}%
                            </div>
                          </div>
                          <div>
                            <div className="text-[11.5px] text-[#667085]">
                              {isClaimable || isClaimed ? t("Realized Yield", "확정 이자") : t("Est. Yield", "예상 만기 이자")}
                            </div>
                            <div className="tnum mt-0.5 text-[18px] font-semibold text-[#0B6E4F]">
                              +{fmtUsd(isClaimable || isClaimed ? pos.accruedYieldUsd : pos.expectedYieldUsd, 2)}
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* 5-Step Settlement Stepper */}
                      <div className="mt-5 grid gap-2 sm:grid-cols-5">
                        {[
                          { en: "1. Loaded (Port-MIS)", ko: "1. 부산항 적재" },
                          { en: "2. Manager approved", ko: "2. 관리사 승인" },
                          { en: "3. Due D+60", ko: "3. 만기 D+60" },
                          { en: "4. Grace ≤D+90", ko: "4. 유예 ≤D+90" },
                          { en: "5. Paid / Workout", ko: "5. 상환·회수" },
                        ].map((st, idx) => {
                          const reached = idx <= stepIdx;
                          return (
                            <div
                              key={idx}
                              className={`rounded-[8px] border px-3 py-2 text-[12px] font-medium ${
                                reached
                                  ? "border-[#0B6E4F]/30 bg-[#E6F4EE] text-[#064E3B]"
                                  : "border-[#EEF0F3] bg-[#F9FAFB] text-[#98A2B3]"
                              }`}
                            >
                              {t(st.en, st.ko)}
                            </div>
                          );
                        })}
                      </div>

                      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#EEF0F3] pt-4">
                        <span className="font-mono text-[11.5px] text-[#667085]">
                          Demo Receipt: {pos.txHash.slice(0, 14)}...{pos.txHash.slice(-6)}
                        </span>

                        {isClaimable ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleClaim(pos)}
                            className="inline-flex h-10 items-center gap-2 rounded-[8px] bg-[#0E121B] px-5 text-[13px] font-medium text-white transition hover:bg-[#252B37]"
                          >
                            {t(
                              `Claim ${fmtUsd(pos.principalUsd + pos.accruedYieldUsd, 2)} USDC`,
                              `${fmtUsd(pos.principalUsd + pos.accruedYieldUsd, 2)} USDC 수령하기`
                            )}
                            <ArrowUpRight className="h-4 w-4" />
                          </button>
                        ) : !isClaimed ? (
                          <span className="text-[12px] text-[#667085]">
                            {t("Senior tranche · 60D + 30D grace (1.5%/mo)", "선순위 노트 · 60일 + 유예 30일(월 1.5%)")}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#0B6E4F]">
                            <CheckCircle2 className="h-4 w-4" />
                            {t("Transferred to Demo Wallet", "데모 지갑 이체 완료")}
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

      {/* ==================== MINIMAL INSTITUTIONAL FOOTER ==================== */}
      <footer className="mt-16 border-t border-[#E4E7EC] bg-white">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-3 px-4 py-6 text-[12px] text-[#667085] md:px-8">
          <span>
            {t(
              "Pilot: non-US professional investors only · Not an offer · Hackathon demo with simulated data",
              "1단계 파일럿: 비미국 전문투자자 전용 · 청약 권유 아님 · 시연 데이터 기반 해커톤 데모"
            )}
          </span>
          <Link
            href="/sandbox"
            className="inline-flex items-center gap-1 font-medium text-[#344054] transition hover:text-[#0E1726]"
          >
            {t("Protocol Audit & Rule Simulation Sandbox", "심사위원용 검증 시뮬레이션 샌드박스 (/sandbox)")}
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </footer>

      {/* ==================== CLEAN INSTITUTIONAL WALLET MODAL ==================== */}
      {walletModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0E1726]/40 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setWalletModalOpen(false);
          }}
        >
          <div className="w-full max-w-[420px] rounded-[16px] border border-[#E4E7EC] bg-white p-6 text-[#0E1726] shadow-pop">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[15.5px] font-semibold">
                <Wallet className="h-4 w-4 text-[#0E1726]" />
                {t("Connected Demo Wallet", "연결된 시연용 지갑")}
              </div>
              <button
                type="button"
                onClick={() => setWalletModalOpen(false)}
                className="flex h-7 w-7 items-center justify-center rounded-[6px] text-[#667085] hover:bg-[#EFF1F5] hover:text-[#0E1726]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 rounded-[12px] border border-[#E4E7EC] bg-[#F6F7F9] p-4">
              <div className="text-[11.5px] font-medium text-[#667085]">Non-US Professional · Demo Account</div>
              <div className="mt-1 truncate font-mono text-[12px] text-[#344054]">{store.walletAddress}</div>
              <div className="tnum mt-3 text-[26px] font-semibold text-[#0E1726]">
                {fmtUsd(store.walletUsdcBalance, 2)} <span className="text-[14px] font-medium text-[#667085]">USDC</span>
              </div>
            </div>

            <div className="mt-4 rounded-[12px] border border-[#E4E7EC] bg-white p-4 text-[13px]">
              <div className="flex items-center justify-between">
                <span className="font-medium text-[#344054]">{t("Jurisdiction Simulation", "관할 차단 시뮬레이션")}</span>
                <button
                  type="button"
                  onClick={() => setRestrictedSim((v) => !v)}
                  className={`rounded-[6px] px-2.5 py-1 text-[12px] font-semibold ${
                    restrictedSim ? "bg-[#FDECEC] text-[#C8323B]" : "bg-[#E6F4EE] text-[#064E3B]"
                  }`}
                >
                  {restrictedSim ? "US/KR Restricted" : "Non-US Professional ✓"}
                </button>
              </div>
              <p className="mt-2 text-[12px] text-[#667085]">
                {t(
                  "Toggle to simulate the allowlist jurisdiction block (0x11) during subscription.",
                  "전환하면 청약 시 관할 차단 규칙(0x11)을 시뮬레이션할 수 있습니다."
                )}
              </p>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={handleResetDemo}
              className="mt-4 flex h-10 w-full items-center justify-center gap-2 rounded-[8px] border border-[#D0D5DD] bg-white text-[13px] font-medium text-[#344054] transition hover:border-[#98A2B3] hover:text-[#0E1726]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {t("Reset Demo Wallet ($500,000 USDC)", "데모 지갑 초기화 ($500,000 USDC)")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
