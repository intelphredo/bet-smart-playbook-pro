/** Sportsbooks in the odds feed that people can bet at. Same keys as the fetch-odds function. */
export const SPORTSBOOKS = [
  { id: "fanduel", name: "FanDuel" },
  { id: "draftkings", name: "DraftKings" },
  { id: "betmgm", name: "BetMGM" },
  { id: "williamhill_us", name: "Caesars" },
  { id: "fanatics", name: "Fanatics" },
  { id: "betrivers", name: "BetRivers" },
  { id: "espnbet", name: "theScore Bet" },
  { id: "hardrockbet", name: "Hard Rock Bet" },
  { id: "ballybet", name: "Bally Bet" },
] as const;

/** Known ids only, in the standard order. Accepts ids or names, which Settings used to save. */
export function toBookIds(saved: unknown): string[] {
  if (!Array.isArray(saved)) return [];
  return SPORTSBOOKS.filter(b => saved.includes(b.id) || saved.includes(b.name)).map(b => b.id);
}

/** What the filter button says. */
export function booksLabel(ids: string[]): string {
  if (ids.length === 0 || ids.length === SPORTSBOOKS.length) return "All sportsbooks";
  if (ids.length === 1) return SPORTSBOOKS.find(b => b.id === ids[0])?.name ?? "1 sportsbook";
  return `${ids.length} sportsbooks`;
}
