import { kellyFractionAt, toDecimalOdds } from "@/utils/betting/realOdds";
import { createKnownWinRates } from "@/utils/betting/knownWinRates";
import { useQuery } from '@tanstack/react-query';
import { getAlgorithmNameFromId } from '@/utils/predictions/algorithms';
import { subDays, startOfDay, format, parseISO } from '@/lib/appTime';
import { fetchAllPredictions } from '@/utils/fetchAllPredictions';
import { SituationalFiltersState } from '@/components/Backtest/SituationalFilters';

export type BacktestStrategy = 
  | 'all_agree'           // Only bet when all 3 algorithms agree
  | 'majority_agree'      // Bet when 2+ algorithms agree (follow majority)
  | 'highest_confidence'  // Follow the algorithm with highest confidence
  | 'best_performer'      // Follow the algorithm with best historical win rate
  | 'ml_power_index'      // Always follow ML Power Index
  | 'value_pick_finder'   // Always follow Value Pick Finder
  | 'statistical_edge';   // Always follow Statistical Edge

export interface BacktestConfig {
  strategy: BacktestStrategy;
  startingBankroll: number;
  stakeType: 'flat' | 'percentage' | 'kelly';
  stakeAmount: number; // Either flat amount or percentage of bankroll
  minConfidence: number; // Minimum confidence to place bet (0-100)
  days: number;
  league?: string;
  situationalFilters?: SituationalFiltersState;
}

export interface BacktestResult {
  totalBets: number;
  wins: number;
  losses: number;
  winRate: number;
  totalProfit: number;
  roi: number;
  finalBankroll: number;
  maxDrawdown: number;
  maxDrawdownPct: number;
  bestDay: { date: string; profit: number };
  worstDay: { date: string; profit: number };
  longestWinStreak: number;
  longestLoseStreak: number;
  avgBetSize: number;
  profitByDay: { date: string; profit: number; cumulative: number; bankroll: number }[];
  betHistory: BacktestBet[];
  /** Bets priced from the odds saved with the pick rather than an assumed -110 */
  betsWithRealPrice: number;
  filtersApplied: {
    homeAwayFilter: string;
    excludeBackToBack: boolean;
    minAlgorithmsAgreeing: number;
    skippedByFilters: number;
  };
}

export interface BacktestBet {
  date: string;
  matchTitle: string;
  league: string;
  prediction: string;
  confidence: number;
  stake: number;
  odds: number;
  result: 'won' | 'lost';
  profit: number;
  bankrollAfter: number;
  strategy: string;
  algorithmsAgreed: number;
  isHomePick?: boolean;
}

interface UseBacktestSimulatorOptions extends BacktestConfig {}

