import { NextResponse } from "next/server";
import { subscribeToCohort, toggleNotifyCohort } from "@/lib/portyield-engine";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    if (body.action === "NOTIFY") {
      const store = toggleNotifyCohort(String(body.cohortId || ""));
      return NextResponse.json({ ok: true, store });
    }
    const result = subscribeToCohort({
      cohortId: String(body.cohortId || ""),
      amountUsd: Number(body.amountUsd || 0),
      autoRollover: Boolean(body.autoRollover),
      restrictedJurisdiction: Boolean(body.restrictedJurisdiction),
    });
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error, errorCode: result.errorCode },
        { status: 400 }
      );
    }
    return NextResponse.json(result, { status: 200 });
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid request payload" }, { status: 400 });
  }
}
