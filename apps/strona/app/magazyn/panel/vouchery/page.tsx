import { VoucheryClient, type KategoriaUslug } from "@/components/magazyn/vouchery-client";
import type { CennikData } from "@/lib/cennik";
import type { Linia } from "@/lib/linie";
import { buildRezerwacjaCennik } from "@/lib/rezerwacje";
import { getCennik, getCennikWulkanizacja, getKontakt } from "@/lib/site-data";
import { adresStronyVouchera, normalizujKod } from "@/lib/vouchery";
import { listVouchery } from "@/lib/vouchery-store";

export const dynamic = "force-dynamic";

export const metadata = { title: "Vouchery" };

/** Pozycje do wyboru na voucherze: widoczne kategorie, tylko z kwotą. */
function uslugiDoWyboru(cennik: CennikData): KategoriaUslug[] {
  return buildRezerwacjaCennik(cennik)
    .map((k) => ({
      id: k.id,
      nazwa: k.name,
      pozycje: k.pozycje
        .filter((p) => p.priceFrom > 0)
        .map((p) => ({
          id: p.id,
          nazwa: p.wariantLabel ? `${p.name} — ${p.wariantLabel}` : p.name,
          cenaLabel: p.priceLabel,
          cena: p.priceFrom,
        })),
    }))
    .filter((k) => k.pozycje.length > 0);
}

export default async function VoucheryPanelPage({
  searchParams,
}: {
  searchParams: Promise<{ kod?: string }>;
}) {
  // Link z rezerwacji („Voucher: DL-…") otwiera od razu kartę tego vouchera.
  const kod = normalizujKod((await searchParams).kod ?? "");
  const [vouchery, detailing, wulkanizacja, kontakt] = await Promise.all([
    listVouchery(),
    getCennik(),
    getCennikWulkanizacja(),
    getKontakt(),
  ]);
  const uslugi: Record<Linia, KategoriaUslug[]> = {
    detailing: uslugiDoWyboru(detailing),
    wulkanizacja: uslugiDoWyboru(wulkanizacja),
  };
  const startowy = kod ? (vouchery.find((v) => v.kod === kod)?.id ?? null) : null;
  return (
    <VoucheryClient
      initial={vouchery}
      uslugi={uslugi}
      startowyId={startowy}
      kontakt={kontakt}
      adresBazowy={adresStronyVouchera()}
    />
  );
}