export function useBacktestSimulator(options: UseBacktestSimulatorOptions) {
  const { 
    strategy, 
    startingBankroll, 
    stakeType, 
    stakeAmount, 
    minConfidence,
    days, 
    league,
    situationalFilters
  } = options;

  return useQuery({
    queryKey: ['backtestSimulator', strategy, startingBankroll, stakeType, stakeAmount, minConfidence, days, league, situationalFilters],
    queryFn: async (): Promise<BacktestResult> => {
      const startDate = startOfDay(subDays(new Date(), days)).toISOString();
      let skippedByFilters = 0;

      // Fetch all settled predictions with pagination
      const preds = await fetchAllPredictions({
        startDate,
        league,
        statuses: ['won', 'lost'],
        excludeNullPrediction: true,
        ascending: true,
      });

      // Group predictions by match
      const matchPredictions = new Map<string, typeof preds>();
      for (const pred of preds) {
        if (!matchPredictions.has(pred.match_id)) {
          matchPredictions.set(pred.match_id, []);
        }
        matchPredictions.get(pred.match_id)!.push(pred);
      }

      const winRatesAt = createKnownWinRates(preds);

      // Simulate betting
      let bankroll = startingBankroll;
      let totalStaked = 0;
      let betsWithRealPrice = 0;
      const betHistory: BacktestBet[] = [];
      const profitByDayMap = new Map<string, { profit: number; bets: number }>();
      let peakBankroll = startingBankroll;
      let maxDrawdown = 0;
      let maxDrawdownPct = 0;
      let currentWinStreak = 0;
      let currentLoseStreak = 0;
      let longestWinStreak = 0;
      let longestLoseStreak = 0;

      // Sort matches by date
      const sortedMatches = Array.from(matchPredictions.entries())
        .sort((a, b) => {
          const dateA = new Date(a[1][0].predicted_at).getTime();
          const dateB = new Date(b[1][0].predicted_at).getTime();
          return dateA - dateB;
        });

      for (const [, matchPreds] of sortedMatches) {
        const algorithmStats = winRatesAt(new Date(matchPreds[0].predicted_at).getTime());

        // Determine which bet to place based on strategy
        let selectedPred: typeof preds[0] | null = null;
        let algorithmsAgreed = 0;

        // Count prediction agreements
        const predictionCounts = new Map<string, typeof preds>();
        for (const pred of matchPreds) {
          const p = pred.prediction || '';
          if (!predictionCounts.has(p)) {
            predictionCounts.set(p, []);
          }
          predictionCounts.get(p)!.push(pred);
        }

        const maxAgreement = Math.max(...Array.from(predictionCounts.values()).map(v => v.length));
        const majorityPrediction = Array.from(predictionCounts.entries())
          .find(([, preds]) => preds.length === maxAgreement)?.[0];

        switch (strategy) {
          case 'all_agree':
            if (matchPreds.length >= 3 && maxAgreement === matchPreds.length) {
              selectedPred = matchPreds.reduce((best, curr) => 
                (curr.confidence || 0) > (best.confidence || 0) ? curr : best
              );
              algorithmsAgreed = matchPreds.length;
            }
            break;

          case 'majority_agree':
            if (maxAgreement >= 2 && majorityPrediction) {
              const agreeing = predictionCounts.get(majorityPrediction)!;
              selectedPred = agreeing.reduce((best, curr) => 
                (curr.confidence || 0) > (best.confidence || 0) ? curr : best
              );
              algorithmsAgreed = agreeing.length;
            }
            break;

          case 'highest_confidence':
            selectedPred = matchPreds.reduce((best, curr) => 
              (curr.confidence || 0) > (best.confidence || 0) ? curr : best
            );
            algorithmsAgreed = (predictionCounts.get(selectedPred?.prediction || '') ?? []).length || 1;
            break;

          case 'best_performer':
            // Find the prediction from the algorithm with best historical win rate
            let bestWinRate = 0;
            for (const pred of matchPreds) {
              const stats = algorithmStats.get(pred.algorithm_id || 'unknown');
              if (stats && stats.total > 0) {
                const winRate = stats.wins / stats.total;
                if (winRate > bestWinRate) {
                  bestWinRate = winRate;
                  selectedPred = pred;
                }
              }
            }
            if (selectedPred) {
              algorithmsAgreed = (predictionCounts.get(selectedPred.prediction || '') ?? []).length || 1;
            }
            break;

          case 'ml_power_index':
          case 'value_pick_finder':
          case 'statistical_edge':
            const targetName = strategy === 'ml_power_index' ? 'ML Power Index' :
                              strategy === 'value_pick_finder' ? 'Value Pick Finder' : 'Statistical Edge';
            selectedPred = matchPreds.find(p => 
              getAlgorithmNameFromId(p.algorithm_id || '') === targetName
            ) || null;
            if (selectedPred) {
              algorithmsAgreed = (predictionCounts.get(selectedPred.prediction || '') ?? []).length || 1;
            }
            break;
        }

        // Skip if no valid prediction or below min confidence
        if (!selectedPred || (selectedPred.confidence || 0) < minConfidence) {
          continue;
        }

        // ====== SITUATIONAL FILTERS ======
        // Determine if this is a home or away pick based on prediction text
        const predText = (selectedPred.prediction || '').toLowerCase();
        const homeTeam = (selectedPred.home_team || '').toLowerCase();
        const awayTeam = (selectedPred.away_team || '').toLowerCase();
        const isHomePick = predText.includes('home') || 
                          (homeTeam && predText.includes(homeTeam.split(' ').pop() || ''));
        const isAwayPick = predText.includes('away') || 
                          (awayTeam && predText.includes(awayTeam.split(' ').pop() || ''));

        // Apply Home/Away filter
        if (situationalFilters?.homeAwayFilter === 'home' && !isHomePick) {
          skippedByFilters++;
          continue;
        }
        if (situationalFilters?.homeAwayFilter === 'away' && !isAwayPick) {
          skippedByFilters++;
          continue;
        }

        // Apply minimum algorithms agreeing filter
        if (situationalFilters?.minAlgorithmsAgreeing && situationalFilters.minAlgorithmsAgreeing > 1) {
          if (algorithmsAgreed < situationalFilters.minAlgorithmsAgreeing) {
            skippedByFilters++;
            continue;
          }
        }

        // Skip teams that also appear in another prediction within 24 hours
        if (situationalFilters?.excludeBackToBack) {
          // Check if there's another prediction for the same home/away team within 24 hours
          const predDate = new Date(selectedPred.predicted_at).getTime();
          const isBackToBack = Array.from(matchPredictions.values()).some(otherPreds => {
            const otherPred = otherPreds[0];
            if (otherPred.match_id === selectedPred.match_id) return false;
            const otherDate = new Date(otherPred.predicted_at).getTime();
            const hoursDiff = Math.abs(predDate - otherDate) / (1000 * 60 * 60);
            const sameTeamInvolved = 
              (otherPred.home_team === selectedPred.home_team) ||
              (otherPred.away_team === selectedPred.away_team) ||
              (otherPred.home_team === selectedPred.away_team) ||
              (otherPred.away_team === selectedPred.home_team);
            return hoursDiff <= 24 && sameTeamInvolved;
          });
          if (isBackToBack) {
            skippedByFilters++;
            continue;
          }
        }

        // Older picks have no saved price, so they fall back to -110
        const odds = selectedPred.odds_at_prediction ?? -110;

        // Calculate stake
        let stake = 0;
        switch (stakeType) {
          case 'flat':
            stake = Math.min(stakeAmount, bankroll);
            break;
          case 'percentage':
            stake = Math.min(bankroll * (stakeAmount / 100), bankroll);
            break;
          case 'kelly':
            // Simplified Kelly: confidence-based fraction
            const confidence = (selectedPred.confidence || 50) / 100;
            stake = Math.min(bankroll * kellyFractionAt(confidence, odds) * (stakeAmount / 100), bankroll * 0.25); // Cap at 25%
            break;
        }

        if (stake <= 0 || stake > bankroll) continue;
        if (selectedPred.odds_at_prediction) betsWithRealPrice++;

        const isWin = selectedPred.status === 'won';
        const profit = isWin ? stake * (toDecimalOdds(odds) - 1) : -stake;

        bankroll += profit;
        totalStaked += stake;

        // Track peak and drawdown
        if (bankroll > peakBankroll) {
          peakBankroll = bankroll;
        }
        const drawdown = peakBankroll - bankroll;
        if (drawdown > maxDrawdown) {
          maxDrawdown = drawdown;
          maxDrawdownPct = (drawdown / peakBankroll) * 100;
        }

        // Track streaks
        if (isWin) {
          currentWinStreak++;
          currentLoseStreak = 0;
          if (currentWinStreak > longestWinStreak) longestWinStreak = currentWinStreak;
        } else {
          currentLoseStreak++;
          currentWinStreak = 0;
          if (currentLoseStreak > longestLoseStreak) longestLoseStreak = currentLoseStreak;
        }

        // Track daily P/L
        const betDate = format(parseISO(selectedPred.predicted_at), 'yyyy-MM-dd');
        if (!profitByDayMap.has(betDate)) {
          profitByDayMap.set(betDate, { profit: 0, bets: 0 });
        }
        const dayStats = profitByDayMap.get(betDate)!;
        dayStats.profit += profit;
        dayStats.bets++;

        betHistory.push({
          date: format(parseISO(selectedPred.predicted_at), 'MMM d, yyyy'),
          matchTitle: selectedPred.match_title || 'Unknown',
          league: selectedPred.league || 'Unknown',
          prediction: selectedPred.prediction || '',
          confidence: selectedPred.confidence || 0,
          stake,
          odds,
          result: isWin ? 'won' : 'lost',
          profit,
          bankrollAfter: bankroll,
          strategy: getStrategyDisplayName(strategy),
          algorithmsAgreed,
        });
      }

      // Build profit by day array
      const sortedDays = Array.from(profitByDayMap.entries())
        .sort((a, b) => a[0].localeCompare(b[0]));
      
      let cumulative = 0;
      let runningBankroll = startingBankroll;
      const profitByDay = sortedDays.map(([date, stats]) => {
        cumulative += stats.profit;
        runningBankroll += stats.profit;
        return {
          date: format(parseISO(date), 'MMM d'),
          profit: stats.profit,
          cumulative,
          bankroll: runningBankroll,
        };
      });

      // Find best and worst days
      let bestDayEntry = { date: 'N/A', profit: 0 };
      let worstDayEntry = { date: 'N/A', profit: 0 };
      
      if (sortedDays.length > 0) {
        const best = sortedDays.reduce((best, curr) => curr[1].profit > best[1].profit ? curr : best);
        const worst = sortedDays.reduce((worst, curr) => curr[1].profit < worst[1].profit ? curr : worst);
        bestDayEntry = { date: format(parseISO(best[0]), 'MMM d'), profit: best[1].profit };
        worstDayEntry = { date: format(parseISO(worst[0]), 'MMM d'), profit: worst[1].profit };
      }

      const wins = betHistory.filter(b => b.result === 'won').length;
      const losses = betHistory.filter(b => b.result === 'lost').length;
      const totalBets = wins + losses;
      const totalProfit = bankroll - startingBankroll;

      return {
        totalBets,
        wins,
        losses,
        winRate: totalBets > 0 ? (wins / totalBets) * 100 : 0,
        totalProfit,
        roi: totalStaked > 0 ? (totalProfit / totalStaked) * 100 : 0,
        finalBankroll: bankroll,
        maxDrawdown,
        maxDrawdownPct,
        bestDay: bestDayEntry,
        worstDay: worstDayEntry,
        longestWinStreak,
        longestLoseStreak,
        avgBetSize: totalBets > 0 ? totalStaked / totalBets : 0,
        profitByDay,
        betHistory,
        betsWithRealPrice,
        filtersApplied: {
          homeAwayFilter: situationalFilters?.homeAwayFilter || 'all',
          excludeBackToBack: situationalFilters?.excludeBackToBack || false,
          minAlgorithmsAgreeing: situationalFilters?.minAlgorithmsAgreeing || 1,
          skippedByFilters,
        },
      };
    },
    staleTime: 60000,
  });
}

export function getStrategyDisplayName(strategy: BacktestStrategy): string {
  switch (strategy) {
    case 'all_agree': return 'All 3 Agree';
    case 'majority_agree': return '2+ Agree (Majority)';
    case 'highest_confidence': return 'Highest Confidence';
    case 'best_performer': return 'Best Performer';
    case 'ml_power_index': return 'ML Power Index';
    case 'value_pick_finder': return 'Value Pick Finder';
    case 'statistical_edge': return 'Statistical Edge';
    default: return 'Unknown';
  }
}

export function getStrategyDescription(strategy: BacktestStrategy): string {
  switch (strategy) {
    case 'all_agree': return 'Only bet when all 3 algorithms agree on the same prediction. Most conservative.';
    case 'majority_agree': return 'Bet when at least 2 algorithms agree. Balanced approach with more opportunities.';
    case 'highest_confidence': return 'Always follow the algorithm with the highest confidence for each match.';
    case 'best_performer': return 'Follow the algorithm with the best historical win rate.';
    case 'ml_power_index': return 'Always follow ML Power Index predictions.';
    case 'value_pick_finder': return 'Always follow Value Pick Finder predictions.';
    case 'statistical_edge': return 'Always follow Statistical Edge predictions.';
    default: return '';
  }
}
