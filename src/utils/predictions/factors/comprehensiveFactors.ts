/**
 * Prediction factors built only from data the app actually has: home field, season
 * record, recent results and the ESPN injury report. Rest, travel, head-to-head and
 * coaching need feeds that aren't connected, so they are left out rather than guessed.
 */

import { Match, Team, League } from "@/types/sports";
import { 
  getMatchInjuryData, 
  calculateInjuryImpactFromReport,
  MatchInjuryData 
} from "@/services/injuryDataService";

export interface PredictionFactor {
  name: string;
  impact: number; // -20 to +20 scale (positive = favors home)
  confidence: number; // How confident we are in this factor (0-100)
  description: string;
  favoredTeam: 'home' | 'away' | 'neutral';
}

export interface ComprehensiveAnalysis {
  factors: PredictionFactor[];
  totalImpact: number;
  confidenceBoost: number;
  reasoning: string[];
  primaryFactor: string;
  riskLevel: 'low' | 'medium' | 'high';
}

/** Used until the injury report loads, or when it can't be loaded. */
export function injuriesUnknown(): PredictionFactor {
  return {
    name: 'Injuries',
    impact: 0,
    confidence: 0,
    description: 'Injury report not loaded',
    favoredTeam: 'neutral'
  };
}

/**
 * Analyze injury impact using real ESPN data (async)
 */
export async function analyzeInjuriesAsync(match: Match): Promise<PredictionFactor> {
  try {
    const injuryData = await getMatchInjuryData(
      match.league,
      match.homeTeam.name,
      match.awayTeam.name
    );
    
    const homeImpact = calculateInjuryImpactFromReport(injuryData.homeTeam);
    const awayImpact = calculateInjuryImpactFromReport(injuryData.awayTeam);
    const differential = awayImpact - homeImpact;
    
    let description = injuryData.summary;
    let favoredTeam: 'home' | 'away' | 'neutral' = 'neutral';
    
    // Add key player info to description
    if (injuryData.homeTeam.keyPlayersOut.length > 0 || injuryData.awayTeam.keyPlayersOut.length > 0) {
      const outPlayers: string[] = [];
      if (injuryData.homeTeam.keyPlayersOut.length > 0) {
        outPlayers.push(`${match.homeTeam.shortName}: ${injuryData.homeTeam.keyPlayersOut.slice(0, 2).join(', ')} OUT`);
      }
      if (injuryData.awayTeam.keyPlayersOut.length > 0) {
        outPlayers.push(`${match.awayTeam.shortName}: ${injuryData.awayTeam.keyPlayersOut.slice(0, 2).join(', ')} OUT`);
      }
      if (outPlayers.length > 0) {
        description = outPlayers.join('; ');
      }
    }
    
    if (differential > 3) favoredTeam = 'home';
    else if (differential < -3) favoredTeam = 'away';
    
    // Higher confidence when we have real data
    const hasRealData = injuryData.homeTeam.injuries.length > 0 || injuryData.awayTeam.injuries.length > 0;
    
    return {
      name: 'Injuries',
      impact: Math.max(-15, Math.min(15, differential)),
      confidence: hasRealData ? 85 : 60,
      description: description || 'No significant injury reports',
      favoredTeam
    };
  } catch (error) {
    console.error('Error fetching injury data:', error);
    return injuriesUnknown();
  }
}

/**
 * Analyze home court/field advantage with league-specific adjustments
 */
export function analyzeHomeAdvantage(match: Match): PredictionFactor {
  const baseAdvantage = getLeagueHomeAdvantage(match.league);
  
  // Adjust based on team's home record
  const homeRecordBonus = analyzeHomeRecord(match.homeTeam);
  const awayRecordPenalty = analyzeAwayRecord(match.awayTeam);
  
  const totalAdvantage = baseAdvantage + homeRecordBonus - awayRecordPenalty;
  
  let description = '';
  if (totalAdvantage > 8) {
    description = `${match.homeTeam.shortName} is at home with a strong record`;
  } else if (totalAdvantage > 4) {
    description = `${match.homeTeam.shortName} has solid home court advantage`;
  } else if (totalAdvantage < 2) {
    description = `Small home edge: ${match.awayTeam.shortName} has a strong record`;
  } else {
    description = 'Standard home court advantage applies';
  }
  
  return {
    name: 'Home Court',
    impact: totalAdvantage,
    confidence: 90,
    description,
    favoredTeam: totalAdvantage > 0 ? 'home' : 'neutral'
  };
}

