import { HeartPulse } from "lucide-react";
import TeamLogo from "./TeamLogo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ESPNInjury, hasInjuryReports, injuriesFor, useLeagueInjuries } from "@/hooks/useESPNInjuries";
import { format } from "@/lib/appTime";
import { League, Team } from "@/types/sports";

// A return date has no time zone, so show the day as written
const day = (date: string) => new Date(`${date.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

function TeamInjuries({ team, league, injuries }: { team: Team; league: League; injuries: ESPNInjury[] }) {
  return (
    <section>
      <h3 className="mb-1 flex items-center gap-2 font-semibold">
        <TeamLogo teamName={team.name} logoUrl={team.logo} league={league} size="sm" />
        {team.name} <span className="text-sm font-normal text-muted-foreground">({injuries.length})</span>
      </h3>
      {injuries.length === 0 && <p className="text-sm text-muted-foreground">Nobody on ESPN's injury report.</p>}
      <ul className="divide-y">
        {injuries.map(i => (
          <li key={i.id} className="py-2 text-sm">
            <div className="flex items-start justify-between gap-3">
              <span className="min-w-0 font-medium">{i.player} <span className="font-normal text-muted-foreground">{i.position}</span></span>
              <Badge variant={/^(out|injured|doubtful|suspen)/i.test(i.status) ? "destructive" : "outline"} className="shrink-0">{i.status}</Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              {[i.detail, i.returnDate && `expected back ${day(i.returnDate)}`, `updated ${format(i.updatedAt, "MMM d")}`].filter(Boolean).join(" · ")}
            </p>
            {i.note && <p className="mt-1 text-xs text-muted-foreground">{i.note}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}

const TeamNewsInjuries = ({ home, away, league }: { home: Team; away: Team; league: League }) => {
  const { data, isLoading, isError, refetch } = useLeagueInjuries(league);
  return (
    <Card data-testid="injuries">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-lg"><HeartPulse className="h-5 w-5 text-primary" />Injuries</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        {!hasInjuryReports(league) && (
          <p className="text-sm text-muted-foreground">ESPN has no current injury reports for {league}. Check the team's own news before betting.</p>
        )}
        {isLoading && <Skeleton className="h-32 w-full" />}
        {isError && !data && (
          <div className="space-y-2 text-sm">
            <p>The injury report didn't load, so check injuries elsewhere before betting.</p>
            <Button variant="outline" className="min-h-[44px]" onClick={() => refetch()}>Try again</Button>
          </div>
        )}
        {data && [away, home].map(team => <TeamInjuries key={team.id} team={team} league={league} injuries={injuriesFor(data, team)} />)}
        {data && <p className="text-xs text-muted-foreground">From ESPN. Prices usually already include known injuries.</p>}
      </CardContent>
    </Card>
  );
};

export default TeamNewsInjuries;
