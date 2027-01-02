import { APP_TIME_ZONE, formatTimeWithZone } from "@/lib/appTime";
import { fromSaved, SavedOpening } from "@/utils/betting/openingOdds";
import { toDecimalOdds } from "@/utils/betting/realOdds";
import { AlertTriangle } from "lucide-react";
import AddToBetSlipButton from "@/components/BetSlip/AddToBetSlipButton";
import { Badge } from "@/components/ui/badge";
import { useBankrollSettings } from "@/hooks/useBankrollSettings";
import { useOddsFormat } from "@/contexts/OddsFormatContext";
import { SHARP_BOOK_ID, SharpEdge } from "@/utils/betting/sharpLine";

const MARKET_LABEL = { moneyline: "Moneyline", spread: "Spread", total: "Total" } as const;

/** The first price saved for this side at one book, such as "-3 at -110". */
function firstPrice(edge: SharpEdge, bookId: string, openings: SavedOpening[], formatOdds: (d: number) => string) {
  const row = openings.find(o => o.event_id === edge.matchId && o.book_id === bookId);
  if (!row) return null;
  const { moneyline, spread, total } = fromSaved(row);
  const show = (price?: number, line?: number) =>
    price === undefined ? null : `${line === undefined ? "" : `${line} at `}${formatOdds(toDecimalOdds(price))}`;
  if (edge.side === "over" || edge.side === "under") return show(total?.[edge.side], total?.line);
  if (edge.side !== "home" && edge.side !== "away") return null;
  if (edge.market === "moneyline") return show(moneyline?.[edge.side]);
  if (!spread) return null;
  return show(spread[edge.side], edge.side === "home" ? spread.line : 0 - spread.line);
}

interface Props {
  edge: SharpEdge;
  openings?: SavedOpening[];
  compact?: boolean;
}

export function SharpEdgeCard({ edge, openings = [], compact = false }: Props) {
  const { formatOdds } = useOddsFormat();
  const { bankroll } = useBankrollSettings();
  const start = new Date(edge.startTime).toLocaleString("en-US", {
    timeZone: APP_TIME_ZONE,
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });
  const first = [[edge.book, edge.bookId], ["Pinnacle", SHARP_BOOK_ID]].flatMap(([name, id]) => {
    const price = firstPrice(edge, id, openings, formatOdds);
    return price ? [`${name} ${price}`] : [];
  });
  const quoted = formatTimeWithZone(edge.quotedAt);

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

      {edge.sharpLine !== undefined && (
        <p className="mt-2 text-xs text-muted-foreground">
          Pinnacle's number is {edge.market === "spread" && edge.sharpLine > 0 ? "+" : ""}{edge.sharpLine}, so {edge.selection} wins more often. The real edge is bigger than shown.
        </p>
      )}

      {first.length > 0 && (
        <p className="mt-2 text-[11px] text-muted-foreground tabular-nums" data-testid="first-prices">
          <span className="font-medium">First saved:</span> {first.join(" · ")}
        </p>
      )}

      {!compact && (
        <p className="mt-3 text-xs text-muted-foreground">
          Bet at most {bankroll ? `$${((bankroll * edge.stakePercent) / 100).toFixed(2)} (${edge.stakePercent.toFixed(2)}% of bankroll)` : `${edge.stakePercent.toFixed(2)}% of your bankroll`} · Prices from {quoted}
          {edge.canPush && " · Whole-number line can push, so the true edge is a bit smaller"}
        </p>
      )}
      {!compact && (
        <AddToBetSlipButton
          className="mt-3 w-full"
          label="Track this bet at"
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
