import { QrSvg } from "@/components/magazyn/qr-svg";
import { DOMYSLNY_WYGLAD } from "@/lib/kody-qr";
import type { Linia } from "@/lib/linie";
import type { KontaktData } from "@/lib/site";
import { formatDaty, formatKwoty, type Voucher } from "@/lib/vouchery";

const LOGO: Record<Linia, { src: string; alt: string }> = {
  detailing: { src: "/brand/det-logo-poziome.svg", alt: "Detailing Łącko" },
  wulkanizacja: { src: "/brand/wulk-logo-poziome.svg", alt: "Wulkanizacja Łącko" },
};

/**
 * Karta vouchera w formacie DL (210 × 99 mm) — trzy mieszczą się dokładnie na
 * A4, do przecięcia wzdłuż przerywanej linii, i każda wchodzi do zwykłej
 * koperty DL. Lewa część mówi, co klient dostał; prawa (w barwie linii) ma kod
 * QR do strony statusu i kod do przepisania ręcznie.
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
  const logo = LOGO[voucher.linia];
  const host = adresBazowy.replace(/^https?:\/\//, "").replace(/\/$/, "");
  const naUslugi = voucher.typ === "uslugi";
  return (
    <article
      data-marka={voucher.linia}
      className="flex h-[99mm] w-[210mm] shrink-0 overflow-hidden border-b border-dashed bg-background text-ink border-ink/40 last:border-b-0"
    >
      <div className="flex min-w-0 flex-1 flex-col gap-[2.5mm] px-[9mm] py-[7mm]">
        <div className="flex items-center justify-between gap-[4mm]">
          <img src={logo.src} alt={logo.alt} className="h-[11mm] w-auto" />
          <p className="etykieta-sm rounded-full border-[1.5px] border-ink px-[2.5mm] py-[0.8mm]">Voucher podarunkowy</p>
        </div>

        <div className="flex min-h-0 flex-1 flex-col justify-center gap-[1.5mm]">
          {naUslugi ? (
            <>
              <p className="etykieta-sm text-muted-foreground">Obejmuje</p>
              <ul className="space-y-[0.5mm]">
                {voucher.uslugi.map((u) => (
                  <li key={u.id} className="text-[15pt] leading-[1.15] font-bold text-balance">
                    {u.nazwa}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <>
              <p className="etykieta-sm text-muted-foreground">Do wykorzystania na dowolne usługi</p>
              <p className="text-[34pt] leading-none font-bold tracking-[-0.02em]">{formatKwoty(voucher.wartosc)}</p>
            </>
          )}
          {voucher.dedykacja ? (
            <p className="mt-[1mm] text-[10.5pt] leading-snug text-pretty text-tekst italic">„{voucher.dedykacja}”</p>
          ) : null}
        </div>

        <div className="flex items-end justify-between gap-[5mm] text-[8.5pt] leading-snug">
          <p className="min-w-0 flex-1">
            <span className="text-muted-foreground">Dla: </span>
            {voucher.obdarowany ? (
              <strong>{voucher.obdarowany}</strong>
            ) : (
              <span className="inline-block w-[48mm] border-b border-ink/60" aria-label="miejsce na imię" />
            )}
          </p>
          <p className="shrink-0 text-right">
            Ważny do <strong>{formatDaty(voucher.waznyDo)}</strong>
          </p>
        </div>
        <p className="text-[7.5pt] leading-snug text-muted-foreground">
          Termin: {kontakt.phoneDisplay} · {kontakt.addressLine}, {kontakt.city} · Nie podlega wymianie na gotówkę ·
          Regulamin: <span className="whitespace-nowrap">{host}/regulamin-voucherow</span>
        </p>
      </div>

      <div className="flex w-[62mm] shrink-0 flex-col items-center justify-center gap-[2.5mm] border-l-[1.5px] border-ink bg-akcent px-[5mm] py-[6mm]">
        <div className="rounded-[2.5mm] border-[1.5px] border-ink bg-white p-[2mm]">
          <QrSvg
            tekst={`${adresBazowy}/voucher/${voucher.kod}`}
            wyglad={{ ...DOMYSLNY_WYGLAD, korekcja: "M" }}
            etykieta={`Kod QR do sprawdzenia vouchera ${voucher.kod}`}
            className="block size-[34mm]"
          />
        </div>
        <p className="font-mono text-[12.5pt] font-bold tracking-[0.08em] whitespace-nowrap">{voucher.kod}</p>
        <p className="text-center text-[7pt] leading-tight">
          Zeskanuj, żeby sprawdzić status,
          <br />
          albo wpisz kod na <span className="whitespace-nowrap">{host}/voucher</span>
        </p>
      </div>
    </article>
  );
}
