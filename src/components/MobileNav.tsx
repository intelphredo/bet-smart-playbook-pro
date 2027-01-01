import { Link, useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { 
  Menu, 
  Home, 
  Trophy, 
  AlertTriangle, 
  BarChart2, 
  CalendarDays,
  Calculator,
  Scale,
  Wallet, 
  History,
  Settings,
  TrendingUp,
  Brain,
  GitCompare,
  FlaskConical,
  Sparkles,
  ChevronRight,
  LogIn,
  LogOut,
  GraduationCap,
} from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";

const navGroups = [
  { title: "Find bets", items: [
    { path: "/", label: "Home", icon: Home },
    { path: "/sharp-edges", label: "Sharp Edges", icon: TrendingUp },
    { path: "/odds", label: "Best Odds", icon: Scale },
    { path: "/calculators", label: "Calculators", icon: Calculator },
  ] },
  { title: "My bets", items: [
    { path: "/bet-history", label: "Bet History", icon: History },
    { path: "/roi", label: "My Results", icon: BarChart2 },
    { path: "/bankroll", label: "Bankroll", icon: Wallet },
  ] },
  { title: "Games", items: [
    { path: "/games", label: "All Games", icon: CalendarDays },
    { path: "/standings", label: "Standings", icon: Trophy },
    { path: "/injuries", label: "Injuries", icon: AlertTriangle },
  ] },
  { title: "AI picks", items: [
    { path: "/ai-predictions", label: "Pick History", icon: Brain },
    { path: "/compare-algorithms", label: "Compare Models", icon: GitCompare },
    { path: "/backtest", label: "Backtest", icon: FlaskConical },
    { path: "/learning", label: "What Went Wrong", icon: GraduationCap },
  ] },
  { title: "Account", items: [{ path: "/settings", label: "Settings", icon: Settings }] },
];

export function MobileNav() {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const { user, loading: authLoading } = useAuth();
  const isActivePath = (path: string) => location.pathname === path;

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    setOpen(false);
  };

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="md:hidden hover:bg-primary/10 hover:text-primary transition-colors"
          aria-label="Open navigation menu"
        >
          <Menu className="h-5 w-5" />
        </Button>
      </SheetTrigger>
      <SheetContent 
        side="left" 
        className="w-[280px] sm:w-[320px] overflow-y-auto border-r-primary/20 bg-background/95 backdrop-blur-xl"
      >
        {/* Gold accent line */}
        <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-primary via-primary/80 to-transparent" />
        
        <SheetHeader className="pb-4 border-b border-border/50">
          <SheetTitle className="text-left flex items-center gap-2">
            <div className="relative">
              <Sparkles className="h-5 w-5 text-primary" />
              <div className="absolute inset-0 bg-primary/20 blur-md" />
            </div>
            <span className="text-xl font-extrabold tracking-tight text-foreground">EdgeIQ</span>
          </SheetTitle>
        </SheetHeader>
        
        <nav className="mt-6" role="navigation" aria-label="Main navigation">
          {navGroups.map(group => (
            <div key={group.title} className="mb-4">
              <h2 className="mb-1 px-3 text-xs font-semibold text-muted-foreground">{group.title}</h2>
          <ul className="space-y-1">
            {group.items.map((item) => {
              const Icon = item.icon;
              const isActive = isActivePath(item.path);
              
              return (
                <li key={item.path}>
                  <Link
                    to={item.path}
                    onClick={() => setOpen(false)}
                    aria-current={isActive ? "page" : undefined}
                    className="block"
                  >
                    <div
                      className={cn(
                        "flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all duration-200",
                        "hover:bg-primary/10 hover:text-primary group",
                        isActive && "bg-gradient-to-r from-primary/15 to-primary/5 text-primary border-l-2 border-primary"
                      )}
                    >
                      <div className={cn(
                        "p-1.5 rounded-lg transition-colors",
                        isActive ? "bg-primary/15" : "bg-secondary/50 group-hover:bg-primary/10"
                      )}>
                        <Icon className={cn(
                          "h-4 w-4 transition-colors",
                          isActive ? "text-primary" : "text-muted-foreground group-hover:text-primary"
                        )} aria-hidden="true" />
                      </div>
                      <span className={cn(
                        "font-medium flex-1 transition-colors",
                        isActive ? "text-primary" : "text-foreground group-hover:text-primary"
                      )}>
                        {item.label}
                      </span>
                      <ChevronRight className={cn(
                        "h-4 w-4 opacity-0 -translate-x-2 transition-all duration-200",
                        "group-hover:opacity-50 group-hover:translate-x-0",
                        isActive && "opacity-70 translate-x-0 text-primary"
                      )} />
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
            </div>
          ))}
        </nav>

        {/* Auth + Billing actions */}
        {!authLoading && (
          <div className="mt-6 space-y-2">
            {!user ? (
              <Link to="/auth" onClick={() => setOpen(false)} className="block">
                <Button className="w-full" size="sm">
                  <LogIn className="h-4 w-4 mr-2" />
                  Sign in / Create account
                </Button>
              </Link>
            ) : (
              <>
                <Button className="w-full" size="sm" variant="ghost" onClick={handleSignOut}>
                  <LogOut className="h-4 w-4 mr-2" />
                  Sign out
                </Button>
              </>
            )}
          </div>
        )}

      </SheetContent>
    </Sheet>
  );
}
