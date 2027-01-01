import AddToBetSlipButton from "@/components/BetSlip/AddToBetSlipButton";
import { useOddsFormat } from "@/contexts/OddsFormatContext";
import { APP_TIME_ZONE } from "@/lib/appTime";
import { cn } from "@/lib/utils";
import { PriceBoard } from "@/utils/betting/lineShopping";
import { Side } from "@/utils/betting/sharpLine";

export const startLabel = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { timeZone: APP_TIME_ZONE, weekday: "short", hour: "numeric", minute: "2-digit", timeZoneName: "short" });

/** "-3.5", "O 44.5" or nothing for a moneyline. */
function lineText(side: Side): string {
  if (side.line === undefined) return "";
  if (side.side === "over") return `O ${side.line}`;
  if (side.side === "under") return `U ${side.line}`;
  return side.line > 0 ? `+${side.line}` : `${side.line}`;
}

/** Every book's price on one game, with the best price on each side marked. */
export function PriceBoardCard({ board, title }: { board: PriceBoard; title?: string }) {
  const { formatOdds } = useOddsFormat();
  const { match, market, books, sharp, fair, best } = board;
  const headings = market === "total" ? ["Over", "Under"] : [match.awayTeam.name, match.homeTeam.name];

  const cell = (side: Side, isBest: boolean) => (
    <td className={cn("px-2 py-1.5 text-right font-mono text-sm tabular-nums", isBest && "font-semibold text-emerald-600 dark:text-emerald-400")}>
      {side.line !== undefined && <span className="mr-1.5 text-xs text-muted-foreground">{lineText(side)}</span>}
      {formatOdds(side.price)}
      {isBest && <span className="sr-only"> (best)</span>}
    </td>
  );

  return (
    <article className="rounded-lg border border-border/60 bg-card p-3" data-testid="price-board">
      {title ? <h3 className="text-sm font-semibold">{title}</h3> : (
        <>
          <h2 className="text-sm font-semibold">{match.awayTeam.name} @ {match.homeTeam.name}</h2>
          <p className="text-xs text-muted-foreground">{match.league} · {startLabel(match.startTime)}</p>
        </>
      )}

      <table className="mt-2 w-full table-fixed">
        <thead>
          <tr className="border-b text-xs text-muted-foreground">
            <th scope="col" className="w-[30%] py-1 text-left font-medium">Book</th>
            {headings.map(h => <th key={h} scope="col" className="truncate px-2 py-1 text-right font-medium" title={h}>{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {books.map(b => (
            <tr key={b.bookId} className="border-b border-border/40 last:border-0">
              <th scope="row" className="truncate py-1.5 text-left text-xs font-normal">{b.book}</th>
              {b.sides.map((side, i) => {
                const top = best[i];
                return <Cell key={side.side}>{cell(side, !!top && side.line === top.side.line && side.price === top.side.price)}</Cell>;
              })}
            </tr>
          ))}
          {sharp && (
            <tr className="border-t text-muted-foreground">
              <th scope="row" className="truncate py-1.5 text-left text-xs font-normal">Pinnacle fair</th>
              {sharp.map((side, i) => <Cell key={side.side}>{cell({ ...side, price: fair ? fair[i as 0 | 1] : side.price }, false)}</Cell>)}
            </tr>
          )}
        </tbody>
      </table>

      <div className="mt-3 grid grid-cols-2 gap-2">
        {best.map((b, i) => b && (
          <div key={i} className="min-w-0">
            <p className="mb-1 truncate text-[11px] text-muted-foreground" title={b.side.selection}>{b.side.selection} · {b.book}</p>
            <AddToBetSlipButton
              className="w-full"
              matchId={match.id}
              matchTitle={`${match.awayTeam.name} @ ${match.homeTeam.name}`}
              league={match.league}
              betType={market}
              selection={b.side.selection}
              odds={b.side.price}
              sportsbook={b.book}
              tracking={{
                side: b.side.side, line: b.side.line, oddsEventId: match.oddsEventId ?? match.id,
                homeTeam: match.homeTeam.name, awayTeam: match.awayTeam.name, startTime: match.startTime,
              }}
            />
          </div>
        ))}
      </div>
    </article>
  );
}

const Cell = ({ children }: { children: JSX.Element }) => children;
