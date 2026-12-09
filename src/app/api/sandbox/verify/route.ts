import { NextResponse } from "next/server";
import { verifyPortMisInvoice, type PortMisVerificationInput } from "@/lib/portyield-engine";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as Partial<PortMisVerificationInput>;
    const input: PortMisVerificationInput = {
      vesselName: String(body.vesselName || "DEMO VESSEL 01"),
      callSign: String(body.callSign || "DM01X"),
      portMisBerthed: body.portMisBerthed !== false,
      customsPermitValid: body.customsPermitValid !== false,
      captainReceiptSigned: body.captainReceiptSigned !== false,
      managerApproved: body.managerApproved !== false,
      invoiceUsd: Number(body.invoiceUsd ?? 113000),
      vesselGrossTonnage: Number(body.vesselGrossTonnage ?? 120000),
      duplicateHashFound: Boolean(body.duplicateHashFound),
    };
    const result = verifyPortMisInvoice(input);
    return NextResponse.json({ input, result });
  } catch {
    return NextResponse.json({ error: "Invalid verification simulation payload" }, { status: 400 });
  }
}
