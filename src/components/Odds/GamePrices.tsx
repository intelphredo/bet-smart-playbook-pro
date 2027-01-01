import { PriceBoardCard } from "@/components/Odds/PriceBoardCard";
import { SportsbookFilter } from "@/components/Odds/SportsbookFilter";
import { useMySportsbooks } from "@/hooks/useMySportsbooks";
import { formatTimeWithZone } from "@/lib/appTime";
import { Match } from "@/types/sports";
import { priceBoards } from "@/utils/betting/lineShopping";
import { SharpMarket } from "@/utils/betting/sharpLine";

const MARKETS: [SharpMarket, string][] = [["moneyline", "Moneyline"], ["spread", "Spread"], ["total", "Total"]];

/** Every book's prices for one upcoming game, with a button to track a bet at the best one. */
export function GamePrices({ match }: { match: Match }) {
  const { books } = useMySportsbooks();
  if (!match.liveOdds?.length || match.status === "live" || match.status === "finished") return null;

  // This page's prices refresh every 5 minutes, so show them with their time instead of hiding them
  const boards = MARKETS.flatMap(([market, label]) =>
    priceBoards([match], market, { books, maxAgeMinutes: 30 }).map(board => ({ board, label }))
  );
  const oldest = match.liveOdds.map(q => q.updatedAt).sort()[0];

  return (
    <section aria-labelledby="game-prices" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="game-prices" className="text-lg font-semibold">Best prices</h2>
          <p className="text-xs text-muted-foreground">Prices from {formatTimeWithZone(oldest)}. Tap a price to track a bet.</p>
        </div>
        <SportsbookFilter />
      </div>
      {boards.length === 0 && <p className="rounded-lg border p-4 text-sm">None of your sportsbooks has a recent price on this game.</p>}
      <div className="grid items-start gap-3 md:grid-cols-2">
        {boards.map(({ board, label }) => <PriceBoardCard key={board.market} board={board} title={label} />)}
      </div>
    </section>
  );
}
