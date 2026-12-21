import type { Metadata } from "next";
import Link from "next/link";
import { LegalPageTemplate } from "@moduly/legal-consent";
import { getKontakt } from "@/lib/site-data";
import { modulyConfig } from "@/moduly.config";

export const metadata: Metadata = {
  title: "Regulamin voucherów",
  robots: { index: false },
};

/** Dane firmy z panelu (Dane firmy) — po zmianie odświeżą się najpóźniej po godzinie. */
export const revalidate = 3600;

const H2 = "mt-8 mb-3 text-xl font-medium";
const P = "mb-4";

/**
 * Regulamin voucherów podarunkowych — link jest na każdej karcie i na stronie
 * statusu. Krótko i konkretnie: co obejmuje voucher, ważność, wykorzystanie
 * w częściach, utrata karty. Treść do potwierdzenia przez właściciela
 * (i księgową — rozliczenie VAT bonów) przed sprzedażą pierwszego vouchera.
 */
export default async function RegulaminVoucherowPage() {
  const k = await getKontakt();
  const firma = modulyConfig.branding.name;
  return (
    <div className="min-h-screen bg-white text-neutral-800">
      <div className="mx-auto max-w-3xl px-6 py-4">
        <Link href="/voucher" className="text-sm text-neutral-500 hover:text-neutral-800">
          ← Sprawdź voucher
        </Link>
      </div>
      <LegalPageTemplate
        brandName={firma}
        title="Regulamin voucherów podarunkowych"
        intro="Zasady korzystania z voucherów podarunkowych Detailingu Łącko i Wulkanizacji Łącko."
        breadcrumbs={[{ label: "Strona główna", href: "/" }, { label: "Regulamin voucherów" }]}
      >
        <h2 className={H2}>1. Wystawca</h2>
        <p className={P}>
          Vouchery wystawia {firma}, {k.addressLine}, {k.postalCode} {k.city}
          {k.nip ? `, NIP ${k.nip}` : ""}. Kontakt: tel. {k.phoneDisplay}, e-mail{" "}
          <a href={`mailto:${k.email}`} className="underline">
            {k.email}
          </a>
          .
        </p>

        <h2 className={H2}>2. Rodzaje voucherów</h2>
        <p className={P}>
          <strong>Voucher na usługi</strong> uprawnia do wykonania usług wypisanych na karcie. Cena usługi jest
          zagwarantowana — nawet gdy cennik się zmieni, za usługi z vouchera nie dopłacasz.
        </p>
        <p className={P}>
          <strong>Voucher kwotowy</strong> to kwota do wykorzystania na dowolne usługi danej linii (detailing albo
          wulkanizacja). Można go wykorzystać w kilku wizytach — niewykorzystana część zostaje na voucherze do końca
          ważności. Jeśli usługa kosztuje więcej niż saldo, różnicę dopłacasz na miejscu.
        </p>

        <h2 className={H2}>3. Ważność</h2>
        <p className={P}>
          Voucher jest ważny do daty wydrukowanej na karcie (włącznie). Aktualny status i saldo sprawdzisz,
          skanując kod QR z karty albo wpisując kod na stronie{" "}
          <Link href="/voucher" className="underline">
            sprawdź voucher
          </Link>
          . Po terminie voucher traci ważność — jeśli nie zdążysz, zadzwoń przed upływem terminu, a ustalimy
          przedłużenie.
        </p>

        <h2 className={H2}>4. Jak wykorzystać voucher</h2>
        <p className={P}>
          Umów termin telefonicznie albo przez rezerwację online i podaj kod vouchera. Voucher rozliczamy przy
          odbiorze auta, po wykonaniu usługi. Voucher nie podlega wymianie na gotówkę i nie można zwrócić jego
          niewykorzystanej części w pieniądzu.
        </p>

        <h2 className={H2}>5. Zgubiona lub zniszczona karta</h2>
        <p className={P}>
          Voucher jest na okaziciela — liczy się kod. Jeśli zgubisz kartę, a pamiętasz kod albo masz jej zdjęcie,
          voucher dalej działa. Zgubienie zgłoś telefonicznie: na prośbę kupującego możemy zablokować kod i wystawić
          nowy na pozostałą wartość.
        </p>

        <h2 className={H2}>6. Reklamacje i dane osobowe</h2>
        <p className={P}>
          Reklamacje dotyczące voucherów przyjmujemy telefonicznie i e-mailem; odpowiadamy w ciągu 14 dni. Dane
          osób kupujących i obdarowanych (jeśli zostały podane) przetwarzamy wyłącznie w celu obsługi vouchera —
          szczegóły w{" "}
          <Link href="/polityka-prywatnosci" className="underline">
            polityce prywatności
          </Link>
          .
        </p>
      </LegalPageTemplate>
    </div>
  );
}
