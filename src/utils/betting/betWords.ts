import { League } from "@/types/sports";

const UNITS: Partial<Record<League, [string, string]>> = { NHL: ["goal", "goals"], MLB: ["run", "runs"] };

const count = (n: number, league: League) => {
  const [one, many] = UNITS[league] ?? ["point", "points"];
  return `${n} ${n === 1 ? one : many}`;
};

/** What a spread bet needs to win. */
export function spreadWords(team: string, line: number, league: League): string {
  const size = Math.abs(line);
  const whole = Number.isInteger(line);
  if (line === 0) return `${team} must win. A tie refunds the bet.`;
  if (line < 0) {
    return `${team} must win by ${count(Math.floor(size) + 1, league)} or more.${whole ? ` Winning by exactly ${size} refunds the bet.` : ""}`;
  }
  const canLoseBy = whole ? size - 1 : Math.floor(size);
  const loss = canLoseBy === 0 ? "" : canLoseBy === 1 ? `, or lose by only ${count(1, league)}` : `, or lose by ${count(canLoseBy, league)} or fewer`;
  const tie = canLoseBy === 0 ? " or tie" : "";
  return `${team} must win${tie}${loss}.${whole ? ` Losing by exactly ${size} refunds the bet.` : ""}`;
}

/** What each side of a total needs to win. */
export function totalWords(total: number, league: League): string {
  const whole = Number.isInteger(total);
  const over = Math.floor(total) + 1;
  const under = whole ? total - 1 : Math.floor(total);
  return `Over wins with ${count(over, league)} or more from both teams together. Under wins with ${under} or fewer.${whole ? ` Exactly ${total} refunds the bet.` : ""}`;
}

/** What a moneyline price pays, in American odds. */
export function payoutWords(decimal: number): string {
  return decimal >= 2
    ? `bet $100 to win $${Math.round((decimal - 1) * 100)}`
    : `bet $${Math.round(100 / (decimal - 1))} to win $100`;
}

export const spreadName = (league: League) => (league === "NHL" ? "Spread (puck line)" : league === "MLB" ? "Spread (run line)" : "Spread");
