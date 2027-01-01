import { Match } from "@/types/sports";
import { isSameTeam, schoolsAgree } from "@/utils/teamMatching";

/** True only when both sides carry an actual sportsbook price (decimal odds above 1). */
export function hasRealOdds(odds?: { homeWin?: number; awayWin?: number } | null): boolean {
  return !!odds && (odds.homeWin ?? 0) > 1 && (odds.awayWin ?? 0) > 1;
}

/** The feed returns American prices (+120, -150). Decimal input passes through. */
export function toDecimalOdds(price: number | string | null | undefined): number {
  const p = Number(price);
  if (!Number.isFinite(p) || p === 0) return 0;
  if (p >= 100) return p / 100 + 1;
  if (p <= -100) return 100 / Math.abs(p) + 1;
  return p > 1 ? p : 0;
}

/** Decimal to American, rounded. American input passes through; 0 means no price. */
export function toAmericanOdds(price: number): number {
  if (Math.abs(price) >= 100) return Math.round(price);
  if (!(price > 1)) return 0;
  return Math.round(price >= 2 ? (price - 1) * 100 : -100 / (price - 1));
}

/** EV and quarter-Kelly stake at a price. Everything is undefined without a real price. */
export function valueAtPrice(probability: number, decimalOdds?: number) {
  if (!decimalOdds || decimalOdds <= 1 || probability <= 0 || probability >= 1) {
    return {
      expectedValue: undefined,
      evPercentage: undefined,
      kellyFraction: undefined,
      kellyStakeUnits: undefined,
    };
  }
  const ev = probability * decimalOdds - 1;
  const kelly = Math.max(0, (ev / (decimalOdds - 1)) * 0.25);
  return {
    expectedValue: Math.round(ev * 10000) / 10000,
    evPercentage: Math.round(ev * 10000) / 100,
    kellyFraction: Math.round(kelly * 10000) / 10000,
    kellyStakeUnits: Math.round(kelly * 10000) / 100,
  };
}

const MAX_START_GAP_MS = 3 * 60 * 60 * 1000;

/** Same league, same home and away side, and start times within three hours. */
function isSameListing(match: Match, listed: Match): boolean {
  if (match.league !== listed.league) return false;
  if (!match.homeTeam?.name || !match.awayTeam?.name) return false;
  if (!listed.homeTeam?.name || !listed.awayTeam?.name) return false;
  const gap = Math.abs(Date.parse(match.startTime) - Date.parse(listed.startTime));
  return (
    gap < MAX_START_GAP_MS &&
    isSameTeam(match.homeTeam.name, listed.homeTeam.name) &&
    isSameTeam(match.awayTeam.name, listed.awayTeam.name) &&
    schoolsAgree(match, listed)
  );
}

/**
 * Put real sportsbook prices onto schedule games. A game that matches no listing, or
 * more than one (two "Wildcats at Tigers" games on one night), keeps no odds:
 * a missing price is safer than another game's price.
 */
export function attachRealOdds(matches: Match[], listings: Match[]): Match[] {
  if (listings.length === 0) return matches;
  return matches.map(match => {
    const found = listings.filter(l => isSameListing(match, l));
    if (found.length !== 1 || !found[0].liveOdds?.length) return match;
    return { ...match, odds: found[0].odds, liveOdds: found[0].liveOdds, oddsEventId: found[0].id };
  });
}

/** Full Kelly fraction of bankroll for a win probability at an American price. */
export function kellyFractionAt(probability: number, americanOdds: number): number {
  const decimal = toDecimalOdds(americanOdds);
  return decimal > 1 ? Math.max(0, (probability * decimal - 1) / (decimal - 1)) : 0;
}
