import { useId, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useBankrollSettings } from "@/hooks/useBankrollSettings";
import { useBetTracking } from "@/hooks/useBetTracking";
import { BankrollHistoryChart } from "./BankrollHistoryChart";
import { GuardrailsPanel } from "./GuardrailsPanel";
import { RiskExposureDashboard } from "./RiskExposureDashboard";

const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function MoneyField({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  const id = useId();
  // The typed text is kept while editing, so "12." doesn't lose its dot
  const [text, setText] = useState<string | null>(null);
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} inputMode="decimal" autoComplete="off" className="mt-1 font-mono" value={text ?? String(value)} onBlur={() => setText(null)}
        onChange={e => { if (!/^\d*\.?\d*$/.test(e.target.value)) return; setText(e.target.value); onChange(Number(e.target.value) || 0); }} />
    </div>
  );
}

export function BankrollDashboard() {
  const { settings, update, bankroll } = useBankrollSettings();
  const { bets } = useBetTracking();
  const open = bets.filter(b => b.status === "pending");

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Your bankroll</CardTitle>
          <CardDescription>Only money you can afford to lose, kept apart from bills and savings.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid grid-cols-2 gap-3 md:max-w-md">
            <MoneyField label="Now ($)" value={settings.currentBankroll} onChange={n => update({ currentBankroll: n })} />
            <MoneyField label="Started with ($)" value={settings.startingBankroll} onChange={n => update({ startingBankroll: n })} />
          </div>
          {bankroll ? (
            <dl className="grid grid-cols-2 gap-3 md:max-w-md">
              <div className="rounded-lg border p-3">
                <dt className="text-xs text-muted-foreground">Most to put on one bet</dt>
                <dd className="text-xl font-bold tabular-nums">{money(bankroll / 100)}</dd>
                <dd className="text-xs text-muted-foreground">1% of your bankroll</dd>
              </div>
              <div className="rounded-lg border p-3">
                <dt className="text-xs text-muted-foreground">Most to have riding at once</dt>
                <dd className="text-xl font-bold tabular-nums">{money(bankroll / 10)}</dd>
                <dd className="text-xs text-muted-foreground">10% across all open bets</dd>
              </div>
            </dl>
          ) : (
            <p className="text-sm">$1,000 is only an example. Type your own number to get bet sizes.</p>
          )}
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            <li>Bet less than 1% when the edge is small. Sharp Edges shows a size for each bet.</li>
            <li>Without an edge, no bet size makes money over time. Small bets only make it last longer.</li>
            <li>Never raise your bets to win back a loss.</li>
          </ul>
        </CardContent>
      </Card>

      <Tabs defaultValue="history">
        <TabsList>
          <TabsTrigger value="history">History</TabsTrigger>
          <TabsTrigger value="exposure">Open bets</TabsTrigger>
          <TabsTrigger value="guardrails">Limits</TabsTrigger>
        </TabsList>
        <TabsContent value="history" className="mt-4"><BankrollHistoryChart startingBankroll={settings.startingBankroll} /></TabsContent>
        <TabsContent value="exposure" className="mt-4"><RiskExposureDashboard openBets={open} bankroll={settings.currentBankroll} /></TabsContent>
        <TabsContent value="guardrails" className="mt-4"><GuardrailsPanel bets={bets} bankroll={settings.currentBankroll} /></TabsContent>
      </Tabs>
    </div>
  );
}
