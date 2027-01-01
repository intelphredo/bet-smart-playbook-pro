import { useId, useState } from "react";
import NavBar from "@/components/NavBar";
import PageFooter from "@/components/PageFooter";
import AppBreadcrumb from "@/components/layout/AppBreadcrumb";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { arbitrageStakes, bonusBetHedge, boostedBet, evAndStake, luckRange, noVig, parlayCost, parseOdds } from "@/utils/betting/calculators";
import { toAmericanOdds } from "@/utils/betting/realOdds";

const american = (decimal: number) => {
  const n = toAmericanOdds(decimal);
  return n > 0 ? `+${n}` : `${n}`;
};
const money = (n: number) => `${n < 0 ? "-" : ""}$${Math.abs(n).toFixed(2)}`;
const percent = (n: number, digits = 1) => `${n > 0 ? "+" : ""}${n.toFixed(digits)}%`;

function Field({ label, value, onChange, odds = false }: { label: string; value: string; onChange: (v: string) => void; odds?: boolean }) {
  const id = useId();
  const invalid = value.trim() !== "" && (odds ? parseOdds(value) === null : !(Number(value) > 0));
  return (
    <div>
      <Label htmlFor={id} className="text-xs text-muted-foreground">{label}</Label>
      {/* Phone number pads have no minus key, so odds use the full keyboard */}
      <Input id={id} value={value} onChange={e => onChange(e.target.value)} inputMode={odds ? "text" : "decimal"} autoComplete="off" aria-invalid={invalid} className="mt-1 font-mono" />
      {invalid && <p className="mt-1 text-xs text-destructive">{odds ? "Use odds like -110 or +150" : "Enter a number above 0"}</p>}
    </div>
  );
}

const Row = ({ label, value, strong }: { label: string; value: string; strong?: boolean }) => (
  <div className="flex justify-between gap-3 text-sm">
    <dt className="text-muted-foreground">{label}</dt>
    <dd className={`font-mono tabular-nums ${strong ? "font-semibold" : ""}`}>{value}</dd>
  </div>
);

function Tool({ title, about, fields, rows }: { title: string; about: string; fields: React.ReactNode; rows: [string, string, boolean?][] | null }) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">{title}</CardTitle>
        <p className="text-sm text-muted-foreground">{about}</p>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-2 gap-3">{fields}</div>
        <dl className="mt-4 space-y-1.5 rounded-md bg-muted/50 p-3" aria-live="polite">
          {rows ? rows.map(([label, value, strong]) => <Row key={label} label={label} value={value} strong={strong} />) : (
            <p className="text-sm text-muted-foreground">Fill in every box to see the answer.</p>
          )}
        </dl>
      </CardContent>
    </Card>
  );
}

function NoVigTool() {
  const [a, setA] = useState("-110");
  const [b, setB] = useState("-110");
  const x = parseOdds(a), y = parseOdds(b);
  const r = x && y ? noVig(x, y) : null;
  return (
    <Tool title="Fair odds" about="Takes the book's cut out of a two-sided market. Works best with Pinnacle's prices."
      fields={<><Field label="Side A odds" value={a} onChange={setA} odds /><Field label="Side B odds" value={b} onChange={setB} odds /></>}
      rows={r && [["Book's cut", `${r.marginPercent.toFixed(2)}%`], ["Side A fair odds", `${american(r.fairOdds[0])} (${(r.probabilities[0] * 100).toFixed(1)}%)`, true], ["Side B fair odds", `${american(r.fairOdds[1])} (${(r.probabilities[1] * 100).toFixed(1)}%)`, true]]} />
  );
}

function EvTool() {
  const [odds, setOdds] = useState("+120");
  const [fair, setFair] = useState("+110");
  const [bankroll, setBankroll] = useState("1000");
  const x = parseOdds(odds), f = parseOdds(fair), money$ = Number(bankroll);
  const r = x && f && money$ > 0 ? evAndStake(x, 1 / f, money$) : null;
  return (
    <Tool title="Edge and bet size" about="Compares your price with the fair price, then sizes the bet at a quarter of the Kelly formula."
      fields={<><Field label="Your odds" value={odds} onChange={setOdds} odds /><Field label="Fair odds" value={fair} onChange={setFair} odds /><Field label="Bankroll ($)" value={bankroll} onChange={setBankroll} /></>}
      rows={r && [["Edge", percent(r.evPercent, 2), true], ["Suggested maximum bet", r.stake > 0 ? `${money(r.stake)} (${r.stakePercent.toFixed(2)}%)` : "No bet: no edge", true]]} />
  );
}

