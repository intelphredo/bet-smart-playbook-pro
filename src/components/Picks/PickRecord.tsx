import { PickSummary, recordVerdict } from "@/utils/betting/pickRecord";

const signed = (n: number, digits = 1) => `${n > 0 ? "+" : ""}${n.toFixed(digits)}`;

/** Profit first. A win rate alone says nothing, because favorites win often and still lose money. */
export function PickRecord({ summary: s }: { summary: PickSummary }) {
  return (
    <div className="space-y-3">
      {s.graded > 0 && (
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="Profit" value={`${signed(s.units, 2)} units`} note={`${signed(s.roi!)}% per bet`} />
          <Stat label="Record" value={`${s.wins}-${s.losses}${s.pushes ? `-${s.pushes}` : ""}`} note={`${s.graded} graded`} />
          <Stat
            label="Win rate"
            value={s.winRate === null ? "–" : `${s.winRate.toFixed(1)}%`}
            note={s.breakEven === null ? "" : `needs ${s.breakEven.toFixed(1)}%`}
          />
          <Stat
            label="Beat the close"
            value={s.clvCount === 0 ? "–" : `${s.beatClose} of ${s.clvCount}`}
            note={s.averageClv === null ? "no closing prices yet" : `${signed(s.averageClv)}% on average`}
          />
        </dl>
      )}
      <p className="text-sm">{recordVerdict(s)}</p>
      {s.range && (
        <p className="text-xs text-muted-foreground">
          With this many bets, the true return could be anywhere from {signed(s.range[0], 0)}% to {signed(s.range[1], 0)}% per bet.
        </p>
      )}
    </div>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="rounded-lg border p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-lg font-semibold tabular-nums">{value}</dd>
      <dd className="text-xs text-muted-foreground">{note}</dd>
    </div>
  );
}
