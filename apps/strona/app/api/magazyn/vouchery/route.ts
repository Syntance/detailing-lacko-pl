import { NextResponse } from "next/server";
import { z } from "zod";
import { getAdminSessionEmail } from "@/lib/auth";
import { normalizujKod, voucherAkcjaSchema, voucherNowySchema } from "@/lib/vouchery";
import {
  getVoucher,
  getVoucherPoKodzie,
  historiaVouchera,
  listVouchery,
  wykonajAkcje,
  wystawVouchery,
} from "@/lib/vouchery-store";

export const dynamic = "force-dynamic";

/**
 * Vouchery w panelu. Sesja sprawdzana przez odczyt e-maila admina — ten sam
 * e-mail idzie do dziennika operacji vouchera (kto wystawił, kto zrealizował).
 */
async function admin(): Promise<string | null> {
  return getAdminSessionEmail();
}

const unauthorized = () =>
  NextResponse.json({ error: "Sesja wygasła — zaloguj się ponownie.", code: "unauthorized" }, { status: 401 });

const zlyFormularz = (issues: z.ZodIssue[]) =>
  NextResponse.json(
    {
      error: issues[0]?.message && issues[0].message !== "Required" ? issues[0].message : "Uzupełnij poprawnie formularz.",
      code: "validation_error",
      issues: issues.slice(0, 8),
    },
    { status: 400 },
  );

/** Nieoczekiwany błąd zapisu: szczegóły do logów, w panelu jasno, że nic się nie zapisało. */
const bladSerwera = (operacja: string, error: unknown) => {
  console.error(`[vouchery] ${operacja}:`, error);
  return NextResponse.json(
    { error: "Błąd serwera — nic nie zostało zapisane. Spróbuj ponownie.", code: "server_error" },
    { status: 500 },
  );
};

/** GET — lista; GET ?id=… — jeden voucher z historią; GET ?kod=… — id po zeskanowanym kodzie. */
export async function GET(request: Request) {
  if (!(await admin())) return unauthorized();
  const { searchParams } = new URL(request.url);
  const wpisanyKod = searchParams.get("kod");
  if (wpisanyKod !== null) {
    const kod = normalizujKod(wpisanyKod.slice(0, 32));
    const voucher = kod ? await getVoucherPoKodzie(kod) : null;
    if (!voucher) return NextResponse.json({ error: "Nie ma takiego vouchera.", code: "not_found" }, { status: 404 });
    return NextResponse.json({ id: voucher.id });
  }
  const id = searchParams.get("id");
  if (id) {
    if (!z.string().uuid().safeParse(id).success) {
      return NextResponse.json({ error: "Nieprawidłowe id", code: "bad_id" }, { status: 400 });
    }
    const voucher = await getVoucher(id);
    if (!voucher) return NextResponse.json({ error: "Nie ma takiego vouchera.", code: "not_found" }, { status: 404 });
    return NextResponse.json({ voucher, ...(await historiaVouchera(id)) });
  }
  return NextResponse.json({ vouchery: await listVouchery() });
}

/** POST — wystawienie jednego vouchera albo serii. */
export async function POST(request: Request) {
  const kto = await admin();
  if (!kto) return unauthorized();
  const parsed = voucherNowySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return zlyFormularz(parsed.error.issues);
  try {
    const wynik = await wystawVouchery(parsed.data, kto);
    if (!wynik.ok) return NextResponse.json({ error: wynik.error, code: wynik.code }, { status: wynik.status });
    return NextResponse.json({ ok: true, ids: wynik.ids }, { status: 201 });
  } catch (error) {
    return bladSerwera("Wystawienie nie powiodło się", error);
  }
}

/** PATCH — opłata, realizacja, przedłużenie, anulowanie, edycja opisu. */
export async function PATCH(request: Request) {
  const kto = await admin();
  if (!kto) return unauthorized();
  const parsed = voucherAkcjaSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return zlyFormularz(parsed.error.issues);
  try {
    const wynik = await wykonajAkcje(parsed.data, kto);
    if (!wynik.ok) return NextResponse.json({ error: wynik.error, code: wynik.code }, { status: wynik.status });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return bladSerwera(`Operacja „${parsed.data.akcja}” nie powiodła się`, error);
  }
}
