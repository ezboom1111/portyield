import crypto from "crypto";

/* =====================================================================
 * PortYield Core Financial & Port-MIS Verification Engine
 * - Busan Port Ocean-Going Vessel Ship Stores & Parts USD Receivables RWA
 * - Exact cent-level (1e6 micro-USDC BigInt) arithmetic for 0.000000 error
 * ===================================================================== */

export type CohortStatus = "LIVE" | "UPCOMING" | "SETTLED";
export type VesselStage = "LOADED_BUSAN" | "AT_SEA_ACCRUING" | "LINER_PAID";

export interface UnderlyingVessel {
  id: string;
  vesselName: string;
  imoNumber: string;
  callSign: string;
  liner: string;
  linerTier: "TIER_1" | "TIER_2";
  berth: string;
  category: "Ship Stores" | "Technical Parts" | "Marine Provisions";
  supplierLabel: string;
  invoiceUsd: number;
  advanceUsd: number;
  holdbackPct: number;
  tenorDays: number;
  loadedAt: string;
  maturityDate: string;
  portMisVerified: boolean;
  customsPermitNo: string;
  stage: VesselStage;
}

export interface YieldWaterfall {
  grossAssetYieldPct: number; // 11.50%
  lossReservePct: number; // -1.20%
  opsAndFxCostPct: number; // -0.90%
  protocolFeePct: number; // -1.40%
  netInvestorApyPct: number; // 8.00%
  rolloverBoostPct: number; // +0.35%
}

export interface CohortPool {
  id: string;
  tokenSymbol: string;
  code: string;
  portHub: "BUSAN" | "SINGAPORE" | "ROTTERDAM";
  titleEn: string;
  titleKo: string;
  subtitleEn: string;
  subtitleKo: string;
  status: CohortStatus;
  tenorDays: number;
  targetUsd: number;
  raisedUsd: number;
  minTicketUsd: number;
  maxTicketUsd: number;
  participantsCount: number;
  tier1LinerSharePct: number;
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
  walletJurisdiction: "SG_INSTITUTIONAL" | "EU_RETAIL" | "APAC_RETAIL" | "RESTRICTED_US_KR";
  kycSasVerified: boolean;
  walletUsdcBalance: number;
  cohorts: CohortPool[];
  positions: UserPosition[];
  notifyCohortIds: string[];
  updatedAt: string;
}

export const BENCHMARK_YIELDS = {
  usTreasuryRwaPct: 3.53, // RWA.xyz 2026-11-12 7d avg
  sofrPct: 3.91, // FRED 2026-12-07
  tBill3mPct: 4.26, // Fed H.15 2026-12-07
  mapleSyrupUsdcPct: 5.23, // 2026-11-17
  centrifugeUsdcPct: 5.32, // 2026-11-17
  bankCmaPct: 3.14, // 2026-04
};

/**
 * Exact BigInt micro-USDC (10^6) yield calculation so sum(parts) === total with 0 error.
 */
