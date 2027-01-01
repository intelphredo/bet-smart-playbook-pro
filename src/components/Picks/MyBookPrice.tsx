import { useOddsFormat } from "@/contexts/OddsFormatContext";
import { useOddsApi } from "@/hooks/useOddsApi";
import { SavedPick } from "@/hooks/usePicks";
import { formatTimeWithZone } from "@/lib/appTime";
import { pickAtBooks } from "@/utils/betting/gameTake";
import { cn } from "@/lib/utils";

const MIN_EDGE = 2;

/** Whether an open pick is still worth betting at the sportsbooks this person uses. */
export function MyBookPrice({ pick, books }: { pick: SavedPick; books: string[] }) {
  const { matches, isLoading } = useOddsApi("ALL");
  const { formatOdds } = useOddsFormat();
  if (isLoading) return <p className="mt-2 text-xs text-muted-foreground">Checking your sportsbooks…</p>;

  const match = matches.find(m => m.id === pick.match_id);
  const offer = match && pickAtBooks(match, pick, books);
  const good = !!offer && offer.evPercent >= MIN_EDGE;
  return (
    <div className={cn("mt-3 rounded-md border p-2 text-xs", good && "border-emerald-500/40 bg-emerald-500/10")} data-testid="my-book-price">
      <p className={cn("font-semibold", good && "text-emerald-600 dark:text-emerald-400")}>
        {good ? "Good at your sportsbooks" : offer ? "Skip it at your sportsbooks" : "No recent price at your sportsbooks"}
      </p>
      {offer && (
        <p className="text-muted-foreground">
          Your best price: {offer.selection} {formatOdds(offer.price)} at {offer.book},{" "}
          {offer.evPercent >= 0 ? `worth +$${offer.evPercent.toFixed(2)}` : `costs $${Math.abs(offer.evPercent).toFixed(2)}`} per $100
          {offer.evPercent >= 0 && !good && " (too small to count on)"}. Checked {formatTimeWithZone(offer.quotedAt)}.
        </p>
      )}
    </div>
  );
}
