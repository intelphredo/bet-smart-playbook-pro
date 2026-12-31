import { UserBet } from "@/types/betting";

type Bet = Pick<UserBet, "clv_percentage" | "closing_line" | "line" | "bet_type" | "selection" | "odds_event_id">;

/** A higher number is better for spreads and unders; a lower one is better for overs. */
function gotBetterNumber(bet: Bet): boolean {
  const line = Number(bet.line);
  const close = Number(bet.closing_line);
  return /^over\b/i.test(bet.selection) ? line < close : line > close;
}

export function summarizeClosingLine(bets: Bet[]) {
  const tracked = bets.filter(b => b.odds_event_id);
  const compared = tracked.filter(b => b.clv_percentage !== null && b.clv_percentage !== undefined);
  const moved = tracked.filter(
    b => (b.clv_percentage ?? null) === null && (b.closing_line ?? null) !== null && (b.line ?? null) !== null
  );
  const total = compared.reduce((sum, b) => sum + Number(b.clv_percentage), 0);
  return {
    tracked: tracked.length,
    compared: compared.length,
    beat: compared.filter(b => Number(b.clv_percentage) > 0).length,
    averageClv: compared.length ? total / compared.length : null,
    lineMoved: moved.length,
    betterNumber: moved.filter(gotBetterNumber).length,
  };
}
