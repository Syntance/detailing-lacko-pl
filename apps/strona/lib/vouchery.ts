import { z } from "zod";
import { LINIE, type Linia } from "./linie";

/**
 * Vouchery podarunkowe — czysty moduł (bez server-only): ten sam kod liczy
 * status w panelu, na stronie weryfikacji i przy rezerwacji, więc nigdzie nie
 * rozjedzie się z bazą. Dostęp do bazy: lib/vouchery-store.ts.
 *
 * Kwoty w pełnych złotych, jak w cenniku.
 */

/* ---------------------------------- Kody ---------------------------------- */

/**
 * Alfabet kodu bez znaków, które łatwo pomylić przy przepisywaniu z kartki:
 * 0/O, 1/I/L. 31 znaków.
 */
export const ALFABET_KODU = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

/** Losowe znaki kodu; ósmy to cyfra kontrolna. 31^7 ≈ 2,75·10^10 kombinacji. */
const ZNAKI_LOSOWE = 7;

export const PREFIKS_LINII: Record<Linia, string> = {
  detailing: "DL",
  wulkanizacja: "WL",
};

/**
 * Znak kontrolny: suma ważona Σ (i+1)·znak mod 31 po prefiksie i części
 * losowej. 31 to liczba pierwsza, a wagi 1…9 są niezerowe i różne, więc
 * wykrywa KAŻDĄ pojedynczą pomyłkę znaku i KAŻDĄ zamianę sąsiednich znaków
 * (Luhn mod N tego nie daje przy nieparzystym alfabecie) — literówkę przy
 * ręcznym wpisywaniu widać od razu, bez pytania bazy.
 */
export function znakKontrolny(tresc: string): string {
  const n = ALFABET_KODU.length;
  let suma = 0;
  for (let i = 0; i < tresc.length; i += 1) {
    const znak = tresc[i] ?? "";
    // Prefiks DL/WL ma „L" spoza alfabetu — prefiks liczymy po kodzie znaku.
    const wartosc = ALFABET_KODU.includes(znak) ? ALFABET_KODU.indexOf(znak) : znak.charCodeAt(0) % n;
    suma += (i + 1) * wartosc;
  }
  return ALFABET_KODU[suma % n] ?? ALFABET_KODU[0]!;
}

/**
 * Losowy kod, np. `DL-7KQ4-M9XW`. Kryptograficzny generator z odrzucaniem
 * bajtów spoza wielokrotności 31 — bez tego pierwsze znaki alfabetu
 * wypadałyby częściej. Losowy, nie kolejny numer: następnego nie da się zgadnąć.
 */
export function generujKod(linia: Linia): string {
  const n = ALFABET_KODU.length;
  const granica = 256 - (256 % n);
  let losowe = "";
  while (losowe.length < ZNAKI_LOSOWE) {
    const bajty = new Uint8Array(16);
    crypto.getRandomValues(bajty);
    for (const b of bajty) {
      if (b >= granica || losowe.length >= ZNAKI_LOSOWE) continue;
      losowe += ALFABET_KODU[b % n];
    }
  }
  const prefiks = PREFIKS_LINII[linia];
  const cialo = losowe + znakKontrolny(prefiks + losowe);
  return `${prefiks}-${cialo.slice(0, 4)}-${cialo.slice(4)}`;
}

/**
 * Kod wpisany przez człowieka → postać kanoniczna (`DL-XXXX-XXXX`) albo null,
 * gdy to nie może być nasz kod (zły format albo znak kontrolny). Wielkość
 * liter, spacje i myślniki nie mają znaczenia.
 */
export function normalizujKod(wpisany: string): string | null {
  const czyste = wpisany.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const m = /^(DL|WL)([A-Z0-9]{8})$/.exec(czyste);
  if (!m) return null;
  const [, prefiks = "", cialo = ""] = m;
  if (![...cialo].every((z) => ALFABET_KODU.includes(z))) return null;
  const losowe = cialo.slice(0, ZNAKI_LOSOWE);
  if (znakKontrolny(prefiks + losowe) !== cialo.slice(ZNAKI_LOSOWE)) return null;
  return `${prefiks}-${cialo.slice(0, 4)}-${cialo.slice(4)}`;
}

/* --------------------------------- Model --------------------------------- */

