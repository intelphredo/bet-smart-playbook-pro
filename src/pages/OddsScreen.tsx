import { useEffect, useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
import NavBar from "@/components/NavBar";
import PageFooter from "@/components/PageFooter";
import AppBreadcrumb from "@/components/layout/AppBreadcrumb";
import { PredictionDisclaimer } from "@/components/legal";
import { ArbitrageFindCard } from "@/components/Odds/ArbitrageFindCard";
import { MiddleFindCard } from "@/components/Odds/MiddleFindCard";
import { PriceBoardCard } from "@/components/Odds/PriceBoardCard";
import { SportsbookFilter } from "@/components/Odds/SportsbookFilter";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useMySportsbooks } from "@/hooks/useMySportsbooks";
import { useOddsApi } from "@/hooks/useOddsApi";
import { League } from "@/types/sports";
import { findArbitrage, findMiddles, priceBoards } from "@/utils/betting/lineShopping";
import { MAX_QUOTE_AGE_MINUTES, SharpMarket } from "@/utils/betting/sharpLine";

const LEAGUES: League[] = ["NFL", "NBA", "NHL", "NCAAF", "NCAAB", "MLB"];
const MARKETS: { value: SharpMarket; label: string }[] = [
  { value: "moneyline", label: "Moneyline" }, { value: "spread", label: "Spread" }, { value: "total", label: "Total" },
];
const LOW_HOLD_LIMIT = -1.5;
const STAKE = 100;

export default function OddsScreen() {
  const [league, setLeague] = useState<League>("NFL");
  const [market, setMarket] = useState<SharpMarket>("moneyline");
  const { books } = useMySportsbooks();
  const { matches, isLoading, isError, isFetching, refetch } = useOddsApi(league);

  // Prices age while the page is open
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const at = Math.max(now, 0);

  const boards = useMemo(() => priceBoards(matches, market, { books, now: at }), [matches, market, books, at]);
  const finds = useMemo(() => findArbitrage(matches, { books, now: at, minProfitPercent: LOW_HOLD_LIMIT }), [matches, books, at]);
  const middles = useMemo(() => findMiddles(matches, { books, now: at }), [matches, books, at]);
  const arbs = finds.filter(f => f.profitPercent > 0);
  const lowHold = finds.filter(f => f.profitPercent <= 0).slice(0, 12);

  const emptyText = matches.length === 0
    ? `No upcoming ${league} games with odds.`
    : books.length > 0
      ? `None of your sportsbooks has a price from the last ${MAX_QUOTE_AGE_MINUTES} minutes. Try showing all sportsbooks.`
      : `No price from the last ${MAX_QUOTE_AGE_MINUTES} minutes. New ones load every 2 minutes.`;

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <NavBar />
      <main id="main-content" className="container flex-1 px-4 py-6">
        <AppBreadcrumb className="mb-4" />
        <h1 className="text-2xl font-bold">Best Odds</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          The same bet pays different amounts at different books. The best price on each side is in green.
        </p>

        <div className="my-5 flex flex-wrap items-center gap-3">
          <Select value={league} onValueChange={v => setLeague(v as League)}>
            <SelectTrigger className="w-28" aria-label="League"><SelectValue /></SelectTrigger>
            <SelectContent>{LEAGUES.map(l => <SelectItem key={l} value={l}>{l}</SelectItem>)}</SelectContent>
          </Select>
          <SportsbookFilter />
          <Button variant="outline" size="sm" className="h-10" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw className={`mr-2 h-4 w-4 ${isFetching ? "animate-spin" : ""}`} aria-hidden /> Refresh
          </Button>
        </div>

        {isLoading ? (
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">{[0, 1, 2].map(i => <Skeleton key={i} className="h-64" />)}</div>
        ) : isError ? (
          <p className="rounded-lg border p-6 text-sm">Live odds couldn't be loaded. Try again in a few minutes.</p>
        ) : (
          <Tabs defaultValue="compare">
            <TabsList>
              <TabsTrigger value="compare">Compare prices</TabsTrigger>
              <TabsTrigger value="arbitrage">Arbitrage{arbs.length > 0 && ` (${arbs.length})`}</TabsTrigger>
              <TabsTrigger value="middles">Middles{middles.length > 0 && ` (${middles.length})`}</TabsTrigger>
            </TabsList>

            <TabsContent value="compare" className="mt-4">
              <div className="mb-4 flex gap-2" role="group" aria-label="Market">
                {MARKETS.map(m => (
                  <Button key={m.value} size="sm" variant={market === m.value ? "default" : "outline"} aria-pressed={market === m.value} onClick={() => setMarket(m.value)}>
                    {m.label}
                  </Button>
                ))}
              </div>
              {boards.length === 0 && <p className="rounded-lg border p-6 text-sm">{emptyText}</p>}
              <div className="grid items-start gap-3 md:grid-cols-2 lg:grid-cols-3">
                {boards.map(b => <PriceBoardCard key={`${b.match.id}-${b.market}`} board={b} />)}
              </div>
              {boards.length > 0 && market !== "moneyline" && (
                <p className="mt-3 text-xs text-muted-foreground">Green marks the best price at the number most books offer. A different number is a different bet.</p>
              )}
            </TabsContent>

            <TabsContent value="arbitrage" className="mt-4">
              <p className="mb-4 max-w-2xl text-sm text-muted-foreground">
                Betting both sides at two books when the prices disagree enough to come out ahead either way. These are
                rare, last minutes, and books limit accounts that do it often. If only one bet goes through, you have an
                ordinary bet.
              </p>
              {arbs.length === 0 && <p className="rounded-lg border p-6 text-sm">No {league} arbitrage right now. That is normal.</p>}
              <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">{arbs.map(f => <ArbitrageFindCard key={f.id} find={f} stake={STAKE} />)}</div>
              {lowHold.length > 0 && (
                <>
                  <h2 className="mb-1 mt-6 text-base font-semibold">Low-cost pairs</h2>
                  <p className="mb-3 text-sm text-muted-foreground">These lose a little either way. People use them to clear sportsbook bonuses.</p>
                  <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">{lowHold.map(f => <ArbitrageFindCard key={f.id} find={f} stake={STAKE} />)}</div>
                </>
              )}
            </TabsContent>

            <TabsContent value="middles" className="mt-4">
              <p className="mb-4 max-w-2xl text-sm text-muted-foreground">
                Two opposite bets on different numbers. Most lose a little. When the result lands between the numbers, both
                win. EdgeIQ shows how often that must happen to break even, not how often it will. In the NFL, gaps that
                cover 3 or 7 hit most.
              </p>
              {middles.length === 0 && <p className="rounded-lg border p-6 text-sm">No {league} middles worth showing right now.</p>}
              <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">{middles.slice(0, 12).map(f => <MiddleFindCard key={f.id} find={f} stake={STAKE} />)}</div>
            </TabsContent>
          </Tabs>
        )}
        <PredictionDisclaimer className="mt-6" />
      </main>
      <PageFooter />
    </div>
  );
}
