import "server-only";

import { getPostgresClient } from "./db";
import type { Linia } from "./linie";
import { rezerwacjaPozycje } from "./rezerwacje";
import { getCennik, getCennikWulkanizacja } from "./site-data";
import {
  dzisiaj,
  FORMA_PLATNOSCI_ETYKIETA,
  formatDaty,
  formatKwoty,
  generujKod,
  statusVouchera,
  coZostalo,
  daSieZmienicZakres,
  daSieZrealizowac,
  uslugiDoWykonania,
  wykorzystano,
  zakresVouchera,
  type FormaPlatnosci,
  type RealizacjaVouchera,
  type StatusBazowy,
  type TypVouchera,
  type UslugaVouchera,
  type Voucher,
  type VoucherAkcja,
  type VoucherNowy,
  type ZdarzenieVouchera,
} from "./vouchery";

type VoucherRow = {
  id: string;
  kod: string;
  linia: string;
  typ: string;
  wartosc: number;
  saldo: number;
  uslugi: unknown;
  wazny_do: string | Date;
  status: string;
  dedykacja: string;
  obdarowany: string;
  kupujacy: string;
  kupujacy_kontakt: string;
  notatka: string;
  forma_platnosci: string;
  cena_sprzedazy: number;
  oplacony_at: string | Date | null;
  anulowany_powod: string;
  seria: string;
  created_at: string | Date;
};

/** Baza oddaje „2026-12-22 11:34:56+01"; ISO, bo takiego zapisu nie czyta każda przeglądarka. */
const iso = (d: string | Date): string => new Date(d).toISOString();

/** DATE z bazy → YYYY-MM-DD (driver może oddać Date albo string). */
const dataDnia = (d: string | Date): string =>
  d instanceof Date
    ? new Intl.DateTimeFormat("sv-SE", { timeZone: "UTC" }).format(d)
    : String(d).slice(0, 10);

function parseUslugi(raw: unknown): UslugaVouchera[] {
  const value: unknown = typeof raw === "string" ? JSON.parse(raw) : raw;
  if (!Array.isArray(value)) return [];
  return value.flatMap((u: unknown) => {
    if (!u || typeof u !== "object") return [];
    const o = u as Record<string, unknown>;
    if (typeof o.id !== "string" || typeof o.nazwa !== "string") return [];
    return [
      {
        id: o.id,
        nazwa: o.nazwa,
        cenaLabel: typeof o.cenaLabel === "string" ? o.cenaLabel : "",
        cena: typeof o.cena === "number" ? o.cena : 0,
        wykonana: o.wykonana === true,
      },
    ];
  });
}

function mapRow(r: VoucherRow): Voucher {
  return {
    id: r.id,
    kod: r.kod,
    linia: r.linia === "wulkanizacja" ? "wulkanizacja" : "detailing",
    typ: r.typ === "uslugi" ? "uslugi" : "kwota",
    wartosc: r.wartosc,
    saldo: r.saldo,
    // Vouchery zaliczone, zanim usługi miały własny znacznik: saldo 0 = wszystko wykonane.
    uslugi: parseUslugi(r.uslugi).map((u) => (r.saldo <= 0 ? { ...u, wykonana: true } : u)),
    waznyDo: dataDnia(r.wazny_do),
    statusBazowy: (["szkic", "aktywny", "anulowany"].includes(r.status) ? r.status : "szkic") as StatusBazowy,
    dedykacja: r.dedykacja,
    obdarowany: r.obdarowany,
    kupujacy: r.kupujacy,
    kupujacyKontakt: r.kupujacy_kontakt,
    notatka: r.notatka,
    formaPlatnosci: (r.forma_platnosci in FORMA_PLATNOSCI_ETYKIETA ? r.forma_platnosci : "") as FormaPlatnosci | "",
    cenaSprzedazy: r.cena_sprzedazy,
    oplaconyAt: r.oplacony_at ? iso(r.oplacony_at) : null,
    anulowanyPowod: r.anulowany_powod,
    seria: r.seria,
    createdAt: iso(r.created_at),
  };
}

/* --------------------------------- Odczyt --------------------------------- */

export async function listVouchery(): Promise<Voucher[]> {
  const { sql } = getPostgresClient();
  const rows = await sql<VoucherRow[]>`select * from vouchers order by created_at desc limit 2000`;
  return rows.map(mapRow);
}

export async function getVoucher(id: string): Promise<Voucher | null> {
  const { sql } = getPostgresClient();
  const rows = await sql<VoucherRow[]>`select * from vouchers where id = ${id} limit 1`;
  return rows[0] ? mapRow(rows[0]) : null;
}

