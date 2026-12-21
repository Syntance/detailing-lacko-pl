"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Input, PageHeader } from "@moduly/ui";
import { Check, Moon, Plus, Power, RotateCcw, Trash2, X } from "lucide-react";
import { formatDuration } from "@/lib/cennik";
import {
  REZERWACJA_STATUS_LABEL,
  WEEKDAY_LABEL,
  weeklyInDisplayOrder,
  type DostepnoscData,
  type Rezerwacja,
  type RezerwacjaStatus,
} from "@/lib/rezerwacje";
import { useMagazynHistory } from "@/hooks/use-magazyn-history";
import {
  Checkbox,
  Field,
  Fieldset,
  StatusMessage,
  UndoRedoToolbar,
  putEditorData,
} from "./editor-ui";

const TABS = [
  { id: "zgloszenia", label: "Zgłoszenia" },
  { id: "dostepnosc", label: "Dostępność" },
] as const;

type Tab = (typeof TABS)[number]["id"];

function formatDatePl(dateStr: string): string {
  try {
    return new Intl.DateTimeFormat("pl-PL", {
      weekday: "short",
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(new Date(`${dateStr}T12:00:00`));
  } catch {
    return dateStr;
  }
}

const STATUS_TONE: Record<RezerwacjaStatus, string> = {
  nowa: "bg-amber-500/15 text-amber-700",
  potwierdzona: "bg-emerald-500/15 text-emerald-700",
  odrzucona: "bg-muted text-muted-foreground line-through",
};

export function RezerwacjeClient({
  initialReservations,
  initialConfig,
}: {
  initialReservations: Rezerwacja[];
  initialConfig: DostepnoscData;
}) {
  const [tab, setTab] = useState<Tab>("zgloszenia");
  const newCount = initialReservations.filter((r) => r.status === "nowa").length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Rezerwacje"
        description="Zgłoszenia z rezerwacji online i konfiguracja dostępności terminów."
      />

      <nav
        aria-label="Sekcje rezerwacji"
        className="flex flex-row flex-wrap gap-1"
      >
        {TABS.map((entry) => (
          <button
            key={entry.id}
            type="button"
            onClick={() => setTab(entry.id)}
            aria-current={tab === entry.id ? "page" : undefined}
            className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none ${
              tab === entry.id
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
          >
            {entry.label}
            {entry.id === "zgloszenia" && newCount > 0 ? (
              <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-amber-500/20 px-1.5 text-xs font-semibold text-amber-700">
                {newCount}
              </span>
            ) : null}
          </button>
        ))}
      </nav>

      {tab === "zgloszenia" ? (
        <ReservationsPanel initial={initialReservations} />
      ) : (
        <AvailabilityPanel initial={initialConfig} />
      )}
    </div>
  );
}

/* ------------------------------- Zgłoszenia ------------------------------- */

function ReservationsPanel({ initial }: { initial: Rezerwacja[] }) {
  const router = useRouter();
  const [rows, setRows] = useState(initial);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function setStatus(id: string, status: RezerwacjaStatus) {
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch("/api/magazyn/rezerwacje", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status }),
      });
      if (!res.ok) throw new Error();
      setRows((prev) =>
        prev.map((r) => (r.id === id ? { ...r, status } : r)),
      );
      router.refresh();
    } catch {
      setError("Nie udało się zmienić statusu.");
    } finally {
      setBusyId(null);
    }
  }

  async function remove(id: string) {
    if (!window.confirm("Usunąć rezerwację na stałe?")) return;
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch(`/api/magazyn/rezerwacje?id=${id}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error();
      setRows((prev) => prev.filter((r) => r.id !== id));
      router.refresh();
    } catch {
      setError("Nie udało się usunąć.");
    } finally {
      setBusyId(null);
    }
  }

  if (rows.length === 0) {
    return (
      <p className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
        Brak rezerwacji. Nowe zgłoszenia z formularza rezerwacji online pojawią się tutaj.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <StatusMessage message={error} error />
      {rows.map((r) => (
        <div
          key={r.id}
          className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-start sm:justify-between"
        >
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">
                {formatDatePl(r.date)} · {r.time}
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_TONE[r.status]}`}
              >
                {REZERWACJA_STATUS_LABEL[r.status]}
              </span>
            </div>
            <p className="text-sm">
              <span className="font-medium">{r.name}</span> ·{" "}
              <a
                href={`tel:${r.phone.replace(/\s/g, "")}`}
                className="text-primary-strong hover:underline"
              >
                {r.phone}
              </a>
              {r.email ? (
                <>
                  {" · "}
                  <a
                    href={`mailto:${r.email}`}
                    className="text-primary-strong hover:underline"
                  >
                    {r.email}
                  </a>
                </>
              ) : null}
            </p>
            {r.services.length > 0 ? (
              <div className="space-y-1">
                <p className="text-sm text-muted-foreground">
                  {r.services
                    .map((s) => `${s.name} (${s.priceLabel})`)
                    .join(" · ")}
                  {r.durationMinutes > 0
                    ? ` — razem ok. ${formatDuration(r.durationMinutes)}`
                    : ""}
                </p>
                {r.pickupDate ? (
                  <p className="flex items-center gap-1.5 text-sm font-medium">
                    {r.pickupDate !== r.date ? (
                      <Moon
                        className="size-3.5 text-primary-strong"
                        aria-hidden
                      />
                    ) : null}
                    Odbiór:{" "}
                    {r.pickupDate !== r.date
                      ? `${formatDatePl(r.pickupDate)} ok. ${r.pickupTime} (auto zostaje na noc)`
                      : `tego samego dnia ok. ${r.pickupTime}`}
                  </p>
                ) : null}
              </div>
            ) : r.service ? (
              <p className="text-sm text-muted-foreground">Usługa: {r.service}</p>
            ) : null}
            {r.voucherKod ? (
              <p className="text-sm">
                Voucher:{" "}
                <a
                  href={`/magazyn/panel/vouchery?kod=${r.voucherKod}`}
                  className="font-mono font-semibold underline underline-offset-4"
                >
                  {r.voucherKod}
                </a>{" "}
                <span className="text-muted-foreground">— zrealizuj w panelu voucherów po wykonaniu usługi</span>
              </p>
            ) : null}
            {r.note ? (
              <p className="text-sm text-pretty text-muted-foreground">
                „{r.note}"
              </p>
            ) : null}
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {r.status !== "potwierdzona" ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busyId === r.id}
                onClick={() => setStatus(r.id, "potwierdzona")}
                className="gap-1.5"
              >
                <Check className="size-4" aria-hidden /> Potwierdź
              </Button>
            ) : null}
            {r.status !== "odrzucona" ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busyId === r.id}
                onClick={() => setStatus(r.id, "odrzucona")}
                className="gap-1.5"
              >
                <X className="size-4" aria-hidden /> Odrzuć
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busyId === r.id}
                onClick={() => setStatus(r.id, "nowa")}
                className="gap-1.5"
              >
                <RotateCcw className="size-4" aria-hidden /> Przywróć
              </Button>
            )}
            <Button
              type="button"
              size="icon"
              variant="ghost"
              disabled={busyId === r.id}
              onClick={() => remove(r.id)}
              aria-label="Usuń rezerwację"
              className="text-destructive hover:text-destructive"
            >
              <Trash2 className="size-4" aria-hidden />
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------- Dostępność ------------------------------- */

