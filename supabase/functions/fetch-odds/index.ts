import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from "../_shared/rate-limiter.ts";
import { fetchWithRetry } from "../_shared/fetch-utils.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { openingRows } from "../_shared/bet-math.ts";
import { ACTIVE_LEAGUES, SPORT_KEYS } from "../_shared/sport-keys.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const ODDS_API_BASE_URL = "https://api.the-odds-api.com/v4";

// Pinnacle is the sharp reference; the rest are books to bet at. Up to 10 books cost the
// same as one region, so don't add an 11th. Caesars (williamhill_us) and Fanatics only
// return prices on a paid Odds API plan. Keep src/utils/betting/sportsbooks.ts in step.
const DEFAULT_BOOKMAKERS = Deno.env.get("ODDS_BOOKMAKERS") ||
  "pinnacle,fanduel,draftkings,betmgm,williamhill_us,fanatics,betrivers,espnbet,hardrockbet,ballybet";

// Visitors share one upstream call for two minutes instead of each spending credits
const CACHE_TTL_MS = 2 * 60 * 1000;
const cache = new Map<string, { at: number; body: string }>();

/** Keeps the first price seen for each game. A failure here is logged and never breaks the odds. */
// deno-lint-ignore no-explicit-any
async function saveOpeningOdds(events: any[]) {
  try {
    const rows = openingRows(events, Date.now());
    if (rows.length === 0) return;
    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { error } = await supabase.rpc("save_opening_odds", { p_rows: rows });
    if (error) console.error("Saving opening odds failed:", error);
  } catch (error) {
    console.error("Saving opening odds failed:", error);
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const rateLimitResult = await checkRateLimit(req, {
      ...RATE_LIMITS.PUBLIC_READ,
      endpoint: "fetch-odds",
    });
    if (!rateLimitResult.allowed) {
      return rateLimitResponse(rateLimitResult, corsHeaders);
    }

    const apiKey = Deno.env.get("ODDS_API_KEY");
    if (!apiKey) {
      return new Response(
        JSON.stringify({ error: "Odds API key not configured" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const url = new URL(req.url);
    const league = url.searchParams.get("league") || "ALL";
    // Fixed here, not read from the URL: callers must not be able to raise the credit cost
    const markets = "h2h,spreads,totals";
    const bookmakers = DEFAULT_BOOKMAKERS;

    const cacheKey = league;
    const cached = cache.get(cacheKey);
    if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
      return new Response(cached.body, { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    console.log(`Fetching odds for league: ${league}`);

    const sportsToFetch = league === "ALL" 
      ? Object.entries(SPORT_KEYS).filter(([name]) => ACTIVE_LEAGUES.includes(name))
      : [[league, SPORT_KEYS[league]]].filter(([_, key]) => key);

    if (sportsToFetch.length === 0) {
      return new Response(
        JSON.stringify({ error: `Unknown league: ${league}` }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const results = await Promise.allSettled(
      sportsToFetch.map(async ([leagueName, sportKey]) => {
        const oddsUrl = `${ODDS_API_BASE_URL}/sports/${sportKey}/odds?apiKey=${apiKey}&markets=${markets}&bookmakers=${bookmakers}&oddsFormat=american`;
        
        console.log(`Fetching: ${leagueName} (${sportKey})`);
        
        const response = await fetchWithRetry(oddsUrl, { timeout: 15000 });
        
        if (!response.ok) {
          const errorText = await response.text();
          console.error(`Error fetching ${leagueName}: ${response.status} - ${errorText}`);
          throw new Error(`${leagueName}: ${response.status}`);
        }

        const data = await response.json();
        const remainingRequests = response.headers.get("x-requests-remaining");
        const usedRequests = response.headers.get("x-requests-used");
        
        console.log(`${leagueName}: ${data.length} events, API usage: ${usedRequests} used, ${remainingRequests} remaining`);

        return {
          league: leagueName,
          events: data,
          apiUsage: { remaining: remainingRequests, used: usedRequests },
        };
      })
    );

    const successfulResults = results
      .filter((r): r is PromiseFulfilledResult<any> => r.status === "fulfilled")
      .map(r => r.value);

    const failedResults = results
      .filter((r): r is PromiseRejectedResult => r.status === "rejected")
      .map(r => r.reason.message);

    const allEvents = successfulResults.flatMap(r => 
      r.events.map((event: any) => ({ ...event, league: r.league }))
    );

    const apiUsage = successfulResults[0]?.apiUsage || { remaining: "unknown", used: "unknown" };

    console.log(`Total events fetched: ${allEvents.length}`);

    // Every league failing means a bad key, spent quota or an outage: say so
    if (successfulResults.length === 0) {
      return new Response(
        JSON.stringify({ success: false, error: "Odds provider returned no data", errors: failedResults }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    await saveOpeningOdds(allEvents);

    const body = JSON.stringify({
      success: true,
      events: allEvents,
      totalEvents: allEvents.length,
      apiUsage,
      errors: failedResults.length > 0 ? failedResults : undefined,
      fetchedAt: new Date().toISOString(),
    });
    if (cache.size > 50) cache.clear();
    cache.set(cacheKey, { at: Date.now(), body });

    return new Response(body, {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  } catch (error) {
    console.error("Error in fetch-odds function:", error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
