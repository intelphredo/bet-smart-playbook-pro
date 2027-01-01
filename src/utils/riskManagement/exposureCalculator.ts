/**
 * Utilities for calculating risk exposure and generating warnings
 */

import { UserBet } from '@/types/betting';
import { RiskExposure, ExposureWarning } from '@/types/riskManagement';

interface ExposureConfig {
  bankroll: number;
  maxLeagueExposurePercent: number;
  maxSingleBetPercent: number;
  maxTotalExposurePercent: number;
}

const DEFAULT_CONFIG: ExposureConfig = {
  bankroll: 1000,
  maxLeagueExposurePercent: 10,
  maxSingleBetPercent: 2,
  maxTotalExposurePercent: 10,
};

export function calculateRiskExposure(
  openBets: UserBet[],
  config: Partial<ExposureConfig> = {}
): RiskExposure {
  const cfg = { ...DEFAULT_CONFIG, ...config };
  const warnings: ExposureWarning[] = [];
  
  // Calculate total exposure
  const totalExposure = openBets.reduce((sum, bet) => sum + bet.stake, 0);
  const exposurePercent = (totalExposure / cfg.bankroll) * 100;
  
  // Group by league
  const exposureByLeague: Record<string, { amount: number; count: number; percentage: number }> = {};
  for (const bet of openBets) {
    const league = bet.league || 'Unknown';
    if (!exposureByLeague[league]) {
      exposureByLeague[league] = { amount: 0, count: 0, percentage: 0 };
    }
    exposureByLeague[league].amount += bet.stake;
    exposureByLeague[league].count++;
  }
  // Calculate percentages
  for (const league of Object.keys(exposureByLeague)) {
    exposureByLeague[league].percentage = (exposureByLeague[league].amount / cfg.bankroll) * 100;
    
    // Check for over-exposure
    if (exposureByLeague[league].percentage > cfg.maxLeagueExposurePercent) {
      warnings.push({
        type: 'over_exposure_league',
        severity: exposureByLeague[league].percentage > cfg.maxLeagueExposurePercent * 1.5 ? 'danger' : 'warning',
        message: `${league} exposure is ${exposureByLeague[league].percentage.toFixed(1)}% of bankroll`,
        value: exposureByLeague[league].percentage,
        threshold: cfg.maxLeagueExposurePercent,
      });
    }
  }
  
  // Group by outcome type (home/away/over/under)
  const exposureByOutcome: Record<string, { amount: number; count: number; percentage: number }> = {};
  for (const bet of openBets) {
    const outcome = bet.bet_type || 'Unknown';
    if (!exposureByOutcome[outcome]) {
      exposureByOutcome[outcome] = { amount: 0, count: 0, percentage: 0 };
    }
    exposureByOutcome[outcome].amount += bet.stake;
    exposureByOutcome[outcome].count++;
  }
  for (const outcome of Object.keys(exposureByOutcome)) {
    exposureByOutcome[outcome].percentage = (exposureByOutcome[outcome].amount / cfg.bankroll) * 100;
  }
  
  // Group by bet type (moneyline/spread/total)
  const exposureByBetType: Record<string, { amount: number; count: number; percentage: number }> = {};
  for (const bet of openBets) {
    const betType = bet.selection?.includes('Spread') ? 'Spread' : 
                    bet.selection?.includes('Over') || bet.selection?.includes('Under') ? 'Total' : 'Moneyline';
    if (!exposureByBetType[betType]) {
      exposureByBetType[betType] = { amount: 0, count: 0, percentage: 0 };
    }
    exposureByBetType[betType].amount += bet.stake;
    exposureByBetType[betType].count++;
  }
  for (const betType of Object.keys(exposureByBetType)) {
    exposureByBetType[betType].percentage = (exposureByBetType[betType].amount / cfg.bankroll) * 100;
  }
  
  // Find largest single bet
  let largestSingleBet: RiskExposure['largestSingleBet'] = null;
  if (openBets.length > 0) {
    const largest = openBets.reduce((max, bet) => bet.stake > max.stake ? bet : max);
    const largestPercent = (largest.stake / cfg.bankroll) * 100;
    largestSingleBet = {
      matchTitle: largest.match_title,
      amount: largest.stake,
      percentage: largestPercent,
    };
    
    if (largestPercent > cfg.maxSingleBetPercent) {
      warnings.push({
        type: 'single_bet_too_large',
        severity: largestPercent > cfg.maxSingleBetPercent * 2 ? 'danger' : 'warning',
        message: `Largest bet is ${largestPercent.toFixed(1)}% of bankroll`,
        value: largestPercent,
        threshold: cfg.maxSingleBetPercent,
      });
    }
  }
  
  // Check total exposure
  if (exposurePercent > cfg.maxTotalExposurePercent) {
    warnings.push({
      type: 'total_exposure_high',
      severity: exposurePercent > cfg.maxTotalExposurePercent * 1.5 ? 'danger' : 'warning',
      message: `Total exposure is ${exposurePercent.toFixed(1)}% of bankroll`,
      value: exposurePercent,
      threshold: cfg.maxTotalExposurePercent,
    });
  }
  
  // Determine overall risk level
  const dangerCount = warnings.filter(w => w.severity === 'danger').length;
  const warningCount = warnings.filter(w => w.severity === 'warning').length;
  
  let riskLevel: RiskExposure['riskLevel'] = 'low';
  if (dangerCount >= 2 || exposurePercent > 40) {
    riskLevel = 'critical';
  } else if (dangerCount >= 1 || warningCount >= 2) {
    riskLevel = 'high';
  } else if (warningCount >= 1 || exposurePercent > 15) {
    riskLevel = 'moderate';
  }
  
  return {
    totalExposure,
    openBetsCount: openBets.length,
    exposureByLeague,
    exposureByOutcome,
    exposureByBetType,
    largestSingleBet,
    warnings,
    riskLevel,
  };
}