/**
 * Analyze recent form and momentum
 */
export function analyzeMomentum(match: Match): PredictionFactor {
  const homeForm = parseRecentForm(match.homeTeam);
  const awayForm = parseRecentForm(match.awayTeam);
  
  if (homeForm.length < 3 || awayForm.length < 3) {
    return {
      name: 'Momentum',
      impact: 0,
      confidence: 0,
      description: 'Recent results not available',
      favoredTeam: 'neutral'
    };
  }

  // Calculate weighted form (recent games count more)
  const homeFormScore = calculateWeightedForm(homeForm);
  const awayFormScore = calculateWeightedForm(awayForm);
  
  const differential = homeFormScore - awayFormScore;
  
  let impact = Math.max(-12, Math.min(12, differential * 3));
  let description = '';
  let favoredTeam: 'home' | 'away' | 'neutral' = 'neutral';
  
  if (differential > 0.3) {
    favoredTeam = 'home';
    if (homeFormScore > 0.8) {
      description = `${match.homeTeam.shortName} is HOT - ${formatFormString(homeForm)} in last 5`;
    } else {
      description = `${match.homeTeam.shortName} in better form recently`;
    }
  } else if (differential < -0.3) {
    favoredTeam = 'away';
    if (awayFormScore > 0.8) {
      description = `${match.awayTeam.shortName} is HOT - ${formatFormString(awayForm)} in last 5`;
    } else {
      description = `${match.awayTeam.shortName} in better form recently`;
    }
  } else {
    description = 'Both teams in similar form';
  }
  
  // Add streak info
  const homeStreak = getStreak(homeForm);
  const awayStreak = getStreak(awayForm);
  
  if (homeStreak.length >= 3) {
    description += `. ${match.homeTeam.shortName} on ${homeStreak.length}-game ${homeStreak.type} streak`;
    if (homeStreak.type === 'W') impact += 3;
    else impact -= 3;
  }
  if (awayStreak.length >= 3) {
    description += `. ${match.awayTeam.shortName} on ${awayStreak.length}-game ${awayStreak.type} streak`;
    if (awayStreak.type === 'W') impact -= 3;
    else impact += 3;
  }
  
  return {
    name: 'Momentum',
    impact,
    confidence: 85,
    description,
    favoredTeam
  };
}

/**
 * Compare season records
 */
export function analyzeRecord(match: Match): PredictionFactor {
  const { homeTeam, awayTeam } = match;
  const diff = parseWinPct(homeTeam.record || '') - parseWinPct(awayTeam.record || '');
  const favoredTeam = diff > 0.15 ? 'home' : diff < -0.15 ? 'away' : 'neutral';
  const better = favoredTeam === 'home' ? homeTeam : awayTeam;

  return {
    name: 'Season Record',
    impact: favoredTeam === 'home' ? 4 : favoredTeam === 'away' ? -4 : 0,
    confidence: 65,
    description:
      favoredTeam === 'neutral'
        ? 'Similar season records'
        : `${better.shortName} has the better record (${homeTeam.shortName} ${homeTeam.record}, ${awayTeam.shortName} ${awayTeam.record})`,
    favoredTeam
  };
}

/**
 * Run comprehensive analysis (synchronous, without injuries)
 */
export function runComprehensiveAnalysis(match: Match): ComprehensiveAnalysis {
  const factors: PredictionFactor[] = [
    analyzeHomeAdvantage(match),
    analyzeMomentum(match),
    injuriesUnknown(),
    analyzeRecord(match),
  ];
  
  return buildAnalysisFromFactors(factors);
}

/**
 * Run comprehensive analysis with real injury data (async)
 */
export async function runComprehensiveAnalysisAsync(match: Match): Promise<ComprehensiveAnalysis> {
  // Fetch real injury data
  const injuryFactor = await analyzeInjuriesAsync(match);
  
  const factors: PredictionFactor[] = [
    analyzeHomeAdvantage(match),
    analyzeMomentum(match),
    injuryFactor, // Use real injury data
    analyzeRecord(match),
  ];
  
  return buildAnalysisFromFactors(factors);
}

