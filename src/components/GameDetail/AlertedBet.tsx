import { useSearchParams } from "react-router-dom";
import { Bell } from "lucide-react";
import { SharpEdgeCard } from "@/components/SharpEdges/SharpEdgeCard";
import { useOddsFormat } from "@/contexts/OddsFormatContext";
import { useOddsApi } from "@/hooks/useOddsApi";
import { Match } from "@/types/sports";
import { pickAtBooks } from "@/utils/betting/gameTake";
import { SPORTSBOOKS } from "@/utils/betting/sportsbooks";

const MARKETS = ["moneyline", "spread", "total"];
const SIDES = ["home", "away", "over", "under"];

/** The bet a phone alert was about, at its price now, with a button to track it. */
export function AlertedBet({ match }: { match: Match }) {
  const [params] = useSearchParams();
  const { matches, isLoading } = useOddsApi("ALL");
  const { formatOdds } = useOddsFormat();
  const [market, side, bookId] = (params.get("bet") ?? "").split(".");
  const book = SPORTSBOOKS.find(b => b.id === bookId);
  if (!book || !MARKETS.includes(market) || !SIDES.includes(side)) return null;

  const priced = matches.find(m => m.id === (match.oddsEventId ?? match.id));
  const started = match.status !== "scheduled" && Date.parse(match.startTime) <= Date.now();
  const offer = priced && pickAtBooks(priced, { bet_type: market, selection_side: side }, [book.id]);
  return (
    <section className="space-y-2" aria-labelledby="alerted-bet" data-testid="alerted-bet">
      <h2 id="alerted-bet" className="flex items-center gap-2 text-sm font-semibold"><Bell className="h-4 w-4 text-primary" aria-hidden />From your alert</h2>
      {offer && offer.evPercent >= 2 ? <SharpEdgeCard edge={offer} /> : (
        <div className="rounded-lg border p-3 text-sm">
          <p className="font-medium">
            {isLoading ? "Checking the price…" : started ? "This game has started" : "That price is gone, so skip it"}
          </p>
          {!isLoading && !started && (
            <p className="text-xs text-muted-foreground">
              {offer ? `${book.name} now has ${offer.selection} at ${formatOdds(offer.price)}. The fair price is ${formatOdds(offer.fairPrice)}.` : `${book.name} has no recent price on this bet.`}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
