-- Vouchery podarunkowe. Kwoty w pełnych złotych, jak w cenniku.
--
-- Status zapisany to tylko decyzje człowieka: szkic (nieopłacony), aktywny,
-- anulowany. „Wykorzystany", „częściowo wykorzystany" i „przedawniony"
-- wynikają z salda i daty — liczone przy odczycie (lib/vouchery.ts), więc
-- nie zależą od crona, który mógłby się nie uruchomić.
CREATE TABLE IF NOT EXISTS vouchers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kod TEXT NOT NULL UNIQUE,
  linia TEXT NOT NULL CHECK (linia IN ('detailing', 'wulkanizacja')),
  typ TEXT NOT NULL CHECK (typ IN ('kwota', 'uslugi')),
  -- Wartość przy wystawieniu (przy usługach: suma cen z dnia wystawienia).
  wartosc INT NOT NULL CHECK (wartosc >= 0),
  -- Ile zostało do wykorzystania. Realizacja zmniejsza je atomowo.
  saldo INT NOT NULL CHECK (saldo >= 0),
  -- Migawka pozycji cennika z dnia wystawienia: [{id, nazwa, cenaLabel, cena}].
  -- Zmiana ceny albo nazwy w cenniku nie zmienia vouchera, który klient ma w ręku.
  uslugi JSONB NOT NULL DEFAULT '[]',
  wazny_do DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'szkic' CHECK (status IN ('szkic', 'aktywny', 'anulowany')),
  dedykacja TEXT NOT NULL DEFAULT '',
  obdarowany TEXT NOT NULL DEFAULT '',
  kupujacy TEXT NOT NULL DEFAULT '',
  kupujacy_kontakt TEXT NOT NULL DEFAULT '',
  notatka TEXT NOT NULL DEFAULT '',
  forma_platnosci TEXT NOT NULL DEFAULT '',
  cena_sprzedazy INT NOT NULL DEFAULT 0 CHECK (cena_sprzedazy >= 0),
  oplacony_at TIMESTAMPTZ,
  anulowany_powod TEXT NOT NULL DEFAULT '',
  -- Wspólny znacznik voucherów wystawionych jednym kliknięciem (np. 20 na święta).
  seria TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT vouchers_saldo_max CHECK (saldo <= wartosc)
);

CREATE INDEX IF NOT EXISTS vouchers_wazny_do_idx ON vouchers(wazny_do);
CREATE INDEX IF NOT EXISTS vouchers_seria_idx ON vouchers(seria) WHERE seria <> '';

-- Każde wykorzystanie (całe albo częściowe) — z kwotą i autorem.
CREATE TABLE IF NOT EXISTS voucher_realizacje (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  voucher_id UUID NOT NULL REFERENCES vouchers(id) ON DELETE CASCADE,
  kwota INT NOT NULL CHECK (kwota > 0),
  notatka TEXT NOT NULL DEFAULT '',
  kto TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS voucher_realizacje_voucher_idx ON voucher_realizacje(voucher_id);

-- Dziennik wszystkich operacji: wystawienie, opłata, realizacja, przedłużenie,
-- anulowanie, edycja.
CREATE TABLE IF NOT EXISTS voucher_zdarzenia (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  voucher_id UUID NOT NULL REFERENCES vouchers(id) ON DELETE CASCADE,
  typ TEXT NOT NULL,
  opis TEXT NOT NULL DEFAULT '',
  kto TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS voucher_zdarzenia_voucher_idx ON voucher_zdarzenia(voucher_id);

-- Kod vouchera podany przy rezerwacji online. Tylko informacja dla właściciela:
-- voucher realizuje się w panelu po wykonaniu usługi, nie przy rezerwacji.
ALTER TABLE reservations
  ADD COLUMN IF NOT EXISTS voucher_kod TEXT NOT NULL DEFAULT '';
