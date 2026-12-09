import { NextResponse } from "next/server";
import { verifyPortMisInvoice, type PortMisVerificationInput } from "@/lib/portyield-engine";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as Partial<PortMisVerificationInput>;
    const input: PortMisVerificationInput = {
      vesselName: String(body.vesselName || "MSC AURORA"),
      callSign: String(body.callSign || "3FKR8"),
      portMisBerthed: body.portMisBerthed !== false,
      customsPermitValid: body.customsPermitValid !== false,
      captainReceiptSigned: body.captainReceiptSigned !== false,
      invoiceUsd: Number(body.invoiceUsd ?? 385000),
      vesselGrossTonnage: Number(body.vesselGrossTonnage ?? 232000),
      duplicateHashFound: Boolean(body.duplicateHashFound),
    };
    const result = verifyPortMisInvoice(input);
    return NextResponse.json({ input, result });
  } catch {
    return NextResponse.json({ error: "Invalid Port-MIS verification payload" }, { status: 400 });
  }
}
