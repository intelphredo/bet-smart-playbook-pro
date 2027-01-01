import { useState, useMemo, memo, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import NavBar from '@/components/NavBar';
import PageFooter from '@/components/PageFooter';
import AppBreadcrumb from '@/components/layout/AppBreadcrumb';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { 
  TrendingUp, Clock, CheckCircle, XCircle, MinusCircle,
  DollarSign, Target, Percent, BarChart3, RefreshCw, Loader2,
  Calendar, Zap, Award, ExternalLink, Trophy, Scan, Plus,
  PieChart, Calculator, Brain
} from 'lucide-react';
import { useBetSlip } from '@/components/BetSlip/BetSlipContext';
import { useAuth } from '@/hooks/useAuth';
import { UserBet, BetStatus } from '@/types/betting';
import { format } from '@/lib/appTime';
import { isDevMode } from '@/utils/devMode';
import WeeklyPerformanceSummary from '@/components/WeeklyPerformanceSummary';
import VirtualizedList from '@/components/VirtualizedList';
import BetDetailsDialog from '@/components/BetDetailsDialog';
import { SyncButton } from '@/components/Portfolio/SyncButton';
import SyncSportsbookDialog from '@/components/Portfolio/SyncSportsbookDialog';
import ManualBetEntryDialog from '@/components/Portfolio/ManualBetEntryDialog';
import PortfolioDashboard from '@/components/Portfolio/PortfolioDashboard';

const statusConfig: Record<BetStatus, { icon: React.ElementType; color: string; label: string }> = {
  pending: { icon: Clock, color: 'text-yellow-500', label: 'Pending' },
  won: { icon: CheckCircle, color: 'text-green-500', label: 'Won' },
  lost: { icon: XCircle, color: 'text-red-500', label: 'Lost' },
  push: { icon: MinusCircle, color: 'text-muted-foreground', label: 'Push' },
  cancelled: { icon: XCircle, color: 'text-muted-foreground', label: 'Cancelled' },
};

// Memoized bet row component
const BetRow = memo(function BetRow({ 
  bet, 
  onSettle,
  onClick
}: { 
  bet: UserBet; 
  onSettle: (bet: UserBet, status: BetStatus) => void;
  onClick: () => void;
}) {
  const StatusIcon = statusConfig[bet.status].icon;
  
  return (
    <div 
      className="flex items-center justify-between p-4 rounded-lg border bg-card hover:bg-muted/50 transition-colors cursor-pointer group"
      onClick={onClick}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => e.key === 'Enter' && onClick()}
    >
      <div className="flex items-start gap-4">
        <StatusIcon className={`h-5 w-5 mt-0.5 ${statusConfig[bet.status].color}`} />
        <div>
          <p className="font-medium">{bet.match_title}</p>
          <div className="flex items-center gap-2 mt-1">
            <Badge variant="outline" className="text-xs">
              {bet.bet_type}
            </Badge>
            <span className="text-sm text-muted-foreground">
              {bet.selection} @ {bet.odds_at_placement > 0 ? '+' : ''}{Math.round(bet.odds_at_placement)}
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            {format(new Date(bet.placed_at), 'MMM d, yyyy h:mm a')}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <div className="text-right">
          <p className="font-medium">${bet.stake.toFixed(2)}</p>
          {bet.status === 'pending' ? (
            <div className="flex gap-1 mt-2" onClick={(e) => e.stopPropagation()}>
              <Button
                size="sm"
                variant="outline"
                className="h-8 min-h-[44px] text-xs text-green-600 hover:bg-green-50 hover:text-green-700"
                onClick={() => onSettle(bet, 'won')}
              >
                Won
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-8 min-h-[44px] text-xs text-red-600 hover:bg-red-50 hover:text-red-700"
                onClick={() => onSettle(bet, 'lost')}
              >
                Lost
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-8 min-h-[44px] text-xs"
                onClick={() => onSettle(bet, 'push')}
              >
                Push
              </Button>
            </div>
          ) : bet.result_profit !== undefined ? (
            <p className={`text-sm font-medium ${bet.result_profit >= 0 ? 'text-green-500' : 'text-red-500'}`}>
              {bet.result_profit >= 0 ? '+' : ''}{bet.result_profit.toFixed(2)}
            </p>
          ) : null}
        </div>
        <ExternalLink className="h-4 w-4 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
      </div>
    </div>
  );
});

