"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button, Input, PageHeader } from "@moduly/ui";
import { Ban, CalendarPlus, Check, Pencil, Plus, Printer, ScanLine, Search, Tags, Ticket, Wallet, X } from "lucide-react";
import { LINIE, LINIA_INFO, type Linia } from "@/lib/linie";
import {
  coZostalo,
  daSieZmienicZakres,
  daSieZrealizowac,
  uslugiDoWykonania,
  wykorzystano,
  DOMYSLNA_WAZNOSC_MIESIECY,
  dniDoKonca,
  dodajMiesiace,
  dzisiaj,
  FORMA_PLATNOSCI_ETYKIETA,
  FORMY_PLATNOSCI,
  formatDaty,
  formatKwoty,
  STATUS_ETYKIETA,
  STATUSY,
  statusVouchera,
  zakresVouchera,
  type FormaPlatnosci,
  type RealizacjaVouchera,
  type StatusVouchera,
  type TypVouchera,
  type Voucher,
  type VoucherAkcja,
  type VoucherNowy,
  type ZdarzenieVouchera,
} from "@/lib/vouchery";
import type { KontaktData } from "@/lib/site";
import dynamic from "next/dynamic";
import { ObrazVouchera } from "./obraz-vouchera";
import { Checkbox, Field, Fieldset, StatusMessage, TextArea } from "./editor-ui";

const SkanerVouchera = dynamic(() => import("./skaner-vouchera").then((m) => m.SkanerVouchera), { ssr: false });

export type PozycjaUslugi = { id: string; nazwa: string; cenaLabel: string; cena: number };
export type KategoriaUslug = { id: string; nazwa: string; pozycje: PozycjaUslugi[] };

const STATUS_KLASA: Record<StatusVouchera, string> = {
  aktywny: "border-emerald-600/30 bg-emerald-50 text-emerald-800",
  czesciowo: "border-sky-600/30 bg-sky-50 text-sky-800",
  nieoplacony: "border-amber-600/30 bg-amber-50 text-amber-900",
  wykorzystany: "border-border bg-muted text-muted-foreground",
  przedawniony: "border-red-600/30 bg-red-50 text-red-800",
  anulowany: "border-border bg-muted text-muted-foreground line-through",
};

const SELECT =
  "h-9 rounded-lg border border-input bg-transparent px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

