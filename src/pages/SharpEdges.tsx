import { PinnacleExplainer } from "@/components/SharpEdges/PinnacleExplainer";
import { useOpeningOddsByBook } from "@/hooks/useOpeningOdds";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Bell, RefreshCw } from "lucide-react";
import NavBar from "@/components/NavBar";
import PageFooter from "@/components/PageFooter";
import AppBreadcrumb from "@/components/layout/AppBreadcrumb";
import { PredictionDisclaimer } from "@/components/legal";
import { ClosingLineRecord } from "@/components/SharpEdges/ClosingLineRecord";
import { TotalsBoard } from "@/components/SharpEdges/TotalsBoard";
import { SharpEdgeCard } from "@/components/SharpEdges/SharpEdgeCard";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { SportsbookFilter } from "@/components/Odds/SportsbookFilter";
import { useSharpEdges } from "@/hooks/useSharpEdges";
import { League } from "@/types/sports";
import { MAX_QUOTE_AGE_MINUTES, SharpMarket } from "@/utils/betting/sharpLine";

const LEAGUES: (League | "ALL")[] = ["ALL", "NFL", "NBA", "NHL", "NCAAF", "NCAAB", "MLB"];
const MARKETS: [SharpMarket | "all", string][] = [["all", "All bets"], ["moneyline", "Winner"], ["spread", "Spread"], ["total", "Over/under"]];
const MIN_EDGES = [1, 2, 3, 5];

export default function SharpEdges() {
  const [league, setLeague] = useState<League | "ALL">("ALL");
  const [minEv, setMinEv] = useState(2);
  const [params, setParams] = useSearchParams();
  const market = MARKETS.find(([id]) => id === params.get("bet"))?.[0] ?? "all";
  const { edges: allEdges, matches, gamesChecked, gamesWithSharpLine, isStale, isLoading, isError, isFetching, refetch } = useSharpEdges(league, minEv);
  const edges = market === "all" ? allEdges : allEdges.filter(e => e.market === market);
  const openings = useOpeningOddsByBook(edges.map(e => e.matchId));

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <NavBar />
      <main className="container flex-1 px-4 py-6">
        <AppBreadcrumb className="mb-4" />
        <h1 className="text-2xl font-bold">Sharp Edges</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          Prices that beat Pinnacle's line after its margin is removed. An edge is an estimate, not a sure
          win. Prices older than {MAX_QUOTE_AGE_MINUTES} minutes are left out. Confirm the price in the sportsbook
          before betting.
        </p>

        <div className="mt-5 grid grid-cols-4 gap-1 rounded-lg bg-muted p-1" role="group" aria-label="Type of bet">
          {MARKETS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={market === id}
              onClick={() => setParams(id === "all" ? {} : { bet: id }, { replace: true })}
              className={`min-h-[44px] rounded-md px-1 text-xs font-medium sm:text-sm ${market === id ? "bg-background shadow-sm" : "text-muted-foreground"}`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="my-5 flex flex-wrap items-center gap-3">
          <Select value={league} onValueChange={v => setLeague(v as League | "ALL")}>
            <SelectTrigger className="w-32" aria-label="League"><SelectValue /></SelectTrigger>
            <SelectContent>
              {LEAGUES.map(l => <SelectItem key={l} value={l}>{l === "ALL" ? "All leagues" : l}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={String(minEv)} onValueChange={v => setMinEv(Number(v))}>
            <SelectTrigger className="w-40" aria-label="Minimum edge"><SelectValue /></SelectTrigger>
            <SelectContent>
              {MIN_EDGES.map(n => <SelectItem key={n} value={String(n)}>{n}% edge or more</SelectItem>)}
            </SelectContent>
          </Select>
          <SportsbookFilter />
          <Button variant="outline" size="sm" className="h-10" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw className={`mr-2 h-4 w-4 ${isFetching ? "animate-spin" : ""}`} aria-hidden />
            Refresh
          </Button>
          {!isLoading && !isError && (
            <span className="text-xs text-muted-foreground">
              {gamesWithSharpLine} of {gamesChecked} games have a Pinnacle line
            </span>
          )}
        </div>

        <Link to="/alerts" className="mb-4 flex min-h-[44px] items-center gap-2 rounded-lg border p-3 text-sm font-medium text-primary hover:bg-muted/50">
          <Bell className="h-4 w-4 shrink-0" aria-hidden /> Get these on your phone as they appear
        </Link>
        <PinnacleExplainer />
        <ClosingLineRecord />

        {isLoading && (
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map(i => <Skeleton key={i} className="h-36 w-full" />)}
          </div>
        )}
        {!isLoading && isError && (
          <p className="rounded-lg border p-6 text-sm">
            Live odds couldn't be loaded. Try again in a few minutes.
          </p>
        )}
        {!isLoading && !isError && edges.length === 0 && (
          <p className="rounded-lg border p-6 text-sm">
            {gamesChecked === 0
              ? `No upcoming ${league === "ALL" ? "" : `${league} `}games with odds.`
              : gamesWithSharpLine === 0
                ? "Pinnacle has no lines on these games yet, so there is nothing to compare against."
                : isStale
                  ? `These prices are more than ${MAX_QUOTE_AGE_MINUTES} minutes old, so they aren't compared. New ones load every ${league === "ALL" ? 5 : 2} minutes.`
                : `No ${market === "total" ? "over/under" : market === "all" ? "" : MARKETS.find(([id]) => id === market)?.[1].toLowerCase()} price beats Pinnacle by ${minEv}% right now. That is normal. Try again later.`.replace("No  ", "No ")}
          </p>
        )}
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {edges.map(edge => <SharpEdgeCard key={edge.id} edge={edge} openings={openings} />)}
        </div>

        {market === "total" && !isLoading && !isError && <TotalsBoard matches={matches} />}

        <PredictionDisclaimer className="mt-6" />
      </main>
      <PageFooter />
    </div>
  );
}
