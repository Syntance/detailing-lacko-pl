"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  daSieZrealizowac,
  formatDaty,
  formatKwoty,
  type StatusVouchera,
  type TypVouchera,
  type VoucherAkcja,
} from "@/lib/vouchery";

export type VoucherDoObslugi = {
  id: string;
  kod: string;
  typ: TypVouchera;
  status: StatusVouchera;
  saldo: number;
  /** Usługi jeszcze niewykonane. */
  uslugi: { id: string; nazwa: string; cena: number }[];
  waznyDo: string;
  obdarowany: string;
};

const PRZYCISK =
  "min-h-12 rounded-xl border-[2.5px] border-ink px-5 font-bold focus-visible:ring-4 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:outline-none disabled:opacity-60";
const POLE =
  "min-h-12 w-full rounded-xl border-[2.5px] border-ink bg-background px-4 text-base outline-none focus-visible:ring-4 focus-visible:ring-ink/30";

/**
 * Panel obsługi na stronie statusu — widzi go tylko zalogowany właściciel po
 * zeskanowaniu tego samego kodu QR, który ma klient. Samo otwarcie strony
 * niczego nie zalicza (podgląd linku albo ponowny skan zużyłby voucher):
 * zaliczenie to osobne, potwierdzone kliknięcie. Uprawnienia sprawdza API.
 */
