// Centralized live status detection for consistent behavior across all components

// Live status indicators - matches ESPN API states and internal status
export const LIVE_STATUSES = [
  "live", 
  "in_progress", 
  "in",
  // Basketball (NBA, NCAAB, WNBA)
  "1st half", "2nd half", "halftime", "end of 1st half", "end of 2nd half",
  "1st quarter", "2nd quarter", "3rd quarter", "4th quarter",
  "q1", "q2", "q3", "q4",
  // NFL/NCAAF
  "1st", "2nd", "3rd", "4th",
  // NHL
  "1st period", "2nd period", "3rd period",
  "p1", "p2", "p3",
  // Soccer
  "1h", "2h", "first half", "second half",
  // Overtime
  "ot", "ot1", "ot2", "ot3", "ot4", "ot5",
  "overtime", "extra time",
  // Generic
  "in progress"
];

const hasWholeWord = (text: string, phrase: string): boolean =>
  new RegExp(`(^|[^a-z0-9])${phrase}($|[^a-z0-9])`).test(text);

/**
 * Determines if a match is currently live based on its status string
 * Uses comprehensive matching against ESPN API states and internal status values
 */
export const isMatchLive = (status: string | undefined | null): boolean => {
  if (!status) return false;
  
  const s = status.toLowerCase().trim();
  
  // A finished game is never live. Checked first because "Final/OT" also
  // contains a live word.
  if (isMatchFinished(s)) return false;

  // Whole words only: "in" must not match "finished", and "ot" must not match
  // "not started". A bare "in" counts only when it is the entire status.
  return LIVE_STATUSES.some(liveStatus =>
    s === liveStatus || (liveStatus !== "in" && hasWholeWord(s, liveStatus))
  );
};

/**
 * Determines if a match has finished
 */
export const isMatchFinished = (status: string | undefined | null): boolean => {
  if (!status) return false;
  
  const s = status.toLowerCase().trim();
  
  return s === "finished" || 
         s === "final" || 
         s === "post" ||
         s.includes("final") ||
         s.includes("end of game") ||
         s.includes("full time") ||
         s.includes("game over");
};

/**
 * Label for a game that is over: "Final", or the reason it has no real result.
 * Never a leftover clock such as "Q4 12:00".
 */
export const finishedLabel = (period: string | undefined | null): string =>
  period && /final|postpone|cancel|suspend|abandon|forfeit/i.test(period) ? period : "Final";
