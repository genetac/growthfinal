import { and, desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { ensureRuntimeSchema } from "@/db/bootstrap";
import { productLicenses } from "@/db/schema";
import {
  authenticatedEmailFromRequest,
  principalEmailFromRequest,
} from "@/lib/runtime";

export async function GET(request: Request) {
  try {
    const authenticated = authenticatedEmailFromRequest(request);
    const email = principalEmailFromRequest(request);
    if (!authenticated && email.endsWith("@growth-os.local")) {
      return NextResponse.json({ licensed: true, mode: "local-personal" });
    }
    if (!authenticated) return NextResponse.json({ licensed: false }, { status: 401 });
    await ensureRuntimeSchema();
    const license = await getDb().query.productLicenses.findFirst({
      where: and(
        eq(productLicenses.email, email),
        eq(productLicenses.product, "growth-os-scout"),
        eq(productLicenses.status, "active"),
      ),
      orderBy: [desc(productLicenses.issuedAt)],
    });
    return NextResponse.json({ licensed: Boolean(license), issuedAt: license?.issuedAt || null });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "License check failed." },
      { status: 400 },
    );
  }
}
