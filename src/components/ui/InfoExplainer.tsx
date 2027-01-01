import { ReactNode } from "react";
import { BookOpen } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

/** Every betting term the app uses, in plain words. */
export const GLOSSARY: { title: string; terms: [name: string, meaning: string][] }[] = [
  {
    title: "Types of bet",
    terms: [
      ["Moneyline (ML)", "A bet on who wins. The score doesn't matter."],
      ["Spread", "The favorite must win by more than the number. At -7.5 they must win by 8 or more. The other side, +7.5, wins the bet by winning the game or losing by 7 or fewer. Hockey calls it the puck line, baseball the run line."],
      ["Total (over/under, O/U)", "A bet on both teams' points added together. Over 220.5 needs 221 or more. Under needs 220 or fewer."],
      ["Period, half and quarter bets", "The same bets, but only that part of the game counts."],
      ["Parlay", "Several bets joined into one. Every part must win. It pays more, but the sportsbook usually keeps a bigger share."],
      ["Push", "The result lands exactly on the number, so you get your money back."],
    ],
  },
  {
    title: "Prices",
    terms: [
      ["American odds", "-150 means you bet $150 to win $100. +130 means you bet $100 to win $130. Minus is usually the favorite."],
      ["The sportsbook's cut (vig, juice or margin)", "What the sportsbook builds into its prices. It's why two even sides are both -110 instead of +100."],
      ["Fair price", "What a bet would pay with no sportsbook cut."],
      ["Pinnacle", "A sportsbook known for very accurate prices. EdgeIQ removes its cut to find the fair price, then looks for US sportsbooks that pay more. You can't bet there from the US."],
      ["Opening and closing price", "The first price a sportsbook puts out, and the last one before the game starts. The closing price is usually the most accurate."],
      ["Line movement", "How a price or number has changed since it opened. Bets and news, such as an injury, move it."],
      ["Live odds", "Prices during the game. They change quickly, and the sportsbook's cut is often bigger."],
    ],
  },
  {
    title: "Is it a good bet?",
    terms: [
      ["Edge, or expected value (EV)", "What a bet is worth on average. +2% means about $2 gained per $100 bet over many bets. Any single bet can still lose."],
      ["Closing line value (CLV)", "Whether your price was better than the closing price. Beating it often is the best early sign that you're betting well."],
      ["Sharp", "A bettor or sportsbook known for being right about prices. 'Sharp edges' are prices better than the sharp one."],
      ["Arbitrage", "Betting both sides at different sportsbooks so that you profit either way. It's rare and small, and sportsbooks may limit you for it."],
      ["Middle", "Betting both sides at different numbers. If the result lands between them, both bets win."],
    ],
  },
  {
    title: "Your money",
    terms: [
      ["Bankroll", "The money you've set aside for betting and can afford to lose."],
      ["Unit (u)", "One standard bet. Results in units can be compared whatever the bet size."],
      ["Kelly", "A formula for how much to bet based on your edge. EdgeIQ uses a quarter of it, never above 1% of your bankroll, because an edge is only an estimate."],
      ["ROI", "Your profit for every $100 you've bet. 3% means $3."],
    ],
  },
];

export function GlossaryModal({ trigger }: { trigger?: ReactNode }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button variant="ghost" size="sm" className="gap-1.5" aria-label="Glossary">
            <BookOpen className="h-4 w-4" />
            <span className="hidden sm:inline">Glossary</span>
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[80vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Betting glossary</DialogTitle>
          <DialogDescription>The terms used in EdgeIQ, in plain words.</DialogDescription>
        </DialogHeader>
        {GLOSSARY.map(({ title, terms }) => (
          <section key={title}>
            <h3 className="mb-2 font-semibold text-primary">{title}</h3>
            <dl className="space-y-3 text-sm">
              {terms.map(([name, meaning]) => (
                <div key={name}>
                  <dt className="font-medium">{name}</dt>
                  <dd className="text-muted-foreground">{meaning}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </DialogContent>
    </Dialog>
  );
}