export const TYPY_VOUCHERA = ["kwota", "uslugi"] as const;
export type TypVouchera = (typeof TYPY_VOUCHERA)[number];

/** Status zapisany w bazie — tylko decyzje człowieka. */
export const STATUSY_BAZOWE = ["szkic", "aktywny", "anulowany"] as const;
export type StatusBazowy = (typeof STATUSY_BAZOWE)[number];

/** Status widoczny dla ludzi — liczony z bazowego, salda i daty. */
export const STATUSY = [
  "aktywny",
  "czesciowo",
  "nieoplacony",
  "wykorzystany",
  "przedawniony",
  "anulowany",
] as const;
export type StatusVouchera = (typeof STATUSY)[number];

export const STATUS_ETYKIETA: Record<StatusVouchera, string> = {
  aktywny: "Aktywny",
  czesciowo: "Częściowo wykorzystany",
  nieoplacony: "Nieopłacony",
  wykorzystany: "Wykorzystany",
  przedawniony: "Przedawniony",
  anulowany: "Anulowany",
};

export const FORMY_PLATNOSCI = ["gotowka", "przelew", "karta", "inna"] as const;
export type FormaPlatnosci = (typeof FORMY_PLATNOSCI)[number];

export const FORMA_PLATNOSCI_ETYKIETA: Record<FormaPlatnosci, string> = {
  gotowka: "Gotówka",
  przelew: "Przelew",
  karta: "Karta",
  inna: "Inna",
};

/** Migawka pozycji cennika na voucherze. */
export type UslugaVouchera = {
  /** Id pozycji (z wariantem: „pozycja::wariant") — jak w rezerwacji. */
  id: string;
  nazwa: string;
  /** Cena tak, jak była w cenniku przy wystawieniu, np. „400 zł". */
  cenaLabel: string;
  cena: number;
  /** Usługa już wykonana (zaliczona) w ramach tego vouchera. */
  wykonana: boolean;
};

export type Voucher = {
  id: string;
  kod: string;
  linia: Linia;
  typ: TypVouchera;
  wartosc: number;
  saldo: number;
  uslugi: UslugaVouchera[];
  /** YYYY-MM-DD, ostatni dzień ważności (włącznie). */
  waznyDo: string;
  statusBazowy: StatusBazowy;
  dedykacja: string;
  obdarowany: string;
  kupujacy: string;
  kupujacyKontakt: string;
  notatka: string;
  formaPlatnosci: FormaPlatnosci | "";
  cenaSprzedazy: number;
  oplaconyAt: string | null;
  anulowanyPowod: string;
  seria: string;
  createdAt: string;
};

export type RealizacjaVouchera = {
  id: string;
  kwota: number;
  notatka: string;
  kto: string;
  createdAt: string;
};

export type ZdarzenieVouchera = {
  id: string;
  typ: string;
  opis: string;
  kto: string;
  createdAt: string;
};

/* ------------------------------ Daty i status ------------------------------ */

/** Dzisiejsza data w Polsce (YYYY-MM-DD) — ważność kończy się o północy czasu polskiego. */
export function dzisiaj(teraz: Date = new Date()): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Warsaw" }).format(teraz);
}

/** Data + n miesięcy (YYYY-MM-DD), z przycięciem do końca krótszego miesiąca. */
export function dodajMiesiace(data: string, miesiace: number): string {
  const [r = 0, m = 1, d = 1] = data.split("-").map(Number);
  const cel = new Date(Date.UTC(r, m - 1 + miesiace, 1));
  const ostatni = new Date(Date.UTC(cel.getUTCFullYear(), cel.getUTCMonth() + 1, 0)).getUTCDate();
  cel.setUTCDate(Math.min(d, ostatni));
  return cel.toISOString().slice(0, 10);
}

/** Domyślna ważność nowego vouchera. */
export const DOMYSLNA_WAZNOSC_MIESIECY = 12;

/**
 * Status dla ludzi. Kolejność ma znaczenie: anulowany i wykorzystany są
 * ostateczne, przedawnienie wygrywa z „nieopłacony", bo takiego vouchera i tak
 * nie da się już użyć.
 */