/**
 * Build analysis result from factors
 */
function buildAnalysisFromFactors(factors: PredictionFactor[]): ComprehensiveAnalysis {
  // Calculate total impact
  let totalImpact = 0;
  let confidenceBoost = 0;
  const reasoning: string[] = [];
  
  // Sort factors by absolute impact
  const sortedFactors = [...factors].sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact));
  
  for (const factor of factors) {
    totalImpact += factor.impact;
    
    // High-confidence factors that align boost overall confidence
    if (factor.confidence > 70 && Math.abs(factor.impact) > 5) {
      confidenceBoost += 2;
    }
    
    // Add significant factors to reasoning
    if (Math.abs(factor.impact) >= 3 || factor.confidence >= 80) {
      reasoning.push(factor.description);
    }
  }
  
  // Determine risk level
  let riskLevel: 'low' | 'medium' | 'high' = 'medium';
  if (Math.abs(totalImpact) > 25 && confidenceBoost > 5) {
    riskLevel = 'low'; // Strong signal
  } else if (Math.abs(totalImpact) < 10) {
    riskLevel = 'high'; // Close game
  }
  
  return {
    factors,
    totalImpact,
    confidenceBoost: Math.min(15, confidenceBoost),
    reasoning,
    primaryFactor: sortedFactors[0]?.name || 'Multiple Factors',
    riskLevel
  };
}

// ============= Helper Functions =============

function getLeagueHomeAdvantage(league: League): number {
  const advantages: Record<string, number> = {
    'NBA': 4,
    'NFL': 3,
    'MLB': 3,
    'NHL': 4,
    'NCAAB': 6, // College basketball has strongest home advantage
    'NCAAF': 5,
    'SOCCER': 4,
    'EPL': 4,
    'default': 3
  };
  return advantages[league] || advantages['default'];
}

function analyzeHomeRecord(team: Team): number {
  // Bonus for strong home teams
  const record = team.record || '';
  const parts = record.split('-');
  if (parts.length >= 2) {
    const wins = parseInt(parts[0]) || 0;
    const losses = parseInt(parts[1]) || 0;
    if (wins + losses > 0) {
      const winPct = wins / (wins + losses);
      if (winPct > 0.65) return 3;
      if (winPct > 0.55) return 1;
      if (winPct < 0.40) return -2;
    }
  }
  return 0;
}

function analyzeAwayRecord(team: Team): number {
  // Penalty for poor road teams
  const record = team.record || '';
  const parts = record.split('-');
  if (parts.length >= 2) {
    const wins = parseInt(parts[0]) || 0;
    const losses = parseInt(parts[1]) || 0;
    if (wins + losses > 0) {
      const winPct = wins / (wins + losses);
      if (winPct > 0.55) return 2; // Good road team reduces home advantage
      if (winPct < 0.35) return -2; // Bad road team increases home advantage
    }
  }
  return 0;
}

function parseRecentForm(team: Team): string[] {
  return (team.recentForm ?? []).slice(0, 5);
}

function calculateWeightedForm(form: string[]): number {
  if (form.length === 0) return 0.5;
  
  let score = 0;
  let weight = 0;
  
  form.forEach((result, index) => {
    const w = form.length - index; // More recent = higher weight
    if (result === 'W') score += w;
    weight += w;
  });
  
  return weight > 0 ? score / weight : 0.5;
}

function formatFormString(form: string[]): string {
  const wins = form.filter(r => r === 'W').length;
  const losses = form.length - wins;
  return `${wins}-${losses}`;
}

function getStreak(form: string[]): { type: 'W' | 'L'; length: number } {
  if (form.length === 0) return { type: 'W', length: 0 };
  
  const firstResult = form[0] as 'W' | 'L';
  let length = 0;
  
  for (const result of form) {
    if (result === firstResult) {
      length++;
    } else {
      break;
    }
  }
  
  return { type: firstResult, length };
}

function parseWinPct(record: string): number {
  const parts = record.split('-');
  if (parts.length >= 2) {
    const wins = parseInt(parts[0]) || 0;
    const losses = parseInt(parts[1]) || 0;
    if (wins + losses > 0) {
      return wins / (wins + losses);
    }
  }
  return 0.5;
}
