import { useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ImagePlus, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useBetSlip } from "@/components/BetSlip/BetSlipContext";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { format } from "@/lib/appTime";
import { BetStatus } from "@/types/betting";
import {
  ImportedBet, importedProfit, KnownGame, mergeScreens, missingFields, planImport, readScannedBet, ScannedBet, toBetRow,
} from "@/utils/betting/importBets";
import { isPeriodBet } from "@/utils/betting/periodBets";
import { SPORTSBOOKS } from "@/utils/betting/sportsbooks";

const MAX_SCREENSHOTS = 10;
const MAX_BYTES = 10 * 1024 * 1024;
const RESULTS: { value: BetStatus; label: string }[] = [
  { value: "pending", label: "Open" },
  { value: "won", label: "Won" },
  { value: "lost", label: "Lost" },
  { value: "push", label: "Push" },
  { value: "cancelled", label: "Void" },
];

const toBase64 = (file: File) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(file);
});

async function scanFile(file: File): Promise<ScannedBet[]> {
  const { data, error } = await supabase.functions.invoke("scan-bet-slip", {
    body: { imageBase64: await toBase64(file), mimeType: file.type },
  });
  if (error || !data?.success) throw error ?? new Error(data?.error);
  return Array.isArray(data.bets) ? data.bets : [];
}

const PAGE = 1000; // the most rows one request returns

