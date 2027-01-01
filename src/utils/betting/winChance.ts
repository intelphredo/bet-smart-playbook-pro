import { Match } from "@/types/sports";
import { devigMultiplicative, SHARP_BOOK_ID } from "@/utils/betting/sharpLine";

const MAX_AGE_MS = 30 * 60_000;

/**
 * Each side's chance to win in Pinnacle's price, margin removed. Null once the game starts,
 * or without a recent Pinnacle price: no number is better than an invented one.
 */
export function winChance(match: Match, now = Date.now()) {
  if (!(Date.parse(match.startTime) > now)) return null;
  const quote = match.liveOdds?.find(q => q.sportsbook.id === SHARP_BOOK_ID);
  if (!quote || quote.draw || !(quote.homeWin > 1) || !(quote.awayWin > 1)) return null;
  if (now - Date.parse(quote.updatedAt) > MAX_AGE_MS) return null;
  const [home] = devigMultiplicative([quote.homeWin, quote.awayWin]);
  const homePercent = Math.round(home * 100);
  return { home: homePercent, away: 100 - homePercent, updatedAt: quote.updatedAt };
}
