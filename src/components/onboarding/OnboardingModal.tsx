import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const STORAGE_KEY = "edgeiq_onboarding_complete";

const STEPS = [
  ["Find a good price", "Sharp Edges lists sportsbook prices that pay more than Pinnacle's fair price. Some days there are none."],
  ["Compare the books", "Best Odds shows every sportsbook's price on a game. Pick the books you use and the rest disappear."],
  ["Keep score", "Track your bets. EdgeIQ grades them and shows whether you beat the closing price, which says more than a hot week."],
];

/** One screen on the first visit: what the app does and where to start. */
export function OnboardingModal() {
  const [isOpen, setIsOpen] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    if (localStorage.getItem(STORAGE_KEY)) return;
    const timer = setTimeout(() => setIsOpen(true), 500);
    return () => clearTimeout(timer);
  }, []);

  const close = () => {
    localStorage.setItem(STORAGE_KEY, "true");
    setIsOpen(false);
  };

  return (
    <Dialog open={isOpen} onOpenChange={open => !open && close()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Welcome to EdgeIQ</DialogTitle>
          <DialogDescription>Three things it does:</DialogDescription>
        </DialogHeader>
        <ol className="space-y-4">
          {STEPS.map(([title, text], i) => (
            <li key={title} className="flex gap-3 text-sm">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary" aria-hidden>{i + 1}</span>
              <span><span className="font-semibold">{title}.</span> <span className="text-muted-foreground">{text}</span></span>
            </li>
          ))}
        </ol>
        <div className="mt-2 flex justify-end gap-2">
          <Button variant="ghost" onClick={close}>Close</Button>
          <Button onClick={() => { close(); navigate("/sharp-edges"); }}>Open Sharp Edges</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default OnboardingModal;
