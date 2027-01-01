import { UserBet } from '@/types/betting';
import { startOfWeek, endOfWeek, subWeeks, isWithinInterval, format, parseISO } from '@/lib/appTime';
import { toDecimalOdds } from './realOdds';

export interface WeeklyStats {
  totalBets: number;
  wins: number;
  losses: number;
  pushes: number;
  pending: number;
  winRate: number;
  totalStaked: number;
  totalProfit: number;
  roi: number;
  avgCLV: number | null;
  dailyProfits: { day: string; profit: number; cumulative: number }[];
}

export interface RankedBet {
  bet: UserBet;
  rank: number;
  highlights: string[];
}

export interface LeagueStats {
  league: string;
  totalBets: number;
  wins: number;
  losses: number;
  winRate: number;
  profit: number;
}

export interface BetTypeStats {
  betType: string;
  totalBets: number;
  wins: number;
  losses: number;
  winRate: number;
  profit: number;
}

export interface OddsRangeStats {
  range: string;
  min: number;
  max: number;
  totalBets: number;
  wins: number;
  losses: number;
  winRate: number;
  profit: number;
}

export interface DayStats {
  day: string;
  totalBets: number;
  wins: number;
  losses: number;
  winRate: number;
  profit: number;
}

// Get bets for a specific week (0 = current week, 1 = last week, etc.)
export function getWeekBets(bets: UserBet[], weekOffset: number = 0): UserBet[] {
  const now = new Date();
  const targetWeekStart = startOfWeek(subWeeks(now, weekOffset), { weekStartsOn: 1 });
  const targetWeekEnd = endOfWeek(subWeeks(now, weekOffset), { weekStartsOn: 1 });

  return bets.filter((bet) => {
    const betDate = parseISO(bet.placed_at);
    return isWithinInterval(betDate, { start: targetWeekStart, end: targetWeekEnd });
  });
}

// Calculate weekly stats from bets
export function calculateWeeklyStats(bets: UserBet[]): WeeklyStats {
  const settledBets = bets.filter((b) => b.status !== 'pending' && b.status !== 'cancelled');
  const wins = settledBets.filter((b) => b.status === 'won').length;
  const losses = settledBets.filter((b) => b.status === 'lost').length;
  const pushes = settledBets.filter((b) => b.status === 'push').length;
  const pending = bets.filter((b) => b.status === 'pending').length;

  const totalStaked = settledBets.reduce((sum, b) => sum + b.stake, 0);
  const totalProfit = settledBets.reduce((sum, b) => sum + (b.result_profit || 0), 0);
  const winRate = wins + losses > 0 ? (wins / (wins + losses)) * 100 : 0;
  const roi = totalStaked > 0 ? (totalProfit / totalStaked) * 100 : 0;

  const betsWithCLV = bets.filter((b) => b.clv_percentage !== undefined && b.clv_percentage !== null);
  const avgCLV = betsWithCLV.length > 0
    ? betsWithCLV.reduce((sum, b) => sum + (b.clv_percentage || 0), 0) / betsWithCLV.length
    : null;

  // Calculate daily profits
  const dailyProfits = calculateDailyProfits(settledBets);

  return {
    totalBets: bets.length,
    wins,
    losses,
    pushes,
    pending,
    winRate,
    totalStaked,
    totalProfit,
    roi,
    avgCLV,
    dailyProfits,
  };
}

function calculateDailyProfits(bets: UserBet[]): { day: string; profit: number; cumulative: number }[] {
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const profitsByDay: Record<string, number> = {};

  days.forEach((d) => (profitsByDay[d] = 0));

  bets.forEach((bet) => {
    if (bet.settled_at) {
      const dayName = format(parseISO(bet.settled_at), 'EEE');
      if (profitsByDay[dayName] !== undefined) {
        profitsByDay[dayName] += bet.result_profit || 0;
      }
    }
  });

  let cumulative = 0;
  return days.map((day) => {
    cumulative += profitsByDay[day];
    return { day, profit: profitsByDay[day], cumulative };
  });
}

// Get best performing bets
export function getBestPicks(bets: UserBet[], limit: number = 3): RankedBet[] {
  const wonBets = bets.filter((b) => b.status === 'won' && b.result_profit !== undefined);

  return wonBets
    .sort((a, b) => (b.result_profit || 0) - (a.result_profit || 0))
    .slice(0, limit)
    .map((bet, index) => {
      const highlights: string[] = [];

      if ((bet.result_profit || 0) > 50) {
        highlights.push('Big Win');
      }
      if (bet.clv_percentage && bet.clv_percentage > 2) {
        highlights.push('Beat Closing Line');
      }
      if (toDecimalOdds(bet.odds_at_placement) >= 2.5) {
        highlights.push('Underdog Hit');
      }

      return { bet, rank: index + 1, highlights };
    });
}

