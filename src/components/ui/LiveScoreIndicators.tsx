import React from 'react';
import { cn } from '@/lib/utils';

export interface LivePulseProps {
  /** Whether the game is live */
  isLive: boolean;
  /** Size variant */
  size?: 'sm' | 'md' | 'lg';
  /** Additional classes */
  className?: string;
  /** Show text label */
  showLabel?: boolean;
}

/**
 * Live Pulse Animation Component
 * Shows a pulsing dot for active live games
 */
export const LivePulse: React.FC<LivePulseProps> = ({
  isLive,
  size = 'sm',
  className,
  showLabel = false,
}) => {
  if (!isLive) return null;

  const sizeClasses = {
    sm: 'w-2 h-2',
    md: 'w-3 h-3',
    lg: 'w-4 h-4',
  };

  const labelSizes = {
    sm: 'text-xs',
    md: 'text-sm',
    lg: 'text-base',
  };

  return (
    <div className={cn('flex items-center gap-1.5', className)}>
      <span className="relative flex">
        <span
          className={cn(
            sizeClasses[size],
            'animate-ping absolute inline-flex rounded-full bg-red-400 opacity-75'
          )}
        />
        <span
          className={cn(
            sizeClasses[size],
            'relative inline-flex rounded-full bg-red-500'
          )}
        />
      </span>
      {showLabel && (
        <span className={cn(labelSizes[size], 'font-medium text-red-500 uppercase')}>
          Live
        </span>
      )}
    </div>
  );
};
