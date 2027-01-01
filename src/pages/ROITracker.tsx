import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import NavBar from "@/components/NavBar";
import PageFooter from "@/components/PageFooter";
import { SegmentedROI, StakingAudit, ValueRealization, WhatIfAnalysis } from "@/components/ROIAnalysis";
import { ClosingLineRecord } from "@/components/SharpEdges/ClosingLineRecord";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useBetTracking } from "@/hooks/useBetTracking";
import { cn } from "@/lib/utils";
import { betsSince, summarizeBets } from "@/utils/betting/betSummary";

const PERIODS = { all: null, "7": 7, "30": 30, "90": 90 } as const;
type Period = keyof typeof PERIODS;

const Stat = ({ label, value, note, tone }: { label: string; value: string; note?: string; tone?: number | null }) => (
  <Card>
    <CardContent className="p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn("mt-1 text-xl font-bold tabular-nums", tone != null && tone > 0 && "text-green-500", tone != null && tone < 0 && "text-red-500")}>{value}</p>
      {note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}
    </CardContent>
  </Card>
);

const signed = (n: number, text: string) => `${n > 0 ? "+" : n < 0 ? "-" : ""}${text}`;

export default function ROITracker() {
  const [period, setPeriod] = useState<Period>("all");
  const { bets, isLoading } = useBetTracking();
  const shown = useMemo(() => betsSince(bets, PERIODS[period]), [bets, period]);
  const s = useMemo(() => summarizeBets(shown), [shown]);

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <NavBar />
      <main id="main-content" className="container mx-auto flex-1 space-y-6 px-4 py-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">My Results</h1>
            <p className="mt-1 text-sm text-muted-foreground">How the bets you track are doing</p>
          </div>
          <Select value={period} onValueChange={v => setPeriod(v as Period)}>
            <SelectTrigger className="w-[140px]" aria-label="Period"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All time</SelectItem>
              <SelectItem value="7">Last 7 days</SelectItem>
              <SelectItem value="30">Last 30 days</SelectItem>
              <SelectItem value="90">Last 90 days</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {isLoading ? <Skeleton className="h-40 w-full" /> : bets.length === 0 ? (
          <div className="rounded-lg border p-6 text-sm">
            <p>No tracked bets yet. Add one from Sharp Edges or Best Odds and it will be graded for you.</p>
            <Button asChild className="mt-4" size="sm"><Link to="/sharp-edges">Find a bet</Link></Button>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
              <Stat label="Profit" value={signed(s.profit, `$${Math.abs(s.profit).toFixed(2)}`)} tone={s.profit} />
              <Stat label="Return on money bet" value={s.roi === null ? "None yet" : signed(s.roi, `${Math.abs(s.roi).toFixed(1)}%`)} tone={s.roi} note={`$${s.staked.toFixed(2)} bet`} />
              <Stat label="Win rate" value={s.winRate === null ? "None yet" : `${s.winRate.toFixed(1)}%`} note={`${s.wins} won, ${s.losses} lost`} />
              <Stat label="Graded bets" value={`${s.graded}`} note={`${s.pending} waiting`} />
            </div>
            <ClosingLineRecord />
            <Tabs defaultValue="breakdown" className="space-y-4">
              <TabsList className="h-auto flex-wrap gap-1 p-1">
                <TabsTrigger value="breakdown">Breakdown</TabsTrigger>
                <TabsTrigger value="value">Expected vs actual</TabsTrigger>
                <TabsTrigger value="staking">Bet sizes</TabsTrigger>
                <TabsTrigger value="whatif">What if</TabsTrigger>
              </TabsList>
              <TabsContent value="breakdown"><SegmentedROI bets={shown} /></TabsContent>
              <TabsContent value="value"><ValueRealization bets={shown} /></TabsContent>
              <TabsContent value="staking"><StakingAudit bets={shown} /></TabsContent>
              <TabsContent value="whatif"><WhatIfAnalysis bets={shown} startingBankroll={1000} /></TabsContent>
            </Tabs>
          </>
        )}
      </main>
      <PageFooter />
    </div>
  );
}
