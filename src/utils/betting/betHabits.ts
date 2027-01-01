/** What a person's own bets say about how they bet. Habits only: never "you're good at X" from a few results. */
import { UserBet } from "@/types/betting";
import { summarizeClosingLine } from "./closingLineRecord";
import { TYPICAL_KEEP } from "./priceCheck";

export interface Habit {
  id: string;
  kind: "costly" | "good" | "note";
  title: string;
  text: string;
}

const dollars = (n: number) => `$${n.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
const CHECKABLE = new Set(["moneyline", "spread", "total"]);
const TWO_HOURS = 2 * 3600_000;
const ENOUGH_TO_JUDGE = 200;
const ENOUGH_CLOSES = 50;

export function betHabits(all: UserBet[], bankroll: number | null): Habit[] {
  const bets = all.filter(b => b.status !== "cancelled");
  if (bets.length === 0) return [];
  const habits: Habit[] = [];
  const stake = (list: UserBet[]) => list.reduce((sum, b) => sum + Number(b.stake), 0);
  const total = stake(bets);

  const parlayMoney = stake(bets.filter(b => b.bet_type === "parlay"));
  if (total > 0 && parlayMoney / total >= 0.1) {
    habits.push({
      id: "parlays", kind: "costly",
      title: `${Math.round((parlayMoney / total) * 100)}% of your money is on parlays`,
      text: `Sportsbooks keep about ${TYPICAL_KEEP.parlay}% of parlay money and ${TYPICAL_KEEP.single}% of single bets. On ${dollars(parlayMoney)}, that's an average cost of about ${dollars(parlayMoney * TYPICAL_KEEP.parlay / 100)} instead of ${dollars(parlayMoney * TYPICAL_KEEP.single / 100)}. Bet the legs one at a time.`,
    });
  }

  const biggest = Math.max(...bets.map(b => Number(b.stake)));
  if (bankroll && biggest / bankroll > 0.025) {
    habits.push({
      id: "size", kind: "costly",
      title: `Your biggest bet was ${Math.round((biggest / bankroll) * 100)}% of your bankroll`,
      text: `${dollars(biggest)} out of ${dollars(bankroll)}. Keep each bet near 1% (${dollars(bankroll / 100)}), so a normal losing streak can't wipe you out.`,
    });
  } else if (!bankroll) {
    habits.push({
      id: "bankroll", kind: "note", title: "Set your bankroll",
      text: "Enter the money you've set aside for betting on the Bankroll page. EdgeIQ then suggests a safe size for each bet.",
    });
  }

  // Each settled loss followed within two hours by a bigger bet
  const losses = bets.filter(b => b.status === "lost" && b.settled_at);
  const chases = bets.filter(b => losses.some(l => {
    const gap = Date.parse(b.placed_at) - Date.parse(l.settled_at!);
    return l.id !== b.id && gap >= 0 && gap <= TWO_HOURS && Number(b.stake) > Number(l.stake);
  }));
  if (chases.length >= 2) {
    habits.push({
      id: "chasing", kind: "costly", title: `${chases.length} bigger bets right after a loss`,
      text: "Raising the bet to win money back is the quickest way to lose a bankroll. Keep the size the same, or stop for the day.",
    });
  }

  const unchecked = bets.filter(b => !CHECKABLE.has(b.bet_type) && b.bet_type !== "parlay");
  if (unchecked.length / bets.length >= 0.3) {
    habits.push({
      id: "unchecked", kind: "costly",
      title: `${unchecked.length} of ${bets.length} bets were on quarters, halves or props`,
      text: "EdgeIQ has no fair price for these, and books usually build a bigger cut into them. Full-game moneylines, spreads and totals can be checked before you bet.",
    });
  }

  const books = new Set(bets.map(b => b.sportsbook).filter(Boolean));
  if (bets.length >= 5 && books.size === 1) {
    habits.push({
      id: "one-book", kind: "costly", title: `Every bet was at ${[...books][0]}`,
      text: "With two or three sportsbooks you can take the best price each time. It's the easiest way to pay less. Best Odds shows who pays most.",
    });
  }

  const close = summarizeClosingLine(bets);
  if (close.averageClv !== null && close.compared >= ENOUGH_CLOSES) {
    const beat = close.averageClv > 0;
    habits.push({
      id: "close", kind: beat ? "good" : "costly",
      title: beat ? "You're beating the closing price" : "Your prices are worse than the closing price",
      text: `${close.averageClv > 0 ? "+" : ""}${close.averageClv.toFixed(1)}% on average over ${close.compared} bets. ${beat
        ? "That's the best early sign of a real edge. Keep going." : "People who win long term get better prices than this. Only bet when the price check is positive."}`,
    });
  }

  const graded = bets.filter(b => b.status === "won" || b.status === "lost" || b.status === "push").length;
  if (graded < ENOUGH_TO_JUDGE) {
    habits.push({
      id: "sample", kind: "note", title: `${graded} graded ${graded === 1 ? "bet" : "bets"} can't show whether you're winning`,
      text: `Profit and win rate are mostly luck until about ${ENOUGH_TO_JUDGE} bets. Judge your prices and habits first.`,
    });
  }
  return habits;
}
