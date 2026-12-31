import { ChevronDown } from "lucide-react";

/** Why Sharp Edges measures every price against Pinnacle. */
export function PinnacleExplainer() {
  return (
    <details className="group mb-5 rounded-lg border bg-card p-4 text-sm" data-testid="pinnacle-explainer">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-semibold [&::-webkit-details-marker]:hidden">
        What is Pinnacle, and why compare to it?
        <ChevronDown className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="mt-3 max-w-2xl space-y-3 text-muted-foreground">
        <p>
          Pinnacle is an online sportsbook known for a small margin, high bet limits and taking bets from
          winning players. Skilled bettors move its prices, so they are widely used as the best public
          estimate of the real odds. Books that work this way are called sharp.
        </p>
        <p>
          FanDuel, DraftKings and similar books can be slower to move. When one of them pays more than
          Pinnacle's fair price, that gap is the edge shown here.
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li><span className="font-medium text-foreground">Pinnacle:</span> the price it is offering now.</li>
          <li><span className="font-medium text-foreground">Fair price:</span> that price with Pinnacle's margin removed.</li>
          <li><span className="font-medium text-foreground">EV:</span> estimated profit per $100 bet if the fair price is right.</li>
        </ul>
        <p>
          You can't bet at Pinnacle from the US. It is only a reference here. It can be wrong, and prices
          can change before you bet.
        </p>
      </div>
    </details>
  );
}