export function computeWaterfallExact(
  principalUsd: number,
  tenorDays: number,
  wf: YieldWaterfall,
  autoRollover = false
) {
  const SCALE = 1_000_000n;
  const principalMicro = BigInt(Math.round(principalUsd * 1_000_000));
  const effNetApy = wf.netInvestorApyPct + (autoRollover ? wf.rolloverBoostPct : 0);
  const effProtocolFee = Math.max(0.2, Number((wf.protocolFeePct - (autoRollover ? wf.rolloverBoostPct : 0)).toFixed(2)));

  // Convert annual bps (1% = 100 bps, 0.01% = 1 bp)
  const grossBps = BigInt(Math.round(wf.grossAssetYieldPct * 100));
  const reserveBps = BigInt(Math.round(wf.lossReservePct * 100));
  const opsBps = BigInt(Math.round(wf.opsAndFxCostPct * 100));
  const feeBps = BigInt(Math.round(effProtocolFee * 100));
  const netBps = BigInt(Math.round(effNetApy * 100));

  const denom = 10_000n * 365n;
  const d = BigInt(tenorDays);

  const grossMicro = (principalMicro * grossBps * d) / denom;
  const reserveMicro = (principalMicro * reserveBps * d) / denom;
  const opsMicro = (principalMicro * opsBps * d) / denom;
  const netMicro = (principalMicro * netBps * d) / denom;
  // Route any 1-micro-USDC rounding remainder cleanly to protocol fee so conservation diff is strictly 0
  const feeMicro = grossMicro - reserveMicro - opsMicro - netMicro;
  const diffMicro = grossMicro - (reserveMicro + opsMicro + feeMicro + netMicro);

  const toUsd = (m: bigint) => Number(m) / Number(SCALE);
  const netYieldUsd = toUsd(netMicro);
  const totalPayoutUsd = Number((principalUsd + netYieldUsd).toFixed(2));

  // Benchmark comparison for same principal & tenor
  const treasuryYieldUsd = Number(((principalUsd * (BENCHMARK_YIELDS.usTreasuryRwaPct / 100) * tenorDays) / 365).toFixed(2));
  const mapleYieldUsd = Number(((principalUsd * (BENCHMARK_YIELDS.mapleSyrupUsdcPct / 100) * tenorDays) / 365).toFixed(2));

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
    spreadOverTreasuryUsd: Number((netYieldUsd - treasuryYieldUsd).toFixed(2)),
    spreadOverMapleUsd: Number((netYieldUsd - mapleYieldUsd).toFixed(2)),
    spreadOverTreasuryBps: Math.round((effNetApy - BENCHMARK_YIELDS.usTreasuryRwaPct) * 100),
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
  invoiceUsd: number;
  vesselGrossTonnage: number;
  duplicateHashFound: boolean;
}

export interface PortMisVerificationResult {
  verdict: "APPROVED" | "REJECTED";
  tier: "CONFIRMED_95" | "VERIFIED_70" | "BLOCKED";
  riskScore: number;
  maxAdvancePct: number;
  checks: Array<{ code: string; label: string; pass: boolean; detail: string }>;
  attestationHash: string;
}

export function verifyPortMisInvoice(input: PortMisVerificationInput): PortMisVerificationResult {
  const maxReasonableUsd = Math.max(15000, Math.round(input.vesselGrossTonnage * 2.2));
  const amountPlausible = input.invoiceUsd > 0 && input.invoiceUsd <= maxReasonableUsd;

  const checks = [
    {
      code: "PORT_MIS_CALL",
      label: "Port-MIS 2.0 입출항·선석 일치",
      pass: input.portMisBerthed,
      detail: input.portMisBerthed
        ? `호출부호 ${input.callSign} 부산항 실제 접안 기록 일치`
        : `Port-MIS에 ${input.callSign} 부산항 기항 기록 없음 (허위 선박 차단)`,
    },
    {
      code: "CUSTOMS_PERMIT",
      label: "관세청 선용품 적재허가(별지 3·8·15호)",
      pass: input.customsPermitValid,
      detail: input.customsPermitValid
        ? "적재허가일+7일 적재 및 완료보고 시계열 통과"
        : "관세청 적재허가 또는 완료보고 미확인 (유동화 차단)",
    },
    {
      code: "CAPTAIN_DR",
      label: "선장 물품인수증(DR) AI OCR 확인",
      pass: input.captainReceiptSigned,
      detail: input.captainReceiptSigned
        ? "본선 스탬프 및 선장 서명 일치 (마리나체인 AI 검증)"
        : "선장 인수 서명 누락 또는 위변조 의심",
    },
    {
      code: "AMOUNT_PLAUSIBILITY",
      label: "총톤수(GT)·선원수 대비 금액 개연성",
      pass: amountPlausible,
      detail: amountPlausible
        ? `$${input.invoiceUsd.toLocaleString()} ≤ 톤수 상한 $${maxReasonableUsd.toLocaleString()}`
        : `$${input.invoiceUsd.toLocaleString()}가 선박 총톤수(${input.vesselGrossTonnage.toLocaleString()} GT) 기준 상한($${maxReasonableUsd.toLocaleString()}) 초과`,
    },
    {
      code: "SAS_DOUBLE_FINANCE",
      label: "Solana SAS 이중 양도·이중 금융 대조",
      pass: !input.duplicateHashFound,
      detail: !input.duplicateHashFound
        ? "온체인 기항·송장 해시 중복 없음 (신규 채권)"
        : "동일 호출부호+허가번호 해시가 이미 타 풀에 등록됨 (이중 양도 즉시 차단)",
    },
  ];

  const allPass = checks.every((c) => c.pass);
  const passedCount = checks.filter((c) => c.pass).length;
  const hash = crypto
    .createHash("sha256")
    .update(JSON.stringify(input))
    .digest("hex")
    .slice(0, 24);

  return {
    verdict: allPass ? "APPROVED" : "REJECTED",
    tier: allPass ? "CONFIRMED_95" : "BLOCKED",
    riskScore: Math.round((passedCount / checks.length) * 100),
    maxAdvancePct: allPass ? 88 : 0,
    checks,
    attestationHash: `sas_${hash}`,
  };
}

