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

// 1. Waterfall BigInt exact conservation across 500 random amounts & tenors
const wf = {
  grossAssetYieldPct: 11.5,
  lossReservePct: 1.2,
  opsAndFxCostPct: 0.9,
  protocolFeePct: 1.4,
  netInvestorApyPct: 8.0,
  rolloverBoostPct: 0.35,
};
for (let i = 1; i <= 500; i++) {
  const amt = i * 371 + 123;
  const tenor = [30, 60, 90][i % 3];
  const rollover = i % 2 === 0;
  const r = computeWaterfallExact(amt, tenor, wf, rollover);
  ok(r.exactDiffMicroUsdc === "0", `conservation atoms must be 0 for amt=${amt}`);
  ok(r.conservationErrorUsd === 0, `conservation usd diff must be 0 for amt=${amt}`);
  ok(r.totalPayoutUsd > amt, "total payout must exceed principal");
}

// 2. Baseline $2.0M 60D check matches IR waterfall
const base = computeWaterfallExact(2_000_000, 60, wf, false);
ok(Math.abs(base.grossYieldUsd - 37808.22) < 1, "gross yield ~$37,808");
ok(Math.abs(base.netYieldUsd - 26301.37) < 1, "net yield ~$26,301");
ok(base.spreadOverTreasuryBps === 447, "spread over 3.53% treasury = 447 bps");

// 3. Port-MIS 5-layer verification tests
const vValid = verifyPortMisInvoice({
  vesselName: "MSC AURORA",
  callSign: "3FKR8",
  portMisBerthed: true,
  customsPermitValid: true,
  captainReceiptSigned: true,
  invoiceUsd: 385000,
  vesselGrossTonnage: 232000,
  duplicateHashFound: false,
});
ok(vValid.verdict === "APPROVED" && vValid.maxAdvancePct === 88, "valid vessel approved");

const vGhost = verifyPortMisInvoice({
  vesselName: "GHOST",
  callSign: "XXXX0",
  portMisBerthed: false,
  customsPermitValid: false,
  captainReceiptSigned: true,
  invoiceUsd: 100000,
  vesselGrossTonnage: 80000,
  duplicateHashFound: false,
});
ok(vGhost.verdict === "REJECTED" && vGhost.maxAdvancePct === 0, "ghost vessel rejected");

const vDouble = verifyPortMisInvoice({
  vesselName: "HMM",
  callSign: "D7PQ9",
  portMisBerthed: true,
  customsPermitValid: true,
  captainReceiptSigned: true,
  invoiceUsd: 200000,
  vesselGrossTonnage: 200000,
  duplicateHashFound: true,
});
ok(vDouble.verdict === "REJECTED", "double financing hash rejected");

const vInflated = verifyPortMisInvoice({
  vesselName: "TINY",
  callSign: "D9AB2",
  portMisBerthed: true,
  customsPermitValid: true,
  captainReceiptSigned: true,
  invoiceUsd: 500000,
  vesselGrossTonnage: 10000,
  duplicateHashFound: false,
});
ok(vInflated.verdict === "REJECTED", "inflated invoice vs GT rejected");

// 4. End-to-end subscription, SAS jurisdiction block, rollover, claim
const s0 = resetStore();
ok(s0.walletUsdcBalance === 50000, "initial wallet balance $50,000");

const blocked = subscribeToCohort({
  cohortId: "COHORT-04",
  amountUsd: 5000,
  autoRollover: true,
  restrictedJurisdiction: true,
});
ok(!blocked.ok && blocked.errorCode === "0x11 SAS_JURISDICTION_BLOCKED", "restricted US/KR blocked");

const sub = subscribeToCohort({
  cohortId: "COHORT-04",
  amountUsd: 5000,
  autoRollover: true,
});
ok(sub.ok && sub.store.walletUsdcBalance === 45000, "wallet deducted to $45,000");
ok(sub.position && sub.position.apyPct === 8.35, "auto-rollover boost applied (8.35%)");

const tog = togglePositionRollover(sub.position.id);
ok(tog.ok && tog.store.positions[0].apyPct === 8.0, "rollover toggle back to 8.00%");

const clm = claimMaturedPosition("POS-301");
ok(clm.ok && Math.abs(clm.claimedUsd - 10133.15) < 0.01, "matured position claimed");
ok(Math.abs(clm.store.walletUsdcBalance - 55133.15) < 0.01, "wallet credited with principal + yield");

console.log(`ALL PASS: ${passed}/${passed} PortYield invariants verified (conservation diff = 0.000000)`);
