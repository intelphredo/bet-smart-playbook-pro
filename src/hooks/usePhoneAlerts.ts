import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useMySportsbooks } from "@/hooks/useMySportsbooks";

export interface AlertTopics { prices: boolean; results: boolean }
type Status = "checking" | "signed-out" | "install" | "unsupported" | "blocked" | "off" | "on";

async function call<T = unknown>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("send-push-notification", { body });
  if (error) {
    const reply = await (error as { context?: Response }).context?.json?.().catch(() => null);
    throw new Error(reply?.error ?? "Couldn't reach EdgeIQ. Try again.");
  }
  return data as T;
}

/** Stops alerts for a while on all of this person's devices. 0 starts them again. */
export const pausePhoneAlerts = (hours: number) =>
  call({ action: "pause", hours }).catch(e => console.error("Pausing alerts failed:", e));

const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

/** iPhones and iPads only allow alerts once the app is on the Home Screen. */
function needsInstall(): boolean {
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return apple && !window.matchMedia?.("(display-mode: standalone)").matches;
}

const keyBytes = (key: string) =>
  Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));

const currentSubscription = async () =>
  (await navigator.serviceWorker.getRegistration("/"))?.pushManager.getSubscription() ?? null;

export function usePhoneAlerts() {
  const { user, loading } = useAuth();
  const { books } = useMySportsbooks();
  const [status, setStatus] = useState<Status>("checking");
  const [topics, setTopics] = useState<AlertTopics>({ prices: true, results: true });
  const [busy, setBusy] = useState(false);
  const userId = user?.id;
  const bookList = books.join(",");

  useEffect(() => {
    if (loading) return;
    let current = true;
    (async () => {
      if (!userId) return setStatus("signed-out");
      if (needsInstall()) return setStatus("install");
      if (!supported()) return setStatus("unsupported");
      if (Notification.permission === "denied") return setStatus("blocked");
      const subscription = await currentSubscription();
      if (!subscription) return current && setStatus("off");
      const { data } = await supabase.from("push_subscriptions").select("prices, results, books").eq("endpoint", subscription.endpoint).maybeSingle();
      if (!current) return;
      if (!data) return setStatus("off");
      setTopics({ prices: data.prices, results: data.results });
      setStatus("on");
      // Sportsbooks changed since alerts were set up
      if ((data.books ?? []).join(",") !== bookList) {
        await call({ action: "save", subscription: subscription.toJSON(), prices: data.prices, results: data.results, books: bookList ? bookList.split(",") : [] });
      }
    })().catch(e => {
      console.error("Checking phone alerts failed:", e);
      if (current) setStatus(s => (s === "checking" ? "off" : s));
    });
    return () => { current = false; };
  }, [userId, loading, bookList]);

  // Fetched ahead, so the phone can register right after the tap
  const serverKey = useRef<Promise<string> | null>(null);
  const loadKey = useCallback(() => {
    serverKey.current ??= call<{ key: string }>({ action: "key" }).then(r => r.key).catch(e => {
      serverKey.current = null; // try again next time
      throw e;
    });
    return serverKey.current;
  }, []);
  useEffect(() => {
    if (status === "off") loadKey().catch(e => console.error("Loading the alert key failed:", e));
  }, [status, loadKey]);

  const save = useCallback(async (next: AlertTopics) => {
    setBusy(true);
    try {
      // Asked first: phones only allow the question straight after a tap
      if (await Notification.requestPermission() !== "granted") {
        setStatus(Notification.permission === "denied" ? "blocked" : "off");
        return false;
      }
      const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      const key = await loadKey();
      // An address made with another key can never receive anything
      const usedKey = subscription?.options.applicationServerKey;
      if (subscription && (!usedKey || String(new Uint8Array(usedKey)) !== String(keyBytes(key)))) {
        await subscription.unsubscribe();
        subscription = null;
      }
      subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) }).catch(e => {
        console.error("Push registration failed:", e);
        throw new Error("This browser wouldn't set up alerts. Try again outside a private window.");
      });
      await call({ action: "save", subscription: subscription.toJSON(), ...next, books: bookList ? bookList.split(",") : [] });
      setTopics(next);
      setStatus("on");
      return true;
    } finally {
      setBusy(false);
    }
  }, [bookList, loadKey]);

  const turnOff = useCallback(async () => {
    setBusy(true);
    try {
      const subscription = await currentSubscription();
      if (subscription) {
        await call({ action: "remove", endpoint: subscription.endpoint });
        await subscription.unsubscribe();
      }
      setStatus("off");
    } finally {
      setBusy(false);
    }
  }, []);

  const test = useCallback(async () => {
    const subscription = await currentSubscription();
    await call({ action: "test", endpoint: subscription?.endpoint });
  }, []);

  return { status, topics, busy, books, save, turnOff, test };
}