function createInitialCohorts(): CohortPool[] {
  return [
    {
      id: "COHORT-04",
      tokenSymbol: "pyBSN-04",
      code: "BUSAN-NEWPORT-60D",
      portHub: "BUSAN",
      titleEn: "Busan New Port · 12 Container Vessels Pool",
      titleKo: "부산신항 외항선 12척 선용품 풀 #04",
      subtitleEn: "Verified USD ship stores & technical parts invoices across Tier-1 ocean liners docked at Busan New Port.",
      subtitleKo: "부산신항에 접안한 글로벌 Tier-1 정기선 12척의 Port-MIS·관세청 검증 USD 선용품·부품 채권 풀",
      status: "LIVE",
      tenorDays: 60,
      targetUsd: 2000000,
      raisedUsd: 1580000,
      minTicketUsd: 500,
      maxTicketUsd: 250000,
      participantsCount: 184,
      tier1LinerSharePct: 85,
      closesInSeconds: 1 * 86400 + 14 * 3600 + 22 * 60 + 18,
      openScheduleLabelEn: "Bi-weekly Drop · Open Now",
      openScheduleLabelKo: "격주 화요일 드랍 · 청약 진행 중",
      waterfall: {
        grossAssetYieldPct: 11.5,
        lossReservePct: 1.2,
        opsAndFxCostPct: 0.9,
        protocolFeePct: 1.4,
        netInvestorApyPct: 8.0,
        rolloverBoostPct: 0.35,
      },
      vessels: [
        {
          id: "VSL-401",
          vesselName: "MSC AURORA",
          imoNumber: "IMO 9842103",
          callSign: "3FKR8",
          liner: "MSC Mediterranean",
          linerTier: "TIER_1",
          berth: "Busan New Port Pier 4 (PNC)",
          category: "Technical Parts",
          supplierLabel: "Yeongdo Marine Tech Co., Ltd.",
          invoiceUsd: 385000,
          advanceUsd: 338800,
          holdbackPct: 12,
          tenorDays: 60,
          loadedAt: "2026-12-07 14:20 KST",
          maturityDate: "2027-02-05",
          portMisVerified: true,
          customsPermitNo: "BSN-2026-143-88210",
          stage: "LOADED_BUSAN",
        },
        {
          id: "VSL-402",
          vesselName: "MAERSK HAEUNDAE",
          imoNumber: "IMO 9778512",
          callSign: "OWQX2",
          liner: "A.P. Moller - Maersk",
          linerTier: "TIER_1",
          berth: "Busan New Port Pier 2 (BNCT)",
          category: "Ship Stores",
          supplierLabel: "Busan Maritime Supply Corp.",
          invoiceUsd: 320000,
          advanceUsd: 281600,
          holdbackPct: 12,
          tenorDays: 60,
          loadedAt: "2026-12-07 19:05 KST",
          maturityDate: "2027-02-05",
          portMisVerified: true,
          customsPermitNo: "BSN-2026-143-88244",
          stage: "AT_SEA_ACCRUING",
        },
        {
          id: "VSL-403",
          vesselName: "HMM ALGECIRAS",
          imoNumber: "IMO 9863297",
          callSign: "D7PQ9",
          liner: "HMM Co., Ltd.",
          linerTier: "TIER_1",
          berth: "Busan New Port Pier 5 (HJNC)",
          category: "Technical Parts",
          supplierLabel: "Dongsam Ship Parts Corp.",
          invoiceUsd: 440000,
          advanceUsd: 387200,
          holdbackPct: 12,
          tenorDays: 60,
          loadedAt: "2026-12-08 08:40 KST",
          maturityDate: "2027-02-06",
          portMisVerified: true,
          customsPermitNo: "BSN-2026-143-88309",
          stage: "AT_SEA_ACCRUING",
        },
        {
          id: "VSL-404",
          vesselName: "ONE COMMITMENT",
          imoNumber: "IMO 9629902",
          callSign: "9V3182",
          liner: "Ocean Network Express",
          linerTier: "TIER_1",
          berth: "Busan New Port Pier 3 (BCT)",
          category: "Marine Provisions",
          supplierLabel: "Nampo Ocean Provisions Inc.",
          invoiceUsd: 295000,
          advanceUsd: 259600,
          holdbackPct: 12,
          tenorDays: 60,
          loadedAt: "2026-12-08 16:15 KST",
          maturityDate: "2027-02-06",
          portMisVerified: true,
          customsPermitNo: "BSN-2026-143-88351",
          stage: "LOADED_BUSAN",
        },
        {
          id: "VSL-405",
          vesselName: "CMA CGM MARCO POLO",
          imoNumber: "IMO 9454436",
          callSign: "2FYT4",
          liner: "CMA CGM Group",
          linerTier: "TIER_1",
          berth: "Busan New Port Pier 1 (PNIT)",
          category: "Ship Stores",
          supplierLabel: "Korea Chandler Hub Co., Ltd.",
          invoiceUsd: 560000,
          advanceUsd: 492800,
          holdbackPct: 12,
          tenorDays: 60,
          loadedAt: "2026-12-08 21:30 KST",
          maturityDate: "2027-02-06",
          portMisVerified: true,
          customsPermitNo: "BSN-2026-143-88402",
          stage: "LOADED_BUSAN",
        },
      ],
    },
    {
      id: "COHORT-05",
      tokenSymbol: "pyBSN-05",
      code: "BUSAN-PARTS-90D",
      portHub: "BUSAN",
      titleEn: "Busan Engine & Technical Parts Pool #05",
      titleKo: "부산항 선박 엔진·기술부품 풀 #05",
      subtitleEn: "Higher-yield 90-day USD receivables for certified propulsion & deck machinery components.",
      subtitleKo: "90일 만기 고수익 선박 추진·갑판 기술부품 달러 매출채권 풀 (영도 국제선용품유통센터 법인)",
      status: "LIVE",
      tenorDays: 90,
      targetUsd: 1500000,
      raisedUsd: 930000,
      minTicketUsd: 500,
      maxTicketUsd: 200000,
      participantsCount: 112,
      tier1LinerSharePct: 78,
      closesInSeconds: 2 * 86400 + 6 * 3600 + 11 * 60 + 40,
      openScheduleLabelEn: "Open Now · 62% Filled",
      openScheduleLabelKo: "청약 진행 중 · 62% 모집",
      waterfall: {
        grossAssetYieldPct: 12.1,
        lossReservePct: 1.35,
        opsAndFxCostPct: 0.95,
        protocolFeePct: 1.4,
        netInvestorApyPct: 8.4,
        rolloverBoostPct: 0.35,
      },
      vessels: [
        {
          id: "VSL-501",
          vesselName: "EVER GIVEN II",
          imoNumber: "IMO 9891204",
          callSign: "H3RC4",
          liner: "Evergreen Marine",
          linerTier: "TIER_1",
          berth: "Busan New Port Pier 4 (PNC)",
          category: "Technical Parts",
          supplierLabel: "Busan Precision Valve Ltd.",
          invoiceUsd: 520000,
          advanceUsd: 457600,
          holdbackPct: 12,
          tenorDays: 90,
          loadedAt: "2026-12-08 11:00 KST",
          maturityDate: "2027-03-08",
          portMisVerified: true,
          customsPermitNo: "BSN-2026-143-88490",
          stage: "LOADED_BUSAN",
        },
        {
          id: "VSL-502",
          vesselName: "HAPAG-LLOYD BERLIN",
          imoNumber: "IMO 9914410",
          callSign: "DFGH7",
          liner: "Hapag-Lloyd AG",
          linerTier: "TIER_1",
          berth: "Busan North Port Pier 7",
          category: "Technical Parts",
          supplierLabel: "Youngdo Marine Diesel Corp.",
          invoiceUsd: 490000,
          advanceUsd: 431200,
          holdbackPct: 12,
          tenorDays: 90,
          loadedAt: "2026-12-08 17:45 KST",
          maturityDate: "2027-03-08",
          portMisVerified: true,
          customsPermitNo: "BSN-2026-143-88512",
          stage: "AT_SEA_ACCRUING",
        },
        {
          id: "VSL-503",
          vesselName: "COSCO SHIPPING ARIES",
          imoNumber: "IMO 9783491",
          callSign: "VRQT5",
          liner: "COSCO Shipping",
          linerTier: "TIER_1",
          berth: "Busan New Port Pier 2 (BNCT)",
          category: "Ship Stores",
          supplierLabel: "Saha Marine Logistics Ltd.",
          invoiceUsd: 490000,
          advanceUsd: 431200,
          holdbackPct: 12,
          tenorDays: 90,
          loadedAt: "2026-12-09 07:10 KST",
          maturityDate: "2027-03-09",
          portMisVerified: true,
          customsPermitNo: "BSN-2026-143-88544",
          stage: "LOADED_BUSAN",
        },
      ],
    },
    {
      id: "COHORT-06",
      tokenSymbol: "pyBSN-06",
      code: "BUSAN-TIER1-30D",
      portHub: "BUSAN",
      titleEn: "Busan Tier-1 Express 30-Day Pool #06",
      titleKo: "부산신항 Tier-1 초단기 30일 풀 #06",
      subtitleEn: "Ultra-short 30-day liquidity tranche backed exclusively by top-5 global container liners.",
      subtitleKo: "글로벌 Top-5 정기선사 지급확약 채권만 담은 30일 초단기 유동성 풀",
      status: "UPCOMING",
      tenorDays: 30,
      targetUsd: 2500000,
      raisedUsd: 0,
      minTicketUsd: 500,
      maxTicketUsd: 300000,
      participantsCount: 0,
      tier1LinerSharePct: 100,
      closesInSeconds: 5 * 86400,
      openScheduleLabelEn: "Opens Dec 22 · 14:00 UTC",
      openScheduleLabelKo: "12월 22일 23:00 KST 오픈",
      waterfall: {
        grossAssetYieldPct: 10.6,
        lossReservePct: 0.9,
        opsAndFxCostPct: 0.9,
        protocolFeePct: 1.3,
        netInvestorApyPct: 7.5,
        rolloverBoostPct: 0.35,
      },
      vessels: [],
    },
    {
      id: "SG-HUB-01",
      tokenSymbol: "pySGP-01",
      code: "SINGAPORE-OCEANSX",
      portHub: "SINGAPORE",
      titleEn: "Singapore Hub · MPA Oceans-X Pilot",
      titleKo: "싱가포르 허브 · MPA Oceans-X 파일럿",
      subtitleEn: "Next global maritime corridor connecting digitalPORT@SG API & MAS CMS licensed VCC.",
      subtitleKo: "싱가포르 MPA digitalPORT@SG·Oceans-X API 직결 아시아 제2 항만 풀 (2027 확장 예정)",
      status: "UPCOMING",
      tenorDays: 60,
      targetUsd: 5000000,
      raisedUsd: 0,
      minTicketUsd: 1000,
      maxTicketUsd: 500000,
      participantsCount: 0,
      tier1LinerSharePct: 92,
      closesInSeconds: 30 * 86400,
      openScheduleLabelEn: "Global Hub #2 · Planned Q4 2027",
      openScheduleLabelKo: "글로벌 2호 허브 · 2027 Q4 예정",
      waterfall: {
        grossAssetYieldPct: 11.2,
        lossReservePct: 1.1,
        opsAndFxCostPct: 0.9,
        protocolFeePct: 1.4,
        netInvestorApyPct: 7.8,
        rolloverBoostPct: 0.35,
      },
      vessels: [],
    },
    {
      id: "COHORT-03",
      tokenSymbol: "pyBSN-03",
      code: "BUSAN-SETTLED-03",
      portHub: "BUSAN",
      titleEn: "Busan New Port · 10 Vessels Pool #03",
      titleKo: "부산신항 외항선 10척 선용품 풀 #03",
      subtitleEn: "100% filled in 19 hours · All liner invoices settled on schedule with 0% default.",
      subtitleKo: "19시간 만에 100% 완판 · 만기 정시 상환 완료 (연체율 0%, 시연 트랙레코드)",
      status: "SETTLED",
      tenorDays: 60,
      targetUsd: 1800000,
      raisedUsd: 1800000,
      minTicketUsd: 500,
      maxTicketUsd: 200000,
      participantsCount: 162,
      tier1LinerSharePct: 88,
      closesInSeconds: 0,
      openScheduleLabelEn: "Settled On-Time · 0% Default",
      openScheduleLabelKo: "정시 상환 완료 · 연체 0%",
      settledOnTime: true,
      realizedApyPct: 8.1,
      waterfall: {
        grossAssetYieldPct: 11.6,
        lossReservePct: 1.2,
        opsAndFxCostPct: 0.9,
        protocolFeePct: 1.4,
        netInvestorApyPct: 8.1,
        rolloverBoostPct: 0.35,
      },
      vessels: [],
    },
    {
      id: "COHORT-02",
      tokenSymbol: "pyBSN-02",
      code: "BUSAN-SETTLED-02",
      portHub: "BUSAN",
      titleEn: "Busan Port Technical Parts Pool #02",
      titleKo: "부산항 선박부품 풀 #02",
      subtitleEn: "100% filled · Principal and 8.00% APY USDC distributed automatically.",
      subtitleKo: "100% 완판 · 원리금 및 연 8.00% USDC 자동 정산 완료 (시연 트랙레코드)",
      status: "SETTLED",
      tenorDays: 60,
      targetUsd: 1500000,
      raisedUsd: 1500000,
      minTicketUsd: 500,
      maxTicketUsd: 200000,
      participantsCount: 138,
      tier1LinerSharePct: 84,
      closesInSeconds: 0,
      openScheduleLabelEn: "Settled On-Time · 0% Default",
      openScheduleLabelKo: "정시 상환 완료 · 연체 0%",
      settledOnTime: true,
      realizedApyPct: 8.0,
      waterfall: {
        grossAssetYieldPct: 11.5,
        lossReservePct: 1.2,
        opsAndFxCostPct: 0.9,
        protocolFeePct: 1.4,
        netInvestorApyPct: 8.0,
        rolloverBoostPct: 0.35,
      },
      vessels: [],
    },
  ];
}

