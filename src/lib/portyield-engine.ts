import crypto from "crypto";

/* =====================================================================
 * PortYield V2 (Fact-Based) Financial & Rule-Engine Simulation Core
 * - Stage 1 LIVE: Busan Verified Tier Senior Notes (9.0% -> 6.00% Net APY)
 * - Stage 2 Preview: Document Tier (11.5% -> 8.00%, licensed issuer required)
 * - Exact BigInt micro-USDC (1e6) allocation where fee absorbs rounding atoms
 * ===================================================================== */

export type CohortStatus = "LIVE" | "UPCOMING" | "SETTLED";
export type VesselStage =
  | "LOADED_BUSAN"
  | "MANAGER_APPROVED"
  | "DUE_D60"
  | "GRACE_D90"
  | "PAID_OR_WORKOUT";

export interface UnderlyingVessel {
  id: string;
  vesselName: string;
  imoNumber: string;
  callSign: string;
  obligorLabel: string;
  tier: "CONFIRMED" | "DOCUMENT";
  berth: string;
  category: "Engine Spares" | "Technical Parts" | "Deck Machinery Parts" | "Marine Provisions" | "Ship Stores";
  supplierLabel: string;
  invoiceCount: number;
  invoiceUsd: number;
  advanceUsd: number;
  poolSharePct: number;
  holdbackPct: number;
  tenorDays: number;
  loadedAt: string;
  maturityDate: string;
  portMisSimulated: boolean;
  customsPermitNo: string;
  stage: VesselStage;
}

export interface YieldWaterfall {
  grossAssetYieldPct: number; // Stage 1: 9.00% | Stage 2: 11.50%
  lossReservePct: number; // Stage 1: 1.20% | Stage 2: 1.80%
  opsAndFxCostPct: number; // Stage 1: 0.80% | Stage 2: 0.90%
  protocolFeePct: number; // Stage 1: 1.00% (subordinated) | Stage 2: 0.80%
  netInvestorApyPct: number; // Stage 1: 6.00% | Stage 2: 8.00%
  rolloverBoostPct: number; // Stage 1: 0.00% | Stage 2: 0.35%
}

export interface CohortPool {
  id: string;
  tokenSymbol: string;
  code: string;
  portHub: "BUSAN" | "SINGAPORE" | "ROTTERDAM";
  stageTag: "STAGE_1_PRO" | "STAGE_2_PREVIEW" | "SIMULATED_PILOT";
  titleEn: string;
  titleKo: string;
  subtitleEn: string;
  subtitleKo: string;
  status: CohortStatus;
  tenorDays: number;
  graceDays: number;
  targetUsd: number; // Exact sum of advanceUsd (not face value)
  raisedUsd: number;
  minTicketUsd: number;
  maxTicketUsd: number;
  participantsCount: number;
  maxSingleObligorPct: number;
  sponsorFirstLossPct: number;
  closesInSeconds: number;
  openScheduleLabelEn: string;
  openScheduleLabelKo: string;
  waterfall: YieldWaterfall;
  vessels: UnderlyingVessel[];
  settledOnTime?: boolean;
  realizedApyPct?: number;
}

export interface UserPosition {
  id: string;
  cohortId: string;
  tokenSymbol: string;
  titleEn: string;
  titleKo: string;
  principalUsd: number;
  apyPct: number;
  tenorDays: number;
  daysElapsed: number;
  expectedYieldUsd: number;
  accruedYieldUsd: number;
  autoRollover: boolean;
  status: "ACTIVE" | "MATURED_CLAIMABLE" | "CLAIMED";
  subscribedAt: string;
  maturityDate: string;
  txHash: string;
  leadVessel: string;
  leadImo: string;
  voyageStage: VesselStage;
}

export interface PortYieldStore {
  walletAddress: string;
  walletJurisdiction: "NON_US_PROFESSIONAL" | "SG_INSTITUTIONAL" | "RESTRICTED_US_KR";
  kycSasVerified: boolean;
  walletUsdcBalance: number;
  cohorts: CohortPool[];
  positions: UserPosition[];
  notifyCohortIds: string[];
  updatedAt: string;
}