export function VoucherObsluga({ voucher }: { voucher: VoucherDoObslugi }) {
  const router = useRouter();
  const [otwarte, setOtwarte] = useState(false);
  const [kwota, setKwota] = useState("");
  const [zaznaczone, setZaznaczone] = useState<string[]>([]);
  const [notatka, setNotatka] = useState("");
  const [wysyla, setWysyla] = useState(false);
  const [blad, setBlad] = useState<string | null>(null);
  const [sukces, setSukces] = useState<string | null>(null);
  const wysylaRef = useRef(false);

  const naKwote = voucher.typ === "kwota";
  const wybrane = voucher.uslugi.filter((u) => zaznaczone.includes(u.id));
  const doZaliczenia = naKwote ? Math.round(Number(kwota) || 0) : wybrane.reduce((s, u) => s + u.cena, 0);
  const kwotaOk = doZaliczenia >= 1 && doZaliczenia <= voucher.saldo;

  async function zalicz(e: FormEvent) {
    e.preventDefault();
    if (wysylaRef.current || !kwotaOk) return;
    wysylaRef.current = true;
    setWysyla(true);
    setBlad(null);
    const akcja: Extract<VoucherAkcja, { akcja: "realizuj" }> = { akcja: "realizuj", id: voucher.id, kwota: doZaliczenia, notatka };
    if (!naKwote) akcja.uslugiIds = wybrane.map((u) => u.id);
    try {
      const res = await fetch("/api/magazyn/vouchery", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(akcja),
        signal: AbortSignal.timeout(20_000),
      });
      const dane = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setBlad(dane?.error ?? "Nie udało się zaliczyć vouchera. Spróbuj ponownie.");
      } else {
        setSukces(`Zaliczono ${formatKwoty(doZaliczenia)}. Status w magazynie jest już zmieniony.`);
        setOtwarte(false);
        setKwota("");
        setNotatka("");
      }
    } catch {
      setBlad("Brak odpowiedzi serwera. Sprawdź status powyżej, zanim zaliczysz ponownie.");
    } finally {
      wysylaRef.current = false;
      setWysyla(false);
      router.refresh();
    }
  }

  return (
    <section
      aria-labelledby="obsluga-tytul"
      className="flex w-full flex-col gap-4 rounded-2xl border-[3px] border-ink bg-background p-6 sm:p-7"
    >
      <div className="flex flex-col gap-1">
        <h2 id="obsluga-tytul" className="text-xl font-bold">
          Obsługa vouchera
        </h2>
        <p className="text-sm text-muted-foreground">
          Widzisz to, bo to urządzenie jest zalogowane w magazynie.
          {voucher.obdarowany ? ` Voucher dla: ${voucher.obdarowany}.` : ""}
        </p>
      </div>

      {sukces ? (
        <p role="status" className="rounded-xl border-2 border-emerald-700 bg-emerald-50 p-3 font-bold text-emerald-900">
          {sukces}
        </p>
      ) : null}

      {daSieZrealizowac(voucher.status) ? (
        otwarte ? (
          <form onSubmit={zalicz} className="flex flex-col gap-3" noValidate>
            {naKwote ? (
              <label className="flex flex-col gap-1.5 text-sm font-bold">
                Ile zaliczyć (zł) — zostało {formatKwoty(voucher.saldo)}
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={voucher.saldo}
                  value={kwota}
                  onChange={(e) => setKwota(e.target.value)}
                  className={POLE}
                />
              </label>
            ) : (
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-1.5 text-sm font-bold">Co zostało wykonane?</legend>
                {voucher.uslugi.map((u) => (
                  <label key={u.id} className="flex min-h-12 items-center gap-3 rounded-xl border-2 border-ink px-3 py-2 font-medium">
                    <input
                      type="checkbox"
                      checked={zaznaczone.includes(u.id)}
                      onChange={() =>
                        setZaznaczone((z) => (z.includes(u.id) ? z.filter((x) => x !== u.id) : [...z, u.id]))
                      }
                      className="size-5 shrink-0 accent-ink"
                    />
                    {u.nazwa}
                  </label>
                ))}
              </fieldset>
            )}
            <button
              type="button"
              onClick={() => {
                if (naKwote) setKwota(String(voucher.saldo));
                else setZaznaczone(voucher.uslugi.map((u) => u.id));
              }}
              className="w-max text-sm font-bold underline underline-offset-4"
            >
              Zaznacz całość jako wykorzystaną
            </button>
            <p className="text-sm">Zaliczenia nie da się cofnąć.</p>
            <label className="flex flex-col gap-1.5 text-sm font-bold">
              Notatka (opcjonalnie)
              <input value={notatka} maxLength={300} onChange={(e) => setNotatka(e.target.value)} className={POLE} />
            </label>
            <div className="flex flex-wrap gap-3">
              <button type="submit" disabled={wysyla || !kwotaOk} className={`${PRZYCISK} flex-1 bg-akcent`}>
                {wysyla ? "Zaliczam…" : kwotaOk ? `Potwierdzam: zalicz ${formatKwoty(doZaliczenia)}` : naKwote ? "Podaj kwotę" : "Zaznacz usługę"}
              </button>
              <button type="button" onClick={() => setOtwarte(false)} className={`${PRZYCISK} bg-background`}>
                Wróć
              </button>
            </div>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => {
              setSukces(null);
              setBlad(null);
              setZaznaczone(voucher.uslugi.length === 1 ? voucher.uslugi.map((u) => u.id) : []);
              setOtwarte(true);
            }}
            className={`${PRZYCISK} bg-akcent`}
          >
            Zalicz voucher
          </button>
        )
      ) : (
        <p className="font-medium text-pretty">
          {voucher.status === "nieoplacony"
            ? "Nie zaliczysz go jeszcze: najpierw oznacz opłatę w magazynie."
            : voucher.status === "przedawniony"
              ? `Ważność minęła ${formatDaty(voucher.waznyDo)}. Możesz go przedłużyć w magazynie.`
              : voucher.status === "anulowany"
                ? "Voucher jest anulowany — nie przyjmuj go."
                : "Voucher jest już w całości wykorzystany."}
        </p>
      )}

      {blad ? (
        <p role="alert" className="text-sm font-medium text-red-700">
          {blad}
        </p>
      ) : null}

      <a href={`/magazyn/panel/vouchery?kod=${voucher.kod}`} className="w-max text-sm font-bold underline underline-offset-4">
        Otwórz w magazynie
      </a>
    </section>
  );
}
