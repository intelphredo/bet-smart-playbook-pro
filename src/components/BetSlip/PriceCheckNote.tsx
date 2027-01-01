import { useOddsFormat } from "@/contexts/OddsFormatContext";
import { useBankrollSettings } from "@/hooks/useBankrollSettings";
import { useOddsApi } from "@/hooks/useOddsApi";
import { BetSlipItem } from "@/types/betting";
import { checkPrice, parlayEvPercent, safeStakePercent, TYPICAL_KEEP } from "@/utils/betting/priceCheck";
import { toDecimalOdds } from "@/utils/betting/realOdds";

/** Says plainly whether a price is worth taking, and who pays more. */
export function PriceCheckNote({ item, onUseStake }: { item: BetSlipItem; onUseStake?: (amount: number) => void }) {
  const { matches, isLoading } = useOddsApi("ALL");
  const { formatOdds } = useOddsFormat();
  const { bankroll } = useBankrollSettings();
  const check = checkPrice(item, matches);
  if (!check) {
    return isLoading ? null : (
      <p className="text-xs text-muted-foreground">No recent Pinnacle price for this bet, so EdgeIQ can't tell if it's a good one.</p>
    );
  }
  const { evPercent: ev, better } = check;
  const percent = safeStakePercent(ev, toDecimalOdds(item.odds));
  const stake = bankroll ? Math.floor(bankroll * percent) / 100 : 0;
  return (
    <div className="space-y-1 rounded-md border p-2 text-xs" data-testid="price-check">
      <p className={ev > 0 ? "font-medium text-emerald-600 dark:text-emerald-400" : "font-medium text-amber-600 dark:text-amber-400"}>
        {ev > 0 ? `Good price: +$${ev.toFixed(2)} per $100 on average` : `Costs $${Math.abs(ev).toFixed(2)} per $100 on average`}
      </p>
      <p className="text-muted-foreground">
        Fair price {formatOdds(check.fairPrice)}.
        {better && ` ${better.book} pays ${formatOdds(better.price)}.`}
        {ev <= 0 && !better && " No listed book pays more right now."}
      </p>
      {stake >= 0.5 && onUseStake && (
        <button type="button" className="min-h-[32px] font-medium text-primary hover:underline" onClick={() => onUseStake(stake)}>
          Use ${stake.toFixed(2)} ({percent.toFixed(2)}% of your bankroll)
        </button>
      )}
      {percent > 0 && !bankroll && <p className="text-muted-foreground">Safe size: up to {percent.toFixed(2)}% of your bankroll.</p>}
    </div>
  );
}

/** The real cost of combining bets. */
export function ParlayCostNote({ items }: { items: BetSlipItem[] }) {
  const { matches } = useOddsApi("ALL");
  const ev = parlayEvPercent(items, items.map(i => checkPrice(i, matches)));
  return (
    <p className="text-xs text-muted-foreground" data-testid="parlay-cost">
      {ev !== null && (
        <span className={ev > 0 ? "font-medium text-foreground" : "font-medium text-amber-600 dark:text-amber-400"}>
          {ev > 0 ? `Worth about +$${ev.toFixed(2)} per $100 on average. ` : `Costs about $${Math.abs(ev).toFixed(2)} per $100 on average. `}
        </span>
      )}
      {(ev === null || ev <= 0) && `Sportsbooks keep about ${TYPICAL_KEEP.parlay}% of parlay money and ${TYPICAL_KEEP.single}% of single bets. Betting each leg alone is cheaper. `}
      To track a parlay, place it at your sportsbook and sync the screenshot.
    </p>
  );
}
