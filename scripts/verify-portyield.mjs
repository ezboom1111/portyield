import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const srcPath = path.resolve("src/lib/portyield-engine.ts");
const code = fs.readFileSync(srcPath, "utf8");
const transpiled = ts.transpileModule(code, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
    esModuleInterop: true,
  },
}).outputText;

const mod = { exports: {} };
const fn = new Function("require", "module", "exports", transpiled);
fn(require, mod, mod.exports);

const {
  computeWaterfallExact,
  verifyPortMisInvoice,
  resetStore,
  subscribeToCohort,
  claimMaturedPosition,
  togglePositionRollover,
} = mod.exports;

let passed = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  passed++;
}

// 1. Stage 1 ($1.0M, 60D) exact waterfall check
const wf1 = {
  grossAssetYieldPct: 9.0,
  lossReservePct: 1.2,
  opsAndFxCostPct: 0.8,
  protocolFeePct: 1.0,
  netInvestorApyPct: 6.0,
  rolloverBoostPct: 0,
};
const s1Base = computeWaterfallExact(1_000_000, 60, wf1, false);
ok(Math.abs(s1Base.grossYieldUsd - 14794.52) < 0.02, `Stage 1 gross expected 14794.52, got ${s1Base.grossYieldUsd}`);
ok(Math.abs(s1Base.netYieldUsd - 9863.01) < 0.02, `Stage 1 net expected 9863.01, got ${s1Base.netYieldUsd}`);
ok(Math.abs(s1Base.protocolFeeUsd - 1643.84) < 0.02, `Stage 1 fee expected 1643.84, got ${s1Base.protocolFeeUsd}`);
ok(s1Base.spreadOverTreasuryBps === 233, `Stage 1 spread over 3.67% treasury = 233 bps, got ${s1Base.spreadOverTreasuryBps}`);

// 2. Stage 2 ($2.0M, 60D) exact waterfall check + 500 sweep
const wf2 = {
  grossAssetYieldPct: 11.5,
  lossReservePct: 1.8,
  opsAndFxCostPct: 0.9,
  protocolFeePct: 0.8,
  netInvestorApyPct: 8.0,
  rolloverBoostPct: 0.35,
};
for (let i = 1; i <= 500; i++) {
  const amt = i * 371 + 123;
  const tenor = [30, 60, 90][i % 3];
  const rollover = i % 2 === 0;
  const r = computeWaterfallExact(amt, tenor, wf2, rollover);
  ok(r.exactDiffMicroUsdc === "0", `conservation atoms must be 0 for amt=${amt}`);
  ok(r.conservationErrorUsd === 0, `conservation usd diff must be 0 for amt=${amt}`);
  ok(r.totalPayoutUsd > amt, "total payout must exceed principal");
}
const s2Base = computeWaterfallExact(2_000_000, 60, wf2, false);
ok(Math.abs(s2Base.grossYieldUsd - 37808.22) < 0.02, "Stage 2 gross yield $37,808.22");
ok(Math.abs(s2Base.netYieldUsd - 26301.37) < 0.02, "Stage 2 net yield $26,301.37");
ok(s2Base.spreadOverTreasuryBps === 433, `Stage 2 spread over 3.67% treasury = 433 bps, got ${s2Base.spreadOverTreasuryBps}`);

// 3. Rule-engine verification presets (Confirmed, Document, Ghost, Double, Inflated)
const vConfirmed = verifyPortMisInvoice({
  vesselName: "DEMO VESSEL 01",
  callSign: "DM01X",
  portMisBerthed: true,
  customsPermitValid: true,
  captainReceiptSigned: true,
  managerApproved: true,
  invoiceUsd: 113000,
  vesselGrossTonnage: 120000,
  duplicateHashFound: false,
});
ok(vConfirmed.verdict === "APPROVED" && vConfirmed.tier === "CONFIRMED" && vConfirmed.maxAdvancePct === 88, "confirmed tier approved");

const vDoc = verifyPortMisInvoice({
  vesselName: "DEMO VESSEL 02",
  callSign: "DM02X",
  portMisBerthed: true,
  customsPermitValid: true,
  captainReceiptSigned: true,
  managerApproved: false,
  invoiceUsd: 80000,
  vesselGrossTonnage: 90000,
  duplicateHashFound: false,
});
ok(vDoc.verdict === "APPROVED" && vDoc.tier === "DOCUMENT" && vDoc.poolRoute === "STAGE_2_DOC", "unapproved invoice routed to Stage 2 Document tier");

