import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { deliver, getVapidKeys } from "../_shared/push-store.ts";
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from "../_shared/rate-limiter.ts";
import { readTarget } from "../_shared/web-push.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const MAX_DEVICES = 10;
const BOOK_ID = /^[a-z0-9_]{1,40}$/;

/**
 * Phone alert settings for the signed-in person's own devices. Actions:
 * key, save (turn on or change), remove, test, pause. Nobody can send to anyone else's device.
 */
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const rl = await checkRateLimit(req, { ...RATE_LIMITS.WRITE, endpoint: "send-push-notification" });
  if (!rl.allowed) return rateLimitResponse(rl, corsHeaders);

  try {
    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: { user } } = await supabase.auth.getUser(token);
    if (!user) return json({ error: "Sign in to use phone alerts" }, 401);

    const body = await req.json().catch(() => ({}));
    const mine = () => supabase.from("push_subscriptions");

    if (body.action === "key") return json({ key: (await getVapidKeys(supabase)).public_key });

    if (body.action === "pause") {
      const hours = Number(body.hours);
      if (!(hours >= 0 && hours <= 24 * 365)) return json({ error: "Invalid pause" }, 400);
      const { error } = await mine().update({ paused_until: hours > 0 ? new Date(Date.now() + hours * 3600_000).toISOString() : null }).eq("user_id", user.id);
      if (error) throw error;
      return json({ success: true });
    }

    if (body.action === "save") {
      const target = readTarget(body.subscription);
      if (!target) return json({ error: "This browser's alerts aren't supported" }, 400);
      const books = Array.isArray(body.books) ? body.books.filter((b: unknown) => typeof b === "string" && BOOK_ID.test(b)).slice(0, 20) : [];
      const settings = { prices: body.prices === true, results: body.results === true, books };

      const { data: existing, error: readError } = await mine().select("id, endpoint").eq("user_id", user.id).order("created_at");
      if (readError) throw readError;
      if (existing.some((d) => d.endpoint === target.endpoint)) {
        const { error } = await mine().update(settings).eq("user_id", user.id).eq("endpoint", target.endpoint);
        if (error) throw error;
        return json({ success: true });
      }
      // A shared phone alerts whoever signed in last, never the person before
      const taken = await mine().delete().eq("endpoint", target.endpoint);
      if (taken.error) throw taken.error;
      const extra = existing.slice(0, Math.max(0, existing.length - MAX_DEVICES + 1)).map((d) => d.id);
      if (extra.length > 0) await mine().delete().in("id", extra);
      const { error } = await mine().insert({ user_id: user.id, subscription: target, ...settings });
      if (error) throw error;
      return json({ success: true });
    }

    const endpoint = typeof body.endpoint === "string" ? body.endpoint : "";
    if (body.action === "remove") {
      const { error } = await mine().delete().eq("user_id", user.id).eq("endpoint", endpoint);
      if (error) throw error;
      return json({ success: true });
    }

    if (body.action === "test") {
      const { data: device, error } = await mine().select("id, subscription").eq("user_id", user.id).eq("endpoint", endpoint).maybeSingle();
      if (error) throw error;
      if (!device) return json({ error: "Alerts are off on this device" }, 404);
      const sent = await deliver(supabase, device, {
        title: "EdgeIQ alerts are on", body: "You'll hear when one of your sportsbooks beats the fair price.", url: "/sharp-edges", tag: "test",
      }, await getVapidKeys(supabase), 60);
      return sent ? json({ success: true }) : json({ error: "The alert couldn't be delivered" }, 502);
    }
    return json({ error: "Unknown action" }, 400);
  } catch (error) {
    console.error("Phone alerts error:", error);
    return json({ error: "Something went wrong. Try again." }, 500);
  }
});