/** Games a screenshot can be matched with. Only loaded while the dialog is open. */
async function loadGames(): Promise<KnownGame[]> {
  const since = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();
  const games = new Map<string, KnownGame>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("opening_odds")
      .select("event_id, league, home_team, away_team, game_start_time")
      .gt("game_start_time", since)
      .order("event_id")
      .order("book_id")
      .range(from, from + PAGE - 1);
    if (error) throw error;
    data.forEach(g => games.set(g.event_id, g));
    if (data.length < PAGE) return [...games.values()];
  }
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Brings bets in from sportsbook screenshots: read, check, save. No sportsbook password is involved. */
export default function SyncSportsbookDialog({ open, onOpenChange }: Props) {
  const { user } = useAuth();
  const { bets: saved, refetch } = useBetSlip();
  const { refetch: getGames } = useQuery({ queryKey: ["importGames"], queryFn: loadGames, enabled: false });
  const fileInput = useRef<HTMLInputElement>(null);
  const [book, setBook] = useState("auto");
  const [progress, setProgress] = useState<string | null>(null);
  const [found, setFound] = useState<ImportedBet[] | null>(null);
  const [unread, setUnread] = useState(0);
  const [gamesFailed, setGamesFailed] = useState(false);
  // Only rows the person has toggled; the rest follow the plan
  const [choices, setChoices] = useState<Record<string, boolean>>({});
  const [isSaving, setIsSaving] = useState(false);

  const plan = useMemo(() => planImport(found ?? [], saved), [found, saved]);
  const action = (bet: ImportedBet) => plan.get(bet.key)?.kind ?? "new";
  const canSave = (bet: ImportedBet) => missingFields(bet).length === 0;
  const isChosen = (bet: ImportedBet) =>
    canSave(bet) && (choices[bet.key] ?? (action(bet) !== "tracked" && !bet.bonusBet && !bet.unsure));
  const chosen = (found ?? []).filter(isChosen);

  const reset = () => {
    setFound(null);
    setChoices({});
    setUnread(0);
  };

  const close = (next: boolean) => {
    if (progress || isSaving) return;
    if (!next) reset();
    onOpenChange(next);
  };

  const readFiles = async (files: File[]) => {
    const images = files.filter(f => f.type.startsWith("image/") && f.size <= MAX_BYTES).slice(0, MAX_SCREENSHOTS);
    if (images.length < files.length) {
      toast.error("Some files were skipped", { description: `Up to ${MAX_SCREENSHOTS} images, 10 MB each.` });
    }
    if (images.length === 0) return;

    setProgress("Getting ready…");
    try {
      const games = await getGames();
      setGamesFailed(games.isError);
      const screens: ImportedBet[][] = [];
      let failed = 0;
      const now = Date.now();
      for (const [i, image] of images.entries()) {
        setProgress(images.length > 1 ? `Reading screenshot ${i + 1} of ${images.length}…` : "Reading screenshot…");
        try {
          const scanned = await scanFile(image);
          screens.push(scanned.map((raw, n) =>
            readScannedBet(book === "auto" ? raw : { ...raw, sportsbook: book }, `${i}-${n}`, games.data ?? [], now)));
        } catch (e) {
          console.error("Reading a screenshot failed:", e);
          failed++;
        }
      }
      setUnread(failed);
      if (failed === images.length) {
        toast.error("Couldn't read the screenshots", { description: "Nothing was saved. Try again in a minute." });
        return;
      }
      setChoices({});
      setFound(mergeScreens(screens));
    } finally {
      setProgress(null);
    }
  };

  const edit = (key: string, change: Partial<ImportedBet>) =>
    setFound(list => list?.map(b => (b.key === key ? { ...b, ...change } : b)) ?? null);

  const save = async () => {
    if (!user || chosen.length === 0) return;
    setIsSaving(true);
    const now = Date.now();
    const settled = chosen.filter(b => action(b) === "update");
    const added = chosen.filter(b => action(b) !== "update");
    const done = new Set<string>();
    try {
      if (added.length > 0) {
        const { error } = await supabase.from("user_bets").insert(added.map(b => toBetRow(b, user.id, now)));
        if (error) throw error;
        added.forEach(b => done.add(b.key));
      }
      for (const bet of settled) {
        const step = plan.get(bet.key);
        if (step?.kind !== "update") continue;
        const { error } = await supabase
          .from("user_bets")
          .update({ status: bet.status, result_profit: importedProfit(bet), settled_at: new Date(now).toISOString() })
          .eq("id", step.betId)
          .eq("user_id", user.id)
          .eq("status", "pending"); // the automatic grader may have settled it meanwhile
        if (error) throw error;
        done.add(bet.key);
      }
      toast.success("Bets synced", {
        description: [added.length && `${added.length} added`, settled.length && `${settled.length} updated`].filter(Boolean).join(", "),
      });
      await refetch();
      reset();
      onOpenChange(false);
    } catch (e) {
      console.error("Saving imported bets failed:", e);
      // What did save must not be offered again
      setFound(list => list?.filter(b => !done.has(b.key)) ?? null);
      toast.error("Some bets weren't saved", { description: `${done.size} saved, ${chosen.length - done.size} not. Try again.` });
      await refetch();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Sync sportsbook</DialogTitle>
          <DialogDescription>
            {found ? "Check these against your sportsbook before saving." : "Add your bets from screenshots. No sportsbook password needed."}
          </DialogDescription>
        </DialogHeader>

        {progress ? (
          <div className="flex items-center justify-center gap-3 py-12 text-sm" role="status">
            <Loader2 className="h-5 w-5 animate-spin" /> {progress}
          </div>
        ) : !found ? (
          <div className="space-y-4">
            <ol className="list-decimal pl-5 text-sm space-y-1 text-muted-foreground">
              <li>Open My Bets in your sportsbook app.</li>
              <li>Screenshot your open and settled bets. Scroll and take more if needed.</li>
              <li>Choose them here, all at once.</li>
            </ol>
            <Select value={book} onValueChange={setBook}>
              <SelectTrigger aria-label="Sportsbook" className="min-h-[44px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="auto">Detect the sportsbook</SelectItem>
                {SPORTSBOOKS.map(b => <SelectItem key={b.id} value={b.name}>{b.name}</SelectItem>)}
              </SelectContent>
            </Select>
            <Button className="w-full min-h-[44px] gap-2" onClick={() => fileInput.current?.click()}>
              <ImagePlus className="h-4 w-4" /> Choose screenshots
            </Button>
            <input
              ref={fileInput} type="file" accept="image/*" multiple className="hidden" aria-label="Screenshots"
              onChange={e => { const files = Array.from(e.target.files ?? []); e.target.value = ""; void readFiles(files); }}
            />
            <p className="text-xs text-muted-foreground">
              Google's AI reads the images. EdgeIQ saves the bets you approve, not the pictures.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {unread > 0 && (
              <p className="text-sm text-destructive">
                {unread === 1 ? "1 screenshot" : `${unread} screenshots`} couldn't be read. Its bets are not below.
              </p>
            )}
            {gamesFailed && (
              <p className="text-sm text-destructive">The game list didn't load, so these bets won't grade themselves.</p>
            )}
            {found.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">No bets found in these screenshots.</p>}
            {found.map(bet => (
              <BetRow
                key={bet.key} bet={bet} action={action(bet)} chosen={isChosen(bet)} canSave={canSave(bet)}
                onChoose={value => setChoices(c => ({ ...c, [bet.key]: value }))}
                onEdit={change => edit(bet.key, change)}
              />
            ))}
            <div className="flex gap-2 sticky -bottom-6 z-10 -mx-6 -mb-6 bg-background px-6 pb-6 pt-2">
              <Button variant="outline" className="flex-1 min-h-[44px]" onClick={reset} disabled={isSaving}>Start over</Button>
              <Button className="flex-1 min-h-[44px]" onClick={save} disabled={isSaving || chosen.length === 0}>
                {isSaving && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                Save {chosen.length} {chosen.length === 1 ? "bet" : "bets"}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function BetRow({ bet, action, chosen, canSave, onChoose, onEdit }: {
  bet: ImportedBet;
  action: "new" | "update" | "tracked";
  chosen: boolean;
  canSave: boolean;
  onChoose: (value: boolean) => void;
  onEdit: (change: Partial<ImportedBet>) => void;
}) {
  const missing = missingFields(bet);
  const profit = importedProfit(bet);
  const amount = (raw: string) => (Number(raw) > 0 ? Number(raw) : null);
  const price = (raw: string) => (Math.abs(Number(raw)) >= 100 ? Number(raw) : null);
  const notes = [
    missing.length > 0 && `Fill in: ${missing.join(", ")}.`,
    bet.unsure && "Hard to read. Check the numbers.",
    bet.bonusBet && "Bonus bet. Saving it counts the stake as your own money.",
    bet.cashedOut && "Cashed out.",
    bet.status === "pending" && action === "new" && (bet.game ? "Grades itself after the game."
      : isPeriodBet({ bet_type: bet.betType, selection: bet.selection, match_title: bet.matchTitle, league: bet.league ?? undefined })
        ? "Grades itself when that part of the game ends, next time EdgeIQ is open."
        : "You'll mark the result yourself."),
  ].filter(Boolean);

  return (
    <div className="rounded-lg border p-3 space-y-2">
      <div className="flex items-start gap-3">
        <Checkbox
          className="mt-1" checked={chosen} disabled={!canSave} onCheckedChange={v => onChoose(v === true)}
          aria-label={`Save ${bet.selection || "this bet"}`}
        />
        <div className="min-w-0 flex-1">
          {bet.selection
            ? <p className="font-medium break-words">{bet.selection}</p>
            : <Input aria-label="Pick" placeholder="Your pick" onBlur={e => onEdit({ selection: e.target.value.trim() })} />}
          {bet.matchTitle
            ? <p className="text-sm text-muted-foreground break-words">{bet.matchTitle}</p>
            : <Input className="mt-1" aria-label="Game" placeholder="Game" onBlur={e => onEdit({ matchTitle: e.target.value.trim() })} />}
          <p className="text-xs text-muted-foreground">
            {[bet.sportsbook, bet.betType, bet.placedAt && format(bet.placedAt, "MMM d, yyyy")].filter(Boolean).join(" · ")}
          </p>
        </div>
        <Badge variant={action === "tracked" ? "secondary" : "outline"}>
          {action === "new" ? "New" : action === "update" ? "Result" : "Already saved"}
        </Badge>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <label className="text-xs text-muted-foreground">Odds
          <Input type="number" inputMode="text" defaultValue={bet.odds ?? ""} onBlur={e => {
            const odds = price(e.target.value);
            if (odds !== bet.odds) onEdit({ odds, payout: null });
          }} />
        </label>
        <label className="text-xs text-muted-foreground">Stake ($)
          <Input type="number" inputMode="decimal" defaultValue={bet.stake ?? ""} onBlur={e => {
            const stake = amount(e.target.value);
            if (stake !== bet.stake) onEdit({ stake, payout: null });
          }} />
        </label>
        <div className="text-xs text-muted-foreground">Result
          <Select value={bet.status} onValueChange={v => onEdit({ status: v as BetStatus, payout: null, cashedOut: false })}>
            <SelectTrigger aria-label="Result"><SelectValue /></SelectTrigger>
            <SelectContent>{RESULTS.map(r => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>
      {(profit !== null || notes.length > 0) && (
        <p className="text-xs text-muted-foreground">
          {profit !== null && <span className="font-medium text-foreground">{profit < 0 ? "-" : "+"}${Math.abs(profit).toFixed(2)} </span>}
          {notes.join(" ")}
        </p>
      )}
    </div>
  );
}
