import { QrSvg } from "@/components/magazyn/qr-svg";
import { DOMYSLNY_WYGLAD } from "@/lib/kody-qr";
import type { KontaktData } from "@/lib/site";
import { formatDaty, formatKwoty, type Voucher } from "@/lib/vouchery";
import { GRAFIKA } from "./karta-vouchera";

/** Najwyżej tyle wierszy listy; przy większej liczbie ostatni odsyła do kodu QR. */
const MAKS_WIERSZY = 6;

function rozmiarUslug(nazwy: string[]): string {
  const najdluzsza = Math.max(...nazwy.map((n) => n.length));
  if (nazwy.length === 1) return najdluzsza > 40 ? "text-[19px]" : "text-[24px]";
  if (nazwy.length === 2) return najdluzsza > 30 ? "text-[15px]" : "text-[19px]";
  return nazwy.length <= 4 ? "text-[13px]" : "text-[11.5px]";
}

/**
 * Voucher elektroniczny 360 × 720 px (w pliku 1080 × 2160) — do wysłania
 * klientowi i pokazania z ekranu telefonu. Stałe wysokości (góra 207, ramka
 * 338) stawiają kod QR dokładnie na środku, niezależnie od ilości tekstu.
 */
export function KartaVoucheraTelefon({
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
    <article data-marka={voucher.linia} className="h-[720px] w-[360px] shrink-0 overflow-hidden text-ink">
      {/* Kolor na środku, nie na <article>: data-marka ustawia tam własne tło. */}
      <div className="kropki flex h-full flex-col bg-akcent">
        <div className="flex h-[207px] shrink-0 flex-col px-[22px] pt-[20px] pb-[14px]">
          <div className="flex items-center justify-between">
            <img src={g.logo} alt={g.nazwa} className="h-[42px] w-auto" />
            <p className="etykieta-sm rounded-full bg-ink px-[11px] py-[5px] text-background">Voucher</p>
          </div>
          <div className="flex min-h-0 flex-1 flex-col justify-center">
            {voucher.typ === "uslugi" ? (
              <ul className={`leading-[1.2] font-bold tracking-[-0.01em] ${rozmiarUslug(uslugi)}`}>
                {uslugi.map((nazwa, i) => (
                  <li key={i}>{nazwa}</li>
                ))}
                {reszta > 0 ? <li className="font-medium">+ {reszta} więcej — lista pod kodem QR</li> : null}
              </ul>
            ) : (
              <>
                <p className="text-[52px] leading-none font-bold tracking-[-0.03em]">{formatKwoty(voucher.wartosc)}</p>
                <p className="mt-[6px] text-[16px] leading-tight font-medium">na dowolne usługi</p>
              </>
            )}
          </div>
        </div>

        <div className="mx-[22px] flex h-[338px] shrink-0 flex-col items-center gap-[2px] rounded-[18px] border-[3px] border-ink bg-background pt-[6px] cien-5">
          <QrSvg
            tekst={`${adresBazowy}/voucher/${voucher.kod}`}
            wyglad={{ ...DOMYSLNY_WYGLAD, korekcja: "M" }}
            etykieta={`Kod QR do sprawdzenia vouchera ${voucher.kod}`}
            className="block size-[288px] shrink-0"
          />
          <p className="font-mono text-[22px] leading-none font-bold tracking-[0.04em] whitespace-nowrap">
            {voucher.kod}
          </p>
        </div>

        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex min-h-0 flex-1 flex-col justify-center gap-[4px] px-[22px] pt-[8px] text-[15px] leading-[1.2]">
            {voucher.obdarowany ? (
              <p className={voucher.obdarowany.length > 30 ? "text-[13px]" : undefined}>
                Dla: <strong>{voucher.obdarowany}</strong>
              </p>
            ) : null}
            {voucher.dedykacja ? (
              <p className={`text-pretty italic ${voucher.dedykacja.length > 80 ? "text-[11px]" : "text-[14px]"}`}>
                „{voucher.dedykacja}”
              </p>
            ) : null}
            <p>
              Ważny do <strong>{formatDaty(voucher.waznyDo)}</strong>
            </p>
          </div>
          <p className="shrink-0 bg-ink px-[22px] py-[11px] text-[11px] leading-[1.45] text-background">
            Umów termin: <strong>{kontakt.phoneDisplay}</strong> · {kontakt.addressLine}, {kontakt.city}
            <br />
            Regulamin: {host}/regulamin-voucherow
          </p>
        </div>
      </div>
    </article>
  );
}