export default function BetHistory() {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const devMode = isDevMode();
  const { bets, stats, isLoading, updateBetStatus, refetch } = useBetSlip();
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState<string>('portfolio');
  const [selectedBet, setSelectedBet] = useState<UserBet | null>(null);
  const [betDialogOpen, setBetDialogOpen] = useState(false);
  // In the address, so the menu, the home page and sign-in can all open it
  const [params, setParams] = useSearchParams();
  const syncOpen = params.get('sync') === '1';
  const setSyncOpen = (open: boolean) => setParams(open ? { sync: '1' } : {}, { replace: true });
  const [manualEntryOpen, setManualEntryOpen] = useState(false);

  const handleBetClick = useCallback((bet: UserBet) => {
    setSelectedBet(bet);
    setBetDialogOpen(true);
  }, []);

  const filteredBets = useMemo(() => {
    return statusFilter === 'all' 
      ? bets 
      : bets.filter((b) => b.status === statusFilter);
  }, [bets, statusFilter]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await refetch();
    setIsRefreshing(false);
  };

  const handleSettleBet = useCallback(async (bet: UserBet, status: BetStatus) => {
    let profit = 0;
    if (status === 'won') {
      profit = bet.potential_payout - bet.stake;
    } else if (status === 'lost') {
      profit = -bet.stake;
    }
    await updateBetStatus(bet.id, status, profit);
  }, [updateBetStatus]);

  const isAuthenticated = user || devMode;

  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-br from-background via-secondary/30 to-accent/10">
      <NavBar />
      <main className="flex-1 container px-4 py-6">
        <AppBreadcrumb className="mb-4" />
        
        <div className="mb-6 space-y-3">
          <div className="flex items-center justify-between">
            <h1 className="text-2xl font-bold">My Bets</h1>
            {isAuthenticated && (
              <Button variant="outline" size="icon" className="h-11 w-11" onClick={handleRefresh} disabled={isRefreshing} aria-label="Refresh bets">
                {isRefreshing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              </Button>
            )}
          </div>
          <div className="flex gap-2">
            <SyncButton className="min-h-[44px] flex-1 sm:flex-none" />
            {isAuthenticated && (
              <Button variant="outline" className="min-h-[44px] gap-1.5" onClick={() => setManualEntryOpen(true)}>
                <Plus className="h-4 w-4" />
                Add Bet
              </Button>
            )}
          </div>
        </div>

        {!isAuthenticated && !loading && (
          <Card className="mb-6">
            <CardContent className="space-y-3 py-6 text-center">
              <p className="font-medium">{syncOpen ? "Sign in to sync your sportsbook" : "Sign in to see your bets"}</p>
              <p className="text-sm text-muted-foreground">
                Bets are saved to your EdgeIQ account. You then add them from sportsbook screenshots.
              </p>
              <Button className="min-h-[44px]" onClick={() => navigate(`/auth?next=${encodeURIComponent("/bet-history?sync=1")}`)}>Sign in</Button>
            </CardContent>
          </Card>
        )}

        {/* Modals */}
        {user && <SyncSportsbookDialog open={syncOpen} onOpenChange={setSyncOpen} />}
        <ManualBetEntryDialog open={manualEntryOpen} onOpenChange={setManualEntryOpen} />

        {/* Main Tabs */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="mb-6">
          <div className="overflow-x-auto -mx-4 px-4">
            <TabsList className="flex w-max gap-1 h-auto">
              {isAuthenticated && (
                <TabsTrigger value="portfolio" className="flex items-center gap-2 min-h-[44px]">
                  <PieChart className="h-4 w-4" />
                  Portfolio
                </TabsTrigger>
              )}
              {isAuthenticated && (
                <TabsTrigger value="bets" className="flex items-center gap-2 min-h-[44px]">
                  <Target className="h-4 w-4" />
                  All Bets
                </TabsTrigger>
              )}
              {isAuthenticated && (
                <TabsTrigger value="summary" className="flex items-center gap-2 min-h-[44px]">
                  <Calendar className="h-4 w-4" />
                  Weekly
                </TabsTrigger>
              )}
            </TabsList>
          </div>

          {/* Portfolio Dashboard Tab */}
          {isAuthenticated && (
            <TabsContent value="portfolio" className="mt-6">
              <PortfolioDashboard bets={bets} stats={stats} />
            </TabsContent>
          )}

          {/* All Bets Tab */}
          {isAuthenticated && (
            <TabsContent value="bets" className="mt-6">
              <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                  <CardTitle>All Bets</CardTitle>
                  <Select value={statusFilter} onValueChange={setStatusFilter}>
                    <SelectTrigger className="w-[140px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Bets</SelectItem>
                      <SelectItem value="pending">Pending</SelectItem>
                      <SelectItem value="won">Won</SelectItem>
                      <SelectItem value="lost">Lost</SelectItem>
                      <SelectItem value="push">Push</SelectItem>
                    </SelectContent>
                  </Select>
                </CardHeader>
                <CardContent>
                  {isLoading ? (
                    <div className="flex items-center justify-center py-12">
                      <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                    </div>
                  ) : filteredBets.length === 0 ? (
                    <div className="text-center py-12">
                      <TrendingUp className="h-12 w-12 mx-auto text-muted-foreground/50 mb-4" />
                      <p className="text-muted-foreground">
                        {statusFilter === 'all' 
                          ? 'No bets yet. Tap "Sync sportsbook" to bring them in from your sportsbook.'
                          : `No ${statusFilter} bets found.`}
                      </p>
                      {statusFilter === 'all' && (
                        <Button
                          variant="outline"
                          className="mt-4 min-h-[44px]"
                          onClick={() => setManualEntryOpen(true)}
                        >
                          <Plus className="h-4 w-4 mr-2" />
                          Add Your First Bet
                        </Button>
                      )}
                    </div>
                  ) : (
                    <VirtualizedList
                      items={filteredBets}
                      renderItem={(bet) => (
                        <BetRow 
                          bet={bet} 
                          onSettle={handleSettleBet}
                          onClick={() => handleBetClick(bet)}
                        />
                      )}
                      estimatedItemHeight={100}
                      maxHeight={600}
                      className="space-y-3"
                    />
                  )}
                </CardContent>
              </Card>
            </TabsContent>
          )}

          {isAuthenticated && (
            <TabsContent value="summary" className="mt-6">
              <WeeklyPerformanceSummary />
            </TabsContent>
          )}
        </Tabs>

        {/* Bet Details Dialog */}
        <BetDetailsDialog
          bet={selectedBet}
          open={betDialogOpen}
          onOpenChange={setBetDialogOpen}
        />
      </main>
      <PageFooter />
    </div>
  );
}