function createInitialPositions(): UserPosition[] {
  return [
    {
      id: "POS-301",
      cohortId: "COHORT-03",
      tokenSymbol: "pyBSN-03",
      titleEn: "Busan New Port · 10 Vessels Pool #03",
      titleKo: "부산신항 외항선 10척 선용품 풀 #03",
      principalUsd: 10000,
      apyPct: 8.1,
      tenorDays: 60,
      daysElapsed: 60,
      expectedYieldUsd: 133.15,
      accruedYieldUsd: 133.15,
      autoRollover: false,
      status: "MATURED_CLAIMABLE",
      subscribedAt: "2026-10-10",
      maturityDate: "2026-12-09",
      txHash: "4nX9kP2vL8qR7mT3wS6yZ1cB5hJ8dF2aK9eM3uV6pQ",
      leadVessel: "MAERSK MC-KINNEY MOLLER",
      leadImo: "IMO 9619907",
      voyageStage: "LINER_PAID",
    },
    {
      id: "POS-401",
      cohortId: "COHORT-04",
      tokenSymbol: "pyBSN-04",
      titleEn: "Busan New Port · 12 Container Vessels Pool",
      titleKo: "부산신항 외항선 12척 선용품 풀 #04",
      principalUsd: 15000,
      apyPct: 8.35,
      tenorDays: 60,
      daysElapsed: 18,
      expectedYieldUsd: 205.89,
      accruedYieldUsd: 61.77,
      autoRollover: true,
      status: "ACTIVE",
      subscribedAt: "2026-11-21",
      maturityDate: "2027-01-20",
      txHash: "2gR7vK9xM4pL8nQ5wT1yC6bH3jD9fS2aE8uV4mZ1kW",
      leadVessel: "HMM ALGECIRAS",
      leadImo: "IMO 9863297",
      voyageStage: "AT_SEA_ACCRUING",
    },
  ];
}

