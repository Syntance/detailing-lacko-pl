import { NextResponse } from "next/server";
import { z } from "zod";
import { requestIp } from "@/lib/rate-limit";
import { sprawdzKodPublicznie } from "@/lib/vouchery-publiczne";

export const dynamic = "force-dynamic";

const kodSchema = z.string().trim().min(1).max(32);

/** GET /api/vouchery/sprawdz?kod=… — publiczne, z limitem prób na IP. */
export async function GET(request: Request) {
  const parsed = kodSchema.safeParse(new URL(request.url).searchParams.get("kod") ?? "");
  if (!parsed.success) {
    return NextResponse.json({ error: "Podaj kod vouchera.", code: "validation_error" }, { status: 400 });
  }
  const wynik = await sprawdzKodPublicznie(parsed.data, requestIp(request));
  if (wynik.ok) return NextResponse.json({ voucher: wynik.voucher });
  const status = wynik.code === "limit" ? 429 : wynik.code === "brak" ? 404 : 400;
  return NextResponse.json(
    { error: wynik.error, code: wynik.code },
    {
      status,
      headers: wynik.retryAfterSeconds ? { "Retry-After": String(wynik.retryAfterSeconds) } : undefined,
    },
  );
}