export function statusVouchera(
  v: Pick<Voucher, "statusBazowy" | "saldo" | "wartosc" | "waznyDo">,
  dzis: string = dzisiaj(),
): StatusVouchera {
  if (v.statusBazowy === "anulowany") return "anulowany";
  if (v.saldo <= 0) return "wykorzystany";
  if (v.waznyDo < dzis) return "przedawniony";
  if (v.statusBazowy === "szkic") return "nieoplacony";
  if (v.saldo < v.wartosc) return "czesciowo";
  return "aktywny";
}

/** Czy voucher da się teraz zrealizować (choćby częściowo). */
export function daSieZrealizowac(status: StatusVouchera): boolean {
  return status === "aktywny" || status === "czesciowo";
}

/** Ile dni zostało do końca ważności (0 = ostatni dzień, ujemne = po terminie). */
export function dniDoKonca(waznyDo: string, dzis: string = dzisiaj()): number {
  const ms = Date.parse(`${waznyDo}T00:00:00Z`) - Date.parse(`${dzis}T00:00:00Z`);
  return Math.round(ms / 86_400_000);
}

/** „12.06.2027" */
export function formatDaty(data: string): string {
  const [r, m, d] = data.split("-");
  return `${d}.${m}.${r}`;
}

export function formatKwoty(zl: number): string {
  return `${zl.toLocaleString("pl-PL")} zł`;
}

/** Jedno zdanie „co obejmuje" — na kartę, stronę weryfikacji i do listy. */
export function zakresVouchera(v: Pick<Voucher, "typ" | "wartosc" | "uslugi">): string {
  if (v.typ === "kwota") return `Kwota ${formatKwoty(v.wartosc)} na dowolne usługi`;
  return v.uslugi.map((u) => u.nazwa).join(" + ");
}

/* --------------------------------- Wejście --------------------------------- */

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const tekst = (max: number) => z.string().trim().max(max);

/** Formularz „Nowy voucher" — ten sam schemat w panelu i w API. */
export const voucherNowySchema = z
  .object({
    linia: z.enum(LINIE),
    typ: z.enum(TYPY_VOUCHERA),
    /** Tylko dla typu „kwota". */
    kwota: z.number().int().min(1).max(100_000),
    /** Id pozycji z cennika danej linii — ceny serwer bierze z cennika, nie z formularza. */
    uslugiIds: z.array(z.string().min(1).max(160)).max(20),
    waznyDo: z.string().regex(DATA, "Podaj datę ważności"),
    dedykacja: tekst(160),
    obdarowany: tekst(80),
    kupujacy: tekst(80),
    kupujacyKontakt: tekst(120),
    notatka: tekst(1000),
    /** Opłacony od razu (sprzedaż na miejscu) albo szkic do opłacenia później. */
    oplacony: z.boolean(),
    formaPlatnosci: z.enum(FORMY_PLATNOSCI).or(z.literal("")),
    /** Ile klient zapłacił (0 = voucher w prezencie / konkursowy). */
    cenaSprzedazy: z.number().int().min(0).max(100_000),
    /** Ile identycznych sztuk (seria z różnymi kodami). */
    ilosc: z.number().int().min(1).max(50),
  })
  .superRefine((v, ctx) => {
    if (v.typ === "uslugi" && v.uslugiIds.length === 0) {
      ctx.addIssue({ code: "custom", path: ["uslugiIds"], message: "Wybierz co najmniej jedną usługę" });
    }
    if (v.waznyDo < dzisiaj()) {
      ctx.addIssue({ code: "custom", path: ["waznyDo"], message: "Data ważności nie może być w przeszłości" });
    }
    if (v.oplacony && !v.formaPlatnosci) {
      ctx.addIssue({ code: "custom", path: ["formaPlatnosci"], message: "Wybierz formę płatności" });
    }
  });

export type VoucherNowy = z.infer<typeof voucherNowySchema>;

const id = z.string().uuid();

