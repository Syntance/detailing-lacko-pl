import "server-only";

import { enforceRateLimit } from "./rate-limit";
import { normalizujKod, voucherPubliczny, type VoucherPubliczny } from "./vouchery";
import { getVoucherPoKodzie } from "./vouchery-store";

export type WynikSprawdzenia =
  | { ok: true; voucher: VoucherPubliczny }
  | { ok: false; code: "zly_kod" | "brak" | "limit"; error: string; retryAfterSeconds?: number };

/**
 * Publiczne sprawdzenie kodu (strona /voucher/[kod] i API). Limit prób na IP,
 * bo bez niego dałoby się zgadywać kody seryjnie. Kod z błędną cyfrą
 * kontrolną odpada bez pytania bazy i bez zużywania limitu — to literówka,
 * nie zgadywanie. Odpowiedź nie zawiera danych osobowych ani notatek.
 */
export async function sprawdzKodPublicznie(wpisany: string, ip: string): Promise<WynikSprawdzenia> {
  const kod = normalizujKod(wpisany);
  if (!kod) {
    return {
      ok: false,
      code: "zly_kod",
      error: "To nie wygląda na poprawny kod vouchera — sprawdź, czy nie ma literówki.",
    };
  }
  const limit = await enforceRateLimit({ key: `vouchery:ip:${ip}`, limit: 20, windowSeconds: 3_600 });
  if (!limit.success) {
    return {
      ok: false,
      code: "limit",
      error: "Za dużo sprawdzeń z tego adresu. Spróbuj za godzinę albo zadzwoń.",
      retryAfterSeconds: limit.retryAfterSeconds,
    };
  }
  const voucher = await getVoucherPoKodzie(kod);
  if (!voucher) {
    return { ok: false, code: "brak", error: "Nie znaleźliśmy vouchera o tym kodzie." };
  }
  return { ok: true, voucher: voucherPubliczny(voucher) };
}