// Live verified benchmarks (2026-12-09 primary-source pull)
export const BENCHMARK_YIELDS = {
  usTreasuryRwaPct: 3.67, // rwa.xyz 7D APY, 2026-12-09
  ondoUsdyPct: 3.85, // ondo.finance/usdy, 2026-12-09
  centrifugeTopPoolPct: 4.82, // DefiLlama yields (USAT), 2026-12-09
  mapleSyrupUsdcPct: 5.0, // app.maple.finance/earn, 2026-12-09
  humaClassicPct: 8.0, // app.huma.finance, 2026-12-09
  smeBankLoanPct: 4.65, // BOK Oct-2026
  b2bPresettlementMinPct: 14.6, // revn.co.kr 0.04%/day
};

/**
 * Exact BigInt micro-USDC (10^6) yield allocation.
 * Subordinated platform fee absorbs any 1-atom rounding remainder so sum(parts) === gross.
 */
export function computeWaterfallExact(
  principalUsd: number,
  tenorDays: number,
  wf: YieldWaterfall,
  autoRollover = false
) {
  const SCALE = 1_000_000n;
  const principalMicro = BigInt(Math.round(principalUsd * 1_000_000));
  const boost = autoRollover ? wf.rolloverBoostPct : 0;
  const effNetApy = wf.netInvestorApyPct + boost;

  const grossBps = BigInt(Math.round(wf.grossAssetYieldPct * 100));
  const reserveBps = BigInt(Math.round(wf.lossReservePct * 100));
  const opsBps = BigInt(Math.round(wf.opsAndFxCostPct * 100));
  const netBps = BigInt(Math.round(effNetApy * 100));

  const denom = 10_000n * 365n;
  const d = BigInt(tenorDays);

  const grossMicro = (principalMicro * grossBps * d) / denom;
  const reserveMicro = (principalMicro * reserveBps * d) / denom;
  const opsMicro = (principalMicro * opsBps * d) / denom;
  const netMicro = (principalMicro * netBps * d) / denom;
  const feeMicro = grossMicro - reserveMicro - opsMicro - netMicro;
  const diffMicro = grossMicro - (reserveMicro + opsMicro + feeMicro + netMicro);

  const toUsd = (m: bigint) => Number(m) / Number(SCALE);
  const netYieldUsd = toUsd(netMicro);
  const totalPayoutUsd = Number((principalUsd + netYieldUsd).toFixed(2));

  const treasuryYieldUsd = Number(
    ((principalUsd * (BENCHMARK_YIELDS.usTreasuryRwaPct / 100) * tenorDays) / 365).toFixed(2)
  );
  const mapleYieldUsd = Number(
    ((principalUsd * (BENCHMARK_YIELDS.mapleSyrupUsdcPct / 100) * tenorDays) / 365).toFixed(2)
  );
  const humaYieldUsd = Number(
    ((principalUsd * (BENCHMARK_YIELDS.humaClassicPct / 100) * tenorDays) / 365).toFixed(2)
  );

  return {
    effectiveApyPct: Number(effNetApy.toFixed(2)),
    grossYieldUsd: Number(toUsd(grossMicro).toFixed(2)),
    lossReserveUsd: Number(toUsd(reserveMicro).toFixed(2)),
    opsCostUsd: Number(toUsd(opsMicro).toFixed(2)),
    protocolFeeUsd: Number(toUsd(feeMicro).toFixed(2)),
    netYieldUsd: Number(netYieldUsd.toFixed(2)),
    totalPayoutUsd,
    treasuryYieldUsd,
    mapleYieldUsd,
    humaYieldUsd,
    spreadOverTreasuryUsd: Number((netYieldUsd - treasuryYieldUsd).toFixed(2)),
    spreadOverMapleUsd: Number((netYieldUsd - mapleYieldUsd).toFixed(2)),
    spreadOverHumaUsd: Number((netYieldUsd - humaYieldUsd).toFixed(2)),
    spreadOverTreasuryBps: Math.round((effNetApy - BENCHMARK_YIELDS.usTreasuryRwaPct) * 100),
    spreadOverMapleBps: Math.round((effNetApy - BENCHMARK_YIELDS.mapleSyrupUsdcPct) * 100),
    spreadOverHumaBps: Math.round((effNetApy - BENCHMARK_YIELDS.humaClassicPct) * 100),
    exactDiffMicroUsdc: diffMicro.toString(),
    conservationErrorUsd: Math.abs(toUsd(diffMicro)),
  };
}

export interface PortMisVerificationInput {
  vesselName: string;
  callSign: string;
  portMisBerthed: boolean;
  customsPermitValid: boolean;
  captainReceiptSigned: boolean;
  managerApproved?: boolean;
  invoiceUsd: number;
  vesselGrossTonnage: number;
  duplicateHashFound: boolean;
}

