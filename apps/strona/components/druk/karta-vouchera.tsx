import { QrSvg } from "@/components/magazyn/qr-svg";
import { DOMYSLNY_WYGLAD } from "@/lib/kody-qr";
import type { Linia } from "@/lib/linie";
import type { KontaktData } from "@/lib/site";
import { formatDaty, formatKwoty, type Voucher } from "@/lib/vouchery";

/** Ile kart (po 74 mm) mieści się na jednej kartce A4. */
export const KART_NA_A4 = 4;

const GRAFIKA: Record<Linia, { logo: string; nazwa: string; naklejka: string; naklejkaKlasa: string }> = {
  detailing: {
    logo: "/brand/det-logo-poziome.svg",
    nazwa: "Detailing Łącko",
    naklejka: "/brand/lw-kolor-naklejka.png",
    naklejkaKlasa: "top-[2.5mm] right-[3mm] w-[52mm]",
  },
  wulkanizacja: {
    logo: "/brand/wulk-logo-poziome.svg",
    nazwa: "Wulkanizacja Łącko",
    naklejka: "/brand/wulk-sygnet.svg",
    naklejkaKlasa: "top-[2mm] right-[6mm] w-[21mm] rotate-6",
  },
};

/** Najwyżej tyle wierszy listy na karcie; przy większej liczbie ostatni odsyła do kodu QR. */
const MAKS_WIERSZY = 8;

/** Im więcej usług (albo im dłuższe nazwy), tym mniejszy druk — ramka ma stałą wysokość. */
function rozmiarUslug(nazwy: string[]): string {
  const najdluzsza = Math.max(...nazwy.map((n) => n.length));
  if (nazwy.length === 1) return najdluzsza > 34 ? "text-[15pt]" : "text-[20pt]";
  if (nazwy.length === 2) return najdluzsza > 40 ? "text-[11pt]" : "text-[13.5pt]";
  if (nazwy.length <= 4) return `columns-2 gap-[4mm] ${najdluzsza > 30 ? "text-[8.5pt]" : "text-[10pt]"}`;
  return `columns-2 gap-[4mm] ${najdluzsza > 42 ? "text-[6.5pt]" : "text-[7.5pt]"}`;
}

/**
 * Karta vouchera 210 × 74 mm — cztery na A4, do przecięcia wzdłuż
 * przerywanych linii; wchodzi do koperty DL. Wygląda jak bilet: po lewej co
 * klient dostał, po prawej odcinek z kodem QR do strony statusu.
 *
 * Kolor kończy się 4 mm przed krawędzią: domowa drukarka nie zadrukuje brzegu
 * kartki, a krzywe cięcie nie zostawi kolorowego paska sąsiedniej karty.
 */
