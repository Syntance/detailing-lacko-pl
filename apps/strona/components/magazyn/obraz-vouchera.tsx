"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@moduly/ui";
import { Download } from "lucide-react";
import { KartaVouchera } from "@/components/druk/karta-vouchera";
import { kartkaDoPng, pobierz, zablokujZawijanie } from "@/components/druk/eksport";
import type { KontaktData } from "@/lib/site";
import type { Voucher } from "@/lib/vouchery";
import { StatusMessage } from "./editor-ui";

/**
 * Gotowy obraz karty vouchera (PNG, 210 × 74 mm w 300 dpi) z kodem QR.
 * Powstaje sam po otwarciu vouchera — z tej samej karty, która idzie na
 * arkusz A4, więc obraz i wydruk nigdy się nie rozjadą.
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
  const wzorRef = useRef<HTMLDivElement>(null);
  const [obraz, setObraz] = useState<string | null>(null);
  const [blad, setBlad] = useState(false);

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

  useEffect(() => {
    const karta = wzorRef.current?.querySelector<HTMLElement>("article");
    if (!karta) return;
    let aktywne = true;
    const obrazki = [...karta.querySelectorAll("img")].map((img) => img.decode().catch(() => undefined));
    Promise.all([document.fonts.ready, ...obrazki])
      .then(async () => {
        const przywroc = zablokujZawijanie([karta]);
        try {
          return await kartkaDoPng(karta);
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
  }, [tresc]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-medium">Karta do druku</h3>
        <Button
          type="button"
          size="sm"
          disabled={!obraz}
          onClick={() => obraz && pobierz(obraz, `voucher-${voucher.kod}.png`)}
          className="gap-1.5"
        >
          <Download className="size-4" aria-hidden /> Pobierz obraz (PNG)
        </Button>
      </div>
      {obraz ? (
        <img
          src={obraz}
          alt={`Karta vouchera ${voucher.kod} z kodem QR`}
          className="aspect-[210/74] w-full max-w-3xl rounded-lg border border-border"
        />
      ) : blad ? (
        <StatusMessage message="Nie udało się przygotować obrazu. Użyj „Drukuj kartę”." error />
      ) : (
        <p
          role="status"
          className="flex aspect-[210/74] w-full max-w-3xl items-center justify-center rounded-lg border border-dashed border-border text-sm text-muted-foreground"
        >
          Przygotowuję obraz karty…
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        Rozmiar 210 × 74 mm (wchodzi do koperty DL), 300 dpi. Kod QR pokazuje klientowi status, a Tobie po zalogowaniu także
        przycisk zaliczenia.
      </p>
      {/* Wzór 1:1 w milimetrach, poza ekranem — z niego powstaje obraz. */}
      <div ref={wzorRef} aria-hidden inert className="pointer-events-none fixed top-0 -left-[9999px]">
        <KartaVouchera voucher={voucher} kontakt={kontakt} adresBazowy={adresBazowy} />
      </div>
    </div>
  );
}
