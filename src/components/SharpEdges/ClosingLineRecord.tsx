import { useBetSlip } from "@/components/BetSlip/BetSlipContext";
import { summarizeClosingLine } from "@/utils/betting/closingLineRecord";

/** How the user's own tracked bets compare with Pinnacle's closing price. */
export function ClosingLineRecord() {
  const { bets } = useBetSlip();
  const record = summarizeClosingLine(bets);
  if (record.tracked === 0) {
    return (
      <p className="mb-5 rounded-lg border p-4 text-sm text-muted-foreground">
        Track bets to see whether you beat Pinnacle's closing price. Over a few hundred bets, that tells you
        more about your edge than wins and losses do.
      </p>
    );
  }
  return (
    <div className="mb-5 rounded-lg border p-4">
      <h2 className="text-sm font-semibold">Your closing line record</h2>
      <dl className="mt-2 flex flex-wrap gap-x-8 gap-y-2 text-sm">
        <div>
          <dt className="text-xs text-muted-foreground">Tracked bets</dt>
          <dd className="font-mono">{record.tracked}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Average edge at close</dt>
          <dd className="font-mono">
            {record.averageClv === null ? "None yet" : `${record.averageClv > 0 ? "+" : ""}${record.averageClv.toFixed(1)}%`}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Beat the close</dt>
          <dd className="font-mono">{record.compared === 0 ? "None yet" : `${record.beat} of ${record.compared}`}</dd>
        </div>
      </dl>
      <p className="mt-2 text-xs text-muted-foreground">
        {record.lineMoved > 0 && `Spread or total moved on ${record.lineMoved}: better number on ${record.betterNumber}. `}
        {record.compared < 200 && "Fewer than 200 compared bets is too few to judge."}
      </p>
    </div>
  );
}