export function createInitialStore(): PortYieldStore {
  return {
    walletAddress: "7xK9mP4vQ2rT8nL5cW3yB6hJ9dF2aE8uV4mP2",
    walletJurisdiction: "EU_RETAIL",
    kycSasVerified: true,
    walletUsdcBalance: 50000,
    cohorts: createInitialCohorts(),
    positions: createInitialPositions(),
    notifyCohortIds: [],
    updatedAt: new Date().toISOString(),
  };
}

// Singleton in-memory store across Next.js route handlers (client also mirrors to localStorage)
const globalForPortYield = globalThis as unknown as { __portyieldStore?: PortYieldStore };

export function getStore(): PortYieldStore {
  if (!globalForPortYield.__portyieldStore) {
    globalForPortYield.__portyieldStore = createInitialStore();
  }
  return globalForPortYield.__portyieldStore;
}

export function resetStore(): PortYieldStore {
  globalForPortYield.__portyieldStore = createInitialStore();
  return globalForPortYield.__portyieldStore;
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
      error: "Non-eligible jurisdiction (US/KR/SG retail) blocked at Solana Token-2022 ACL & SAS gate.",
      store,
    };
  }

  if (!cohort) {
    return { ok: false, error: "Cohort pool not found.", store };
  }
  if (cohort.status !== "LIVE") {
    return { ok: false, error: "This cohort is not currently open for subscription.", store };
  }
  const amount = Math.round(Number(params.amountUsd));
  if (!Number.isFinite(amount) || amount < cohort.minTicketUsd) {
    return { ok: false, error: `Minimum subscription is $${cohort.minTicketUsd.toLocaleString()} USDC.`, store };
  }
  if (amount > store.walletUsdcBalance) {
    return { ok: false, error: "Insufficient USDC balance in connected wallet.", store };
  }
  const remaining = cohort.targetUsd - cohort.raisedUsd;
  if (amount > remaining) {
    return { ok: false, error: `Only $${remaining.toLocaleString()} USDC remaining in this cohort.`, store };
  }

  const calc = computeWaterfallExact(amount, cohort.tenorDays, cohort.waterfall, params.autoRollover);
  const now = new Date();
  const mat = new Date(now.getTime() + cohort.tenorDays * 86400 * 1000);
  const txHash = crypto.createHash("sha256").update(`${cohort.id}:${amount}:${now.getTime()}`).digest("hex").slice(0, 42);
  const lead = cohort.vessels[0];

  const newPos: UserPosition = {
    id: `POS-${Math.floor(500 + Math.random() * 499)}`,
    cohortId: cohort.id,
    tokenSymbol: cohort.tokenSymbol,
    titleEn: cohort.titleEn,
    titleKo: cohort.titleKo,
    principalUsd: amount,
    apyPct: calc.effectiveApyPct,
    tenorDays: cohort.tenorDays,
    daysElapsed: 0,
    expectedYieldUsd: calc.netYieldUsd,
    accruedYieldUsd: 0,
    autoRollover: params.autoRollover,
    status: "ACTIVE",
    subscribedAt: now.toISOString().slice(0, 10),
    maturityDate: mat.toISOString().slice(0, 10),
    txHash,
    leadVessel: lead ? lead.vesselName : "BUSAN NEW PORT VESSEL",
    leadImo: lead ? lead.imoNumber : "IMO 9842103",
    voyageStage: "LOADED_BUSAN",
  };

  store.walletUsdcBalance = Number((store.walletUsdcBalance - amount).toFixed(2));
  cohort.raisedUsd += amount;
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
    return { ok: false, error: "Position is not yet matured for USDC claim.", store };
  }
  const payout = Number((pos.principalUsd + pos.accruedYieldUsd).toFixed(2));
  store.walletUsdcBalance = Number((store.walletUsdcBalance + payout).toFixed(2));
  pos.status = "CLAIMED";
  store.updatedAt = new Date().toISOString();
  return { ok: true, claimedUsd: payout, store };
}

export function togglePositionRollover(positionId: string): { ok: boolean; store: PortYieldStore } {
  const store = getStore();
  const pos = store.positions.find((p) => p.id === positionId);
  if (pos && pos.status === "ACTIVE") {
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
