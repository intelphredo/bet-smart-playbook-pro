import { Bell, Loader2 } from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { AlertTopics, usePhoneAlerts } from "@/hooks/usePhoneAlerts";
import { booksLabel } from "@/utils/betting/sportsbooks";

const TOPICS: { key: keyof AlertTopics; title: string; text: string }[] = [
  { key: "prices", title: "Good prices", text: "When one of your sportsbooks pays at least 2% more than the fair price. 5 a day at most." },
  { key: "results", title: "Bet results", text: "When EdgeIQ settles one of your full-game bets." },
];

/** Turns alerts on for this phone or computer. */
export function PhoneAlertsCard() {
  const { status, topics, busy, books, save, turnOff, test } = usePhoneAlerts();

  const attempt = async (action: () => Promise<unknown>, done?: string) => {
    try {
      if (await action() !== false && done) toast.success(done);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "That didn't work. Try again.");
    }
  };
  const change = (key: keyof AlertTopics, value: boolean) => {
    const next = { ...topics, [key]: value };
    attempt(() => (next.prices || next.results ? save(next) : turnOff()));
  };

  return (
    <Card data-testid="phone-alerts">
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Bell className="h-5 w-5" aria-hidden /> Phone alerts</CardTitle>
        <CardDescription>Good prices can be gone in minutes. Alerts reach this device even when EdgeIQ is closed.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {status === "checking" && <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Checking" />}
        {status === "signed-out" && (
          <Button asChild className="min-h-[44px]"><Link to={`/auth?next=${encodeURIComponent("/alerts")}`}>Sign in to turn on alerts</Link></Button>
        )}
        {status === "install" && (
          <div>
            <p className="font-medium">On iPhone, add EdgeIQ to your Home Screen first:</p>
            <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-muted-foreground">
              <li>Tap the Share button in your browser.</li>
              <li>Tap <span className="font-medium text-foreground">Add to Home Screen</span>, then Add.</li>
              <li>Open EdgeIQ from the new icon and sign in.</li>
              <li>Tap the bell, then <span className="font-medium text-foreground">Phone alerts</span>.</li>
            </ol>
          </div>
        )}
        {status === "unsupported" && <p>This browser can't receive alerts. Open EdgeIQ in Chrome or Safari on your phone.</p>}
        {status === "blocked" && <p>Alerts are blocked for EdgeIQ. Allow notifications for it in your phone or browser settings, then come back here.</p>}
        {status === "off" && (
          <Button className="min-h-[44px] w-full sm:w-auto" disabled={busy} onClick={() => attempt(async () => await save({ prices: true, results: true }) && test(), "Alerts are on. A test is on its way.")}>
            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />} Turn on alerts
          </Button>
        )}
        {status === "on" && (
          <>
            {TOPICS.map(t => (
              <div key={t.key} className="flex items-center justify-between gap-4">
                <div>
                  <Label htmlFor={`alert-${t.key}`} className="text-sm">{t.title}</Label>
                  <p className="text-muted-foreground">{t.text}</p>
                </div>
                <Switch id={`alert-${t.key}`} checked={topics[t.key]} disabled={busy} onCheckedChange={v => change(t.key, v)} />
              </div>
            ))}
            <p className="text-muted-foreground">
              Watching: {booksLabel(books)}. <Link to="/odds" className="font-medium text-primary hover:underline">Change sportsbooks</Link>
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" className="min-h-[44px]" onClick={() => attempt(test, "Test sent")}>Send a test</Button>
              <Button variant="ghost" className="min-h-[44px]" disabled={busy} onClick={() => attempt(turnOff, "Alerts are off")}>Turn off</Button>
            </div>
          </>
        )}
        <p className="border-t pt-3 text-xs text-muted-foreground">
          EdgeIQ checks prices every half hour from 7 AM to 10 PM Mountain, so it won't catch them all. Nothing is sent from 11 PM
          to 7 AM. An alert is a price worth checking, not a bet you have to make.
        </p>
      </CardContent>
    </Card>
  );
}
