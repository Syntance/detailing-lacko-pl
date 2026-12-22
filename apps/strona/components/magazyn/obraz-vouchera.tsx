"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@moduly/ui";
import { Download, Share2 } from "lucide-react";
import { KartaVouchera } from "@/components/druk/karta-vouchera";
import { KartaVoucheraTelefon } from "@/components/druk/karta-vouchera-telefon";
import { kartkaDoPng, pobierz, zablokujZawijanie } from "@/components/druk/eksport";
import type { KontaktData } from "@/lib/site";
import type { Voucher } from "@/lib/vouchery";
import { StatusMessage } from "./editor-ui";

/** Karta 360 px → obraz 1080 px szerokości, tyle co ekran telefonu. */
const SKALA_TELEFON = 3;

/** data:URL → plik. Bez fetch(), bo CSP nie dopuszcza adresów data: w connect-src. */
function plikZObrazu(png: string, nazwa: string): File {
  const dane = atob(png.slice(png.indexOf(",") + 1));
  return new File([Uint8Array.from(dane, (z) => z.charCodeAt(0))], nazwa, { type: "image/png" });
}

/** Czy przeglądarka umie wysłać obraz przez systemowe „Udostępnij" (telefony). */
function moznaWyslac(): boolean {
  return (
    typeof navigator.canShare === "function" &&
    navigator.canShare({ files: [new File([""], "voucher.png", { type: "image/png" })] })
  );
}

/**
 * Gotowe obrazy vouchera z kodem QR: karta do druku (210 × 74 mm, 300 dpi)
 * i wersja elektroniczna na telefon. Powstają same po otwarciu vouchera —
 * z tej samej karty, która idzie na arkusz A4, więc obraz i wydruk nigdy się
 * nie rozjadą.
 */
export function ObrazVouchera({
  voucher,
  kontakt,
  adresBazowy,
}: {
  voucher: Voucher;
  kontakt: KontaktData;
  adresBazowy: string;
}) {
  // Tylko to, co widać na karcie: odświeżenie listy nie rysuje obrazu od nowa.
  const tresc = [
    voucher.kod,
    voucher.waznyDo,
    voucher.obdarowany,
    voucher.dedykacja,
    voucher.typ,
    voucher.wartosc,
    ...voucher.uslugi.map((u) => u.nazwa),
  ].join("|");

  return (
    <div className="space-y-6">
      <ObrazKarty
        tytul="Karta do druku"
        alt={`Karta vouchera ${voucher.kod} z kodem QR`}
        nazwaPliku={`voucher-${voucher.kod}.png`}
        tresc={tresc}
        ramka="aspect-[210/74] w-full max-w-3xl"
        opis="Rozmiar 210 × 74 mm (wchodzi do koperty DL), 300 dpi. Kod QR pokazuje klientowi status, a Tobie po zalogowaniu także przycisk zaliczenia."
        blad="Nie udało się przygotować obrazu. Użyj „Drukuj kartę”."
      >
        <KartaVouchera voucher={voucher} kontakt={kontakt} adresBazowy={adresBazowy} />
      </ObrazKarty>
      <ObrazKarty
        tytul="Wersja na telefon"
        alt={`Elektroniczny voucher ${voucher.kod} z kodem QR`}
        nazwaPliku={`voucher-${voucher.kod}-telefon.png`}
        tresc={tresc}
        skala={SKALA_TELEFON}
        doWyslania
        ramka="aspect-[1/2] w-full max-w-60"
        opis="Obraz 1080 × 2160 px do wysłania klientowi, np. przez WhatsApp albo e-mail. Klient pokazuje kod z ekranu, skanujesz go tak samo jak kartę."
        blad="Nie udało się przygotować obrazu. Odśwież stronę i spróbuj ponownie."
      >
        <KartaVoucheraTelefon voucher={voucher} kontakt={kontakt} adresBazowy={adresBazowy} />
      </ObrazKarty>
    </div>
  );
}

function ObrazKarty({
  tytul,
  alt,
  nazwaPliku,
  tresc,
  skala,
  doWyslania = false,
  ramka,
  opis,
  blad: komunikatBledu,
  children,
}: {
  tytul: string;
  alt: string;
  nazwaPliku: string;
  /** Zmiana tego napisu rysuje obraz od nowa. */
  tresc: string;
  /** Powiększenie względem px CSS; domyślnie 300 dpi. */
  skala?: number;
  doWyslania?: boolean;
  ramka: string;
  opis: string;
  blad: string;
  /** Wzór karty (<article>), z którego powstaje obraz. */
  children: ReactNode;
}) {
  const wzorRef = useRef<HTMLDivElement>(null);
  const [obraz, setObraz] = useState<string | null>(null);
  const [blad, setBlad] = useState(false);
  const [bladWysylki, setBladWysylki] = useState(false);

  useEffect(() => {
    const karta = wzorRef.current?.querySelector<HTMLElement>("article");
    if (!karta) return;
    let aktywne = true;
    const obrazki = [...karta.querySelectorAll("img")].map((img) => img.decode().catch(() => undefined));
    Promise.all([document.fonts.ready, ...obrazki])
      .then(async () => {
        const przywroc = zablokujZawijanie([karta]);
        try {
          return await kartkaDoPng(karta, skala);
        } finally {
          przywroc();
        }
      })
      .then((png) => {
        if (!aktywne) return;
        setObraz(png);
        setBlad(false);
      })
      .catch((error: unknown) => {
        console.error("[vouchery] Nie udało się przygotować obrazu karty:", error);
        if (aktywne) setBlad(true);
      });
    return () => {
      aktywne = false;
    };
  }, [tresc, skala]);

  async function wyslij(png: string) {
    setBladWysylki(false);
    try {
      await navigator.share({ files: [plikZObrazu(png, nazwaPliku)] });
    } catch (error) {
      // Zamknięcie okna „Udostępnij" to nie błąd.
      if (error instanceof DOMException && error.name === "AbortError") return;
      setBladWysylki(true);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-medium">{tytul}</h3>
        <div className="flex flex-wrap gap-2">
          {doWyslania && obraz && moznaWyslac() ? (
            <Button type="button" size="sm" onClick={() => void wyslij(obraz)} className="gap-1.5">
              <Share2 className="size-4" aria-hidden /> Wyślij
            </Button>
          ) : null}
          <Button
            type="button"
            size="sm"
            variant={doWyslania ? "outline" : "default"}
            disabled={!obraz}
            onClick={() => obraz && pobierz(obraz, nazwaPliku)}
            className="gap-1.5"
          >
            <Download className="size-4" aria-hidden /> Pobierz obraz (PNG)
          </Button>
        </div>
      </div>
      <StatusMessage message={bladWysylki ? "Nie udało się wysłać. Pobierz obraz i wyślij go z galerii." : null} error />
      {obraz ? (
        <img src={obraz} alt={alt} className={`rounded-lg border border-border ${ramka}`} />
      ) : blad ? (
        <StatusMessage message={komunikatBledu} error />
      ) : (
        <p
          role="status"
          className={`flex items-center justify-center rounded-lg border border-dashed border-border text-center text-sm text-muted-foreground ${ramka}`}
        >
          Przygotowuję obraz…
        </p>
      )}
      <p className="text-xs text-muted-foreground">{opis}</p>
      {/* Wzór 1:1 poza ekranem — z niego powstaje obraz. */}
      <div ref={wzorRef} aria-hidden inert className="pointer-events-none fixed top-0 -left-[9999px]">
        {children}
      </div>
    </div>
  );
}