/** Po kodzie w postaci kanonicznej (`normalizujKod`). */
export async function getVoucherPoKodzie(kod: string): Promise<Voucher | null> {
  const { sql } = getPostgresClient();
  const rows = await sql<VoucherRow[]>`select * from vouchers where kod = ${kod} limit 1`;
  return rows[0] ? mapRow(rows[0]) : null;
}

export async function getVoucheryPoId(ids: string[]): Promise<Voucher[]> {
  if (!ids.length) return [];
  const { sql } = getPostgresClient();
  const rows = await sql<VoucherRow[]>`select * from vouchers where id = any(${ids}::uuid[]) order by created_at, kod`;
  return rows.map(mapRow);
}

export async function historiaVouchera(
  id: string,
): Promise<{ realizacje: RealizacjaVouchera[]; zdarzenia: ZdarzenieVouchera[] }> {
  const { sql } = getPostgresClient();
  const [realizacje, zdarzenia] = await Promise.all([
    sql<{ id: string; kwota: number; notatka: string; kto: string; created_at: string | Date }[]>`
      select id, kwota, notatka, kto, created_at from voucher_realizacje
      where voucher_id = ${id} order by created_at desc`,
    sql<{ id: string; typ: string; opis: string; kto: string; created_at: string | Date }[]>`
      select id, typ, opis, kto, created_at from voucher_zdarzenia
      where voucher_id = ${id} order by created_at desc`,
  ]);
  return {
    realizacje: realizacje.map((r) => ({ ...r, createdAt: iso(r.created_at) })),
    zdarzenia: zdarzenia.map((z) => ({ ...z, createdAt: iso(z.created_at) })),
  };
}

/* -------------------------------- Wystawienie -------------------------------- */

export type BladVouchera = { ok: false; error: string; code: string; status: number };

const blad = (error: string, code: string, status = 400): BladVouchera => ({
  ok: false,
  error,
  code,
  status,
});

/**
 * Usługi z formularza → migawki z AKTUALNEGO cennika linii. Ceny zawsze z
 * cennika po stronie serwera, nigdy z payloadu. Pozycje bez kwoty („zapytaj
 * o cenę") odpadają — vouchera na nieznaną kwotę nie da się uczciwie wystawić.
 */
async function migawkiUslug(linia: Linia, ids: string[]): Promise<UslugaVouchera[] | null> {
  const cennik = await uslugiZCennika(linia);
  const wynik: UslugaVouchera[] = [];
  for (const id of new Set(ids)) {
    const u = cennik.get(id);
    if (!u) return null;
    wynik.push(u);
  }
  return wynik;
}

/** Pozycje, które mogą trafić na voucher: widoczne kategorie, tylko z kwotą. */
async function uslugiZCennika(linia: Linia): Promise<Map<string, UslugaVouchera>> {
  const cennik = linia === "wulkanizacja" ? await getCennikWulkanizacja() : await getCennik();
  const widoczne = new Set(cennik.categories.filter((c) => !c.disabled).map((c) => c.id));
  return new Map(
    rezerwacjaPozycje(cennik)
      .filter((p) => widoczne.has(p.categoryId) && p.priceFrom > 0)
      .map((p) => [
        p.id,
        {
          id: p.id,
          nazwa: p.wariantLabel ? `${p.name} — ${p.wariantLabel}` : p.name,
          cenaLabel: p.priceLabel,
          cena: p.priceFrom,
          wykonana: false,
        },
      ]),
  );
}

/**
 * Nowy zakres przy edycji. Usługa, która już była na voucherze, zostaje ze
 * swoją migawką (nawet gdy zniknęła z cennika); nowa musi być w cenniku.
 * Cenę ustala właściciel w formularzu. Usługi już wykonane zostają bez zmian,
 * niezależnie od tego, co przyszło z formularza.
 */
async function zakresPoEdycji(
  v: Voucher,
  wybrane: { id: string; cena: number }[],
): Promise<UslugaVouchera[] | null> {
  const zVouchera = new Map(v.uslugi.map((u) => [u.id, u]));
  const cennik = await uslugiZCennika(v.linia);
  const wynik = new Map(v.uslugi.filter((u) => u.wykonana).map((u) => [u.id, u]));
  for (const { id, cena } of wybrane) {
    if (wynik.get(id)?.wykonana) continue;
    const wzor = zVouchera.get(id) ?? cennik.get(id);
    if (!wzor) return null;
    wynik.set(id, { ...wzor, cena, cenaLabel: cena === wzor.cena ? wzor.cenaLabel : formatKwoty(cena) });
  }
  return [...wynik.values()];
}