export interface PortMisVerificationResult {
  verdict: "APPROVED" | "REJECTED";
  tier: "CONFIRMED" | "DOCUMENT" | "BLOCKED";
  poolRoute: "STAGE_1_INST" | "STAGE_2_DOC" | "REJECTED";
  riskScore: number;
  maxAdvancePct: number;
  checks: Array<{ code: string; label: string; pass: boolean; detail: string }>;
  attestationHash: string;
}

export function verifyPortMisInvoice(input: PortMisVerificationInput): PortMisVerificationResult {
  const maxReasonableUsd = Math.max(15000, Math.round(input.vesselGrossTonnage * 2.2));
  const amountPlausible = input.invoiceUsd > 0 && input.invoiceUsd <= maxReasonableUsd;
  const managerApproved = input.managerApproved !== false;

  const coreChecks = [
    {
      code: "PORT_MIS_CALL",
      label: "Port-MIS 2.0 입출항 대조 (시뮬레이션)",
      pass: input.portMisBerthed,
      detail: input.portMisBerthed
        ? `[시뮬레이션] 입력값(portMisBerthed=true, 호출부호 ${input.callSign}) 기준 통과. 실제 Port-MIS 라이브 조회 아님`
        : `[시뮬레이션] 입항 기록 없음(portMisBerthed=false) 입력 → 허위 선박 차단`,
    },
    {
      code: "CUSTOMS_PERMIT",
      label: "세관 적재허가서 OCR + D+8 재확인 (시뮬레이션)",
      pass: input.customsPermitValid,
      detail: input.customsPermitValid
        ? "[시뮬레이션] 적재허가서(별지 3·8·15호) 확인됨으로 입력 (공개 API 없음 → 서류 OCR + D+8 재확인 설계)"
        : "[시뮬레이션] 세관 적재허가서 미확인 입력 → 유동화 차단",
    },
    {
      code: "CAPTAIN_DR",
      label: "선장 물품인수증(DR) 서명 확인 (시뮬레이션)",
      pass: input.captainReceiptSigned,
      detail: input.captainReceiptSigned
        ? "[시뮬레이션] 선장 서명·본선 스탬프 확인됨으로 입력 (AI OCR 연동 예정)"
        : "[시뮬레이션] 선장 인수 서명 누락 입력 → 차단",
    },
    {
      code: "AMOUNT_PLAUSIBILITY",
      label: "총톤수(GT) 대비 금액 개연성 규칙",
      pass: amountPlausible,
      detail: amountPlausible
        ? `$${input.invoiceUsd.toLocaleString()} ≤ 톤수 상한 $${maxReasonableUsd.toLocaleString()} (규칙 통과)`
        : `$${input.invoiceUsd.toLocaleString()}가 선박 총톤수(${input.vesselGrossTonnage.toLocaleString()} GT) 기준 상한($${maxReasonableUsd.toLocaleString()}) 초과`,
    },
    {
      code: "SAS_DOUBLE_FINANCE",
      label: "이중 양도·이중 금융 해시 대조 (시뮬레이션)",
      pass: !input.duplicateHashFound,
      detail: !input.duplicateHashFound
        ? "[시뮬레이션] 중복 해시 없음 입력 (실서비스: Solana SAS 장부 대조 설계)"
        : "[시뮬레이션] 동일 호출부호·송장 해시 중복 입력 → 이중 금융 차단",
    },
    {
      code: "MANAGER_APPROVAL",
      label: "선박관리사 송장 승인 (1단계 필수)",
      pass: managerApproved,
      detail: managerApproved
        ? "[시뮬레이션] 선박관리사 승인 완료 → 1단계 확인 등급(INST-01, 연 9.0%→6.0%) 배정"
        : "[시뮬레이션] 관리사 승인 미확보 → 1단계 제외, 2단계 서류 등급(COHORT-04) 분기",
    },
  ];

  const basePass = coreChecks.slice(0, 5).every((c) => c.pass);
  const passedCount = coreChecks.filter((c) => c.pass).length;
  const hash = crypto
    .createHash("sha256")
    .update(JSON.stringify(input))
    .digest("hex")
    .slice(0, 24);

  const tier: PortMisVerificationResult["tier"] = !basePass
    ? "BLOCKED"
    : managerApproved
    ? "CONFIRMED"
    : "DOCUMENT";

  return {
    verdict: basePass ? "APPROVED" : "REJECTED",
    tier,
    poolRoute: tier === "CONFIRMED" ? "STAGE_1_INST" : tier === "DOCUMENT" ? "STAGE_2_DOC" : "REJECTED",
    riskScore: Math.round((passedCount / coreChecks.length) * 100),
    maxAdvancePct: basePass ? 88 : 0,
    checks: coreChecks,
    attestationHash: `sim_hash_${hash}`,
  };
}

