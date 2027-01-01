import { BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { GlossaryModal } from "@/components/ui/InfoExplainer";
import { useOddsFormat } from "@/contexts/OddsFormatContext";
import { Match } from "@/types/sports";
import { payoutWords, spreadName, spreadWords, totalWords } from "@/utils/betting/betWords";

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

/** The bets on this game in plain words, using this game's own numbers. */
export function BetGuide({ match }: { match: Match }) {
  const { formatOdds } = useOddsFormat();
  const quote = match.liveOdds?.[0];
  const { homeTeam: home, awayTeam: away, league } = match;
  const money = quote && quote.homeWin > 1 && quote.awayWin > 1;

  return (
    <Card data-testid="bet-guide">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-lg"><BookOpen className="h-5 w-5 text-primary" />What these bets mean</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <dl className="space-y-4">
          <div>
            <dt className="font-semibold">Moneyline (ML)</dt>
            <dd className="text-muted-foreground">
              Pick who wins. The score doesn't matter.
              {money && [[away.name, quote.awayWin] as const, [home.name, quote.homeWin] as const].map(([name, price]) => (
                <span key={name} className="block">{name} {formatOdds(price)}: {payoutWords(price)}.</span>
              ))}
            </dd>
          </div>
          <div>
            <dt className="font-semibold">{spreadName(league)}</dt>
            <dd className="text-muted-foreground">
              {quote?.spread ? (
                <>
                  <span className="block">{away.name} {signed(quote.spread.awaySpread)}: {spreadWords(away.name, quote.spread.awaySpread, league)}</span>
                  <span className="block">{home.name} {signed(quote.spread.homeSpread)}: {spreadWords(home.name, quote.spread.homeSpread, league)}</span>
                </>
              ) : "The favorite has to win by more than the number shown. The underdog can lose by less than it, or win."}
            </dd>
          </div>
          <div>
            <dt className="font-semibold">{quote?.totals ? `Total (O/U ${quote.totals.total})` : "Total (over/under)"}</dt>
            <dd className="text-muted-foreground">
              {quote?.totals ? totalWords(quote.totals.total, league) : "Bet on whether both teams together score over or under the number shown."}
            </dd>
          </div>
          <div>
            <dt className="font-semibold">Fair price</dt>
            <dd className="text-muted-foreground">
              What a bet would pay with no sportsbook cut. We work it out from Pinnacle, one of the most accurate sportsbooks. Only a price above it makes money over time.
            </dd>
          </div>
          {match.openingOdds && (
            <div>
              <dt className="font-semibold">{match.openingOdds.isOpener ? "Opening" : "First saved"}</dt>
              <dd className="text-muted-foreground">
                {match.openingOdds.isOpener ? "The first price the sportsbook put out." : "The first price we recorded."} Compare it with the price now to see which way it has moved.
              </dd>
            </div>
          )}
        </dl>
        <GlossaryModal trigger={<Button variant="outline" className="min-h-[44px] w-full"><BookOpen className="mr-2 h-4 w-4" />All betting terms</Button>} />
      </CardContent>
    </Card>
  );
}