/** Wystawia `ilosc` voucherów z unikalnymi kodami (jedna transakcja). */
export async function wystawVouchery(
  input: VoucherNowy,
  kto: string,
): Promise<{ ok: true; ids: string[] } | BladVouchera> {
  const typ: TypVouchera = input.typ;
  let uslugi: UslugaVouchera[] = [];
  let wartosc = input.kwota;
  if (typ === "uslugi") {
    const m = await migawkiUslug(input.linia, input.uslugiIds);
    if (!m || !m.length) {
      return blad("Któraś usługa nie istnieje w cenniku albo nie ma ceny. Odśwież stronę.", "bad_services");
    }
    uslugi = m;
    wartosc = m.reduce((s, u) => s + u.cena, 0);
  }

  const status: StatusBazowy = input.oplacony ? "aktywny" : "szkic";
  const seria = input.ilosc > 1 ? `S-${dzisiaj()}-${crypto.randomUUID().slice(0, 6)}` : "";
  // Tekst ISO, nie Date: Drizzle na tym samym kliencie wyłącza serializację dat
  // i postgres.js rzuca wyjątek na obiekcie Date.
  const oplaconyAt = input.oplacony ? new Date().toISOString() : null;
  const { sql } = getPostgresClient();

  const ids = await sql.begin(async (tx) => {
    const utworzone: string[] = [];
    for (let i = 0; i < input.ilosc; i += 1) {
      // Kolizja kodu przy 31^7 kombinacji jest skrajnie mało prawdopodobna,
      // ale UNIQUE w bazie to gwarancja — przy konflikcie losujemy ponownie.
      for (let proba = 0; ; proba += 1) {
        const kod = generujKod(input.linia);
        const rows = await tx<{ id: string }[]>`
          insert into vouchers (
            kod, linia, typ, wartosc, saldo, uslugi, wazny_do, status,
            dedykacja, obdarowany, kupujacy, kupujacy_kontakt, notatka,
            forma_platnosci, cena_sprzedazy, oplacony_at, seria
          ) values (
            ${kod}, ${input.linia}, ${typ}, ${wartosc}, ${wartosc},
            ${JSON.stringify(uslugi)}::text::jsonb, ${input.waznyDo}, ${status},
            ${input.dedykacja}, ${input.obdarowany}, ${input.kupujacy},
            ${input.kupujacyKontakt}, ${input.notatka},
            ${input.oplacony ? input.formaPlatnosci : ""}, ${input.cenaSprzedazy},
            ${oplaconyAt}, ${seria}
          )
          on conflict (kod) do nothing
          returning id`;
        const id = rows[0]?.id;
        if (id) {
          await tx`
            insert into voucher_zdarzenia (voucher_id, typ, opis, kto)
            values (${id}, 'wystawienie', ${`Wystawiony: ${kod}${input.oplacony ? `, opłacony (${FORMA_PLATNOSCI_ETYKIETA[input.formaPlatnosci as FormaPlatnosci] ?? "—"}, ${formatKwoty(input.cenaSprzedazy)})` : ", czeka na opłatę"}`}, ${kto})`;
          utworzone.push(id);
          break;
        }
        if (proba >= 5) throw new Error("Nie udało się wylosować unikalnego kodu vouchera.");
      }
    }
    return utworzone;
  });

  return { ok: true, ids };
}

/* --------------------------------- Operacje --------------------------------- */

/**
 * Operacja z panelu. Realizacja to JEDNO warunkowe UPDATE: status, data
 * i saldo sprawdzane w tym samym zapytaniu, które zmniejsza saldo — dwa
 * równoczesne kliknięcia (dwie karty przeglądarki) nie wykorzystają vouchera
 * dwa razy, a saldo nie spadnie poniżej zera (dodatkowo CHECK w bazie).
 */
