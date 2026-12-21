import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { VoucherStatus } from "@/components/sections/voucher-status";
import { getKontakt } from "@/lib/site-data";
import { normalizujKod } from "@/lib/vouchery";

export const metadata: Metadata = {
  title: { absolute: "Sprawdź voucher — Detailing i Wulkanizacja Łącko" },
  robots: { index: false, follow: false },
};

/** Ręczne wpisanie kodu. Poprawny kod → strona statusu; literówka → komunikat tutaj. */
export default async function VoucherPage({
  searchParams,
}: {
  searchParams: Promise<{ kod?: string }>;
}) {
  const wpisany = ((await searchParams).kod ?? "").slice(0, 32);
  if (wpisany) {
    const kod = normalizujKod(wpisany);
    if (kod) redirect(`/voucher/${kod}`);
  }
  const kontakt = await getKontakt();
  return (
    <VoucherStatus
      voucher={null}
      wpisanyKod={wpisany}
      blad={wpisany ? "To nie wygląda na poprawny kod vouchera — sprawdź, czy nie ma literówki." : undefined}
      kontakt={kontakt}
    />
  );
}
