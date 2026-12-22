import Link from "next/link";
import { VoucherObsluga, type VoucherDoObslugi } from "./voucher-obsluga";
import type { KontaktData } from "@/lib/site";
import type { Linia } from "@/lib/linie";
import {
  formatDaty,
  formatKwoty,
  STATUS_ETYKIETA,
  type StatusVouchera,
  type VoucherPubliczny,
} from "@/lib/vouchery";

const LOGO: Record<Linia, { src: string; alt: string }> = {
  detailing: { src: "/brand/det-logo-poziome.svg", alt: "Detailing Łącko" },
  wulkanizacja: { src: "/brand/wulk-logo-poziome.svg", alt: "Wulkanizacja Łącko" },
};

/** Co klient ma zrobić przy danym statusie — jedno zdanie, bez żargonu. */
const PODPOWIEDZ: Record<StatusVouchera, string> = {
  aktywny: "Voucher jest ważny. Zadzwoń albo zarezerwuj termin i podaj kod.",
  czesciowo: "Część vouchera jest już wykorzystana — resztę możesz wykorzystać przy kolejnej wizycie.",
  nieoplacony: "Voucher nie został jeszcze aktywowany. Jeśli jest już opłacony, zadzwoń — sprawdzimy to od ręki.",
  wykorzystany: "Ten voucher został już w całości wykorzystany.",
  przedawniony: "Termin ważności minął. Zadzwoń — porozmawiamy o przedłużeniu.",
  anulowany: "Ten voucher został anulowany. W razie pytań zadzwoń.",
};

const KOLOR: Record<StatusVouchera, string> = {
  aktywny: "bg-akcent",
  czesciowo: "bg-akcent",
  nieoplacony: "bg-background",
  wykorzystany: "bg-muted",
  przedawniony: "bg-muted",
  anulowany: "bg-muted",
};

/** Wpisanie kodu ręcznie — zwykły formularz GET, działa bez JavaScriptu. */
export function FormularzKodu({ wartosc = "", blad }: { wartosc?: string; blad?: string }) {
  return (
    <form action="/voucher" method="get" className="flex w-full flex-col gap-2" noValidate>
      <label htmlFor="kod-vouchera" className="text-sm font-bold">
        Kod z vouchera
      </label>
      <div className="flex flex-col gap-3 sm:flex-row">
        <input
          id="kod-vouchera"
          name="kod"
          defaultValue={wartosc}
          required
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="DL-XXXX-XXXX"
          aria-invalid={blad ? true : undefined}
          aria-describedby={blad ? "kod-vouchera-blad" : undefined}
          className="min-h-12 flex-1 rounded-xl border-[2.5px] border-ink bg-background px-4 font-mono text-lg tracking-[0.12em] uppercase outline-none focus-visible:ring-4 focus-visible:ring-ink/30"
        />
        <button
          type="submit"
          className="min-h-12 rounded-xl border-[2.5px] border-ink bg-akcent px-5 font-bold transition-transform duration-150 hover:-translate-y-0.5 focus-visible:ring-4 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:outline-none active:translate-y-0 motion-reduce:transition-none"
        >
          Sprawdź voucher
        </button>
      </div>
      {blad ? (
        <p id="kod-vouchera-blad" role="alert" className="text-sm font-medium text-red-700">
          {blad}
        </p>
      ) : null}
    </form>
  );
}

