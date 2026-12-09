import { NextResponse } from "next/server";
import { getStore, resetStore } from "@/lib/portyield-engine";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(getStore());
}

export async function DELETE() {
  return NextResponse.json(resetStore());
}