function StatusBadge({ status }: { status: StatusVouchera }) {
  return (
    <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${STATUS_KLASA[status]}`}>
      {STATUS_ETYKIETA[status]}
    </span>
  );
}

async function wyslij(
  metoda: "POST" | "PATCH",
  body: unknown,
): Promise<{ ok: true; ids?: string[] } | { ok: false; error: string }> {
  try {
    const res = await fetch("/api/magazyn/vouchery", {
      method: metoda,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const dane = (await res.json().catch(() => null)) as { error?: string; ids?: string[] } | null;
    if (res.status === 401) return { ok: false, error: "Sesja wygasła — zaloguj się ponownie." };
    if (!res.ok) return { ok: false, error: dane?.error ?? "Operacja nie powiodła się." };
    return { ok: true, ids: dane?.ids };
  } catch {
    return { ok: false, error: "Brak połączenia — spróbuj ponownie." };
  }
}

/** Co ile otwarta lista sprawdza zmiany (tylko gdy karta przeglądarki jest widoczna). */
const ODSWIEZANIE_MS = 20_000;

const linkDruku = (ids: string[]) => `/magazyn/druk-voucher?ids=${ids.join(",")}`;

/* ------------------------------- Nowy voucher ------------------------------- */

function NowyVoucher({
  uslugi,
  onGotowe,
  onAnuluj,
}: {
  uslugi: Record<Linia, KategoriaUslug[]>;
  onGotowe: (ids: string[]) => void;
  onAnuluj: () => void;
}) {
  const [linia, setLinia] = useState<Linia>("detailing");
  const [typ, setTyp] = useState<TypVouchera>("uslugi");
  const [kwota, setKwota] = useState(200);
  const [wybrane, setWybrane] = useState<string[]>([]);
  const [waznyDo, setWaznyDo] = useState(() => dodajMiesiace(dzisiaj(), DOMYSLNA_WAZNOSC_MIESIECY));
  const [dedykacja, setDedykacja] = useState("");
  const [obdarowany, setObdarowany] = useState("");
  const [kupujacy, setKupujacy] = useState("");
  const [kupujacyKontakt, setKupujacyKontakt] = useState("");
  const [notatka, setNotatka] = useState("");
  const [oplacony, setOplacony] = useState(true);
  const [formaPlatnosci, setFormaPlatnosci] = useState<FormaPlatnosci | "">("gotowka");
  const [cenaReczna, setCenaReczna] = useState<number | null>(null);
  const [ilosc, setIlosc] = useState(1);
  const [blad, setBlad] = useState<string | null>(null);
  const [wysyla, setWysyla] = useState(false);
  const wysylaRef = useRef(false);

  const pozycje = useMemo(() => uslugi[linia].flatMap((k) => k.pozycje), [uslugi, linia]);
  const suma = useMemo(
    () => pozycje.filter((p) => wybrane.includes(p.id)).reduce((s, p) => s + p.cena, 0),
    [pozycje, wybrane],
  );
  const wartosc = typ === "kwota" ? kwota : suma;
  // Domyślnie klient płaci tyle, ile jest wart voucher; ręczna zmiana (np. 0 za voucher konkursowy) wygrywa.
  const cenaSprzedazy = cenaReczna ?? wartosc;

  function przelacz(id: string) {
    setWybrane((w) => (w.includes(id) ? w.filter((x) => x !== id) : [...w, id]));
  }

  async function zapisz(e: FormEvent) {
    e.preventDefault();
    // useRef, nie sam stan: dwa szybkie kliknięcia wystawiłyby dwa vouchery.
    if (wysylaRef.current) return;
    wysylaRef.current = true;
    setWysyla(true);
    setBlad(null);
    const dane: VoucherNowy = {
      linia,
      typ,
      kwota: typ === "kwota" ? kwota : Math.max(suma, 1),
      uslugiIds: typ === "uslugi" ? wybrane : [],
      waznyDo,
      dedykacja,
      obdarowany,
      kupujacy,
      kupujacyKontakt,
      notatka,
      oplacony,
      formaPlatnosci: oplacony ? formaPlatnosci : "",
      cenaSprzedazy,
      ilosc,
    };
    const wynik = await wyslij("POST", dane);
    wysylaRef.current = false;
    setWysyla(false);
    if (!wynik.ok) {
      setBlad(wynik.error);
      return;
    }
    onGotowe(wynik.ids ?? []);
  }

  return (
    <form onSubmit={zapisz} className="space-y-4" noValidate>
      <Fieldset
        legend="Nowy voucher"
        actions={
          <Button type="button" size="icon" variant="ghost" onClick={onAnuluj} aria-label="Zamknij formularz">
            <X className="size-4" aria-hidden />
          </Button>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Linia">
            <select
              className={SELECT}
              value={linia}
              onChange={(e) => {
                setLinia(e.target.value as Linia);
                setWybrane([]);
              }}
            >
              {LINIE.map((l) => (
                <option key={l} value={l}>
                  {LINIA_INFO[l].etykieta}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Rodzaj">
            <select className={SELECT} value={typ} onChange={(e) => setTyp(e.target.value as TypVouchera)}>
              <option value="uslugi">Na konkretne usługi</option>
              <option value="kwota">Na kwotę (do wykorzystania w częściach)</option>
            </select>
          </Field>
        </div>

        {typ === "kwota" ? (
          <Field label="Kwota (zł)" hint="Klient może ją wykorzystać w kilku wizytach — saldo pilnuje panel.">
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              max={100000}
              value={kwota}
              onChange={(e) => setKwota(Math.max(0, Math.round(Number(e.target.value) || 0)))}
            />
          </Field>
        ) : (
          <div className="space-y-3">
            <p className="text-sm font-medium">
              Usługi{" "}
              <span className="font-normal text-muted-foreground">
                — ceny z dzisiejszego cennika; voucher zachowa usługę bez dopłaty, nawet gdy cena wzrośnie.
              </span>
            </p>
            {uslugi[linia].length === 0 ? (
              <p className="text-sm text-muted-foreground">W cenniku tej linii nie ma pozycji z ceną.</p>
            ) : (
              <div className="grid gap-4 lg:grid-cols-2">
                {uslugi[linia].map((k) => (
                  <div key={k.id} className="space-y-1.5">
                    <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{k.nazwa}</p>
                    <ul className="space-y-1">
                      {k.pozycje.map((p) => (
                        <li key={p.id} className="flex items-center gap-2.5 text-sm">
                          <Checkbox
                            checked={wybrane.includes(p.id)}
                            onCheckedChange={() => przelacz(p.id)}
                            ariaLabel={`${p.nazwa}, ${p.cenaLabel}`}
                          />
                          <button type="button" onClick={() => przelacz(p.id)} className="flex-1 text-left">
                            {p.nazwa}
                          </button>
                          <span className="text-muted-foreground tabular-nums">{p.cenaLabel}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
            <p className="text-sm">
              Wartość vouchera: <strong>{formatKwoty(suma)}</strong>
            </p>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Ważny do (włącznie)" hint={`Domyślnie ${DOMYSLNA_WAZNOSC_MIESIECY} miesięcy od dziś.`}>
            <Input type="date" min={dzisiaj()} value={waznyDo} onChange={(e) => setWaznyDo(e.target.value)} />
          </Field>
          <Field label="Liczba sztuk" hint="Więcej niż 1 = seria, każdy voucher z innym kodem.">
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              max={50}
              value={ilosc}
              onChange={(e) => setIlosc(Math.min(50, Math.max(1, Math.round(Number(e.target.value) || 1))))}
            />
          </Field>
        </div>
      </Fieldset>

      <Fieldset legend="Na karcie">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Dla kogo" hint="Opcjonalnie — puste nie pojawi się na karcie.">
            <Input value={obdarowany} maxLength={80} onChange={(e) => setObdarowany(e.target.value)} />
          </Field>
          <Field label="Dedykacja" hint="Opcjonalnie, do 160 znaków — pusta nie pojawi się na karcie.">
            <Input value={dedykacja} maxLength={160} onChange={(e) => setDedykacja(e.target.value)} />
          </Field>
        </div>
      </Fieldset>

      <Fieldset legend="Sprzedaż (tylko w panelu)">
        <label className="flex items-center gap-2.5 text-sm">
          <Checkbox checked={oplacony} onCheckedChange={setOplacony} ariaLabel="Opłacony" />
          Opłacony — voucher od razu aktywny
        </label>
        {oplacony ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Forma płatności">
              <select
                className={SELECT}
                value={formaPlatnosci}
                onChange={(e) => setFormaPlatnosci(e.target.value as FormaPlatnosci)}
              >
                {FORMY_PLATNOSCI.map((f) => (
                  <option key={f} value={f}>
                    {FORMA_PLATNOSCI_ETYKIETA[f]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Zapłacono (zł za sztukę)" hint="0 = voucher w prezencie albo konkursowy.">
              <Input
                type="number"
                inputMode="numeric"
                min={0}
                value={cenaSprzedazy}
                onChange={(e) => setCenaReczna(Math.max(0, Math.round(Number(e.target.value) || 0)))}
              />
            </Field>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            Szkic: kod jest gotowy do druku, ale voucher nie zadziała, dopóki nie oznaczysz opłaty.
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Kupujący">
            <Input value={kupujacy} maxLength={80} onChange={(e) => setKupujacy(e.target.value)} />
          </Field>
          <Field label="Kontakt do kupującego">
            <Input value={kupujacyKontakt} maxLength={120} onChange={(e) => setKupujacyKontakt(e.target.value)} />
          </Field>
        </div>
        <Field label="Notatka wewnętrzna">
          <TextArea rows={2} maxLength={1000} value={notatka} onChange={(e) => setNotatka(e.target.value)} />
        </Field>
      </Fieldset>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={wysyla || wartosc < 1} className="gap-1.5">
          <Ticket className="size-4" aria-hidden />
          {wysyla ? "Wystawiam…" : ilosc > 1 ? `Wystaw ${ilosc} vouchery` : "Wystaw voucher"}
        </Button>
        <span className="text-sm text-muted-foreground">
          Wartość: {formatKwoty(wartosc)}
          {ilosc > 1 ? ` × ${ilosc}` : ""}
        </span>
        <StatusMessage message={blad} error />
      </div>
    </form>
  );
}

/* ------------------------------ Zakres i ceny ------------------------------ */

/** Zmiana usług, kwoty i cen na wystawionym voucherze. */
function EdycjaZakresu({
  voucher,
  kategorie,
  wysyla,
  onZapisz,
  onWroc,
}: {
  voucher: Voucher;
  kategorie: KategoriaUslug[];
  wysyla: boolean;
  onZapisz: (akcja: VoucherAkcja) => void;
  onWroc: () => void;
}) {
  const zuzyte = wykorzystano(voucher);
  const [typ, setTyp] = useState<TypVouchera>(voucher.typ);
  const [kwota, setKwota] = useState(voucher.wartosc);
  /** Wybrane usługi z ceną: id → zł. */
  const [ceny, setCeny] = useState<Record<string, number>>(() =>
    Object.fromEntries(voucher.uslugi.map((u) => [u.id, u.cena])),
  );
  const [cenaReczna, setCenaReczna] = useState<number | null>(null);

  // Usługa zdjęta z cennika zostaje do wyboru, skoro jest na voucherze.
  const grupy = useMemo(() => {
    const wCenniku = new Set(kategorie.flatMap((k) => k.pozycje.map((p) => p.id)));
    const spoza = voucher.uslugi.filter((u) => !wCenniku.has(u.id));
    return spoza.length ? [{ id: "spoza-cennika", nazwa: "Już poza cennikiem", pozycje: spoza }, ...kategorie] : kategorie;
  }, [kategorie, voucher.uslugi]);

  const wykonane = new Set(voucher.uslugi.filter((u) => u.wykonana).map((u) => u.id));
  const wybrane = Object.entries(ceny).map(([id, cena]) => ({ id, cena }));
  const wartosc = typ === "kwota" ? kwota : wybrane.reduce((s, u) => s + u.cena, 0);
  // Zapłacona kwota idzie za wartością tylko wtedy, gdy wcześniej były równe
  // (voucher w prezencie albo z rabatem zostaje przy swojej).
  const zaplacono =
    cenaReczna ?? (voucher.cenaSprzedazy === voucher.wartosc ? wartosc : voucher.cenaSprzedazy);
  const poprawne = wartosc > zuzyte && (typ === "kwota" || (wybrane.length > 0 && wybrane.every((u) => u.cena >= 1)));

  function przelacz(p: { id: string; cena: number }) {
    if (wykonane.has(p.id)) return;
    setCeny((c) => {
      if (!(p.id in c)) return { ...c, [p.id]: p.cena };
      return Object.fromEntries(Object.entries(c).filter(([id]) => id !== p.id));
    });
  }

  return (
    <form
      className="space-y-4 rounded-lg border border-border p-4"
      onSubmit={(e) => {
        e.preventDefault();
        onZapisz({
          akcja: "zakres",
          id: voucher.id,
          typ,
          kwota: typ === "kwota" ? kwota : 0,
          uslugi: typ === "uslugi" ? wybrane : [],
          cenaSprzedazy: zaplacono,
        });
      }}
    >
      {zuzyte > 0 ? (
        <p className="text-sm">
          Wykorzystano już <strong>{formatKwoty(zuzyte)}</strong>.{" "}
          {typ === "kwota"
            ? "Nowa kwota musi być wyższa niż wykorzystana."
            : "Wykonane usługi są zablokowane, resztę możesz zmienić."}
        </p>
      ) : (
        <Field label="Rodzaj">
          <select className={SELECT} value={typ} onChange={(e) => setTyp(e.target.value as TypVouchera)}>
            <option value="uslugi">Na konkretne usługi</option>
            <option value="kwota">Na kwotę (do wykorzystania w częściach)</option>
          </select>
        </Field>
      )}

      {typ === "kwota" ? (
        <Field label="Kwota vouchera (zł)" hint={zuzyte > 0 ? `Po zmianie zostanie ${formatKwoty(Math.max(0, kwota - zuzyte))}.` : undefined}>
          <Input
            type="number"
            inputMode="numeric"
            min={zuzyte + 1}
            max={100000}
            value={kwota}
            onChange={(e) => setKwota(Math.max(0, Math.round(Number(e.target.value) || 0)))}
          />
        </Field>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {grupy.map((k) => (
            <div key={k.id} className="space-y-1.5">
              <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{k.nazwa}</p>
              <ul className="space-y-1">
                {k.pozycje.map((p) => {
                  const cena = ceny[p.id];
                  return (
                    <li key={p.id} className="flex min-h-8 items-center gap-2.5 text-sm">
                      <Checkbox
                        checked={cena !== undefined}
                        onCheckedChange={() => przelacz(p)}
                        ariaLabel={`${p.nazwa}, ${p.cenaLabel}`}
                      />
                      <button type="button" onClick={() => przelacz(p)} className="flex-1 text-left">
                        {p.nazwa}
                      </button>
                      {wykonane.has(p.id) ? (
                        <span className="text-muted-foreground tabular-nums">wykonane · {formatKwoty(cena ?? 0)}</span>
                      ) : cena === undefined ? (
                        <span className="text-muted-foreground tabular-nums">{p.cenaLabel}</span>
                      ) : (
                        <span className="flex items-center gap-1.5">
                          <Input
                            type="number"
                            inputMode="numeric"
                            min={1}
                            max={100000}
                            value={cena}
                            aria-label={`Cena: ${p.nazwa} (zł)`}
                            onChange={(e) =>
                              setCeny((c) => ({ ...c, [p.id]: Math.max(0, Math.round(Number(e.target.value) || 0)) }))
                            }
                            className="h-8 w-24 text-right tabular-nums"
                          />
                          zł
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}

      {voucher.oplaconyAt ? (
        <Field label="Zapłacono (zł)" hint="Ile klient faktycznie zapłacił. Dopłatę albo zwrot rozlicz z klientem osobno.">
          <Input
            type="number"
            inputMode="numeric"
            min={0}
            max={100000}
            value={zaplacono}
            onChange={(e) => setCenaReczna(Math.max(0, Math.round(Number(e.target.value) || 0)))}
          />
        </Field>
      ) : null}

      <p className="text-xs text-muted-foreground">
        Kod i QR zostają te same. Jeśli karta jest już wydrukowana, wydrukuj ją ponownie — po zeskanowaniu starej klient
        zobaczy nowy zakres.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" disabled={wysyla || !poprawne}>
          {wysyla ? "Zapisuję…" : "Zapisz zakres i ceny"}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onWroc}>
          Wróć
        </Button>
        <span className="text-sm text-muted-foreground">Wartość vouchera: {formatKwoty(wartosc)}</span>
      </div>
    </form>
  );
}

/* ------------------------------ Karta vouchera ------------------------------ */

type Historia = { realizacje: RealizacjaVouchera[]; zdarzenia: ZdarzenieVouchera[] };

function KartaVouchera({
  voucher,
  kategorie,
  kontakt,
  adresBazowy,
  zeSkanu,
  onZmiana,
  onZamknij,
}: {
  voucher: Voucher;
  /** Cennik linii tego vouchera — do zmiany zakresu. */
  kategorie: KategoriaUslug[];
  kontakt: KontaktData;
  adresBazowy: string;
  /** Otwarty skanerem: od razu formularz zaliczania. */
  zeSkanu: boolean;
  onZmiana: (komunikat: string) => void;
  onZamknij: () => void;
}) {
  const status = statusVouchera(voucher);
  const [historia, setHistoria] = useState<Historia | null>(null);
  const [tryb, setTryb] = useState<"realizuj" | "oplac" | "przedluz" | "anuluj" | "edytuj" | "zakres" | null>(
    zeSkanu && daSieZrealizowac(status) ? "realizuj" : null,
  );
  const pozostale = uslugiDoWykonania(voucher);
  const [wykonane, setWykonane] = useState<string[]>(() => (pozostale.length === 1 ? pozostale.map((u) => u.id) : []));
  const [kwota, setKwota] = useState(voucher.saldo);
  const [notatkaRealizacji, setNotatkaRealizacji] = useState("");
  const [forma, setForma] = useState<FormaPlatnosci>("gotowka");
  const [cena, setCena] = useState(voucher.wartosc);
  const [nowaData, setNowaData] = useState(() =>
    dodajMiesiace(voucher.waznyDo < dzisiaj() ? dzisiaj() : voucher.waznyDo, 3),
  );
  const [powod, setPowod] = useState("");
  const [opis, setOpis] = useState({
    dedykacja: voucher.dedykacja,
    obdarowany: voucher.obdarowany,
    kupujacy: voucher.kupujacy,
    kupujacyKontakt: voucher.kupujacyKontakt,
    notatka: voucher.notatka,
  });
  const [blad, setBlad] = useState<string | null>(null);
  const [wysyla, setWysyla] = useState(false);
  const wysylaRef = useRef(false);
  const naglowek = useRef<HTMLHeadingElement>(null);

  // Osobno od historii: ciche odświeżanie listy nie może zabierać fokusu z formularza.
  useEffect(() => {
    naglowek.current?.focus();
  }, []);

  useEffect(() => {
    let aktywne = true;
    fetch(`/api/magazyn/vouchery?id=${voucher.id}`)
      .then((r) => (r.ok ? (r.json() as Promise<Historia>) : null))
      .then((d) => {
        if (aktywne && d) setHistoria({ realizacje: d.realizacje, zdarzenia: d.zdarzenia });
      })
      .catch(() => undefined);
    return () => {
      aktywne = false;
    };
  }, [voucher]);

  async function wykonaj(akcja: VoucherAkcja, komunikat: string) {
    if (wysylaRef.current) return;
    wysylaRef.current = true;
    setWysyla(true);
    setBlad(null);
    const wynik = await wyslij("PATCH", akcja);
    wysylaRef.current = false;
    setWysyla(false);
    if (!wynik.ok) {
      setBlad(wynik.error);
      return;
    }
    setTryb(null);
    onZmiana(komunikat);
  }

  const dni = dniDoKonca(voucher.waznyDo);
  const doZaliczenia =
    voucher.typ === "kwota" ? kwota : pozostale.filter((u) => wykonane.includes(u.id)).reduce((s, u) => s + u.cena, 0);

  return (
    <section
      aria-labelledby="karta-vouchera"
      className="space-y-5 rounded-xl border-2 border-primary-strong/40 bg-card p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2
            id="karta-vouchera"
            ref={naglowek}
            tabIndex={-1}
            className="font-mono text-xl font-bold tracking-[0.08em] outline-none"
          >
            {voucher.kod}
          </h2>
          <p className="text-sm text-muted-foreground">
            {LINIA_INFO[voucher.linia].etykieta} · wystawiony {formatDaty(voucher.createdAt.slice(0, 10))}
            {voucher.seria ? ` · seria ${voucher.seria}` : ""}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge status={status} />
          <Button type="button" size="icon" variant="ghost" onClick={onZamknij} aria-label="Zamknij kartę vouchera">
            <X className="size-4" aria-hidden />
          </Button>
        </div>
      </div>

      <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <div className="sm:col-span-2">
          <dt className="text-muted-foreground">Obejmuje</dt>
          <dd className="font-medium">
            {voucher.typ === "uslugi" ? (
              <ul>
                {voucher.uslugi.map((u) => (
                  <li key={u.id} className={u.wykonana ? "font-normal text-muted-foreground" : undefined}>
                    <span className={u.wykonana ? "line-through" : undefined}>{u.nazwa}</span>{" "}
                    <span className="text-muted-foreground">
                      ({u.cenaLabel}){u.wykonana ? " — wykonane" : ""}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              zakresVouchera(voucher)
            )}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Saldo / wartość</dt>
          <dd className="font-medium tabular-nums">
            {formatKwoty(voucher.saldo)} / {formatKwoty(voucher.wartosc)}
            {voucher.typ === "uslugi" ? (
              <span className="block text-xs font-normal text-muted-foreground">
                zostało {pozostale.length} z {voucher.uslugi.length} usług
              </span>
            ) : null}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Ważny do</dt>
          <dd className="font-medium">
            {formatDaty(voucher.waznyDo)}
            {status === "aktywny" || status === "czesciowo" || status === "nieoplacony" ? (
              <span className={`block text-xs ${dni <= 30 ? "text-red-700" : "text-muted-foreground"}`}>
                {dni === 0 ? "ostatni dzień" : `jeszcze ${dni} dni`}
              </span>
            ) : null}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Dla kogo</dt>
          <dd>{voucher.obdarowany || "—"}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Kupujący</dt>
          <dd>
            {voucher.kupujacy || "—"}
            {voucher.kupujacyKontakt ? <span className="block text-muted-foreground">{voucher.kupujacyKontakt}</span> : null}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Płatność</dt>
          <dd>
            {voucher.oplaconyAt
              ? `${voucher.formaPlatnosci ? FORMA_PLATNOSCI_ETYKIETA[voucher.formaPlatnosci] : "—"}, ${formatKwoty(voucher.cenaSprzedazy)}`
              : "Nieopłacony"}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Dedykacja</dt>
          <dd className="text-pretty">{voucher.dedykacja || "—"}</dd>
        </div>
        {voucher.notatka ? (
          <div className="sm:col-span-2 lg:col-span-4">
            <dt className="text-muted-foreground">Notatka</dt>
            <dd className="whitespace-pre-line">{voucher.notatka}</dd>
          </div>
        ) : null}
        {voucher.anulowanyPowod ? (
          <div className="sm:col-span-2 lg:col-span-4">
            <dt className="text-muted-foreground">Powód anulowania</dt>
            <dd>{voucher.anulowanyPowod}</dd>
          </div>
        ) : null}
      </dl>

      <div className="flex flex-wrap gap-2">
        <a
          href={linkDruku([voucher.id])}
          target="_blank"
          rel="noopener"
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-sm hover:bg-muted"
        >
          <Printer className="size-4" aria-hidden /> Drukuj kartę
        </a>
        {daSieZrealizowac(status) ? (
          <Button type="button" size="sm" onClick={() => setTryb("realizuj")} className="gap-1.5">
            <Check className="size-4" aria-hidden /> Zrealizuj
          </Button>
        ) : null}
        {voucher.statusBazowy === "szkic" ? (
          <Button type="button" size="sm" variant="outline" onClick={() => setTryb("oplac")} className="gap-1.5">
            <Wallet className="size-4" aria-hidden /> Oznacz opłatę
          </Button>
        ) : null}
        {voucher.statusBazowy !== "anulowany" && voucher.saldo > 0 ? (
          <Button type="button" size="sm" variant="outline" onClick={() => setTryb("przedluz")} className="gap-1.5">
            <CalendarPlus className="size-4" aria-hidden /> Przedłuż
          </Button>
        ) : null}
        {daSieZmienicZakres(voucher) ? (
          <Button type="button" size="sm" variant="outline" onClick={() => setTryb("zakres")} className="gap-1.5">
            <Tags className="size-4" aria-hidden /> Zmień zakres i ceny
          </Button>
        ) : null}
        <Button type="button" size="sm" variant="outline" onClick={() => setTryb("edytuj")} className="gap-1.5">
          <Pencil className="size-4" aria-hidden /> Edytuj opis
        </Button>
        {voucher.statusBazowy !== "anulowany" ? (
          <Button type="button" size="sm" variant="destructive" onClick={() => setTryb("anuluj")} className="gap-1.5">
            <Ban className="size-4" aria-hidden /> Anuluj
          </Button>
        ) : null}
      </div>

      {tryb === "realizuj" ? (
        <form
          className="space-y-3 rounded-lg border border-border p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void wykonaj(
              {
                akcja: "realizuj",
                id: voucher.id,
                kwota: doZaliczenia,
                notatka: notatkaRealizacji,
                ...(voucher.typ === "uslugi" ? { uslugiIds: wykonane } : {}),
              },
              `Zaliczono ${formatKwoty(doZaliczenia)}. Na voucherze ${voucher.kod} zostało: ${coZostalo({
                typ: voucher.typ,
                saldo: voucher.saldo - doZaliczenia,
                uslugi: voucher.uslugi.map((u) => (wykonane.includes(u.id) ? { ...u, wykonana: true } : u)),
              })}.`,
            );
          }}
        >
          {voucher.typ === "kwota" ? (
            <Field label="Kwota do wykorzystania (zł)" hint={`Zostało ${formatKwoty(voucher.saldo)}.`}>
              <Input
                type="number"
                inputMode="numeric"
                min={1}
                max={voucher.saldo}
                value={kwota}
                onChange={(e) => setKwota(Math.max(0, Math.round(Number(e.target.value) || 0)))}
              />
            </Field>
          ) : (
            <fieldset className="space-y-1.5">
              <legend className="mb-1.5 text-sm font-medium">Co zostało wykonane?</legend>
              {pozostale.map((u) => {
                const przelacz = () =>
                  setWykonane((w) => (w.includes(u.id) ? w.filter((x) => x !== u.id) : [...w, u.id]));
                return (
                  <div key={u.id} className="flex min-h-9 items-center gap-2.5 text-sm">
                    <Checkbox checked={wykonane.includes(u.id)} onCheckedChange={przelacz} ariaLabel={u.nazwa} />
                    <button type="button" onClick={przelacz} className="flex-1 text-left">
                      {u.nazwa}
                    </button>
                    <span className="text-muted-foreground tabular-nums">{formatKwoty(u.cena)}</span>
                  </div>
                );
              })}
            </fieldset>
          )}
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              setKwota(voucher.saldo);
              setWykonane(pozostale.map((u) => u.id));
            }}
          >
            Zaznacz całość jako wykorzystaną
          </Button>
          <Field label="Notatka (opcjonalnie)" hint="Np. data wizyty, auto, numer paragonu.">
            <Input value={notatkaRealizacji} maxLength={300} onChange={(e) => setNotatkaRealizacji(e.target.value)} />
          </Field>
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={wysyla || doZaliczenia < 1 || doZaliczenia > voucher.saldo}>
              {wysyla ? "Zapisuję…" : doZaliczenia < 1 ? "Zaznacz, co wykorzystano" : `Zalicz ${formatKwoty(doZaliczenia)}`}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setTryb(null)}>
              Wróć
            </Button>
          </div>
        </form>
      ) : null}

      {tryb === "oplac" ? (
        <form
          className="space-y-3 rounded-lg border border-border p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void wykonaj({ akcja: "oplac", id: voucher.id, formaPlatnosci: forma, cenaSprzedazy: cena }, "Opłata zapisana — voucher jest aktywny.");
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Forma płatności">
              <select className={SELECT} value={forma} onChange={(e) => setForma(e.target.value as FormaPlatnosci)}>
                {FORMY_PLATNOSCI.map((f) => (
                  <option key={f} value={f}>
                    {FORMA_PLATNOSCI_ETYKIETA[f]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Zapłacono (zł)">
              <Input
                type="number"
                inputMode="numeric"
                min={0}
                value={cena}
                onChange={(e) => setCena(Math.max(0, Math.round(Number(e.target.value) || 0)))}
              />
            </Field>
          </div>
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={wysyla}>
              {wysyla ? "Zapisuję…" : "Zapisz opłatę"}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setTryb(null)}>
              Wróć
            </Button>
          </div>
        </form>
      ) : null}

      {tryb === "przedluz" ? (
        <form
          className="space-y-3 rounded-lg border border-border p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void wykonaj({ akcja: "przedluz", id: voucher.id, waznyDo: nowaData }, "Ważność przedłużona.");
          }}
        >
          <Field label="Nowa data ważności" hint={`Obecnie: ${formatDaty(voucher.waznyDo)}.`}>
            <Input type="date" min={dzisiaj()} value={nowaData} onChange={(e) => setNowaData(e.target.value)} />
          </Field>
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={wysyla}>
              {wysyla ? "Zapisuję…" : "Przedłuż"}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setTryb(null)}>
              Wróć
            </Button>
          </div>
        </form>
      ) : null}

      {tryb === "anuluj" ? (
        <form
          className="space-y-3 rounded-lg border border-destructive/30 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void wykonaj({ akcja: "anuluj", id: voucher.id, powod }, "Voucher anulowany.");
          }}
        >
          <Field label="Powód anulowania" hint="Anulowanego vouchera nie da się zrealizować ani przywrócić.">
            <Input value={powod} maxLength={300} onChange={(e) => setPowod(e.target.value)} />
          </Field>
          <div className="flex gap-2">
            <Button type="submit" size="sm" variant="destructive" disabled={wysyla || powod.trim().length < 3}>
              {wysyla ? "Zapisuję…" : "Anuluj voucher"}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setTryb(null)}>
              Wróć
            </Button>
          </div>
        </form>
      ) : null}

      {tryb === "zakres" ? (
        <EdycjaZakresu
          voucher={voucher}
          kategorie={kategorie}
          wysyla={wysyla}
          onZapisz={(akcja) => void wykonaj(akcja, "Zakres i ceny zmienione. Obraz karty jest już nowy.")}
          onWroc={() => setTryb(null)}
        />
      ) : null}

      {tryb === "edytuj" ? (
        <form
          className="space-y-3 rounded-lg border border-border p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void wykonaj({ akcja: "edytuj", id: voucher.id, ...opis }, "Zapisano zmiany.");
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Dla kogo">
              <Input value={opis.obdarowany} maxLength={80} onChange={(e) => setOpis({ ...opis, obdarowany: e.target.value })} />
            </Field>
            <Field label="Dedykacja">
              <Input value={opis.dedykacja} maxLength={160} onChange={(e) => setOpis({ ...opis, dedykacja: e.target.value })} />
            </Field>
            <Field label="Kupujący">
              <Input value={opis.kupujacy} maxLength={80} onChange={(e) => setOpis({ ...opis, kupujacy: e.target.value })} />
            </Field>
            <Field label="Kontakt do kupującego">
              <Input
                value={opis.kupujacyKontakt}
                maxLength={120}
                onChange={(e) => setOpis({ ...opis, kupujacyKontakt: e.target.value })}
              />
            </Field>
          </div>
          <Field label="Notatka wewnętrzna">
            <TextArea rows={2} maxLength={1000} value={opis.notatka} onChange={(e) => setOpis({ ...opis, notatka: e.target.value })} />
          </Field>
          <p className="text-xs text-muted-foreground">
            Usługi, kwotę i ceny zmienisz przyciskiem „Zmień zakres i ceny”.
          </p>
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={wysyla}>
              {wysyla ? "Zapisuję…" : "Zapisz"}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setTryb(null)}>
              Wróć
            </Button>
          </div>
        </form>
      ) : null}

      <StatusMessage message={blad} error />

      <ObrazVouchera voucher={voucher} kontakt={kontakt} adresBazowy={adresBazowy} />

      <div className="space-y-2">
        <h3 className="text-sm font-medium">Historia</h3>
        {historia === null ? (
          <p className="text-sm text-muted-foreground">Wczytuję…</p>
        ) : historia.zdarzenia.length === 0 ? (
          <p className="text-sm text-muted-foreground">Brak wpisów.</p>
        ) : (
          <ol className="space-y-1.5 text-sm">
            {historia.zdarzenia.map((z) => (
              <li key={z.id} className="flex flex-wrap gap-x-3">
                <time className="text-muted-foreground tabular-nums" dateTime={z.createdAt}>
                  {new Date(z.createdAt).toLocaleString("pl-PL", { dateStyle: "short", timeStyle: "short" })}
                </time>
                <span>{z.opis}</span>
                {z.kto ? <span className="text-muted-foreground">· {z.kto}</span> : null}
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}

/* ---------------------------------- Lista ---------------------------------- */

export function VoucheryClient({
  initial,
  uslugi,
  startowyId = null,
  kontakt,
  adresBazowy,
}: {
  initial: Voucher[];
  uslugi: Record<Linia, KategoriaUslug[]>;
  /** Voucher do otwarcia od razu (link z rezerwacji). */
  startowyId?: string | null;
  /** Dane na kartę do druku i adres dla kodu QR. */
  kontakt: KontaktData;
  adresBazowy: string;
}) {
  const router = useRouter();
  const [skaner, setSkaner] = useState(false);
  /** Voucher otwarty skanem — jego karta startuje od formularza zaliczania. */
  const [zeSkanu, setZeSkanu] = useState<string | null>(null);
  const [bladSkanu, setBladSkanu] = useState<string | null>(null);
  const [nowy, setNowy] = useState(false);
  const [wybranyId, setWybranyId] = useState<string | null>(startowyId);
  const [zaznaczone, setZaznaczone] = useState<string[]>([]);
  const [szukaj, setSzukaj] = useState("");
  const [filtrStatus, setFiltrStatus] = useState<StatusVouchera | "wszystkie" | "wygasa">("wszystkie");
  const [filtrLinia, setFiltrLinia] = useState<Linia | "wszystkie">("wszystkie");
  const [komunikat, setKomunikat] = useState<string | null>(null);
  const [nowoWystawione, setNowoWystawione] = useState<string[]>([]);

  // Voucher zaliczony skanem z telefonu zmienia status także w otwartej liście.
  useEffect(() => {
    const odswiez = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const co = window.setInterval(odswiez, ODSWIEZANIE_MS);
    document.addEventListener("visibilitychange", odswiez);
    return () => {
      window.clearInterval(co);
      document.removeEventListener("visibilitychange", odswiez);
    };
  }, [router]);

  const dzis = dzisiaj();
  const zStatusem = useMemo(
    () => initial.map((v) => ({ v, status: statusVouchera(v, dzis) })),
    [initial, dzis],
  );

  const podsumowanie = useMemo(() => {
    const aktywne = zStatusem.filter((x) => daSieZrealizowac(x.status));
    return {
      aktywne: aktywne.length,
      doWykorzystania: aktywne.reduce((s, x) => s + x.v.saldo, 0),
      wygasa: aktywne.filter((x) => dniDoKonca(x.v.waznyDo, dzis) <= 30).length,
      nieoplacone: zStatusem.filter((x) => x.status === "nieoplacony").length,
    };
  }, [zStatusem, dzis]);

  const widoczne = useMemo(() => {
    const q = szukaj.trim().toLowerCase().replace(/[\s-]/g, "");
    return zStatusem.filter(({ v, status }) => {
      if (filtrLinia !== "wszystkie" && v.linia !== filtrLinia) return false;
      if (filtrStatus === "wygasa") {
        if (!daSieZrealizowac(status) || dniDoKonca(v.waznyDo, dzis) > 30) return false;
      } else if (filtrStatus !== "wszystkie" && status !== filtrStatus) return false;
      if (!q) return true;
      return [v.kod, v.obdarowany, v.kupujacy, v.kupujacyKontakt, v.seria]
        .join(" ")
        .toLowerCase()
        .replace(/[\s-]/g, "")
        .includes(q);
    });
  }, [zStatusem, filtrLinia, filtrStatus, szukaj, dzis]);

  const wybrany = initial.find((v) => v.id === wybranyId) ?? null;

  async function poZeskanowaniu(kod: string) {
    setSkaner(false);
    setKomunikat(null);
    setBladSkanu(null);
    setNowoWystawione([]);
    try {
      // Pytamy bazę, nie wczytaną listę: voucher mógł powstać przed chwilą na innym urządzeniu.
      const res = await fetch(`/api/magazyn/vouchery?kod=${kod}`, { signal: AbortSignal.timeout(15_000) });
      const dane = (await res.json().catch(() => null)) as { id?: string; error?: string } | null;
      if (!res.ok || !dane?.id) {
        setWybranyId(null);
        setBladSkanu(res.status === 404 ? `W magazynie nie ma vouchera ${kod}.` : (dane?.error ?? "Nie udało się sprawdzić vouchera."));
        return;
      }
      setZeSkanu(dane.id);
      setWybranyId(dane.id);
      router.refresh();
    } catch {
      setBladSkanu("Brak połączenia — zeskanuj jeszcze raz.");
    }
  }

  function przelaczZaznaczenie(id: string) {
    setZaznaczone((z) => (z.includes(id) ? z.filter((x) => x !== id) : [...z, id]));
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Vouchery"
        description="Vouchery podarunkowe: wystawianie, druk kart z kodem QR, realizacja i ważność. Status liczy się sam — z salda i daty."
      />

      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { etykieta: "Aktywne", wartosc: String(podsumowanie.aktywne) },
          { etykieta: "Do wykorzystania przez klientów", wartosc: formatKwoty(podsumowanie.doWykorzystania) },
          { etykieta: "Wygasa w 30 dni", wartosc: String(podsumowanie.wygasa) },
          { etykieta: "Nieopłacone", wartosc: String(podsumowanie.nieoplacone) },
        ].map((k) => (
          <li key={k.etykieta} className="rounded-xl border border-border bg-card p-4">
            <p className="text-xs text-muted-foreground">{k.etykieta}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{k.wartosc}</p>
          </li>
        ))}
      </ul>

      <Button
        type="button"
        size="lg"
        onClick={() => setSkaner(true)}
        className="h-12 w-full gap-2 text-base sm:w-auto sm:px-6"
      >
        <ScanLine className="size-5" aria-hidden /> Skanuj voucher
      </Button>
      {skaner ? <SkanerVouchera onKod={(kod) => void poZeskanowaniu(kod)} onZamknij={() => setSkaner(false)} /> : null}

      <StatusMessage message={komunikat} />
      <StatusMessage message={bladSkanu} error />
      {nowoWystawione.length ? (
        <p className="flex flex-wrap items-center gap-3 rounded-lg border border-primary-strong/40 bg-card p-3 text-sm">
          Wystawiono {nowoWystawione.length === 1 ? "voucher" : `${nowoWystawione.length} vouchery`}.
          <a
            href={linkDruku(nowoWystawione)}
            target="_blank"
            rel="noopener"
            className="inline-flex items-center gap-1.5 font-medium underline underline-offset-4"
          >
            <Printer className="size-4" aria-hidden /> Drukuj {nowoWystawione.length === 1 ? "kartę" : "karty"}
          </a>
        </p>
      ) : null}

      {nowy ? (
        <NowyVoucher
          uslugi={uslugi}
          onAnuluj={() => setNowy(false)}
          onGotowe={(ids) => {
            setNowy(false);
            setNowoWystawione(ids);
            // Jeden voucher: od razu jego karta z gotowym obrazem do druku.
            if (ids.length === 1) setWybranyId(ids[0] ?? null);
            setKomunikat(null);
            router.refresh();
          }}
        />
      ) : null}

      {wybrany ? (
        <KartaVouchera
          key={`${zeSkanu === wybrany.id ? "skan-" : ""}${wybrany.id}-${wybrany.saldo}-${wybrany.statusBazowy}-${wybrany.waznyDo}-${wybrany.notatka}-${wybrany.wartosc}-${wybrany.cenaSprzedazy}-${wybrany.uslugi.map((u) => `${u.id}:${u.cena}`).join()}`}
          voucher={wybrany}
          kategorie={uslugi[wybrany.linia]}
          kontakt={kontakt}
          adresBazowy={adresBazowy}
          zeSkanu={zeSkanu === wybrany.id}
          onZamknij={() => {
            setWybranyId(null);
            setZeSkanu(null);
          }}
          onZmiana={(k) => {
            setZeSkanu(null);
            setKomunikat(k);
            router.refresh();
          }}
        />
      ) : null}

      <div className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-56 flex-1 flex-col gap-1.5 text-sm">
          <span className="font-medium">Szukaj</span>
          <span className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              value={szukaj}
              onChange={(e) => setSzukaj(e.target.value)}
              placeholder="Kod, osoba, kontakt, seria"
              className="pl-9"
            />
          </span>
        </label>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium">Status</span>
          <select
            className={SELECT}
            value={filtrStatus}
            onChange={(e) => setFiltrStatus(e.target.value as StatusVouchera | "wszystkie" | "wygasa")}
          >
            <option value="wszystkie">Wszystkie</option>
            <option value="wygasa">Wygasa w 30 dni</option>
            {STATUSY.map((s) => (
              <option key={s} value={s}>
                {STATUS_ETYKIETA[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium">Linia</span>
          <select className={SELECT} value={filtrLinia} onChange={(e) => setFiltrLinia(e.target.value as Linia | "wszystkie")}>
            <option value="wszystkie">Obie</option>
            {LINIE.map((l) => (
              <option key={l} value={l}>
                {LINIA_INFO[l].etykieta}
              </option>
            ))}
          </select>
        </label>
        {zaznaczone.length ? (
          <a
            href={linkDruku(zaznaczone)}
            target="_blank"
            rel="noopener"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-4 text-sm hover:bg-muted"
          >
            <Printer className="size-4" aria-hidden /> Drukuj zaznaczone ({zaznaczone.length})
          </a>
        ) : null}
        {!nowy ? (
          <Button type="button" onClick={() => setNowy(true)} className="gap-1.5">
            <Plus className="size-4" aria-hidden /> Nowy voucher
          </Button>
        ) : null}
      </div>

      {widoczne.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
          {initial.length === 0 ? "Nie ma jeszcze żadnych voucherów. Wystaw pierwszy przyciskiem „Nowy voucher”." : "Żaden voucher nie pasuje do filtrów."}
        </p>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {widoczne.map(({ v, status }) => (
            <li key={v.id} className={`flex flex-wrap items-center gap-x-4 gap-y-2 p-3 sm:flex-nowrap ${wybranyId === v.id ? "bg-muted" : ""}`}>
              <Checkbox
                checked={zaznaczone.includes(v.id)}
                onCheckedChange={() => przelaczZaznaczenie(v.id)}
                ariaLabel={`Zaznacz ${v.kod} do druku`}
              />
              <button
                type="button"
                onClick={() => setWybranyId(v.id)}
                className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1 text-left focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none sm:flex-nowrap"
              >
                <span className="w-32 shrink-0 font-mono text-sm font-semibold">{v.kod}</span>
                <span className="min-w-0 flex-1 truncate text-sm">
                  {zakresVouchera(v)}
                  {v.obdarowany ? <span className="text-muted-foreground"> · dla {v.obdarowany}</span> : null}
                </span>
                <span className="w-28 shrink-0 text-sm tabular-nums">
                  {formatKwoty(v.saldo)}
                  {v.saldo !== v.wartosc ? <span className="text-muted-foreground"> / {formatKwoty(v.wartosc)}</span> : null}
                </span>
                <span className="w-24 shrink-0 text-sm text-muted-foreground tabular-nums">{formatDaty(v.waznyDo)}</span>
                <span className="w-44 shrink-0">
                  <StatusBadge status={status} />
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