export function VoucherStatus({
  voucher,
  blad,
  wpisanyKod,
  kontakt,
  obsluga,
}: {
  voucher: VoucherPubliczny | null;
  blad?: string;
  wpisanyKod?: string;
  kontakt: KontaktData;
  /** Tylko dla zalogowanego właściciela: panel zaliczania pod statusem. */
  obsluga?: VoucherDoObslugi;
}) {
  const linia: Linia = voucher?.linia ?? "detailing";
  return (
    <main data-marka={linia} className="flex min-h-dvh flex-col items-center justify-center bg-piasek px-4 py-10 sm:py-16">
      <div className="flex w-full max-w-lg flex-col items-center gap-8">
        <header className="flex flex-col items-center gap-3 text-center">
          <p className="etykieta w-max -rotate-1 rounded-full border-2 border-ink bg-background px-3 py-1">
            Voucher podarunkowy
          </p>
          <h1 className="text-[clamp(2rem,7vw,3rem)] leading-[1.02] font-bold tracking-[-0.02em] text-balance">
            {voucher ? "Status vouchera" : "Sprawdź voucher"}
          </h1>
        </header>

        {voucher ? (
          <section
            aria-labelledby="voucher-kod"
            className="flex w-full flex-col gap-5 rounded-2xl border-[3px] border-ink bg-background p-6 cien-akcent-6 sm:p-7"
          >
            <img src={LOGO[linia].src} alt={LOGO[linia].alt} className="h-12 w-auto self-start" />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p id="voucher-kod" className="font-mono text-xl font-bold tracking-[0.12em]">
                {voucher.kod}
              </p>
              <p
                className={`rounded-full border-2 border-ink px-3 py-1 text-sm font-bold ${KOLOR[voucher.status]}`}
              >
                {STATUS_ETYKIETA[voucher.status]}
              </p>
            </div>
            <dl className="grid gap-3 text-sm">
              <div>
                <dt className="etykieta-sm text-muted-foreground">Obejmuje</dt>
                <dd className="text-base font-medium text-pretty">
                  {voucher.uslugi.length ? (
                    <ul className="space-y-1">
                      {voucher.uslugi.map((u, i) => (
                        <li key={i} className={u.wykonana ? "text-muted-foreground" : undefined}>
                          <span className={u.wykonana ? "line-through" : undefined}>{u.nazwa}</span>
                          {u.wykonana ? " — wykonane" : null}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    voucher.zakres
                  )}
                </dd>
              </div>
              {voucher.uslugi.length > 1 && voucher.status !== "wykorzystany" ? (
                <div>
                  <dt className="etykieta-sm text-muted-foreground">Zostało</dt>
                  <dd className="text-2xl font-bold">
                    {voucher.uslugi.filter((u) => !u.wykonana).length} z {voucher.uslugi.length} usług
                  </dd>
                </div>
              ) : null}
              {voucher.saldo !== null ? (
                <div>
                  <dt className="etykieta-sm text-muted-foreground">Do wykorzystania</dt>
                  <dd className="text-2xl font-bold">{formatKwoty(voucher.saldo)}</dd>
                </div>
              ) : null}
              <div>
                <dt className="etykieta-sm text-muted-foreground">Ważny do</dt>
                <dd className="text-base font-medium">{formatDaty(voucher.waznyDo)}</dd>
              </div>
            </dl>
            <p className="text-pretty text-tekst" role="status">
              {PODPOWIEDZ[voucher.status]}
            </p>
            <a
              href={`tel:${kontakt.phoneE164}`}
              className="flex items-center justify-between gap-3 rounded-xl border-[2.5px] border-ink bg-akcent px-4 py-3 font-bold focus-visible:ring-4 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:outline-none"
            >
              Zadzwoń: {kontakt.phoneDisplay}
              <span aria-hidden className="text-xl leading-none">
                →
              </span>
            </a>
          </section>
        ) : (
          <section className="w-full rounded-2xl border-[3px] border-ink bg-background p-6 cien-akcent-6 sm:p-7">
            <FormularzKodu wartosc={wpisanyKod} blad={blad} />
          </section>
        )}

        {obsluga ? <VoucherObsluga voucher={obsluga} /> : null}

        <p className="etykieta-sm text-center text-muted-foreground">
          {kontakt.addressLine} · {kontakt.city} ·{" "}
          <Link href="/regulamin-voucherow" className="underline-offset-4 hover:text-foreground hover:underline">
            regulamin voucherów
          </Link>
          {voucher && !obsluga ? (
            <>
              {" "}
              ·{" "}
              <a
                href={`/magazyn?redirect=${encodeURIComponent(`/voucher/${voucher.kod}`)}`}
                rel="nofollow"
                className="underline-offset-4 hover:text-foreground hover:underline"
              >
                dla obsługi
              </a>
            </>
          ) : null}
        </p>
      </div>
    </main>
  );
}
