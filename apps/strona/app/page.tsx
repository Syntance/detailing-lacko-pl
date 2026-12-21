import type { Metadata } from "next";
import { TrafficTracker } from "@moduly/analytics";
import { JsonLd } from "@/components/json-ld";
import { Faq } from "@/components/sections/faq";
import { Hero } from "@/components/sections/hero";
import { Kontakt } from "@/components/sections/kontakt";
import { Metamorfozy } from "@/components/sections/metamorfozy";
import { Navbar } from "@/components/sections/navbar";
import { Proces } from "@/components/sections/proces";
import { RezerwacjaSekcja } from "@/components/sections/rezerwacja-sekcja";
import { Stopka } from "@/components/sections/stopka";
import { UslugiCennik } from "@/components/sections/uslugi-cennik";
import { getHeroImages } from "@/lib/cms-content";
import { rozwijacz, rozwinFaq } from "@/lib/dynamiczne-dane";
import {
  getCennik,
  getFaq,
  getKontakt,
  getMetamorfozy,
  getSeo,
} from "@/lib/site-data";
import { getDostepnosc } from "@/lib/rezerwacje-store";

/** ISR — treść zmienia się z panelu (rewalidacja przy zapisie) albo co 10 min. */
export const revalidate = 600;

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "https://detailing-lacko.pl";

/** Metadane z panelu Magazyn → SEO (blob `seo`), z fallbackiem z kodu. */
export async function generateMetadata(): Promise<Metadata> {
  const seo = await getSeo();
  // Znaczniki z panelu ({cena:…}, {telefon}…) → aktualne wartości.
  const r = await rozwijacz(seo.title, seo.description, seo.ogTitle, seo.ogDescription);
  return {
    title: r(seo.title),
    description: r(seo.description),
    alternates: { canonical: "/" },
    robots: seo.indexable
      ? { index: true, follow: true }
      : { index: false, follow: false },
    openGraph: {
      title: r(seo.ogTitle || seo.title),
      description: r(seo.ogDescription || seo.description),
      ...(seo.ogImageUrl
        ? { images: [{ url: seo.ogImageUrl, width: 1200, height: 630 }] }
        : {}),
    },
  };
}

export default async function HomePage() {
  const [heroImages, cennik, kontakt, dostepnosc, faqData, metamorfozy] =
    await Promise.all([
      getHeroImages(),
      getCennik(),
      getKontakt(),
      getDostepnosc(),
      getFaq(),
      getMetamorfozy(),
    ]);

  // Wyłączona w panelu sekcja FAQ: bez sekcji, pigułki w menu i FAQPage w JSON-LD.
  const faqWlaczone = faqData.enabled;
  const faq = faqWlaczone ? await rozwinFaq(faqData.items) : [];
  // Sekcja rezerwacji wyłączona w panelu: bez sekcji, a CTA „Zarezerwuj
  // termin" (hero, cennik, kontakt) dzwonią zamiast przewijać donikąd.
  const rezerwacje = dostepnosc.sekcjaWidoczna;

  return (
    // `data-kartka-strona` = root treści do sklonowania przy przekładaniu
    // kartki na /wulkanizacja (components/marka/kartka.tsx).
    <div data-kartka-strona>
      <a
        href="#cennik"
        className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground"
      >
        Przejdź do treści
      </a>

      <Navbar kontakt={kontakt} faq={faqWlaczone} />

      {/* Kolejność sekcji z makiety „kreskówka": hero → cennik (01) →
          efekty (02) → czego nie naprawimy (03) → rezerwacja (04) → FAQ → kontakt.
          Rezerwacja to cel wszystkich CTA „Zarezerwuj termin" i stoi po
          dowodach (ceny, efekty, przebieg), a przed FAQ domykającym obiekcje. */}
      <main>
        <Hero images={heroImages} kontakt={kontakt} rezerwacje={rezerwacje} />
        <UslugiCennik cennik={cennik} kontaktCta={rezerwacje ? undefined : kontakt} />
        {/* Sekcja Efekty = kuratorowane pary przed/po (panel → Metamorfozy).
            CMS-owa Galeria z suwakami czeka w components/sections/galeria.tsx —
            wraca, gdy panel dostanie prawdziwe zdjęcia zamiast placeholderów. */}
        <Metamorfozy data={metamorfozy} />
        <Proces />
        {rezerwacje ? (
          <RezerwacjaSekcja
            dostepnosc={dostepnosc}
            cennik={cennik}
            kontakt={kontakt}
          />
        ) : null}
        {faqWlaczone ? <Faq items={faq} /> : null}
        <Kontakt kontakt={kontakt} rezerwacje={rezerwacje} />
      </main>

      <Stopka kontakt={kontakt} />
      {/* Ruch wewnątrz one-page'a: które sekcje ludzie realnie oglądają i jak
          głęboko scrollują — uzupełnia lejek booking_start → lead_submit. */}
      <TrafficTracker
        sections={[
          { id: "hero", name: "Hero" },
          { id: "cennik", name: "Usługi i cennik" },
          { id: "efekty", name: "Efekty przed/po" },
          { id: "jak", name: "Co wyjdzie, a co zostanie" },
          ...(rezerwacje ? [{ id: "rezerwacja", name: "Rezerwacja" }] : []),
          ...(faqWlaczone ? [{ id: "faq", name: "FAQ" }] : []),
          { id: "kontakt", name: "Kontakt" },
        ]}
      />
      <JsonLd
        kontakt={kontakt}
        cennik={cennik}
        faq={faq}
        dostepnosc={dostepnosc}
        siteUrl={siteUrl}
      />
    </div>
  );
}
