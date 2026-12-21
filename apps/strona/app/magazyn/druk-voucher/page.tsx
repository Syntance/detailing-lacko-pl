import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { z } from "zod";
import { KartaVouchera } from "@/components/druk/karta-vouchera";
import { NarzedziaDruku } from "@/components/druk/narzedzia-druku";
import { getAdminSessionEmail, requireAdminSessionForPanel } from "@/lib/auth";
import { getKontakt } from "@/lib/site-data";
import type { Voucher } from "@/lib/vouchery";
import { getVoucheryPoId, zapiszDruk } from "@/lib/vouchery-store";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Druk voucherów",
  robots: { index: false, follow: false },
};

const NA_KARTCE = 3;
const idsSchema = z.array(z.string().uuid()).min(1).max(60);

/** Karty voucherów do druku: trzy karty DL na każdej kartce A4. */
export default async function DrukVoucherPage({
  searchParams,
}: {
  searchParams: Promise<{ ids?: string; drukuj?: string }>;
}) {
  const { ids = "", drukuj } = await searchParams;
  try {
    await requireAdminSessionForPanel();
  } catch {
    redirect(`/magazyn?redirect=${encodeURIComponent(`/magazyn/druk-voucher?ids=${ids}`)}`);
  }

  const parsed = idsSchema.safeParse(ids.split(",").filter(Boolean));
  const [vouchery, kontakt, kto] = await Promise.all([
    parsed.success ? getVoucheryPoId(parsed.data) : Promise.resolve([] as Voucher[]),
    getKontakt(),
    getAdminSessionEmail(),
  ]);
  if (vouchery.length) await zapiszDruk(vouchery.map((v) => v.id), kto ?? "");

  const adresBazowy = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://detailing-lacko.pl").replace(/\/$/, "");
  const kartki: Voucher[][] = [];
  for (let i = 0; i < vouchery.length; i += NA_KARTCE) kartki.push(vouchery.slice(i, i + NA_KARTCE));

  return (
    <NarzedziaDruku
      tytul={vouchery.length === 1 ? `Voucher ${vouchery[0]?.kod ?? ""}` : `Vouchery (${vouchery.length})`}
      plik={vouchery.length === 1 ? `voucher-${vouchery[0]?.kod ?? ""}` : "vouchery"}
      podglad={false}
      drukujOdRazu={drukuj === "1"}
      powrot={{ href: "/magazyn/panel/vouchery", etykieta: "Wróć do listy voucherów" }}
    >
      {kartki.length === 0 ? (
        <section className="arkusz-a4 items-center justify-center gap-4 text-center">
          <p className="text-2xl font-bold">Brak voucherów do druku</p>
          <p className="text-sm text-tekst">Wróć do panelu i wybierz vouchery z listy.</p>
        </section>
      ) : (
        kartki.map((grupa, i) => (
          <section key={i} className="arkusz-a4 !gap-0 !p-0">
            {grupa.map((v) => (
              <KartaVouchera key={v.id} voucher={v} kontakt={kontakt} adresBazowy={adresBazowy} />
            ))}
          </section>
        ))
      )}
    </NarzedziaDruku>
  );
}
