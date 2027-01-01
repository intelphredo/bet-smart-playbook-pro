import { useNavigate } from "react-router-dom";
import { ImagePlus } from "lucide-react";
import { Button } from "@/components/ui/button";

const SYNC_PATH = "/bet-history?sync=1";

/** Opens My Bets with the sync window showing. Signed-out people are asked to sign in there. */

export function SyncButton({ className }: { className?: string }) {
  const navigate = useNavigate();
  return (
    <Button className={className} onClick={() => navigate(SYNC_PATH)}>
      <ImagePlus className="mr-2 h-4 w-4" aria-hidden /> Sync sportsbook
    </Button>
  );
}
