// Intelligent Notification Engine
// 1. AI confidence crossing a threshold
// 2. Daily briefing

import { Match } from '@/types/sports';
import { supabase } from '@/integrations/supabase/client';
import { NotificationPreferences } from '@/types/preferences';

export interface IntelligentAlert {
  id: string;
  type: 'ai_confidence' | 'daily_briefing';
  title: string;
  message: string;
  matchId?: string;
  priority: 'critical' | 'high' | 'medium' | 'low';
  data?: Record<string, any>;
  timestamp: Date;
}

// ─── AI Confidence Threshold Crossing ───────────────────────────────
export function detectAIConfidenceCrossings(
  matches: Match[],
  previousConfidence: Map<string, number>,
  threshold: number = 80
): IntelligentAlert[] {
  const alerts: IntelligentAlert[] = [];

  matches.forEach(match => {
    const confidence = match.prediction?.confidence || 0;
    const prevConfidence = previousConfidence.get(match.id) || 0;

    // Crossed above threshold
    if (confidence >= threshold && prevConfidence < threshold && prevConfidence > 0) {
      const team = match.prediction?.recommended === 'home'
        ? match.homeTeam.shortName || match.homeTeam.name
        : match.awayTeam.shortName || match.awayTeam.name;

      alerts.push({
        id: `aiconf-${match.id}-${Date.now()}`,
        type: 'ai_confidence',
        title: `🎯 AI Confidence: ${match.homeTeam.shortName} vs ${match.awayTeam.shortName}`,
        message: `Model confidence just crossed ${threshold}% on ${team} (${prevConfidence.toFixed(0)}% → ${confidence.toFixed(0)}%). ${match.league}`,
        matchId: match.id,
        priority: confidence >= 85 ? 'critical' : 'high',
        data: { confidence, prevConfidence, team, league: match.league },
        timestamp: new Date(),
      });
    }
  });

  return alerts;
}

// ─── Daily Briefing Generator ───────────────────────────────────────
export function generateDailyBriefing(matches: Match[]): IntelligentAlert | null {
  const highValue = matches.filter(m => {
    const smartScore = m.smartScore?.overall || 0;
    const confidence = m.prediction?.confidence || 0;
    return smartScore >= 65 || confidence >= 70;
  });

  if (highValue.length === 0) return null;

  const topPicks = highValue
    .sort((a, b) => (b.smartScore?.overall || 0) - (a.smartScore?.overall || 0))
    .slice(0, 5);

  const summaryLines = topPicks.map(m => {
    const team = m.prediction?.recommended === 'home'
      ? m.homeTeam.shortName || m.homeTeam.name
      : m.awayTeam.shortName || m.awayTeam.name;
    const score = m.smartScore?.overall || 0;
    return `${team} (Score: ${score.toFixed(0)})`;
  });

  return {
    id: `briefing-${Date.now()}`,
    type: 'daily_briefing',
    title: `📊 Daily Briefing: ${highValue.length} high-value opportunities`,
    message: `Top picks: ${summaryLines.join(', ')}. ${highValue.length > 5 ? `+${highValue.length - 5} more.` : ''}`,
    priority: highValue.length >= 5 ? 'high' : 'medium',
    data: { count: highValue.length, topPicks: summaryLines },
    timestamp: new Date(),
  };
}

// ─── Save alert to database ─────────────────────────────────────────
export async function saveIntelligentAlert(
  alert: IntelligentAlert,
  userId: string
): Promise<void> {
  try {
    await supabase.from('user_alerts').insert({
      user_id: userId,
      type: alert.type,
      title: alert.title,
      message: alert.message,
      match_id: alert.matchId || null,
      metadata: {
        priority: alert.priority,
        alertData: alert.data,
      },
      is_read: false,
    });
  } catch (err) {
    console.error('Error saving intelligent alert:', err);
  }
}

// ─── Filter alerts based on user preferences ────────────────────────
export function filterAlertsByPreferences(
  alerts: IntelligentAlert[],
  prefs: NotificationPreferences
): IntelligentAlert[] {
  return alerts.filter(alert => {
    switch (alert.type) {
      case 'ai_confidence': return prefs.ai_confidence;
      case 'daily_briefing': return prefs.daily_briefing;
      default: return true;
    }
  });
}