function createStage1DemoVessels(): UnderlyingVessel[] {
  const rows: Array<{
    num: string;
    owner: string;
    cat: UnderlyingVessel["category"];
    berth: string;
    supplier: string;
    invoiceUsd: number;
    advanceUsd: number;
    invoiceCount: number;
    stage: VesselStage;
  }> = [
    { num: "01", owner: "Owner SPV A (demo)", cat: "Engine Spares", berth: "Busan New Port Pier 4", supplier: "Yeongdo Marine Tech (demo)", invoiceUsd: 113000, advanceUsd: 99440, invoiceCount: 4, stage: "MANAGER_APPROVED" },
    { num: "02", owner: "Owner SPV B (demo)", cat: "Technical Parts", berth: "Busan New Port Pier 2", supplier: "Busan Maritime Supply (demo)", invoiceUsd: 108000, advanceUsd: 95040, invoiceCount: 5, stage: "MANAGER_APPROVED" },
    { num: "03", owner: "Owner SPV C (demo)", cat: "Technical Parts", berth: "Busan New Port Pier 5", supplier: "Dongsam Ship Parts (demo)", invoiceUsd: 102500, advanceUsd: 90200, invoiceCount: 3, stage: "DUE_D60" },
    { num: "04", owner: "Owner SPV D (demo)", cat: "Deck Machinery Parts", berth: "Busan New Port Pier 3", supplier: "Nampo Deck Systems (demo)", invoiceUsd: 98000, advanceUsd: 86240, invoiceCount: 4, stage: "MANAGER_APPROVED" },
    { num: "05", owner: "Owner SPV E (demo)", cat: "Technical Parts", berth: "Busan New Port Pier 1", supplier: "Korea Chandler Hub (demo)", invoiceUsd: 96500, advanceUsd: 84920, invoiceCount: 5, stage: "LOADED_BUSAN" },
    { num: "06", owner: "Owner SPV F (demo)", cat: "Marine Provisions", berth: "Busan New Port Pier 4", supplier: "Yeongdo Provisions (demo)", invoiceUsd: 92000, advanceUsd: 80960, invoiceCount: 6, stage: "MANAGER_APPROVED" },
    { num: "07", owner: "Owner SPV G (demo)", cat: "Engine Spares", berth: "Busan North Port Pier 7", supplier: "Busan Diesel Parts (demo)", invoiceUsd: 89500, advanceUsd: 78760, invoiceCount: 3, stage: "LOADED_BUSAN" },
    { num: "08", owner: "Owner SPV H (demo)", cat: "Technical Parts", berth: "Busan New Port Pier 2", supplier: "Saha Marine Tech (demo)", invoiceUsd: 94000, advanceUsd: 82720, invoiceCount: 4, stage: "MANAGER_APPROVED" },
    { num: "09", owner: "Owner SPV I (demo)", cat: "Marine Provisions", berth: "Busan New Port Pier 3", supplier: "Namhang Ocean Supply (demo)", invoiceUsd: 88000, advanceUsd: 77440, invoiceCount: 5, stage: "LOADED_BUSAN" },
    { num: "10", owner: "Owner SPV J (demo)", cat: "Technical Parts", berth: "Busan New Port Pier 5", supplier: "Busan Valve Works (demo)", invoiceUsd: 91000, advanceUsd: 80080, invoiceCount: 4, stage: "MANAGER_APPROVED" },
    { num: "11", owner: "Owner SPV K (demo)", cat: "Ship Stores", berth: "Busan New Port Pier 1", supplier: "Gadeok Ship Supply (demo)", invoiceUsd: 86500, advanceUsd: 76120, invoiceCount: 6, stage: "LOADED_BUSAN" },
    { num: "12", owner: "Owner SPV L (demo)", cat: "Technical Parts", berth: "Busan New Port Pier 2", supplier: "Yeongdo Spares Co. (demo)", invoiceUsd: 77364, advanceUsd: 68080, invoiceCount: 3, stage: "LOADED_BUSAN" },
  ];

  // Sum of advanceUsd === 1,000,000 exact; max single obligor === 9.94%; 52 invoices avg ~$21,850
  return rows.map((r) => ({
    id: `VSL-${r.num}`,
    vesselName: `DEMO VESSEL ${r.num}`,
    imoNumber: "demo",
    callSign: `DM${r.num}X`,
    obligorLabel: r.owner,
    tier: "CONFIRMED",
    berth: r.berth,
    category: r.cat,
    supplierLabel: r.supplier,
    invoiceCount: r.invoiceCount,
    invoiceUsd: r.invoiceUsd,
    advanceUsd: r.advanceUsd,
    poolSharePct: Number(((r.advanceUsd / 1_000_000) * 100).toFixed(2)),
    holdbackPct: 12,
    tenorDays: 60,
    loadedAt: "2026-12-08 (demo)",
    maturityDate: "2027-02-06",
    portMisSimulated: true,
    customsPermitNo: `DEMO-143-00${r.num}`,
    stage: r.stage,
  }));
}

