"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button, Input } from "@moduly/ui";
import { ImageUp, X } from "lucide-react";
import { normalizujKod } from "@/lib/vouchery";
import { StatusMessage } from "./editor-ui";

/** Dłuższy bok klatki do dekodowania: kod QR z karty czyta się pewnie, a telefon nadąża. */
const MAKS_BOK = 800;
const CO_ILE_MS = 150;

/** Treść QR (adres …/voucher/KOD) albo sam kod → kod kanoniczny lub null, gdy to nie nasz voucher. */
function kodZTresci(tresc: string): string | null {
  const zAdresu = /\/voucher\/([A-Za-z0-9-]{1,32})/.exec(tresc)?.[1];
  return normalizujKod(zAdresu ?? tresc);
}

async function odczytajQr(zrodlo: CanvasImageSource, szer: number, wys: number): Promise<string | null> {
  if (!szer || !wys) return null;
  const { default: jsQR } = await import("jsqr");
  const skala = Math.min(1, MAKS_BOK / Math.max(szer, wys));
  const plotno = document.createElement("canvas");
  plotno.width = Math.round(szer * skala);
  plotno.height = Math.round(wys * skala);
  const ctx = plotno.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(zrodlo, 0, 0, plotno.width, plotno.height);
  const { data } = ctx.getImageData(0, 0, plotno.width, plotno.height);
  return jsQR(data, plotno.width, plotno.height, { inversionAttempts: "dontInvert" })?.data ?? null;
}

function opisBleduAparatu(error: unknown): string {
  const nazwa = error instanceof DOMException ? error.name : "";
  if (nazwa === "NotAllowedError") {
    return "Brak zgody na aparat. Zezwól na niego w ustawieniach przeglądarki albo użyj zdjęcia lub kodu.";
  }
  if (nazwa === "NotFoundError") return "To urządzenie nie ma aparatu. Wgraj zdjęcie albo wpisz kod.";
  return "Nie udało się włączyć aparatu. Wgraj zdjęcie albo wpisz kod.";
}

/**
 * Skaner w oknie modalnym (<dialog>: Escape i pułapka fokusu z przeglądarki).
 * Trzy drogi do tego samego: aparat, zdjęcie, wpisany kod. Obraz z aparatu
 * jest dekodowany na urządzeniu i nigdzie nie wysyłany.
 */
export function SkanerVouchera({ onKod, onZamknij }: { onKod: (kod: string) => void; onZamknij: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const onKodRef = useRef(onKod);
  const [blad, setBlad] = useState<string | null>(null);
  const [aparat, setAparat] = useState<"start" | "dziala" | "brak">("start");
  const [wpisany, setWpisany] = useState("");

  useEffect(() => {
    onKodRef.current = onKod;
  }, [onKod]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    let aktywne = true;
    let strumien: MediaStream | null = null;
    let zegar = 0;

    async function klatka() {
      const video = videoRef.current;
      if (!aktywne || !video) return;
      const tresc = await odczytajQr(video, video.videoWidth, video.videoHeight).catch(() => null);
      if (!aktywne) return;
      if (tresc) {
        const kod = kodZTresci(tresc);
        if (kod) {
          navigator.vibrate?.(80);
          onKodRef.current(kod);
          return;
        }
        setBlad("To nie jest kod QR vouchera.");
      }
      zegar = window.setTimeout(() => void klatka(), CO_ILE_MS);
    }

    async function start() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("Brak dostępu do aparatu w tej przeglądarce");
        const s = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } },
          audio: false,
        });
        const video = videoRef.current;
        if (!aktywne || !video) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        strumien = s;
        video.srcObject = s;
        await video.play();
        if (!aktywne) return;
        setAparat("dziala");
        void klatka();
      } catch (error) {
        if (!aktywne) return;
        setAparat("brak");
        setBlad(opisBleduAparatu(error));
      }
    }
    void start();

    return () => {
      aktywne = false;
      window.clearTimeout(zegar);
      strumien?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  async function zeZdjecia(plik: File | undefined) {
    if (!plik) return;
    setBlad(null);
    try {
      const obraz = await createImageBitmap(plik);
      const tresc = await odczytajQr(obraz, obraz.width, obraz.height);
      obraz.close();
      const kod = tresc ? kodZTresci(tresc) : null;
      if (kod) onKod(kod);
      else setBlad(tresc ? "To nie jest kod QR vouchera." : "Nie widzę kodu QR na zdjęciu. Zrób je bliżej i ostrzej.");
    } catch {
      setBlad("Nie udało się odczytać zdjęcia.");
    }
  }

  function zKodu(e: FormEvent) {
    e.preventDefault();
    const kod = normalizujKod(wpisany);
    if (kod) onKod(kod);
    else setBlad("Kod ma literówkę — sprawdź go na karcie.");
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="skaner-tytul"
      onClose={onZamknij}
      className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-xl border border-border bg-card p-5 text-foreground backdrop:bg-black/60"
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 id="skaner-tytul" className="text-lg font-semibold">
            Zeskanuj voucher
          </h2>
          <Button type="button" size="icon" variant="ghost" onClick={() => dialogRef.current?.close()} aria-label="Zamknij skaner">
            <X className="size-4" aria-hidden />
          </Button>
        </div>

        {aparat !== "brak" ? (
          <div className="relative aspect-square overflow-hidden rounded-lg bg-black">
            <video ref={videoRef} muted playsInline aria-label="Podgląd z aparatu" className="size-full object-cover" />
            <span aria-hidden className="absolute inset-[18%] rounded-xl border-4 border-primary" />
            {aparat === "start" ? (
              <p role="status" className="absolute inset-0 flex items-center justify-center text-sm text-white">
                Włączam aparat…
              </p>
            ) : null}
          </div>
        ) : null}
        {aparat === "dziala" ? (
          <p className="text-sm text-muted-foreground">Skieruj aparat na kod QR — odczyta się sam.</p>
        ) : null}
        <StatusMessage message={blad} error />

        <label className="flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border border-border text-sm font-medium hover:bg-muted has-focus-visible:ring-3 has-focus-visible:ring-ring/50">
          <ImageUp className="size-4" aria-hidden /> Odczytaj ze zdjęcia
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={(e) => {
              void zeZdjecia(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
        <form onSubmit={zKodu} className="flex gap-2">
          <Input
            value={wpisany}
            onChange={(e) => setWpisany(e.target.value)}
            aria-label="Kod vouchera"
            placeholder="albo wpisz kod: DL-XXXX-XXXX"
            autoComplete="off"
            autoCapitalize="characters"
            className="h-11 flex-1"
          />
          <Button type="submit" variant="outline" className="h-11">
            Pokaż
          </Button>
        </form>
      </div>
    </dialog>
  );
}
