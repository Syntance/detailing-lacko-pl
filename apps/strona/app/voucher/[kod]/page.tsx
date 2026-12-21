import type { Metadata } from "next";
import { headers } from "next/headers";
import { VoucherStatus } from "@/components/sections/voucher-status";
import { getKontakt } from "@/lib/site-data";
import { sprawdzKodPublicznie } from "@/lib/vouchery-publiczne";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { absolute: "Status vouchera — Detailing i Wulkanizacja Łącko" },
  robots: { index: false, follow: false },
};

/** Cel kodu QR z karty vouchera: aktualny status bez logowania i bez danych osobowych. */
export default async function VoucherStatusPage({ params }: { params: Promise<{ kod: string }> }) {
  const { kod } = await params;
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip")?.trim() || "unknown";
  const [wynik, kontakt] = await Promise.all([
    sprawdzKodPublicznie(decodeURIComponent(kod).slice(0, 32), ip),
    getKontakt(),
  ]);
  return (
    <VoucherStatus
      voucher={wynik.ok ? wynik.voucher : null}
      blad={wynik.ok ? undefined : wynik.error}
      wpisanyKod={wynik.ok ? undefined : decodeURIComponent(kod).slice(0, 32)}
      kontakt={kontakt}
    />
  );
}