function createInitialCohorts(): CohortPool[] {
  return [
    {
      id: "INST-01",
      tokenSymbol: "pyBSN-I1",
      code: "BUSAN-INST-SENIOR-60D",
      portHub: "BUSAN",
      stageTag: "STAGE_1_PRO",
      titleEn: "Stage 1 · Busan Verified Tier · Senior Notes",
      titleKo: "1단계 · 부산 확인 등급 · 선순위 노트",
      subtitleEn:
        "Professional investors only · Manager-approved invoices (52 demo invoices across 12 obligors, max 9.94%) · Junior 12% holdback (dilution) + 10% sponsor first-loss.",
      subtitleKo:
        "해외 전문투자자 전용 · 선박관리사 승인 송장만 편입 (12개 채무자 52건 시연, 단일 최대 9.94%) · 후순위 12% 보류금 + 운영사 퍼스트로스 10%.",
      status: "LIVE",
      tenorDays: 60,
      graceDays: 30,
      targetUsd: 1000000, // Exact sum of advanceUsd ($1,136,364 face * 88%)
      raisedUsd: 700000,
      minTicketUsd: 100000,
      maxTicketUsd: 500000,
      participantsCount: 5,
      maxSingleObligorPct: 9.94,
      sponsorFirstLossPct: 10,
      closesInSeconds: 1 * 86400 + 18 * 3600 + 45 * 60 + 12,
      openScheduleLabelEn: "Stage 1 Pilot · Non-US Professional",
      openScheduleLabelKo: "1단계 기관 파일럿 · 전문투자자 전용",
      waterfall: {
        grossAssetYieldPct: 9.0,
        lossReservePct: 1.2,
        opsAndFxCostPct: 0.8,
        protocolFeePct: 1.0,
        netInvestorApyPct: 6.0,
        rolloverBoostPct: 0,
      },
      vessels: createStage1DemoVessels(),
    },
    {
      id: "COHORT-04",
      tokenSymbol: "pyBSN-04",
      code: "BUSAN-STAGE2-DOC-60D",
      portHub: "BUSAN",
      stageTag: "STAGE_2_PREVIEW",
      titleEn: "Stage 2 Preview · Document Tier (Retail After License)",
      titleKo: "2단계 미리보기 · 서류 등급 (인가 발행사 제휴 뒤 개방)",
      subtitleEn:
        "Opens only after licensed issuer partnership · Document-checked invoices (11.5% supplier discount → 8.00% net APY, below Revn 14.6%+).",
      subtitleKo:
        "각국 공모 규제를 지키는 인가 발행사 제휴 후 개방 예정 · 세관서류·DR·Port-MIS 검증 송장(업체 연 11.5% → 순 8.00%).",
      status: "UPCOMING",
      tenorDays: 60,
      graceDays: 30,
      targetUsd: 2000000,
      raisedUsd: 0,
      minTicketUsd: 500,
      maxTicketUsd: 250000,
      participantsCount: 0,
      maxSingleObligorPct: 10,
      sponsorFirstLossPct: 10,
      closesInSeconds: 14 * 86400,
      openScheduleLabelEn: "Stage 2 · Opens After Licensed Issuer",
      openScheduleLabelKo: "2단계 예정 · 인가 발행사 제휴 뒤 개방",
      waterfall: {
        grossAssetYieldPct: 11.5,
        lossReservePct: 1.8,
        opsAndFxCostPct: 0.9,
        protocolFeePct: 0.8,
        netInvestorApyPct: 8.0,
        rolloverBoostPct: 0.35,
      },
      vessels: [],
    },
    {
      id: "COHORT-06",
      tokenSymbol: "pyBSN-06",
      code: "BUSAN-EXPRESS-30D",
      portHub: "BUSAN",
      stageTag: "STAGE_2_PREVIEW",
      titleEn: "Busan Express 30-Day Tranche (Planned)",
      titleKo: "부산신항 30일 초단기 풀 (예정)",
      subtitleEn:
        "Short 30-day liquidity tranche for vessels operated by top-5 global liners with manager invoice confirmation.",
      subtitleKo:
        "글로벌 Top-5 정기선사 운항 선박 중 관리사 송장 확인이 붙은 30일 초단기 유동성 풀(예정).",
      status: "UPCOMING",
      tenorDays: 30,
      graceDays: 30,
      targetUsd: 1500000,
      raisedUsd: 0,
      minTicketUsd: 100000,
      maxTicketUsd: 300000,
      participantsCount: 0,
      maxSingleObligorPct: 10,
      sponsorFirstLossPct: 10,
      closesInSeconds: 21 * 86400,
      openScheduleLabelEn: "Planned · Q2 2027",
      openScheduleLabelKo: "2027 Q2 예정",
      waterfall: {
        grossAssetYieldPct: 8.5,
        lossReservePct: 1.0,
        opsAndFxCostPct: 0.8,
        protocolFeePct: 0.9,
        netInvestorApyPct: 5.8,
        rolloverBoostPct: 0,
      },
      vessels: [],
    },
    {
      id: "SG-HUB-01",
      tokenSymbol: "pySGP-01",
      code: "SINGAPORE-VCC-60D",
      portHub: "SINGAPORE",
      stageTag: "STAGE_1_PRO",
      titleEn: "Singapore Hub · MAS CMS Manager VCC Sub-Fund",
      titleKo: "싱가포르 허브 · MAS 인가 운용사 VCC 하위펀드",
      subtitleEn:
        "Institutional corridor managed by a MAS CMS-licensed fund manager (AI/II only), connecting MPA Oceans-X port data.",
      subtitleKo:
        "MAS CMS 인가 운용사가 관리하는 적격·기관 전용 VCC 하위펀드(2027 Q4 확장 예정).",
      status: "UPCOMING",
      tenorDays: 60,
      graceDays: 30,
      targetUsd: 3000000,
      raisedUsd: 0,
      minTicketUsd: 100000,
      maxTicketUsd: 500000,
      participantsCount: 0,
      maxSingleObligorPct: 10,
      sponsorFirstLossPct: 10,
      closesInSeconds: 30 * 86400,
      openScheduleLabelEn: "Global Hub #2 · Planned Q4 2027",
      openScheduleLabelKo: "글로벌 2호 허브 · 2027 Q4 예정",
      waterfall: {
        grossAssetYieldPct: 8.8,
        lossReservePct: 1.1,
        opsAndFxCostPct: 0.8,
        protocolFeePct: 0.9,
        netInvestorApyPct: 6.0,
        rolloverBoostPct: 0,
      },
      vessels: [],
    },
    {
      id: "INST-00",
      tokenSymbol: "pyBSN-I0",
      code: "BUSAN-SIMULATED-PILOT",
      portHub: "BUSAN",
      stageTag: "SIMULATED_PILOT",
      titleEn: "Simulated Pilot · Backtest (Not Actual Track Record)",
      titleKo: "시뮬레이션 파일럿 · 백테스트 (실제 실적 아님)",
      subtitleEn:
        "Illustrative 60-day senior tranche simulation (9.0% gross → 6.00% net). Hackathon demo backtest, not real historical returns.",
      subtitleKo:
        "60일 선순위 노트 시뮬레이션 백테스트(9.0%→6.00%). 실제 운용 실적이 아닌 해커톤 시연 데이터입니다.",
      status: "SETTLED",
      tenorDays: 60,
      graceDays: 30,
      targetUsd: 1000000,
      raisedUsd: 1000000,
      minTicketUsd: 100000,
      maxTicketUsd: 500000,
      participantsCount: 7,
      maxSingleObligorPct: 9.8,
      sponsorFirstLossPct: 10,
      closesInSeconds: 0,
      openScheduleLabelEn: "SIMULATED · Backtest Only",
      openScheduleLabelKo: "시뮬레이션 · 백테스트 예시",
      settledOnTime: true,
      realizedApyPct: 6.0,
      waterfall: {
        grossAssetYieldPct: 9.0,
        lossReservePct: 1.2,
        opsAndFxCostPct: 0.8,
        protocolFeePct: 1.0,
        netInvestorApyPct: 6.0,
        rolloverBoostPct: 0,
      },
      vessels: [],
    },
  ];
}