function AvailabilityPanel({ initial }: { initial: DostepnoscData }) {
  const router = useRouter();
  const history = useMagazynHistory<DostepnoscData>(initial);
  const cfg = history.state;
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [pending, setPending] = useState(false);
  const [newDate, setNewDate] = useState("");

  const patch = (next: Partial<DostepnoscData>) =>
    history.setState((draft) => ({ ...draft, ...next }));

  const setDay = (day: number, next: Partial<DostepnoscData["weekly"][number]>) =>
    history.setState((draft) => ({
      ...draft,
      weekly: draft.weekly.map((w) => (w.day === day ? { ...w, ...next } : w)),
    }));

  /**
   * Włącz/wyłącz całą sekcję rezerwacji — zapis od razu, bez osobnego
   * „Zapisz": to przełącznik, którego efekt właściciel chce zobaczyć na
   * stronie teraz. Zapisuje całą bieżącą konfigurację (z ewentualnymi
   * niezapisanymi zmianami poniżej) i oznacza ją jako zapisaną.
   */
  async function przelaczSekcje() {
    const next: DostepnoscData = { ...cfg, sekcjaWidoczna: !cfg.sekcjaWidoczna };
    setPending(true);
    setStatus(null);
    setError(false);
    const result = await putEditorData("/api/magazyn/dostepnosc", next);
    if (result.ok) {
      history.setState(next);
      history.commitSaved(next);
      setStatus(
        next.sekcjaWidoczna
          ? "Rezerwacje włączone — sekcja wróci na stronę w kilka sekund."
          : "Rezerwacje wyłączone — sekcja zniknie ze strony w kilka sekund, a przyciski „Zarezerwuj” zamienią się w telefon.",
      );
      router.refresh();
    } else {
      setError(true);
      setStatus(result.error);
    }
    setPending(false);
  }

  async function save() {
    setPending(true);
    setStatus(null);
    setError(false);
    const result = await putEditorData("/api/magazyn/dostepnosc", history.state);
    if (result.ok) {
      setStatus("Dostępność zapisana — strona odświeży się w kilka sekund.");
      history.commitSaved();
      router.refresh();
    } else {
      setError(true);
      setStatus(result.error);
    }
    setPending(false);
  }

  return (
    <div className="space-y-6">
      <UndoRedoToolbar
        canUndo={history.canUndo}
        canRedo={history.canRedo}
        isDirty={history.isDirty}
        onUndo={history.undo}
        onRedo={history.redo}
        onSave={save}
        saveLabel="Zapisz dostępność"
        pending={pending}
        status={status}
        error={error}
      />

      <section
        aria-labelledby="sekcja-rezerwacji-tytul"
        className={`flex flex-col gap-4 rounded-xl border-2 p-5 sm:flex-row sm:items-center sm:justify-between ${
          cfg.sekcjaWidoczna ? "border-emerald-600/40 bg-emerald-50/60" : "border-border bg-muted"
        }`}
      >
        <div className="space-y-1">
          <h2 id="sekcja-rezerwacji-tytul" className="font-semibold">
            Rezerwacje na stronie:{" "}
            <span className={cfg.sekcjaWidoczna ? "text-emerald-800" : "text-muted-foreground"}>
              {cfg.sekcjaWidoczna ? "włączone" : "wyłączone"}
            </span>
          </h2>
          <p className="text-sm text-muted-foreground">
            {cfg.sekcjaWidoczna
              ? "Sekcja rezerwacji jest na stronie, a przyciski „Zarezerwuj termin” do niej prowadzą."
              : "Sekcji rezerwacji nie ma na stronie. Przyciski „Zarezerwuj termin” dzwonią, a nowe rezerwacje online nie są przyjmowane."}
          </p>
        </div>
        <Button
          type="button"
          size="lg"
          variant={cfg.sekcjaWidoczna ? "outline" : "default"}
          disabled={pending}
          onClick={przelaczSekcje}
          aria-pressed={cfg.sekcjaWidoczna}
          className="shrink-0 gap-2"
        >
          <Power className="size-4" aria-hidden />
          {cfg.sekcjaWidoczna ? "Wyłącz rezerwacje" : "Włącz rezerwacje"}
        </Button>
      </section>

      <Fieldset legend="Rezerwacje online">
        <label className="flex items-center gap-3 text-sm">
          <Checkbox
            checked={cfg.enabled}
            onCheckedChange={(v) => patch({ enabled: v })}
            ariaLabel="Rezerwacje online włączone"
          />
          <span>
            Rezerwacje online włączone
            <span className="block text-xs text-muted-foreground">
              Gdy wyłączone — na stronie zostaje sam kontakt telefoniczny i formularz.
            </span>
          </span>
        </label>
        <Field label="Nagłówek widgetu">
          <Input
            value={cfg.heading}
            onChange={(e) => patch({ heading: e.target.value })}
          />
        </Field>
        <Field label="Opis pod nagłówkiem">
          <Input
            value={cfg.note}
            onChange={(e) => patch({ note: e.target.value })}
          />
        </Field>
      </Fieldset>

      <Fieldset legend="Reguły terminów">
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Długość slotu (min)">
            <Input
              type="number"
              min={15}
              step={15}
              value={cfg.slotMinutes}
              onChange={(e) =>
                patch({ slotMinutes: Number(e.target.value) || 60 })
              }
            />
          </Field>
          <Field label="Min. wyprzedzenie (godz.)" hint="Ile godzin naprzód">
            <Input
              type="number"
              min={0}
              value={cfg.leadHours}
              onChange={(e) => patch({ leadHours: Number(e.target.value) || 0 })}
            />
          </Field>
          <Field label="Horyzont (dni)" hint="Jak daleko w przód">
            <Input
              type="number"
              min={1}
              value={cfg.horizonDays}
              onChange={(e) =>
                patch({ horizonDays: Number(e.target.value) || 30 })
              }
            />
          </Field>
          <Field
            label="Limit pracy dziennie (h)"
            hint="0 = bez limitu. Powyżej limitu robota przechodzi na kolejny dzień."
          >
            <Input
              type="number"
              min={0}
              max={24}
              step={0.5}
              value={cfg.maxDailyMinutes / 60}
              onChange={(e) =>
                patch({
                  maxDailyMinutes: Math.max(
                    0,
                    Math.round((Number(e.target.value) || 0) * 60),
                  ),
                })
              }
            />
          </Field>
        </div>
        <p className="text-xs text-pretty text-muted-foreground">
          Czas każdej rezerwacji liczy się z pola „Czas realizacji (min)"
          pozycji w Magazyn → Cennik. Gdy robota nie mieści się do końca dnia
          albo w limicie, klient od razu widzi, że auto odbierze następnego dnia
          — z wyliczoną godziną.
        </p>
      </Fieldset>

      <Fieldset legend="Godziny pracy (dni tygodnia)">
        <div className="space-y-2">
          {weeklyInDisplayOrder(cfg.weekly).map((w) => (
            <div
              key={w.day}
              className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-background/50 p-3"
            >
              <label className="flex w-40 items-center gap-2.5 text-sm">
                <Checkbox
                  checked={w.enabled}
                  onCheckedChange={(v) => setDay(w.day, { enabled: v })}
                  ariaLabel={`${WEEKDAY_LABEL[w.day]} — dostępny`}
                />
                <span className={w.enabled ? "font-medium" : "text-muted-foreground"}>
                  {WEEKDAY_LABEL[w.day]}
                </span>
              </label>
              <div className="flex items-center gap-2 text-sm">
                <input
                  type="time"
                  value={w.from}
                  disabled={!w.enabled}
                  onChange={(e) => setDay(w.day, { from: e.target.value })}
                  className="h-9 rounded-lg border border-input bg-background px-2 disabled:opacity-50"
                />
                <span className="text-muted-foreground">–</span>
                <input
                  type="time"
                  value={w.to}
                  disabled={!w.enabled}
                  onChange={(e) => setDay(w.day, { to: e.target.value })}
                  className="h-9 rounded-lg border border-input bg-background px-2 disabled:opacity-50"
                />
              </div>
            </div>
          ))}
        </div>
      </Fieldset>

      <Fieldset legend="Wyłączone dni (urlop, święta)">
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Dodaj datę">
            <input
              type="date"
              value={newDate}
              onChange={(e) => setNewDate(e.target.value)}
              className="h-11 rounded-xl border border-input bg-background px-3 text-sm"
            />
          </Field>
          <Button
            type="button"
            variant="outline"
            className="gap-1.5"
            onClick={() => {
              if (!newDate || cfg.blockedDates.includes(newDate)) return;
              patch({ blockedDates: [...cfg.blockedDates, newDate].sort() });
              setNewDate("");
            }}
          >
            <Plus className="size-4" aria-hidden /> Dodaj
          </Button>
        </div>
        {cfg.blockedDates.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {cfg.blockedDates.map((d) => (
              <span
                key={d}
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1 text-sm"
              >
                {formatDatePl(d)}
                <button
                  type="button"
                  onClick={() =>
                    patch({
                      blockedDates: cfg.blockedDates.filter((x) => x !== d),
                    })
                  }
                  aria-label={`Usuń ${d}`}
                  className="text-muted-foreground hover:text-destructive"
                >
                  <X className="size-3.5" aria-hidden />
                </button>
              </span>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            Brak wyłączonych dni.
          </p>
        )}
      </Fieldset>

      {/* Lista usług NIE jest już edytowana tutaj: klient zaznacza pozycje
          wprost z cennika (Magazyn → Cennik), z czasem realizacji per pozycja. */}
    </div>
  );
}
