import { AlertTriangle, CheckCircle2, Info } from "lucide-react";
import { Link } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useBankrollSettings } from "@/hooks/useBankrollSettings";
import { UserBet } from "@/types/betting";
import { betHabits } from "@/utils/betting/betHabits";

const ICON = {
  costly: <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" aria-hidden />,
  good: <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" aria-hidden />,
  note: <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />,
};
const PAGE: Record<string, [string, string]> = {
  bankroll: ["/bankroll", "Set bankroll"],
  "one-book": ["/odds", "See Best Odds"],
  unchecked: ["/sharp-edges", "See prices worth betting"],
};

/** The things in someone's own betting that cost them the most, biggest first. */
export function BetHabitsCard({ bets }: { bets: UserBet[] }) {
  const { bankroll } = useBankrollSettings();
  const habits = betHabits(bets, bankroll);
  if (habits.length === 0) return null;
  const costly = habits.some(h => h.kind === "costly");
  return (
    <Card data-testid="bet-habits">
      <CardHeader className="pb-3">
        <CardTitle className="text-base">{costly ? "What's costing you money" : "Your betting habits"}</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="space-y-4">
          {habits.map(h => (
            <li key={h.id} className="flex gap-2.5">
              {ICON[h.kind]}
              <div className="min-w-0">
                <p className="text-sm font-medium">{h.title}</p>
                <p className="mt-0.5 text-sm text-muted-foreground">{h.text}</p>
                {PAGE[h.id] && <Link to={PAGE[h.id][0]} className="mt-1 inline-block text-sm font-medium text-primary hover:underline">{PAGE[h.id][1]}</Link>}
              </div>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
