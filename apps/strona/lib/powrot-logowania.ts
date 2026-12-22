/**
 * Dokąd wrócić po zalogowaniu. Lista dozwolonych ścieżek, a nie dowolny adres
 * z parametru — inaczej link do logowania dałoby się przerobić na przekierowanie
 * w obce miejsce.
 */
const DOZWOLONE = [
  /^\/magazyn\/(panel|druk|druk-voucher)([/?][\w\-./?=&%,]*)?$/,
  // Status vouchera: właściciel skanuje QR, loguje się i wraca do zaliczenia.
  /^\/voucher\/[A-Za-z0-9-]{1,32}$/,
];

export function powrotPoLogowaniu(cel: unknown, domyslny: string): string {
  return typeof cel === "string" && DOZWOLONE.some((wzor) => wzor.test(cel)) ? cel : domyslny;
}