function createInitialPositions(): UserPosition[] {
  return [
    {
      id: "POS-301",
      cohortId: "INST-00",
      tokenSymbol: "pyBSN-I0",
      titleEn: "Simulated Pilot · Backtest (Not Actual)",
      titleKo: "시뮬레이션 파일럿 · 백테스트 (실적 아님)",
      principalUsd: 150000,
      apyPct: 6.0,
      tenorDays: 60,
      daysElapsed: 60,
      expectedYieldUsd: 1479.45,
      accruedYieldUsd: 1479.45,
      autoRollover: false,
      status: "MATURED_CLAIMABLE",
      subscribedAt: "2026-10-10",
      maturityDate: "2026-12-09",
      txHash: "sim_4nX9kP2vL8qR7mT3wS6yZ1cB5hJ8dF2aK9eM3uV",
      leadVessel: "DEMO VESSEL 01",
      leadImo: "demo",
      voyageStage: "PAID_OR_WORKOUT",
    },
    {
      id: "POS-401",
      cohortId: "INST-01",
      tokenSymbol: "pyBSN-I1",
      titleEn: "Stage 1 · Busan Verified Tier · Senior Notes",
      titleKo: "1단계 · 부산 확인 등급 · 선순위 노트",
      principalUsd: 200000,
      apyPct: 6.0,
      tenorDays: 60,
      daysElapsed: 1,
      expectedYieldUsd: 1972.6,
      accruedYieldUsd: 32.88,
      autoRollover: false,
      status: "ACTIVE",
      subscribedAt: "2026-12-08",
      maturityDate: "2027-02-06",
      txHash: "sim_2gR7vK9xM4pL8nQ5wT1yC6bH3jD9fS2aE8uV4mZ",
      leadVessel: "DEMO VESSEL 02",
      leadImo: "demo",
      voyageStage: "MANAGER_APPROVED",
    },
  ];
}