export async function wykonajAkcje(
  akcja: VoucherAkcja,
  kto: string,
): Promise<{ ok: true } | BladVouchera> {
  const v = await getVoucher(akcja.id);
  if (!v) return blad("Nie ma takiego vouchera.", "not_found", 404);
  const dzis = dzisiaj();
  const status = statusVouchera(v, dzis);
  const { sql } = getPostgresClient();

  switch (akcja.akcja) {
    case "oplac": {
      if (v.statusBazowy !== "szkic") return blad("Ten voucher jest już opłacony albo anulowany.", "conflict", 409);
      await sql.begin(async (tx) => {
        await tx`
          update vouchers set status = 'aktywny', forma_platnosci = ${akcja.formaPlatnosci},
            cena_sprzedazy = ${akcja.cenaSprzedazy}, oplacony_at = now(), updated_at = now()
          where id = ${v.id} and status = 'szkic'`;
        await tx`
          insert into voucher_zdarzenia (voucher_id, typ, opis, kto)
          values (${v.id}, 'oplata', ${`Opłacony: ${FORMA_PLATNOSCI_ETYKIETA[akcja.formaPlatnosci]}, ${formatKwoty(akcja.cenaSprzedazy)}`}, ${kto})`;
      });
      return { ok: true };
    }

    case "realizuj": {
      if (!daSieZrealizowac(status)) {
        const powod: Record<string, string> = {
          nieoplacony: "Voucher nie jest opłacony — najpierw oznacz opłatę.",
          wykorzystany: "Voucher jest już w całości wykorzystany.",
          przedawniony: `Voucher stracił ważność ${formatDaty(v.waznyDo)}. Możesz go przedłużyć.`,
          anulowany: "Voucher jest anulowany.",
        };
        return blad(powod[status] ?? "Tego vouchera nie da się zrealizować.", "not_redeemable", 409);
      }
      // Usługi: zaliczamy wskazane (bez wskazania — wszystkie pozostałe).
      const pozostale = uslugiDoWykonania(v);
      const ids = new Set(akcja.uslugiIds ?? pozostale.map((u) => u.id));
      const wykonane = pozostale.filter((u) => ids.has(u.id));
      if (v.typ === "uslugi" && wykonane.length !== ids.size) {
        return blad("Ta usługa jest już zaliczona albo nie ma jej na voucherze. Odśwież stronę.", "conflict", 409);
      }
      const uslugi = v.uslugi.map((u) => (ids.has(u.id) ? { ...u, wykonana: true } : u));
      const kwota = v.typ === "uslugi" ? wykonane.reduce((s, u) => s + u.cena, 0) : akcja.kwota;
      const opis =
        (v.typ === "uslugi"
          ? `Wykonano: ${wykonane.map((u) => u.nazwa).join(", ")} (${formatKwoty(kwota)})`
          : `Zrealizowano ${formatKwoty(kwota)}`) +
        `, zostało: ${coZostalo({ typ: v.typ, saldo: v.saldo - kwota, uslugi })}` +
        (akcja.notatka ? ` — ${akcja.notatka}` : "");
      if (kwota > v.saldo) {
        return blad(`Na voucherze zostało ${formatKwoty(v.saldo)}.`, "insufficient", 409);
      }
      const wynik = await sql.begin(async (tx) => {
        const rows = await tx<{ saldo: number }[]>`
          update vouchers set saldo = saldo - ${kwota}, uslugi = ${JSON.stringify(uslugi)}::text::jsonb, updated_at = now()
          where id = ${v.id} and status = 'aktywny' and wazny_do >= ${dzis}
            and saldo = ${v.saldo} and saldo >= ${kwota} and wartosc = ${v.wartosc}
          returning saldo`;
        const po = rows[0];
        if (!po) return null;
        await tx`
          insert into voucher_realizacje (voucher_id, kwota, notatka, kto)
          values (${v.id}, ${kwota}, ${akcja.notatka}, ${kto})`;
        await tx`
          insert into voucher_zdarzenia (voucher_id, typ, opis, kto)
          values (${v.id}, 'realizacja', ${opis}, ${kto})`;
        return po;
      });
      if (!wynik) return blad("Voucher zmienił się w międzyczasie — odśwież stronę.", "conflict", 409);
      return { ok: true };
    }

    case "przedluz": {
      if (v.statusBazowy === "anulowany") return blad("Anulowanego vouchera nie da się przedłużyć.", "conflict", 409);
      if (akcja.waznyDo < dzis) return blad("Nowa data nie może być w przeszłości.", "validation_error");
      if (akcja.waznyDo <= v.waznyDo) return blad("Nowa data musi być późniejsza niż obecna.", "validation_error");
      await sql.begin(async (tx) => {
        await tx`update vouchers set wazny_do = ${akcja.waznyDo}, updated_at = now() where id = ${v.id}`;
        await tx`
          insert into voucher_zdarzenia (voucher_id, typ, opis, kto)
          values (${v.id}, 'przedluzenie', ${`Ważność przedłużona z ${formatDaty(v.waznyDo)} do ${formatDaty(akcja.waznyDo)}`}, ${kto})`;
      });
      return { ok: true };
    }

    case "anuluj": {
      if (v.statusBazowy === "anulowany") return blad("Voucher jest już anulowany.", "conflict", 409);
      await sql.begin(async (tx) => {
        await tx`
          update vouchers set status = 'anulowany', anulowany_powod = ${akcja.powod}, updated_at = now()
          where id = ${v.id}`;
        await tx`
          insert into voucher_zdarzenia (voucher_id, typ, opis, kto)
          values (${v.id}, 'anulowanie', ${`Anulowany: ${akcja.powod}`}, ${kto})`;
      });
      return { ok: true };
    }

    case "zakres": {
      if (!daSieZmienicZakres(v)) {
        return blad("Anulowanego ani w całości wykorzystanego vouchera nie da się zmienić.", "conflict", 409);
      }
      const zuzyte = wykorzystano(v);
      if (zuzyte > 0 && akcja.typ !== v.typ) {
        return blad("Część vouchera jest już wykorzystana — nie można zmienić jego rodzaju.", "conflict", 409);
      }
      let uslugi: UslugaVouchera[] = [];
      let wartosc = akcja.kwota;
      if (akcja.typ === "uslugi") {
        const nowe = await zakresPoEdycji(v, akcja.uslugi);
        if (!nowe) return blad("Któraś usługa nie istnieje już w cenniku. Odśwież stronę.", "bad_services");
        if (!nowe.length) return blad("Wybierz co najmniej jedną usługę.", "validation_error");
        uslugi = nowe;
        wartosc = nowe.reduce((s, u) => s + u.cena, 0);
      }
      if (wartosc < 1) return blad("Podaj kwotę vouchera.", "validation_error");
      if (wartosc <= zuzyte) {
        return blad(
          akcja.typ === "uslugi"
            ? "Na voucherze musi zostać co najmniej jedna niewykonana usługa."
            : `Wykorzystano już ${formatKwoty(zuzyte)} — nowa kwota musi być wyższa.`,
          "validation_error",
        );
      }
      const cenaSprzedazy = v.oplaconyAt ? akcja.cenaSprzedazy : v.cenaSprzedazy;
      const opisStanu = (x: Pick<Voucher, "typ" | "wartosc" | "uslugi">) =>
        x.typ === "kwota" ? zakresVouchera(x) : `${zakresVouchera(x)} (${formatKwoty(x.wartosc)})`;
      const opis =
        `Zmieniony zakres: ${opisStanu(v)} → ${opisStanu({ typ: akcja.typ, wartosc, uslugi })}` +
        (cenaSprzedazy !== v.cenaSprzedazy
          ? `; zapłacono: ${formatKwoty(v.cenaSprzedazy)} → ${formatKwoty(cenaSprzedazy)}`
          : "");
      // Warunek na stare saldo i wartość: zaliczenie w tym samym momencie (np.
      // skan z telefonu) nie może zostać nadpisane starym stanem.
      const zapisano = await sql.begin(async (tx) => {
        const rows = await tx<{ id: string }[]>`
          update vouchers set typ = ${akcja.typ}, uslugi = ${JSON.stringify(uslugi)}::text::jsonb,
            wartosc = ${wartosc}, saldo = ${wartosc - zuzyte}, cena_sprzedazy = ${cenaSprzedazy}, updated_at = now()
          where id = ${v.id} and status = ${v.statusBazowy} and saldo = ${v.saldo} and wartosc = ${v.wartosc}
          returning id`;
        if (!rows[0]) return false;
        await tx`
          insert into voucher_zdarzenia (voucher_id, typ, opis, kto)
          values (${v.id}, 'zakres', ${opis}, ${kto})`;
        return true;
      });
      if (!zapisano) return blad("Voucher zmienił się w międzyczasie — odśwież stronę.", "conflict", 409);
      return { ok: true };
    }

    case "edytuj": {
      await sql.begin(async (tx) => {
        await tx`
          update vouchers set dedykacja = ${akcja.dedykacja}, obdarowany = ${akcja.obdarowany},
            kupujacy = ${akcja.kupujacy}, kupujacy_kontakt = ${akcja.kupujacyKontakt},
            notatka = ${akcja.notatka}, updated_at = now()
          where id = ${v.id}`;
        await tx`
          insert into voucher_zdarzenia (voucher_id, typ, opis, kto)
          values (${v.id}, 'edycja', 'Zmienione dane opisowe (dedykacja, osoby, notatka)', ${kto})`;
      });
      return { ok: true };
    }
  }
}

/** Zapis w dzienniku, że karta poszła do druku (wywoływane ze strony druku). */
export async function zapiszDruk(ids: string[], kto: string): Promise<void> {
  if (!ids.length) return;
  const { sql } = getPostgresClient();
  await sql`
    insert into voucher_zdarzenia (voucher_id, typ, opis, kto)
    select id, 'druk', 'Otwarto kartę do druku', ${kto} from vouchers where id = any(${ids}::uuid[])`;
}
