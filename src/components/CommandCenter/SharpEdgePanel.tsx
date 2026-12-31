import { useOpeningOddsByBook } from "@/hooks/useOpeningOdds";
import { memo } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronRight, Scale } from "lucide-react";
import { League } from "@/types/sports";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { SharpEdgeCard } from "@/components/SharpEdges/SharpEdgeCard";
import { useSharpEdges } from "@/hooks/useSharpEdges";

export const SharpEdgePanel = memo(function SharpEdgePanel({ league }: { league: string }) {
  const navigate = useNavigate();
  const { edges, gamesWithSharpLine, isStale, isLoading, isError } = useSharpEdges(league as League | "ALL");

  const shown = edges.slice(0, 3);
  const openings = useOpeningOddsByBook(shown.map(e => e.matchId));

  return (
    <Card className="h-full border-primary/20">
      <CardHeader className="px-4 py-3">
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2 text-base">
            <Scale className="h-4 w-4 text-primary" aria-hidden />
            Sharp Edges
          </CardTitle>
          <Button variant="ghost" size="sm" className="h-7 text-xs text-primary" onClick={() => navigate("/sharp-edges")}>
            View all <ChevronRight className="ml-0.5 h-3 w-3" />
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3 px-4 pt-1">
        {isLoading && <Skeleton className="h-28 w-full" />}
        {!isLoading && isError && (
          <p className="py-6 text-center text-sm text-muted-foreground">Live odds are unavailable right now.</p>
        )}
        {!isLoading && !isError && edges.length === 0 && (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {isStale
              ? "Waiting for fresh prices. Tap View all for the latest."
              : gamesWithSharpLine > 0
              ? `No price beats Pinnacle across ${gamesWithSharpLine} games.`
              : "No Pinnacle lines to compare against yet."}
          </p>
        )}
        {shown.map(edge => (
          <SharpEdgeCard key={edge.id} edge={edge} openings={openings} compact />
        ))}
      </CardContent>
    </Card>
  );
});