const vGhost = verifyPortMisInvoice({
  vesselName: "GHOST",
  callSign: "XXXX0",
  portMisBerthed: false,
  customsPermitValid: false,
  captainReceiptSigned: true,
  managerApproved: false,
  invoiceUsd: 100000,
  vesselGrossTonnage: 80000,
  duplicateHashFound: false,
});
ok(vGhost.verdict === "REJECTED" && vGhost.tier === "BLOCKED" && vGhost.maxAdvancePct === 0, "ghost vessel rejected");

const vDouble = verifyPortMisInvoice({
  vesselName: "DUP",
  callSign: "DM03X",
  portMisBerthed: true,
  customsPermitValid: true,
  captainReceiptSigned: true,
  managerApproved: true,
  invoiceUsd: 80000,
  vesselGrossTonnage: 120000,
  duplicateHashFound: true,
});
ok(vDouble.verdict === "REJECTED", "double financing hash rejected");

const vInflated = verifyPortMisInvoice({
  vesselName: "TINY",
  callSign: "DM09X",
  portMisBerthed: true,
  customsPermitValid: true,
  captainReceiptSigned: true,
  managerApproved: true,
  invoiceUsd: 450000,
  vesselGrossTonnage: 12000,
  duplicateHashFound: false,
});
ok(vInflated.verdict === "REJECTED", "inflated invoice vs GT rejected");

// 4. End-to-end Stage 1 INST-01 single-obligor cap, subscription, limits, rollover, claim
const s0 = resetStore();
ok(s0.walletUsdcBalance === 500000, "initial professional demo wallet balance $500,000");

const inst01 = s0.cohorts.find((c) => c.id === "INST-01");
ok(Boolean(inst01), "INST-01 cohort exists");
const sumAdv = inst01.vessels.reduce((acc, v) => acc + v.advanceUsd, 0);
ok(sumAdv === inst01.targetUsd && sumAdv === 1000000, `INST-01 sum(advanceUsd) === targetUsd === $1,000,000 (got ${sumAdv})`);
for (const v of inst01.vessels) {
  const share = (v.advanceUsd / inst01.targetUsd) * 100;
  ok(share <= 10.0, `single obligor ${v.id} share ${share.toFixed(2)}% must be <= 10%`);
}

const blocked = subscribeToCohort({
  cohortId: "INST-01",
  amountUsd: 100000,
  autoRollover: false,
  restrictedJurisdiction: true,
});
ok(!blocked.ok && blocked.errorCode === "0x11 SAS_JURISDICTION_BLOCKED", "restricted jurisdiction blocked");

const badFloat = subscribeToCohort({ cohortId: "INST-01", amountUsd: 100000.4, autoRollover: false });
ok(!badFloat.ok, "non-integer subscription rejected");

const overMax = subscribeToCohort({ cohortId: "INST-01", amountUsd: 600000, autoRollover: false });
ok(!overMax.ok, "over maxTicketUsd rejected");

const sub = subscribeToCohort({ cohortId: "INST-01", amountUsd: 100000, autoRollover: false });
ok(sub.ok && sub.store.walletUsdcBalance === 400000, "wallet deducted from $500,000 to $400,000");
ok(sub.position && sub.position.apyPct === 6.0, "Stage 1 net APY is 6.00%");

const tog = togglePositionRollover(sub.position.id);
ok(tog.ok && tog.store.positions[0].apyPct === 6.0, "Stage 1 rollover toggle keeps 6.00% (boost 0)");

const badTog = togglePositionRollover("NON_EXISTENT");
ok(!badTog.ok, "missing position returns ok:false");

const clm = claimMaturedPosition("POS-301");
ok(clm.ok && Math.abs(clm.claimedUsd - 151479.45) < 0.01, "POS-301 matured $151,479.45 claimed");
ok(Math.abs(clm.store.walletUsdcBalance - 551479.45) < 0.01, "wallet credited to $551,479.45");

console.log(`ALL PASS: ${passed}/${passed} PortYield V2 checks passed (fee-residual integer allocation error = 0)`);
