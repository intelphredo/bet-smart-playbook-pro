import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PickCard } from "@/components/Picks/PickCard";
import { useOddsFormat } from "@/contexts/OddsFormatContext";
import { useMySportsbooks } from "@/hooks/useMySportsbooks";
import { useOddsApi } from "@/hooks/useOddsApi";
import { usePicks } from "@/hooks/usePicks";
import { formatTimeWithZone } from "@/lib/appTime";
import { Match } from "@/types/sports";
import { bestOfEachMarket, liveChance, totalForecast } from "@/utils/betting/gameTake";
import { safeStakePercent } from "@/utils/betting/priceCheck";
import { winChance } from "@/utils/betting/winChance";

const worth = (ev: number) => (ev >= 0 ? `worth +$${ev.toFixed(2)} per $100` : `costs $${Math.abs(ev).toFixed(2)} per $100`);

/** Who is likely to win, and whether any bet on this game is worth making. */
export function PredictionCard({ match }: { match: Match }) {
  const { formatOdds } = useOddsFormat();
  const { books } = useMySportsbooks();
  const eventId = match.oddsEventId ?? match.id;
  const { matches, isLoading } = useOddsApi("ALL");
  const { data: picks = [], isLoading: picksLoading } = usePicks();
  const priced = matches.find(m => m.id === eventId) ?? match;
  const pick = picks.find(p => p.match_id === eventId);
  const isLive = match.status === "live";
  const isOver = match.status === "finished";

  const pregame = isLive || isOver ? null : winChance(priced);
  const live = isLive ? liveChance(match) ?? liveChance(priced) : null;
  const chance = pregame ?? live;
  const { options, bet } = isLive || isOver ? { options: [], bet: null } : bestOfEachMarket(priced, books);
  const total = isOver ? null : totalForecast(match) ?? totalForecast(priced);
  const opened = match.openingOdds?.total?.line;
  const favorite = chance && (chance.home === chance.away ? null : chance.home > chance.away ? match.homeTeam.name : match.awayTeam.name);
  const loading = (isLoading || picksLoading) && !chance && !pick;

  return (
    <Card data-testid="prediction">
      <CardHeader className="pb-3"><CardTitle className="text-lg">EdgeIQ's prediction</CardTitle></CardHeader>
      <CardContent className="space-y-4 text-sm">
        {loading && <p className="text-muted-foreground">Checking prices…</p>}

        {chance && (
          <div className="space-y-2">
            <p className="text-base font-semibold">
              {favorite ? `${favorite} ${Math.max(chance.home, chance.away)}% to win${isLive ? " right now" : ""}` : "Even game: 50% each"}
            </p>
            <div className="flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden>
              <div className={chance.away >= chance.home ? "bg-primary" : "bg-muted-foreground/30"} style={{ width: `${chance.away}%` }} />
              <div className={chance.home >= chance.away ? "bg-primary" : "bg-muted-foreground/30"} style={{ width: `${chance.home}%` }} />
            </div>
            <div className="flex justify-between gap-4 text-xs text-muted-foreground">
              <span>{match.awayTeam.name} {chance.away}%</span>
              <span className="text-right">{match.homeTeam.name} {chance.home}%</span>
            </div>
            <p className="text-xs text-muted-foreground">
              From {live ? `the live ${live.book}` : "the Pinnacle"} price at {formatTimeWithZone(chance.updatedAt)}, with the sportsbook's cut removed.
            </p>
          </div>
        )}

        {total && (
          <div className="space-y-1" data-testid="total-forecast">
            <p className="text-base font-semibold">
              {total.over === total.under
                ? `Total ${total.line}: over and under are even`
                : `${total.over > total.under ? "Over" : "Under"} ${total.line} is ${Math.max(total.over, total.under)}% likely`}
            </p>
            <p className="text-xs text-muted-foreground">
              Over {total.over}% · Under {total.under}%.
              {total.score && ` The prices point to about ${match.awayTeam.name} ${total.score.away}, ${match.homeTeam.name} ${total.score.home}.`}
              {!isLive && opened !== undefined && opened !== total.line && ` The total started at ${opened} and has moved ${total.line > opened ? "up" : "down"}.`}
            </p>
          </div>
        )}

        {pick && (
          <div className="space-y-2">
            <p className="font-semibold">{isLive || isOver ? "Our pick before the game" : "Recommendation: bet"}</p>
            <PickCard pick={pick} />
          </div>
        )}

        {!pick && bet && (
          <div className="space-y-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3">
            <p className="font-semibold">Recommendation: {bet.selection} at {bet.book}, {formatOdds(bet.price)}</p>
            <p className="text-xs text-muted-foreground">
              Fair price {formatOdds(bet.fairPrice)}, so it's {worth(bet.evPercent)} on average. Bet at most {safeStakePercent(bet.evPercent, bet.price).toFixed(2)}% of
              your bankroll, and check the price is still there.
            </p>
          </div>
        )}

        {!isLive && !isOver && (pick || bet) && (
          <p className="text-xs text-muted-foreground">A good bet isn't always on the likely winner. It's the one that pays more than its real chance is worth, and it can still lose.</p>
        )}

        {!loading && !pick && !bet && (
          <div className="space-y-1 rounded-lg border bg-muted/30 p-3">
            <p className="font-semibold">{isOver ? "We made no pick on this game" : "Recommendation: no bet"}</p>
            <p className="text-xs text-muted-foreground">
              {isOver && "We only pick when a sportsbook pays at least 2% over the fair price."}
              {isLive && "We made no pick before the start, and we don't pick during games: live prices change faster than we can check them."}
              {!isLive && !isOver && (options.length > 0
                ? "No sportsbook pays enough over the fair price. We check every half hour from 7 AM to 10 PM."
                : books.length > 0
                  ? "There's no recent price to compare at your sportsbooks yet. We check every half hour from 7 AM to 10 PM."
                  : "Pinnacle has no recent price on this game, so we can't tell what's fair yet. We check every half hour from 7 AM to 10 PM.")}
            </p>
          </div>
        )}

        {!pick && !bet && options.length > 0 && (
          <div>
            <p className="mb-1 font-medium">Betting anyway? The best price of each type:</p>
            <ul className="divide-y">
              {options.map(o => (
                <li key={o.id} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2">
                  <span><strong>{o.selection}</strong>{o.market === "moneyline" && " to win"} {formatOdds(o.price)} <span className="text-muted-foreground">{o.book}</span></span>
                  <span className={o.suspicious ? "text-xs text-amber-600 dark:text-amber-400" : "text-xs text-muted-foreground"}>
                    {o.suspicious ? "price looks wrong, check it" : worth(o.evPercent)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
