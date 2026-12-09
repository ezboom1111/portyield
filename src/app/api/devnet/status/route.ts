import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { Connection } from "@solana/web3.js";

export const dynamic = "force-dynamic";

const RPC = "https://api.devnet.solana.com";

export async function GET() {
  let rpcOnline = false;
  let liveSlot: number | null = null;
  try {
    const conn = new Connection(RPC, "confirmed");
    liveSlot = await conn.getSlot();
    rpcOnline = true;
  } catch {
    rpcOnline = false;
  }

  let proofs: { cluster?: string; mint?: string; steps?: Array<Record<string, unknown>> } | null = null;
  try {
    const p = path.join(process.cwd(), "src", "lib", "devnet-proofs.json");
    if (fs.existsSync(p)) {
      const parsed = JSON.parse(fs.readFileSync(p, "utf8"));
      if (parsed && Array.isArray(parsed.steps) && parsed.steps.some((s: { signature?: string }) => s.signature)) {
        proofs = parsed;
      }
    }
  } catch {
    proofs = null;
  }

  return NextResponse.json({
    rpcEndpoint: RPC,
    rpcOnline,
    liveSlot,
    deployedOnDevnet: Boolean(proofs),
    devnetMint: proofs?.mint ?? null,
    devnetProofs: proofs,
    sasProgramId: "22zoJMtdu4tQc2PzL74ZUT7FrwgB1Udec8DdW4yw4BdG",
    token2022ProgramId: "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",
    extensions: proofs
      ? [
          `Deployed on Devnet: Mint ${proofs.mint}`,
          "DefaultAccountState::Frozen (Allowlist KYC Thaw verified on Devnet)",
          "PausableConfig (Emergency Halt 0x43 verified on Devnet)",
          "Planned (not deployed): ConfidentialTransferMint (Institutional Auditor Key)",
        ]
      : [
          "Planned (not deployed): DefaultAccountState::Frozen (SAS Non-US Professional KYC Thaw)",
          "Planned (not deployed): PausableConfig (O(1) Emergency Halt)",
          "Planned (not deployed): ConfidentialTransferMint (Institutional Auditor Key)",
          "Planned (not deployed): TokenMetadata (Busan Port Invoice Hash Registry)",
        ],
    checkedAt: new Date().toISOString(),
  });
}
