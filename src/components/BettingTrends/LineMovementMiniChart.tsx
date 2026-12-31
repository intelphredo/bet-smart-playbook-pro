import { BettingTrend } from '@/types/bettingTrends';

interface LineMovementMiniChartProps {
  trend: BettingTrend;
  width?: number;
  height?: number;
}

export function LineMovementMiniChart({ trend, width = 120, height = 32 }: LineMovementMiniChartProps) {
  // Only the opening and current numbers are known, so draw just those two points
  const points = [trend.lineMovement.openSpread, trend.lineMovement.currentSpread];

  const min = Math.min(...points);
  const max = Math.max(...points);
  const range = max - min || 1;
  const padding = 4;
  
  const pathD = points.map((p, i) => {
    const x = padding + (i / (points.length - 1)) * (width - padding * 2);
    const y = padding + (1 - (p - min) / range) * (height - padding * 2);
    return `${i === 0 ? 'M' : 'L'} ${x} ${y}`;
  }).join(' ');
  
  const movement = trend.lineMovement.spreadMovement;
  const color = Math.abs(movement) < 0.3 ? 'hsl(var(--muted-foreground))' 
    : movement > 0 ? 'hsl(142 71% 45%)' : 'hsl(0 84% 60%)';
  
  return (
    <svg width={width} height={height} className="overflow-visible">
      <path d={pathD} fill="none" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      {/* End dot */}
      <circle 
        cx={padding + (width - padding * 2)} 
        cy={padding + (1 - (points[points.length - 1] - min) / range) * (height - padding * 2)}
        r="2.5"
        fill={color}
      />
    </svg>
  );
}
