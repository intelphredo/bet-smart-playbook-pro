import { useState } from "react";
import { Link } from "react-router-dom";
import AppBreadcrumb from "@/components/layout/AppBreadcrumb";
import NavBar from "@/components/NavBar";
import PageFooter from "@/components/PageFooter";
import { PickCard } from "@/components/Picks/PickCard";
import { PickRecord } from "@/components/Picks/PickRecord";
import { PredictionDisclaimer } from "@/components/legal";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { usePicks, useRetiredRecord } from "@/hooks/usePicks";
import { summarizePicks } from "@/utils/betting/pickRecord";

const STEP = 20;

/** EdgeIQ's own picks: open ones, every result, and how they are chosen. */
export default function AIPredictions() {
  const { data: picks = [], isLoading, isError, refetch } = usePicks();
  const [shown, setShown] = useState(STEP);
  const open = picks.filter(p => p.status === "pending");
  const settled = picks.filter(p => p.status !== "pending");

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <NavBar />
      <main id="main-content" className="container mx-auto max-w-3xl flex-1 space-y-6 px-4 py-6">
        <AppBreadcrumb />
        <div>
          <h1 className="text-2xl font-bold">EdgeIQ Picks</h1>
          <p className="text-sm text-muted-foreground">Every pick is saved before the game and kept, win or lose.</p>
        </div>

        {isLoading && <Skeleton className="h-40 w-full" />}
        {isError && (
          <Card><CardContent className="space-y-3 py-6 text-center text-sm">
            <p>Picks couldn't load.</p>
            <Button variant="outline" onClick={() => refetch()}>Try again</Button>
          </CardContent></Card>
        )}

        {!isLoading && !isError && (
          <>
            <Card>
              <CardHeader className="pb-3"><CardTitle className="text-lg">Record</CardTitle></CardHeader>
              <CardContent><PickRecord summary={summarizePicks(picks)} /></CardContent>
            </Card>

            <section className="space-y-3" aria-labelledby="open-picks">
              <h2 id="open-picks" className="text-lg font-semibold">Open picks</h2>
              {open.length === 0 && (
                <p className="rounded-lg border p-4 text-sm">
                  None right now. That's normal: most days few prices are good enough.{" "}
                  <Link to="/sharp-edges" className="text-primary underline">Sharp Edges</Link> checks live prices while you watch.
                </p>
              )}
              {open.map(pick => <PickCard key={pick.id} pick={pick} />)}
            </section>

            {settled.length > 0 && (
              <section className="space-y-3" aria-labelledby="settled-picks">
                <h2 id="settled-picks" className="text-lg font-semibold">Results</h2>
                {settled.slice(0, shown).map(pick => <PickCard key={pick.id} pick={pick} />)}
                {settled.length > shown && (
                  <Button variant="outline" className="w-full" onClick={() => setShown(n => n + STEP)}>Show more</Button>
                )}
              </section>
            )}
          </>
        )}

        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-lg">How a pick is made</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p>Every half hour from 7 AM to 10 PM Mountain, EdgeIQ takes Pinnacle's price on each game and removes its margin. That gives a fair price.</p>
            <p>If one of nine US sportsbooks pays at least 2% more than fair for the same bet, or for one with a better number (Over 44 instead of 44.5), that bet is a pick. That covers winners, spreads and over/unders. One per game, at most.</p>
            <p>Gaps of 10% or more are skipped, because they are usually an old or wrong price.</p>
            <p className="text-muted-foreground">
              No AI or team opinion is involved. Pinnacle can be wrong, prices move fast, and even good picks lose often.
            </p>
          </CardContent>
        </Card>

        <RetiredRecord />
        <PredictionDisclaimer />
      </main>
      <PageFooter />
    </div>
  );
}

/** Kept so the old win rate isn't quietly erased. */
function RetiredRecord() {
  const { data } = useRetiredRecord();
  if (!data || data.won + data.lost === 0) return null;
  const priced = summarizePicks(data.priced);
  const total = data.won + data.lost;
  return (
    <details className="rounded-lg border p-4 text-sm">
      <summary className="cursor-pointer font-medium">What happened to the old AI picks?</summary>
      <div className="mt-3 space-y-2 text-muted-foreground">
        <p>They were retired in January 2027. They started from the sportsbook's own price and favored home teams, which the price already includes, so they had no edge.</p>
        <p>
          They won {((data.won / total) * 100).toFixed(1)}% of {total.toLocaleString("en-US")} picks.
          {" "}Most were saved without a price, so nobody can say what they would have earned.
          {priced.roi !== null && ` On the ${priced.graded} that had one, they returned ${priced.roi > 0 ? "+" : ""}${priced.roi.toFixed(1)}% per bet.`}
        </p>
      </div>
    </details>
  );
}