/** Operacje na istniejącym voucherze (PATCH w panelu). */
export const voucherAkcjaSchema = z.discriminatedUnion("akcja", [
  z.object({
    akcja: z.literal("oplac"),
    id,
    formaPlatnosci: z.enum(FORMY_PLATNOSCI),
    cenaSprzedazy: z.number().int().min(0).max(100_000),
  }),
  z.object({
    akcja: z.literal("realizuj"),
    id,
    /** Przy usługach ignorowane — liczą się ceny zaliczonych usług. */
    kwota: z.number().int().min(1).max(100_000),
    /** Które usługi wykonano; bez pola = wszystkie pozostałe. */
    uslugiIds: z.array(z.string().min(1).max(160)).min(1, "Zaznacz wykonaną usługę").max(20).optional(),
    notatka: tekst(300),
  }),
  z.object({
    akcja: z.literal("przedluz"),
    id,
    waznyDo: z.string().regex(DATA),
  }),
  z.object({
    akcja: z.literal("anuluj"),
    id,
    powod: z.string().trim().min(3, "Podaj powód").max(300),
  }),
  z.object({
    akcja: z.literal("zakres"),
    id,
    typ: z.enum(TYPY_VOUCHERA),
    /** Nowa wartość — tylko dla typu „kwota". */
    kwota: z.number().int().min(0).max(100_000),
    /** Usługi z ceną ustaloną przez właściciela; nazwy serwer bierze z cennika. */
    uslugi: z.array(z.object({ id: z.string().min(1).max(160), cena: z.number().int().min(1, "Podaj cenę usługi").max(100_000) })).max(20),
    /** Ile klient zapłacił — zapisywane tylko przy opłaconym voucherze. */
    cenaSprzedazy: z.number().int().min(0).max(100_000),
  }),
  z.object({
    akcja: z.literal("edytuj"),
    id,
    dedykacja: tekst(160),
    obdarowany: tekst(80),
    kupujacy: tekst(80),
    kupujacyKontakt: tekst(120),
    notatka: tekst(1000),
  }),
]);

export type VoucherAkcja = z.infer<typeof voucherAkcjaSchema>;

/** Adres strony, do którego prowadzi kod QR na karcie (domena detailingu — tam jest sesja magazynu). */
export function adresStronyVouchera(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? "https://detailing-lacko.pl").replace(/\/$/, "");
}

/** Usługi, które klient może jeszcze wykorzystać. */
export function uslugiDoWykonania(v: Pick<Voucher, "uslugi">): UslugaVouchera[] {
  return v.uslugi.filter((u) => !u.wykonana);
}

/** Co zostało na voucherze, np. „150 zł" albo „1 z 3 usług: Pranie tapicerki". */
export function coZostalo(v: Pick<Voucher, "typ" | "saldo" | "uslugi">): string {
  if (v.saldo <= 0) return "nic — wykorzystany w całości";
  if (v.typ === "kwota") return formatKwoty(v.saldo);
  const reszta = uslugiDoWykonania(v);
  return `${reszta.length} z ${v.uslugi.length} usług: ${reszta.map((u) => u.nazwa).join(", ")}`;
}

/** Ile z vouchera już wykorzystano (zł). */
export function wykorzystano(v: Pick<Voucher, "wartosc" | "saldo">): number {
  return v.wartosc - v.saldo;
}

/** Zakres i ceny można zmieniać, dopóki voucher nie jest anulowany ani wykorzystany w całości. */
export function daSieZmienicZakres(v: Pick<Voucher, "statusBazowy" | "saldo">): boolean {
  return v.statusBazowy !== "anulowany" && v.saldo > 0;
}

/** Publiczny widok vouchera — bez danych osobowych i notatek. */
export type VoucherPubliczny = {
  kod: string;
  linia: Linia;
  typ: TypVouchera;
  status: StatusVouchera;
  zakres: string;
  /** Przy voucherze na usługi: każda usługa i czy jest już wykonana. */
  uslugi: { nazwa: string; wykonana: boolean }[];
  waznyDo: string;
  /** Przy voucherze kwotowym: ile zostało. */
  saldo: number | null;
};

export function voucherPubliczny(v: Voucher, dzis: string = dzisiaj()): VoucherPubliczny {
  return {
    kod: v.kod,
    linia: v.linia,
    typ: v.typ,
    status: statusVouchera(v, dzis),
    zakres: zakresVouchera(v),
    uslugi: v.uslugi.map((u) => ({ nazwa: u.nazwa, wykonana: u.wykonana })),
    waznyDo: v.waznyDo,
    saldo: v.typ === "kwota" ? v.saldo : null,
  };
}
