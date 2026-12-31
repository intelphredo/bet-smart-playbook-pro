import { cn } from "@/lib/utils";
import { useOddsFormat } from "@/contexts/OddsFormatContext";
import { useOpeningOdds } from "@/hooks/useOpeningOdds";
import { Match } from "@/types/sports";
import { OpeningGame, openingFor } from "@/utils/betting/openingOdds";
import { toDecimalOdds } from "@/utils/betting/realOdds";

export const toOpeningGame = (match: Match): OpeningGame => ({
  id: match.id,
  league: match.league,
  homeName: match.homeTeam?.name,
  awayName: match.awayTeam?.name,
  startTime: match.startTime,
  oddsEventId: match.oddsEventId,
  openingOdds: match.openingOdds,
});

interface Props {
  game: OpeningGame;
  /** Short names for the moneyline, such as "BOS" */
  home: string;
  away: string;
  className?: string;
}

/** "Opened (DraftKings): SA -364 / CHA +290 · CHA +9.5 · O/U 209.5" */
export function OpeningOddsLine({ game, home, away, className }: Props) {
  const saved = useOpeningOdds();
  const { formatOdds } = useOddsFormat();
  const opening = openingFor(game, saved);
  if (!opening) return null;

  const price = (american: number) => formatOdds(toDecimalOdds(american));
  const { moneyline, spread, total } = opening;
  const parts = [
    moneyline && `${away} ${price(moneyline.away)} / ${home} ${price(moneyline.home)}`,
    spread && `${home} ${spread.line > 0 ? "+" : ""}${spread.line === 0 ? "PK" : spread.line}`,
    total && `O/U ${total.line}`,
  ].filter(Boolean);

  return (
    <p className={cn("text-[11px] text-muted-foreground tabular-nums", className)} data-testid="opening-odds">
      <span className="font-medium">{opening.isOpener ? "Opened" : "First saved"} ({opening.book}):</span>{" "}
      {parts.join(" · ")}
    </p>
  );
}
