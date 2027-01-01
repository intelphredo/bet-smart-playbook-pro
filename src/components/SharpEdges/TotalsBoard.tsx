import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { useOddsFormat } from "@/contexts/OddsFormatContext";
import { useMySportsbooks } from "@/hooks/useMySportsbooks";
import { useOpeningOdds } from "@/hooks/useOpeningOdds";
import { format } from "@/lib/appTime";
import { Match } from "@/types/sports";
import { bestOfEachMarket, totalForecast } from "@/utils/betting/gameTake";

const STEP = 15;
const HOURS_AHEAD = 48;

/** The over/under forecast for every game in the next two days, best-priced bets first. */
export function TotalsBoard({ matches }: { matches: Match[] }) {
  const { formatOdds } = useOddsFormat();
  const { books } = useMySportsbooks();
  const openings = useOpeningOdds();
  const [shown, setShown] = useState(STEP);

  const rows = useMemo(() => {
    const until = Date.now() + HOURS_AHEAD * 3_600_000;
    return matches
      .filter(m => Date.parse(m.startTime) < until)
      .flatMap(match => {
        const forecast = totalForecast(match);
        if (!forecast) return [];
        const best = bestOfEachMarket(match, books).options.find(o => o.market === "total" && !o.suspicious);
        const opened = openings.find(o => o.event_id === match.id)?.total ?? null;
        return [{ match, forecast, best, opened }];
      })
      .sort((a, b) => (b.best?.evPercent ?? -100) - (a.best?.evPercent ?? -100));
  }, [matches, books, openings]);

  return (
    <section className="mt-8" aria-labelledby="totals-board">
      <h2 id="totals-board" className="text-lg font-semibold">Over/under predictions</h2>
      <p className="mb-2 max-w-2xl text-sm text-muted-foreground">
        Games in the next two days. The chance comes from Pinnacle's price with its margin removed. Totals are set to be close to 50/50, so the price you get matters most.
      </p>
      {rows.length === 0 && <p className="rounded-lg border p-4 text-sm">Pinnacle has no recent totals yet. Check back closer to the games.</p>}
      <ul className="divide-y rounded-lg border">
        {rows.slice(0, shown).map(({ match, forecast, best, opened }) => {
          const even = forecast.over === forecast.under;
          const over = forecast.over > forecast.under;
          return (
            <li key={match.id} className="space-y-1 p-3 text-sm" data-testid="total-row">
              <p className="text-xs text-muted-foreground">
                {match.league} · {format(match.startTime, "EEE h:mm a")} · {match.awayTeam.name} @ {match.homeTeam.name}
              </p>
              <p className="font-semibold">
                {even ? `${forecast.line}: 50/50` : `${over ? "Over" : "Under"} ${forecast.line}: ${Math.max(forecast.over, forecast.under)}%`}
                {opened !== null && opened !== forecast.line && (
                  <span className="font-normal text-muted-foreground"> · {forecast.line > opened ? "up" : "down"} from {opened}</span>
                )}
              </p>
              {best && (
                <p className={best.evPercent >= 2 ? "text-xs font-medium text-emerald-600 dark:text-emerald-400" : "text-xs text-muted-foreground"}>
                  Best price: {best.selection} {formatOdds(best.price)} at {best.book},{" "}
                  {best.evPercent >= 0 ? `worth +$${best.evPercent.toFixed(2)}` : `costs $${Math.abs(best.evPercent).toFixed(2)}`} per $100
                </p>
              )}
            </li>
          );
        })}
      </ul>
      {rows.length > shown && <Button variant="outline" className="mt-3 min-h-[44px] w-full" onClick={() => setShown(n => n + STEP)}>Show more</Button>}
    </section>
  );
}
