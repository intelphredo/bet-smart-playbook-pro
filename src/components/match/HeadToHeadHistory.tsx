import { Trophy } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useHeadToHead } from "@/hooks/useHeadToHead";
import { format, parseISO } from "@/lib/appTime";
import { cn } from "@/lib/utils";
import { League, Team } from "@/types/sports";

/** This season's games between the two teams. */
const HeadToHeadHistory = ({ home, away, league }: { home: Team; away: Team; league: League }) => {
  const info = (t: Team) => ({ id: t.id, name: t.name, shortName: t.shortName, logo: t.logo, league });
  const { data, isLoading } = useHeadToHead(info(home), info(away));
  const label = (id: string) => (id === home.id ? home : away).name;

  const lead = data && data.team1Wins !== data.team2Wins
    ? `${data.team1Wins > data.team2Wins ? home.name : away.name} lead ${Math.max(data.team1Wins, data.team2Wins)}–${Math.min(data.team1Wins, data.team2Wins)}`
    : data && `Level at ${data.team1Wins}–${data.team2Wins}`;

  return (
    <Card data-testid="past-games">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-lg"><Trophy className="h-5 w-5 text-primary" />Past games this season</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {isLoading && <Skeleton className="h-20 w-full" />}
        {!isLoading && !data?.totalGames && <p className="text-muted-foreground">We found no earlier game between these teams this season.</p>}
        {!!data?.totalGames && (
          <>
            <p className="font-semibold">{lead}</p>
            <ul className="divide-y">
              {data.lastMeetings.map(g => (
                <li key={g.id} className="flex items-center justify-between gap-3 py-2">
                  <span className="shrink-0 text-xs text-muted-foreground">{format(parseISO(g.date), "MMM d")}</span>
                  <span className="min-w-0 text-right">
                    <span className={cn(g.winner === "away" && "font-semibold")}>{label(g.awayTeamId)} {g.awayScore}</span>
                    <span className="text-muted-foreground"> at </span>
                    <span className={cn(g.winner === "home" && "font-semibold")}>{label(g.homeTeamId)} {g.homeScore}</span>
                  </span>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">From ESPN. A few games say little about the next one.</p>
          </>
        )}
      </CardContent>
    </Card>
  );
};

export default HeadToHeadHistory;
