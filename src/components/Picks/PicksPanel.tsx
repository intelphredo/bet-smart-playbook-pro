import { useNavigate } from "react-router-dom";
import { ChevronRight, Target } from "lucide-react";
import { PickCard } from "@/components/Picks/PickCard";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { usePicks } from "@/hooks/usePicks";
import { recordVerdict, summarizePicks } from "@/utils/betting/pickRecord";

/** Home page: open picks and how the record stands. */
export function PicksPanel({ league }: { league: string }) {
  const navigate = useNavigate();
  const { data: picks = [], isLoading, isError } = usePicks();
  const open = picks
    .filter(p => p.status === "pending" && p.game_start_time && Date.parse(p.game_start_time) > Date.now())
    .filter(p => league === "ALL" || p.league === league)
    .sort((a, b) => Date.parse(a.game_start_time!) - Date.parse(b.game_start_time!));
  const record = summarizePicks(picks);

  return (
    <Card className="h-full border-primary/20">
      <CardHeader className="px-4 py-3">
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2 text-base">
            <Target className="h-4 w-4 text-primary" aria-hidden /> EdgeIQ Picks
          </CardTitle>
          <Button variant="ghost" size="sm" className="h-7 text-xs text-primary" onClick={() => navigate("/ai-predictions")}>
            Record <ChevronRight className="ml-0.5 h-3 w-3" />
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3 px-4 pt-1">
        {isLoading && <Skeleton className="h-28 w-full" />}
        {isError && <p className="py-6 text-center text-sm text-muted-foreground">Picks couldn't load. Try again in a minute.</p>}
        {!isLoading && !isError && open.length === 0 && (
          <p className="py-6 text-center text-sm text-muted-foreground">
            No picks right now. EdgeIQ only makes one when a sportsbook pays at least 2% more than the fair price.
          </p>
        )}
        {open.slice(0, 3).map(pick => <PickCard key={pick.id} pick={pick} />)}
        {!isLoading && !isError && (
          <p className="text-xs text-muted-foreground">
            {record.graded > 0 && `Record: ${record.units > 0 ? "+" : ""}${record.units.toFixed(2)} units on ${record.graded}. `}
            {recordVerdict(record)}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