export function createInitialStore(): PortYieldStore {
  return {
    walletAddress: "7xK9mP4vQ2rT8nL5cW3yB6hJ9dF2aE8uV4mP2",
    walletJurisdiction: "NON_US_PROFESSIONAL",
    kycSasVerified: true,
    walletUsdcBalance: 500000,
    cohorts: createInitialCohorts(),
    positions: createInitialPositions(),
    notifyCohortIds: [],
    updatedAt: new Date().toISOString(),
  };
}

const globalForPortYield = globalThis as unknown as { __portyieldStoreV2?: PortYieldStore };

export function getStore(): PortYieldStore {
  if (!globalForPortYield.__portyieldStoreV2) {
    globalForPortYield.__portyieldStoreV2 = createInitialStore();
  }
  return globalForPortYield.__portyieldStoreV2;
}

export function resetStore(): PortYieldStore {
  globalForPortYield.__portyieldStoreV2 = createInitialStore();
  return globalForPortYield.__portyieldStoreV2;
}

export function subscribeToCohort(params: {
  cohortId: string;
  amountUsd: number;
  autoRollover: boolean;
  restrictedJurisdiction?: boolean;
}): { ok: boolean; error?: string; errorCode?: string; store: PortYieldStore; position?: UserPosition } {
  const store = getStore();
  const cohort = store.cohorts.find((c) => c.id === params.cohortId);

  if (params.restrictedJurisdiction || store.walletJurisdiction === "RESTRICTED_US_KR" || !store.kycSasVerified) {
    return {
      ok: false,
      errorCode: "0x11 SAS_JURISDICTION_BLOCKED",
      error: "[Simulation] Restricted jurisdiction (US/KR/non-qualified) blocked by allowlist rule (0x11).",
      store,
    };
  }

  if (!cohort) {
    return { ok: false, error: "Cohort pool not found.", store };
  }
  if (cohort.status !== "LIVE") {
    return { ok: false, error: "This cohort is not currently open for subscription.", store };
  }
  const rawAmount = Number(params.amountUsd);
  if (!Number.isFinite(rawAmount) || !Number.isInteger(rawAmount)) {
    return { ok: false, error: "Subscription amount must be a whole-dollar integer.", store };
  }
  if (rawAmount < cohort.minTicketUsd) {
    return { ok: false, error: `Minimum subscription is $${cohort.minTicketUsd.toLocaleString()} USDC.`, store };
  }
  if (rawAmount > cohort.maxTicketUsd) {
    return { ok: false, error: `Maximum subscription is $${cohort.maxTicketUsd.toLocaleString()} USDC.`, store };
  }
  if (rawAmount > store.walletUsdcBalance) {
    return { ok: false, error: "Insufficient USDC balance in demo wallet.", store };
  }
  const remaining = cohort.targetUsd - cohort.raisedUsd;
  if (rawAmount > remaining) {
    return { ok: false, error: `Only $${remaining.toLocaleString()} USDC remaining in this cohort.`, store };
  }

  const allowRollover = cohort.waterfall.rolloverBoostPct > 0 ? params.autoRollover : false;
  const calc = computeWaterfallExact(rawAmount, cohort.tenorDays, cohort.waterfall, allowRollover);
  const now = new Date();
  const mat = new Date(now.getTime() + cohort.tenorDays * 86400 * 1000);
  const txHash =
    "sim_" +
    crypto
      .createHash("sha256")
      .update(`${cohort.id}:${rawAmount}:${now.getTime()}`)
      .digest("hex")
      .slice(0, 38);
  const lead = cohort.vessels[0];

  const newPos: UserPosition = {
    id: `POS-${Math.floor(500 + Math.random() * 499)}`,
    cohortId: cohort.id,
    tokenSymbol: cohort.tokenSymbol,
    titleEn: cohort.titleEn,
    titleKo: cohort.titleKo,
    principalUsd: rawAmount,
    apyPct: calc.effectiveApyPct,
    tenorDays: cohort.tenorDays,
    daysElapsed: 0,
    expectedYieldUsd: calc.netYieldUsd,
    accruedYieldUsd: 0,
    autoRollover: allowRollover,
    status: "ACTIVE",
    subscribedAt: now.toISOString().slice(0, 10),
    maturityDate: mat.toISOString().slice(0, 10),
    txHash,
    leadVessel: lead ? lead.vesselName : "DEMO VESSEL 01",
    leadImo: lead ? lead.imoNumber : "demo",
    voyageStage: "MANAGER_APPROVED",
  };

  store.walletUsdcBalance = Number((store.walletUsdcBalance - rawAmount).toFixed(2));
  cohort.raisedUsd += rawAmount;
  cohort.participantsCount += 1;
  store.positions = [newPos, ...store.positions];
  store.updatedAt = now.toISOString();

  return { ok: true, store, position: newPos };
}

