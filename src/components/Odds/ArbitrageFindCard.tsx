import { AlertTriangle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useOddsFormat } from "@/contexts/OddsFormatContext";
import { ArbitrageFind } from "@/utils/betting/lineShopping";
import { startLabel } from "./PriceBoardCard";

const MARKET = { moneyline: "Moneyline", spread: "Spread", total: "Total" } as const;

/** Two opposite bets at two books, with how to split the stake. */
export function ArbitrageFindCard({ find, stake }: { find: ArbitrageFind; stake: number }) {
  const { formatOdds } = useOddsFormat();
  const { match, legs, split, profitPercent } = find;
  const wins = profitPercent > 0;
  return (
    <article className="rounded-lg border border-border/60 bg-card p-3" data-testid="arbitrage">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">{match.awayTeam.name} @ {match.homeTeam.name}</h2>
          <p className="text-xs text-muted-foreground">{match.league} · {MARKET[find.market]} · {startLabel(match.startTime)}</p>
        </div>
        <Badge variant="outline" className={wins ? "shrink-0 border-emerald-500/40 text-emerald-600 dark:text-emerald-400" : "shrink-0"}>
          {wins ? `+${profitPercent.toFixed(2)}%` : `${Math.abs(profitPercent).toFixed(2)}% cost`}
        </Badge>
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
        {wins
          ? `Returns about $${((profitPercent / 100) * stake).toFixed(2)} on $${stake} if both bets are accepted at these prices.`
          : `Costs about $${((Math.abs(profitPercent) / 100) * stake).toFixed(2)} on $${stake}. Mainly useful for clearing a bonus.`}
      </p>
      {find.suspicious && (
        <p className="mt-2 flex items-start gap-1.5 text-xs text-amber-600 dark:text-amber-400">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          A gap this big is usually an old or mistaken price, and the book can cancel the bet. Check both first.
        </p>
      )}
    </article>
  );
}
