import { NextResponse } from "next/server";
import { claimMaturedPosition, togglePositionRollover } from "@/lib/portyield-engine";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const action = String(body.action || "");
    const positionId = String(body.positionId || "");
    if (action === "CLAIM") {
      const res = claimMaturedPosition(positionId);
      return NextResponse.json(res, { status: res.ok ? 200 : 400 });
    }
    if (action === "TOGGLE_ROLLOVER") {
      const res = togglePositionRollover(positionId);
      return NextResponse.json(res);
    }
    return NextResponse.json({ ok: false, error: "Unknown portfolio action" }, { status: 400 });
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid request payload" }, { status: 400 });
  }
}
