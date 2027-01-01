import { createContext, useContext, ReactNode } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useBetTracking } from '@/hooks/useBetTracking';
import { usePeriodGrading } from '@/hooks/usePeriodGrading';

type BetTrackingContextType = ReturnType<typeof useBetTracking>;

const BetSlipContext = createContext<BetTrackingContextType | null>(null);

export function BetSlipProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const betTracking = useBetTracking();
  usePeriodGrading(betTracking.bets, user?.id, betTracking.refetch);

  return (
    <BetSlipContext.Provider value={betTracking}>
      {children}
    </BetSlipContext.Provider>
  );
}

export function useBetSlip() {
  const context = useContext(BetSlipContext);
  if (!context) {
    throw new Error('useBetSlip must be used within a BetSlipProvider');
  }
  return context;
}
