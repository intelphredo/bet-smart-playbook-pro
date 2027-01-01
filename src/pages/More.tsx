import { Link, useNavigate } from "react-router-dom";
import { ChevronRight, CreditCard, HeartHandshake, LogIn, LogOut, MessageCircle, User } from "lucide-react";
import { toast } from "sonner";
import { openAssistant } from "@/components/BettingAssistant";
import { ModeToggle } from "@/components/ModeToggle";
import NavBar from "@/components/NavBar";
import { Button } from "@/components/ui/button";
import { MORE_PAGES } from "@/config/navigation";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";

const row = "flex min-h-[56px] w-full items-center gap-3 px-4 py-2 text-left hover:bg-muted/50";

/** Everything that isn't one of the main buttons. */
export default function More() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const signOut = async () => {
    await supabase.auth.signOut();
    toast.success("Signed out");
    navigate("/");
  };

  return (
    <div className="min-h-screen bg-background">
      <NavBar />
      <main id="main-content" className="container max-w-2xl space-y-6 px-4 py-6">
        <h1 className="text-2xl font-bold">More</h1>

        <ul className="divide-y overflow-hidden rounded-lg border">
          {MORE_PAGES.map(({ path, label, note, icon: Icon }) => (
            <li key={path}>
              <Link to={path} className={row}>
                <Icon className="h-5 w-5 shrink-0 text-primary" aria-hidden />
                <span className="flex-1"><span className="block text-sm font-medium">{label}</span><span className="block text-xs text-muted-foreground">{note}</span></span>
                <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden />
              </Link>
            </li>
          ))}
          <li>
            <button type="button" className={row} onClick={openAssistant}>
              <MessageCircle className="h-5 w-5 shrink-0 text-primary" aria-hidden />
              <span className="flex-1"><span className="block text-sm font-medium">Ask the assistant</span><span className="block text-xs text-muted-foreground">Questions about odds and betting</span></span>
            </button>
          </li>
        </ul>

        {!loading && (
          <section aria-labelledby="account">
            <h2 id="account" className="mb-2 text-sm font-semibold text-muted-foreground">Account</h2>
            {user ? (
              <ul className="divide-y overflow-hidden rounded-lg border">
                <li><Link to="/profile" className={row}><User className="h-5 w-5 text-primary" aria-hidden /><span className="min-w-0 flex-1 truncate text-sm font-medium">{user.email ?? "Profile"}</span><ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden /></Link></li>
                <li><Link to="/settings/billing" className={row}><CreditCard className="h-5 w-5 text-primary" aria-hidden /><span className="flex-1 text-sm font-medium">Billing</span><ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden /></Link></li>
                <li><button type="button" className={row} onClick={signOut}><LogOut className="h-5 w-5 text-primary" aria-hidden /><span className="text-sm font-medium">Sign out</span></button></li>
              </ul>
            ) : (
              <Button asChild className="min-h-[44px] w-full"><Link to="/auth"><LogIn className="mr-2 h-4 w-4" />Sign in</Link></Button>
            )}
          </section>
        )}

        <div className="flex items-center justify-between rounded-lg border px-4 py-2">
          <span className="text-sm font-medium">Dark or light</span>
          <ModeToggle />
        </div>

        <Link to="/responsible-gambling" className="flex min-h-[56px] items-center gap-3 rounded-lg border border-green-500/30 bg-green-500/10 px-4 text-sm font-medium">
          <HeartHandshake className="h-5 w-5 shrink-0 text-green-500" aria-hidden />
          Gambling stopped being fun? Get help
        </Link>
        <p className="flex gap-6 text-xs text-muted-foreground">
          <Link to="/terms" className="py-3 hover:underline">Terms</Link>
          <Link to="/privacy" className="py-3 hover:underline">Privacy</Link>
        </p>
      </main>
    </div>
  );
}
