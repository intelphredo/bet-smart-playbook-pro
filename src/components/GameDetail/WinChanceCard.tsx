import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PickCard } from "@/components/Picks/PickCard";
import { useOddsApi } from "@/hooks/useOddsApi";
import { usePicks } from "@/hooks/usePicks";
import { formatTimeWithZone } from "@/lib/appTime";
import { Match } from "@/types/sports";
import { winChance } from "@/utils/betting/winChance";

/** What the market thinks of this game, and EdgeIQ's pick if there is one. */
export function WinChanceCard({ match }: { match: Match }) {
  const eventId = match.oddsEventId ?? match.id;
  const { matches } = useOddsApi("ALL");
  const { data: picks = [] } = usePicks();
  const listed = matches.find(m => m.id === eventId);
  const chance = listed && winChance(listed);
  const pick = picks.find(p => p.match_id === eventId);
  if (!chance && !pick) return null;

  return (
    <Card>
      <CardHeader className="pb-3"><CardTitle className="text-lg">Win chance</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        {chance && (
          <>
            <div className="flex justify-between gap-4 text-sm">
              <span className="min-w-0 break-words">{match.awayTeam.name} <strong className="tabular-nums">{chance.away}%</strong></span>
              <span className="min-w-0 break-words text-right">{match.homeTeam.name} <strong className="tabular-nums">{chance.home}%</strong></span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
              <div className="h-full bg-primary" style={{ width: `${chance.away}%` }} />
            </div>
            <p className="text-xs text-muted-foreground">
              From Pinnacle's price at {formatTimeWithZone(chance.updatedAt)}, with its margin taken out. This is the market's view, not a bet tip.
            </p>
          </>
        )}
        {pick ? <PickCard pick={pick} /> : (
          <p className="text-sm">No EdgeIQ pick: no sportsbook was found paying enough over the fair price.</p>
        )}
      </CardContent>
    </Card>
  );
}
