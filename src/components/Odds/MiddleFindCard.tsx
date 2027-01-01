import { Badge } from "@/components/ui/badge";
import { useOddsFormat } from "@/contexts/OddsFormatContext";
import { MiddleFind } from "@/utils/betting/lineShopping";
import { startLabel } from "./PriceBoardCard";

/** Two opposite bets on different numbers, and how often the gap has to hit. */
export function MiddleFindCard({ find, stake }: { find: MiddleFind; stake: number }) {
  const { formatOdds } = useOddsFormat();
  const { match, legs, split, costPercent, bothWinPercent, breakEvenPercent } = find;
  const dollars = (percent: number) => `$${((Math.abs(percent) / 100) * stake).toFixed(2)}`;
  return (
    <article className="rounded-lg border border-border/60 bg-card p-3" data-testid="middle">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">{match.awayTeam.name} @ {match.homeTeam.name}</h2>
          <p className="text-xs text-muted-foreground">{match.league} · {find.market === "total" ? "Total" : "Spread"} · {startLabel(match.startTime)}</p>
        </div>
        <Badge variant="outline" className="shrink-0">{find.gap}-point gap</Badge>
      </div>
      <ul className="mt-3 space-y-1.5 text-sm">
        {legs.map((leg, i) => (
          <li key={leg.side.side} className="flex items-baseline justify-between gap-3">
            <span className="min-w-0">
              {leg.side.selection} <span className="font-mono">{formatOdds(leg.side.price)}</span>
              <span className="text-xs text-muted-foreground"> at {leg.book}</span>
            </span>
            <span className="shrink-0 font-mono tabular-nums">${((split[i] / 100) * stake).toFixed(2)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-muted-foreground">
        {costPercent > 0
          ? `Usually loses ${dollars(costPercent)} on $${stake}. Wins ${dollars(bothWinPercent)} if the result lands between the numbers. It has to land there ${breakEvenPercent.toFixed(1)}% of the time to break even.`
          : `Wins at least ${dollars(costPercent)} on $${stake}, and ${dollars(bothWinPercent)} if the result lands between the numbers. Check both prices first: this is rare.`}
      </p>
    </article>
  );
}