export function claimMaturedPosition(positionId: string): {
  ok: boolean;
  error?: string;
  claimedUsd?: number;
  store: PortYieldStore;
} {
  const store = getStore();
  const pos = store.positions.find((p) => p.id === positionId);
  if (!pos) return { ok: false, error: "Position not found.", store };
  if (pos.status !== "MATURED_CLAIMABLE") {
    return { ok: false, error: "Position is already claimed or not yet matured.", store };
  }
  const payout = Number((pos.principalUsd + pos.accruedYieldUsd).toFixed(2));
  store.walletUsdcBalance = Number((store.walletUsdcBalance + payout).toFixed(2));
  pos.status = "CLAIMED";
  store.updatedAt = new Date().toISOString();
  return { ok: true, claimedUsd: payout, store };
}

export function togglePositionRollover(positionId: string): {
  ok: boolean;
  error?: string;
  store: PortYieldStore;
} {
  const store = getStore();
  const pos = store.positions.find((p) => p.id === positionId);
  if (!pos) {
    return { ok: false, error: "Position not found on current server instance.", store };
  }
  if (pos.status === "ACTIVE") {
    pos.autoRollover = !pos.autoRollover;
    const cohort = store.cohorts.find((c) => c.id === pos.cohortId);
    if (cohort) {
      const calc = computeWaterfallExact(pos.principalUsd, pos.tenorDays, cohort.waterfall, pos.autoRollover);
      pos.apyPct = calc.effectiveApyPct;
      pos.expectedYieldUsd = calc.netYieldUsd;
    }
    store.updatedAt = new Date().toISOString();
  }
  return { ok: true, store };
}

export function toggleNotifyCohort(cohortId: string): PortYieldStore {
  const store = getStore();
  if (store.notifyCohortIds.includes(cohortId)) {
    store.notifyCohortIds = store.notifyCohortIds.filter((id) => id !== cohortId);
  } else {
    store.notifyCohortIds = [...store.notifyCohortIds, cohortId];
  }
  store.updatedAt = new Date().toISOString();
  return store;
}
