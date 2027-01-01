import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import type { FeedEvent } from "./bet-math.ts";
import { isQuietTime, MAX_PRICE_ALERTS_PER_DAY, pickFor, PRICE_TTL_SECONDS, priceMessage, RESULT_TTL_SECONDS } from "./alerts.ts";
import { createVapidKeys, type PushMessage, type PushTarget, readTarget, sendPush, type VapidKeys } from "./web-push.ts";

const CONTACT = "https://edgeiq.lovable.app";

interface Device {
  id: string;
  user_id: string;
  subscription: PushTarget;
  books: string[];
}

/** The app's key pair, created the first time it's needed. */
export async function getVapidKeys(supabase: SupabaseClient): Promise<VapidKeys> {
  const read = async () => {
    const { data, error } = await supabase.from("push_keys").select("public_key, private_key").maybeSingle();
    if (error) throw error;
    return data as VapidKeys | null;
  };
  const saved = await read();
  if (saved) return saved;
  // If two requests race, the first insert wins and both read it back
  const { error } = await supabase.from("push_keys").upsert({ id: true, ...(await createVapidKeys()) }, { onConflict: "id", ignoreDuplicates: true });
  if (error) throw error;
  return (await read())!;
}

/** Sends to one device and forgets it when it has turned alerts off. */
export async function deliver(supabase: SupabaseClient, device: Pick<Device, "id" | "subscription">, message: PushMessage, keys: VapidKeys, ttl: number): Promise<boolean> {
  const target = readTarget(device.subscription);
  const result = target ? await sendPush(target, message, keys, CONTACT, ttl).catch((e) => {
    console.error("Push failed:", e);
    return "failed" as const;
  }) : "gone";
  if (result === "gone") await supabase.from("push_subscriptions").delete().eq("id", device.id);
  return result === "sent";
}

async function listening(supabase: SupabaseClient, topic: "prices" | "results", now: number, userIds?: string[]): Promise<Device[]> {
  let query = supabase.from("push_subscriptions").select("id, user_id, subscription, books")
    .eq(topic, true).or(`paused_until.is.null,paused_until.lt.${new Date(now).toISOString()}`);
  if (userIds) query = query.in("user_id", userIds);
  const { data, error } = await query;
  if (error) throw error;
  return data as Device[];
}

/** Tells each device about good prices at its own sportsbooks: once per game, a few a day at most. */
export async function sendPriceAlerts(supabase: SupabaseClient, events: FeedEvent[], league: string): Promise<number> {
  const now = Date.now();
  if (events.length === 0 || isQuietTime(now)) return 0;
  const devices = await listening(supabase, "prices", now);
  if (devices.length === 0) return 0;
  const keys = await getVapidKeys(supabase);
  let sent = 0;
  for (const device of devices) {
    const found = events.flatMap((event) => {
      const pick = pickFor(event, device.books, now, league);
      return pick ? [{ event, pick }] : [];
    }).sort((a, b) => b.pick.edgePercent - a.pick.edgePercent);
    if (found.length === 0) continue;
    const { count, error } = await supabase.from("push_sent").select("event_id", { count: "exact", head: true })
      .eq("subscription_id", device.id).gte("sent_at", new Date(now - 24 * 3600_000).toISOString());
    if (error) throw error;
    let left = MAX_PRICE_ALERTS_PER_DAY - (count ?? 0);
    for (const { event, pick } of found) {
      if (left <= 0) break;
      // Claimed before sending, so an overlapping run can't announce it twice
      const claim = await supabase.from("push_sent").insert({ subscription_id: device.id, event_id: event.id });
      if (claim.error) continue;
      if (await deliver(supabase, device, priceMessage(event, pick), keys, PRICE_TTL_SECONDS)) {
        sent++;
        left--;
      } else {
        await supabase.from("push_sent").delete().eq("subscription_id", device.id).eq("event_id", event.id);
      }
    }
  }
  return sent;
}

/** Tells people how their own bets ended. */
export async function sendResultAlerts(supabase: SupabaseClient, results: { user_id: string; bet_id: string; title: string; message: string }[]): Promise<number> {
  const now = Date.now();
  if (results.length === 0 || isQuietTime(now)) return 0;
  const devices = await listening(supabase, "results", now, [...new Set(results.map((r) => r.user_id))]);
  if (devices.length === 0) return 0;
  const keys = await getVapidKeys(supabase);
  let sent = 0;
  for (const device of devices) {
    for (const r of results.filter((x) => x.user_id === device.user_id)) {
      const message = { title: r.title, body: r.message, url: "/bet-history", tag: `bet-${r.bet_id}` };
      if (await deliver(supabase, device, message, keys, RESULT_TTL_SECONDS)) sent++;
    }
  }
  return sent;
}