function ArbTool() {
  const [a, setA] = useState("+110");
  const [b, setB] = useState("-105");
  const [total, setTotal] = useState("100");
  const x = parseOdds(a), y = parseOdds(b);
  const r = x && y ? arbitrageStakes(x, y, Number(total)) : null;
  return (
    <Tool title="Both sides (arbitrage)" about="Splits your money so you get the same amount back whichever side wins."
      fields={<><Field label="Side A odds" value={a} onChange={setA} odds /><Field label="Side B odds" value={b} onChange={setB} odds /><Field label="Total to bet ($)" value={total} onChange={setTotal} /></>}
      rows={r && [["Bet on side A", money(r.stakes[0])], ["Bet on side B", money(r.stakes[1])], [r.profit >= 0 ? "Profit either way" : "Loss either way", `${money(Math.abs(r.profit))} (${percent(r.profitPercent, 2)})`, true]]} />
  );
}

function BonusTool() {
  const [bonus, setBonus] = useState("100");
  const [odds, setOdds] = useState("+300");
  const [hedge, setHedge] = useState("-350");
  const x = parseOdds(odds), y = parseOdds(hedge);
  const r = x && y ? bonusBetHedge(Number(bonus), x, y) : null;
  return (
    <Tool title="Bonus bet to cash" about="Put the bonus bet on one side and real money on the other side at a second book. Higher odds on the bonus side keep more of it."
      fields={<><Field label="Bonus bet ($)" value={bonus} onChange={setBonus} /><Field label="Bonus bet odds" value={odds} onChange={setOdds} odds /><Field label="Other side odds" value={hedge} onChange={setHedge} odds /></>}
      rows={r && [["Real money on the other side", money(r.hedgeStake)], ["Cash either way", `${money(r.cash)} (${r.conversionPercent.toFixed(0)}% of the bonus)`, true]]} />
  );
}

function BoostTool() {
  const [odds, setOdds] = useState("+200");
  const [fair, setFair] = useState("+220");
  const [boost, setBoost] = useState("30");
  const x = parseOdds(odds), f = parseOdds(fair);
  const r = x && f ? boostedBet(x, Number(boost), 1 / f) : null;
  return (
    <Tool title="Profit boost" about="Shows whether a sportsbook's boost beats the fair price. A good boost is often the easiest edge to find."
      fields={<><Field label="Odds before boost" value={odds} onChange={setOdds} odds /><Field label="Fair odds" value={fair} onChange={setFair} odds /><Field label="Boost (%)" value={boost} onChange={setBoost} /></>}
      rows={r && [["Odds after boost", american(r.boosted)], [r.evPercent >= 0 ? "Worth per $100" : "Cost per $100", money(Math.abs(r.evPercent)), true], ["Verdict", r.evPercent > 0 ? "Worth taking" : "Skip it", true]]} />
  );
}

function ParlayTool() {
  const [legs, setLegs] = useState("4");
  const [cut, setCut] = useState("4.5");
  const r = parlayCost(Number(legs), Number(cut));
  return (
    <Tool title="What a parlay costs" about="The book takes its cut on every leg. 4.5% is normal at -110. Props and live bets are often higher."
      fields={<><Field label="Legs" value={legs} onChange={setLegs} /><Field label="Book's cut per leg (%)" value={cut} onChange={setCut} /></>}
      rows={r && [["Average loss, single bets", `${money(r.singlePercent)} per $100`], ["Average loss, this parlay", `${money(r.parlayPercent)} per $100`, true]]} />
  );
}

function LuckTool() {
  const [bets, setBets] = useState("200");
  const [odds, setOdds] = useState("-110");
  const [edge, setEdge] = useState("3");
  const [stake, setStake] = useState("10");
  const x = parseOdds(odds);
  // Most bettors have a negative edge, so this box takes a minus sign
  const e = /^[+-]?\d+(\.\d+)?$/.test(edge.trim()) ? Number(edge) : NaN;
  const r = x ? luckRange(Number(bets), x, e, Number(stake)) : null;
  const id = useId();
  return (
    <Tool title="Luck or skill" about="How far results can drift from your true edge. Use -4.5 for someone with no edge at -110."
      fields={<><Field label="Number of bets" value={bets} onChange={setBets} /><Field label="Average odds" value={odds} onChange={setOdds} odds />
        <div><Label htmlFor={id} className="text-xs text-muted-foreground">Your edge (%)</Label><Input id={id} value={edge} onChange={ev => setEdge(ev.target.value)} autoComplete="off" className="mt-1 font-mono" /></div>
        <Field label="Each bet ($)" value={stake} onChange={setStake} /></>}
      rows={r && [["Average result", money(r.mean), true], ["Normal range", `${money(r.low)} to ${money(r.high)}`], ["Chance of being down", `${Math.round(r.chanceOfLoss * 100)}%`, true]]} />
  );
}

export default function Calculators() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <NavBar />
      <main id="main-content" className="container flex-1 px-4 py-6">
        <AppBreadcrumb className="mb-4" />
        <h1 className="text-2xl font-bold">Calculators</h1>
        <p className="mb-5 mt-1 text-sm text-muted-foreground">Type American odds (-110, +150) or decimal (1.91).</p>
        <div className="grid items-start gap-4 md:grid-cols-2"><EvTool /><BoostTool /><BonusTool /><NoVigTool /><ParlayTool /><LuckTool /><ArbTool /></div>
      </main>
      <PageFooter />
    </div>
  );
}
