import { AlertTriangle, Bell, Calculator, CalendarDays, Home, LucideIcon, MoreHorizontal, Scale, Settings, Ticket, TrendingUp, Trophy } from "lucide-react";

export interface NavItem {
  path: string;
  label: string;
  icon: LucideIcon;
}

/** Pages that share one button and show as tabs under the header. */
export const SECTIONS: Record<string, { path: string; label: string }[]> = {
  Edges: [
    { path: "/sharp-edges", label: "Sharp Edges" },
    { path: "/ai-predictions", label: "EdgeIQ Picks" },
  ],
  "My Bets": [
    { path: "/bet-history", label: "Bets" },
    { path: "/roi", label: "Results" },
    { path: "/bankroll", label: "Bankroll" },
  ],
};

export const MAIN_TABS: NavItem[] = [
  { path: "/", label: "Home", icon: Home },
  { path: "/sharp-edges", label: "Edges", icon: TrendingUp },
  { path: "/odds", label: "Odds", icon: Scale },
  { path: "/bet-history", label: "My Bets", icon: Ticket },
  { path: "/more", label: "More", icon: MoreHorizontal },
];

export const MORE_PAGES: (NavItem & { note: string })[] = [
  { path: "/games", label: "All Games", icon: CalendarDays, note: "Live, upcoming and finished" },
  { path: "/calculators", label: "Calculators", icon: Calculator, note: "Boosts, parlays and bet size" },
  { path: "/standings", label: "Standings", icon: Trophy, note: "Every league's table" },
  { path: "/injuries", label: "Injuries", icon: AlertTriangle, note: "Who's out" },
  { path: "/alerts", label: "Phone alerts", icon: Bell, note: "Good prices and bet results" },
  { path: "/settings", label: "Settings", icon: Settings, note: "Theme and odds format" },
];

export const sectionFor = (pathname: string) =>
  Object.entries(SECTIONS).find(([, pages]) => pages.some(p => p.path === pathname));

/** The main button to light up. Pages without one of their own belong to More; a game to none. */
export function activeTab(pathname: string): string | null {
  const section = sectionFor(pathname)?.[0];
  if (section) return section;
  const own = MAIN_TABS.find(t => t.path === pathname);
  if (own) return own.label;
  return pathname.startsWith("/game/") || pathname === "/auth" ? null : "More";
}