// Breakdown by league
export function getLeagueBreakdown(bets: UserBet[]): LeagueStats[] {
  const leagueMap = new Map<string, UserBet[]>();

  bets.forEach((bet) => {
    const league = bet.league || 'Unknown';
    if (!leagueMap.has(league)) {
      leagueMap.set(league, []);
    }
    leagueMap.get(league)!.push(bet);
  });

  return Array.from(leagueMap.entries()).map(([league, leagueBets]) => {
    const settled = leagueBets.filter((b) => b.status !== 'pending' && b.status !== 'cancelled');
    const wins = settled.filter((b) => b.status === 'won').length;
    const losses = settled.filter((b) => b.status === 'lost').length;
    const profit = settled.reduce((sum, b) => sum + (b.result_profit || 0), 0);

    return {
      league,
      totalBets: leagueBets.length,
      wins,
      losses,
      winRate: wins + losses > 0 ? (wins / (wins + losses)) * 100 : 0,
      profit,
    };
  }).sort((a, b) => b.profit - a.profit);
}

// Breakdown by bet type
export function getBetTypeBreakdown(bets: UserBet[]): BetTypeStats[] {
  const typeMap = new Map<string, UserBet[]>();

  bets.forEach((bet) => {
    const betType = bet.bet_type;
    if (!typeMap.has(betType)) {
      typeMap.set(betType, []);
    }
    typeMap.get(betType)!.push(bet);
  });

  return Array.from(typeMap.entries()).map(([betType, typeBets]) => {
    const settled = typeBets.filter((b) => b.status !== 'pending' && b.status !== 'cancelled');
    const wins = settled.filter((b) => b.status === 'won').length;
    const losses = settled.filter((b) => b.status === 'lost').length;
    const profit = settled.reduce((sum, b) => sum + (b.result_profit || 0), 0);

    return {
      betType,
      totalBets: typeBets.length,
      wins,
      losses,
      winRate: wins + losses > 0 ? (wins / (wins + losses)) * 100 : 0,
      profit,
    };
  }).sort((a, b) => b.profit - a.profit);
}

// Breakdown by odds range
export function getOddsRangeBreakdown(bets: UserBet[]): OddsRangeStats[] {
  const ranges = [
    { range: 'Heavy Favorites', min: 1.01, max: 1.5 },
    { range: 'Favorites', min: 1.5, max: 2.0 },
    { range: 'Even Money', min: 2.0, max: 2.5 },
    { range: 'Slight Underdogs', min: 2.5, max: 3.5 },
    { range: 'Underdogs', min: 3.5, max: Infinity },
  ];

  return ranges.map(({ range, min, max }) => {
    const rangeBets = bets.filter(
      (b) => toDecimalOdds(b.odds_at_placement) >= min && toDecimalOdds(b.odds_at_placement) < max
    );
    const settled = rangeBets.filter((b) => b.status !== 'pending' && b.status !== 'cancelled');
    const wins = settled.filter((b) => b.status === 'won').length;
    const losses = settled.filter((b) => b.status === 'lost').length;
    const profit = settled.reduce((sum, b) => sum + (b.result_profit || 0), 0);

    return {
      range,
      min,
      max,
      totalBets: rangeBets.length,
      wins,
      losses,
      winRate: wins + losses > 0 ? (wins / (wins + losses)) * 100 : 0,
      profit,
    };
  }).filter((r) => r.totalBets > 0);
}

// Breakdown by day of week
export function getDayBreakdown(bets: UserBet[]): DayStats[] {
  const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const dayMap = new Map<string, UserBet[]>();

  days.forEach((d) => dayMap.set(d, []));

  bets.forEach((bet) => {
    const dayName = format(parseISO(bet.placed_at), 'EEEE');
    if (dayMap.has(dayName)) {
      dayMap.get(dayName)!.push(bet);
    }
  });

  return days.map((day) => {
    const dayBets = dayMap.get(day) || [];
    const settled = dayBets.filter((b) => b.status !== 'pending' && b.status !== 'cancelled');
    const wins = settled.filter((b) => b.status === 'won').length;
    const losses = settled.filter((b) => b.status === 'lost').length;
    const profit = settled.reduce((sum, b) => sum + (b.result_profit || 0), 0);

    return {
      day,
      totalBets: dayBets.length,
      wins,
      losses,
      winRate: wins + losses > 0 ? (wins / (wins + losses)) * 100 : 0,
      profit,
    };
  }).filter((d) => d.totalBets > 0);
}
