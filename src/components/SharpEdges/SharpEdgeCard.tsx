import { AlertTriangle } from "lucide-react";
import AddToBetSlipButton from "@/components/BetSlip/AddToBetSlipButton";
import { Badge } from "@/components/ui/badge";
import { useOddsFormat } from "@/contexts/OddsFormatContext";
import { SharpEdge } from "@/utils/betting/sharpLine";

const MARKET_LABEL = { moneyline: "Moneyline", spread: "Spread", total: "Total" } as const;

export function SharpEdgeCard({ edge, compact = false }: { edge: SharpEdge; compact?: boolean }) {
  const { formatOdds } = useOddsFormat();
  const start = new Date(edge.startTime).toLocaleString([], {
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
  });
  const quoted = new Date(edge.quotedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

  return (
    <div className="rounded-lg border border-border/60 bg-card p-3" data-testid="sharp-edge">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold">{edge.selection}</p>
          <p className="text-xs text-muted-foreground">
            {edge.awayTeam} @ {edge.homeTeam}
          </p>
          <p className="text-xs text-muted-foreground">
            {edge.league} · {MARKET_LABEL[edge.market]} · {start}
          </p>
        </div>
        <Badge variant="outline" className="shrink-0 border-emerald-500/40 text-emerald-600 dark:text-emerald-400">
          +{edge.evPercent.toFixed(1)}% EV
        </Badge>
      </div>

      <dl className="mt-3 grid grid-cols-3 gap-2 text-xs">
        <div>
          <dt className="text-muted-foreground">{edge.book}</dt>
          <dd className="font-mono text-sm font-semibold">{formatOdds(edge.price)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Fair price</dt>
          <dd className="font-mono text-sm">{formatOdds(edge.fairPrice)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Pinnacle</dt>
          <dd className="font-mono text-sm">{formatOdds(edge.sharpPrice)}</dd>
        </div>
      </dl>

      {!compact && (
        <p className="mt-3 text-xs text-muted-foreground">
          Max stake {edge.stakePercent.toFixed(2)}% of bankroll · Prices from {quoted}
          {edge.canPush && " · Whole-number line can push, so the true edge is a bit smaller"}
        </p>
      )}
      {!compact && (
        <AddToBetSlipButton
          className="mt-3 w-full"
          matchId={edge.matchId}
          matchTitle={`${edge.awayTeam} @ ${edge.homeTeam}`}
          league={edge.league}
          betType={edge.market}
          selection={edge.selection}
          odds={edge.price}
          sportsbook={edge.book}
          modelEvPercentage={edge.evPercent}
          tracking={{
            side: edge.side,
            line: edge.line,
            oddsEventId: edge.matchId,
            homeTeam: edge.homeTeam,
            awayTeam: edge.awayTeam,
            startTime: edge.startTime,
          }}
        />
      )}
      {edge.suspicious && (
        <p className="mt-2 flex items-start gap-1.5 text-xs text-amber-600 dark:text-amber-400">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          Edges this big are usually an old or mistaken price. Check the book first.
        </p>
      )}
    </div>
  );
}
