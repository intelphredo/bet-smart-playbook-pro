import { Badge } from "@/components/ui/badge";
import { MyBookPrice } from "./MyBookPrice";
import { useBankrollSettings } from "@/hooks/useBankrollSettings";
import { useOddsFormat } from "@/contexts/OddsFormatContext";
import { useMySportsbooks } from "@/hooks/useMySportsbooks";
import { SavedPick } from "@/hooks/usePicks";
import { format, formatTimeWithZone } from "@/lib/appTime";
import { safeStakePercent } from "@/utils/betting/priceCheck";
import { pickProfit } from "@/utils/betting/pickRecord";
import { toDecimalOdds } from "@/utils/betting/realOdds";

const RESULT: Record<string, string> = { won: "Won", lost: "Lost", push: "Push" };

/** One saved pick: the bet, the price, and the reason for it. */
export function PickCard({ pick }: { pick: SavedPick }) {
  const { formatOdds } = useOddsFormat();
  const { bankroll } = useBankrollSettings();
  const fair = pick.fair_probability ? 1 / Number(pick.fair_probability) : null;
  const price = pick.odds_at_prediction ? toDecimalOdds(pick.odds_at_prediction) : null;
  const size = price ? safeStakePercent(Number(pick.edge_percent), price) : 0;
  const profit = pickProfit(pick);
  const { books } = useMySportsbooks();
  const started = !!pick.game_start_time && Date.parse(pick.game_start_time) <= Date.now();

  return (
    <div className="rounded-lg border bg-card p-3" data-testid="pick">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold break-words">{pick.prediction}</p>
          <p className="text-xs text-muted-foreground break-words">{pick.match_title}</p>
          <p className="text-xs text-muted-foreground">
            {[pick.league, pick.game_start_time && `${format(pick.game_start_time, "EEE, MMM d")}, ${formatTimeWithZone(pick.game_start_time)}`]
              .filter(Boolean).join(" · ")}
          </p>
        </div>
        {profit === null ? (
          <Badge variant="outline">{started ? "In play" : "Open"}</Badge>
        ) : (
          <Badge variant={pick.status === "won" ? "default" : "secondary"}>
            {RESULT[pick.status]} {profit > 0 ? "+" : ""}{profit.toFixed(2)}u
          </Badge>
        )}
      </div>
      {price && fair && (
        <p className="mt-2 text-xs text-muted-foreground">
          <span className="font-medium text-foreground">{pick.sportsbook} paid {formatOdds(price)}</span>, fair price {formatOdds(fair)}.
          {" "}Expected {Number(pick.edge_percent).toFixed(1)}% over the long run.
          {!started && ` Found ${format(pick.predicted_at, "MMM d, h:mm a")}; check it's still that price.`}
          {!started && size > 0 && ` Bet at most ${bankroll ? `$${((bankroll * size) / 100).toFixed(2)}` : `${size.toFixed(2)}% of your bankroll`}.`}
          {pick.clv_percentage !== null && ` Against the closing price: ${Number(pick.clv_percentage) > 0 ? "+" : ""}${Number(pick.clv_percentage).toFixed(1)}%.`}
        </p>
      )}
      {!started && pick.status === "pending" && books.length > 0 && <MyBookPrice pick={pick} books={books} />}
    </div>
  );
}
