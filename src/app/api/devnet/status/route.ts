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

  return NextResponse.json({
    rpcEndpoint: RPC,
    rpcOnline,
    liveSlot,
    sasProgramId: "22zoJMtdu4tQc2PzL74ZUT7FrwgB1Udec8DdW4yw4BdG",
    token2022ProgramId: "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",
    extensions: [
      "DefaultAccountState::Frozen (SAS Non-US/KR KYC Thaw)",
      "PausableConfig (O(1) Emergency Halt · ~1,683 CU)",
      "ConfidentialTransferMint (Institutional Auditor Key)",
      "TokenMetadata (Cohort #04 Busan New Port Invoice Hash)",
    ],
    checkedAt: new Date().toISOString(),
  });
}
