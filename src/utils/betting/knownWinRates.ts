interface GradedPrediction {
  algorithm_id?: string | null;
  status: string;
  predicted_at: string;
  result_updated_at?: string | null;
}

type Record = { wins: number; total: number };

/** When a result was known. Falls back to a day after the pick for older rows. */
function settledTime(p: GradedPrediction): number {
  return p.result_updated_at ? Date.parse(p.result_updated_at) : Date.parse(p.predicted_at) + 24 * 60 * 60 * 1000;
}

/**
 * Win rates per algorithm as they stood at a moment in the past, so a backtest can't pick
 * the best performer using results that hadn't happened. Call with increasing times.
 */
export function createKnownWinRates(predictions: GradedPrediction[]) {
  const settled = [...predictions].sort((a, b) => settledTime(a) - settledTime(b));
  const stats = new Map<string, Record>();
  let next = 0;

  return (time: number): Map<string, Record> => {
    while (next < settled.length && settledTime(settled[next]) < time) {
      const p = settled[next++];
      const id = p.algorithm_id || "unknown";
      const record = stats.get(id) ?? { wins: 0, total: 0 };
      record.total++;
      if (p.status === "won") record.wins++;
      stats.set(id, record);
    }
    return stats;
  };
}
