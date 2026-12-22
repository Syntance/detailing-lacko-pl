import type { Metadata } from "next";
import { headers } from "next/headers";
import { VoucherStatus } from "@/components/sections/voucher-status";
import { getAdminSessionEmail } from "@/lib/auth";
import { getKontakt } from "@/lib/site-data";
import { normalizujKod, uslugiDoWykonania, voucherPubliczny } from "@/lib/vouchery";
import { getVoucherPoKodzie } from "@/lib/vouchery-store";
import { sprawdzKodPublicznie } from "@/lib/vouchery-publiczne";

export const dynamic = "force-dynamic";

/** Uszkodzony adres (np. „%E0") to po prostu zły kod, nie błąd 500. */
function odkoduj(tekst: string): string {
  try {
    return decodeURIComponent(tekst);
  } catch {
    return tekst;
  }
}

export const metadata: Metadata = {
  title: { absolute: "Status vouchera — Detailing i Wulkanizacja Łącko" },
  robots: { index: false, follow: false },
};

/**
 * Cel kodu QR z karty vouchera. Klient widzi aktualny status — bez logowania
 * i bez danych osobowych. Zalogowany właściciel pod tym samym adresem dostaje
 * też przycisk zaliczenia (i nie zużywa limitu sprawdzeń).
 */
export default async function VoucherStatusPage({ params }: { params: Promise<{ kod: string }> }) {
  const { kod: surowy } = await params;
  const wpisany = odkoduj(surowy).slice(0, 32);
  const kod = normalizujKod(wpisany);
  if (kod && (await getAdminSessionEmail())) {
    const [v, kontakt] = await Promise.all([getVoucherPoKodzie(kod), getKontakt()]);
    if (v) {
      const publiczny = voucherPubliczny(v);
      return (
        <VoucherStatus
          voucher={publiczny}
          kontakt={kontakt}
          obsluga={{
            id: v.id,
            kod: v.kod,
            typ: v.typ,
            status: publiczny.status,
            saldo: v.saldo,
            uslugi: uslugiDoWykonania(v).map(({ id, nazwa, cena }) => ({ id, nazwa, cena })),
            waznyDo: v.waznyDo,
            obdarowany: v.obdarowany,
          }}
        />
      );
    }
  }
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip")?.trim() || "unknown";
  const [wynik, kontakt] = await Promise.all([
    sprawdzKodPublicznie(wpisany, ip),
    getKontakt(),
  ]);
  return (
    <VoucherStatus
      voucher={wynik.ok ? wynik.voucher : null}
      blad={wynik.ok ? undefined : wynik.error}
      wpisanyKod={wynik.ok ? undefined : wpisany}
      kontakt={kontakt}
    />
  );
}