export function KartaVouchera({
  voucher,
  kontakt,
  adresBazowy,
}: {
  voucher: Voucher;
  kontakt: KontaktData;
  adresBazowy: string;
}) {
  const g = GRAFIKA[voucher.linia];
  const host = adresBazowy.replace(/^https?:\/\//, "").replace(/\/$/, "");
  const ile = voucher.uslugi.length > MAKS_WIERSZY ? MAKS_WIERSZY - 1 : voucher.uslugi.length;
  const uslugi = voucher.uslugi.slice(0, ile).map((u) => u.nazwa);
  const reszta = voucher.uslugi.length - uslugi.length;
  return (
    <article
      data-marka={voucher.linia}
      className="h-[74mm] w-[210mm] shrink-0 overflow-hidden border-b border-dashed border-ink/40 bg-background p-[4mm] text-ink last:border-b-0"
    >
      <div className="relative flex h-full overflow-hidden rounded-[4mm] border-[2.5px] border-ink">
        <div className="kropki relative flex min-w-0 flex-1 flex-col bg-akcent">
          <img src={g.logo} alt={g.nazwa} className="mt-[3mm] ml-[6mm] h-[11.5mm] w-auto self-start" />
          <img src={g.naklejka} alt="" className={`absolute z-10 h-auto ${g.naklejkaKlasa}`} />

          <div className="relative mx-[6mm] mt-[5mm] flex min-h-0 flex-1 flex-col justify-center rounded-[3mm] border-[2.5px] border-ink bg-background px-[5mm] pt-[5.5mm] pb-[1mm] cien-5">
            <p className="etykieta-sm absolute top-[-3.3mm] left-[4mm] -rotate-1 rounded-full border-2 border-ink bg-ink px-[3mm] py-[0.7mm] text-background">
              Voucher podarunkowy
            </p>
            {voucher.typ === "uslugi" ? (
              <ul className={`leading-[1.15] font-bold tracking-[-0.01em] ${rozmiarUslug(uslugi)}`}>
                {uslugi.map((nazwa, i) => (
                  <li key={i} className="break-inside-avoid">
                    {nazwa}
                  </li>
                ))}
                {reszta > 0 ? <li className="font-medium">+ {reszta} więcej — lista pod kodem QR</li> : null}
              </ul>
            ) : (
              <p className="flex items-baseline gap-[3mm]">
                <span className="text-[34pt] leading-none font-bold tracking-[-0.03em] whitespace-nowrap">
                  {formatKwoty(voucher.wartosc)}
                </span>
                <span className="text-[11pt] font-medium">na dowolne usługi</span>
              </p>
            )}
            {voucher.dedykacja ? (
              <p className={`mt-[1mm] leading-[1.2] text-pretty text-tekst italic ${uslugi.length > 2 ? "text-[7.5pt]" : "text-[8.5pt]"}`}>„{voucher.dedykacja}”</p>
            ) : null}
          </div>

          <div className="mx-[6mm] mt-[3mm] mb-[2mm] flex items-end justify-between gap-[5mm] text-[9pt] leading-tight">
            <p className="min-w-0 flex-1">
              Dla:{" "}
              {voucher.obdarowany ? (
                <strong>{voucher.obdarowany}</strong>
              ) : (
                <span className="inline-block w-[52mm] border-b-[1.5px] border-ink" aria-label="miejsce na imię" />
              )}
            </p>
            <p className="shrink-0">
              Ważny do <strong>{formatDaty(voucher.waznyDo)}</strong>
            </p>
          </div>

          <p className="bg-ink px-[6mm] py-[1.4mm] text-[6.5pt] leading-[1.3] text-background">
            Umów termin: <strong>{kontakt.phoneDisplay}</strong> · {kontakt.addressLine}, {kontakt.city}
            <br />
            Nie podlega wymianie na gotówkę · {host}/regulamin-voucherow
          </p>
        </div>

        <div className="relative flex w-[54mm] shrink-0 flex-col items-center justify-center gap-[2mm] border-l-[2.5px] border-dashed border-ink bg-background px-[3mm]">
          {/* Wycięcia jak w bilecie, na linii odrywania. */}
          <span aria-hidden className="absolute top-[-3.2mm] left-[-3.2mm] size-[6mm] rounded-full border-[2.5px] border-ink bg-background" />
          <span aria-hidden className="absolute bottom-[-3.2mm] left-[-3.2mm] size-[6mm] rounded-full border-[2.5px] border-ink bg-background" />
          <p className="text-[9.5pt] leading-none font-bold">Zeskanuj i sprawdź status</p>
          <QrSvg
            tekst={`${adresBazowy}/voucher/${voucher.kod}`}
            wyglad={{ ...DOMYSLNY_WYGLAD, korekcja: "M" }}
            etykieta={`Kod QR do sprawdzenia vouchera ${voucher.kod}`}
            className="block size-[38mm]"
          />
          <p className="rounded-full border-2 border-ink bg-akcent px-[3mm] py-[0.8mm] font-mono text-[10.5pt] leading-none font-bold tracking-[0.05em] whitespace-nowrap">
            {voucher.kod}
          </p>
          <p className="text-[6.5pt] leading-none whitespace-nowrap">lub wpisz kod: {host}/voucher</p>
        </div>
      </div>
    </article>
  );
}
