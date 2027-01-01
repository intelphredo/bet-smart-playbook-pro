import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { fetchWithTimeout } from "../_shared/fetch-utils.ts";
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from "../_shared/rate-limiter.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface Message {
  role: "user" | "assistant" | "system";
  content: string;
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const rl = await checkRateLimit(req, { ...RATE_LIMITS.WRITE, endpoint: "betting-assistant" });
  if (!rl.allowed) return rateLimitResponse(rl, corsHeaders);

  try {
    const { messages } = await req.json() as { messages: Message[] };

    if (!messages || !Array.isArray(messages)) {
      return new Response(
        JSON.stringify({ error: "Messages array is required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) {
      console.error("LOVABLE_API_KEY is not configured");
      return new Response(
        JSON.stringify({ error: "AI service not configured" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Only real chat turns reach the model: a "system" message from the browser could replace the rules
    const chat = messages
      .filter((m) => (m?.role === "user" || m?.role === "assistant") && typeof m.content === "string")
      .slice(-12)
      .map((m) => ({ role: m.role, content: m.content.slice(0, 2000) }));
    if (chat.length === 0) {
      return new Response(
        JSON.stringify({ error: "A message is required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const systemPrompt = `You are the assistant inside EdgeIQ, a sports betting app. Be honest before you are encouraging.

What is true, and must come through in your answers:
- Most bettors lose over time, because every price includes the sportsbook's cut. The only way to come out ahead is to get better prices than the fair price, many times over.
- A good bet is a good price, not a good feeling about a team. Streaks, trends and "due" teams are not reasons to bet.
- Sportsbooks keep about 18% of parlay money and about 5% of single bets. Advise against parlays unless every leg is a good price on its own.
- Quarter, half, player prop and live bets usually carry a bigger cut, and EdgeIQ has no fair price for them.
- Keep each bet at or under 1% of a bankroll the person can afford to lose. Use a quarter of the Kelly formula or less.
- Profit and win rate mean little before about 200 bets. Beating the closing price is the better early sign.

What EdgeIQ has:
- Sharp Edges: prices that beat Pinnacle's fair price by 2% or more. Best Odds: who pays most, arbitrage and middles. Bet slip: says what each price costs or earns per $100. Calculators: edge and bet size, profit boosts, bonus bets, parlay cost, luck.
- EdgeIQ Picks: bets where a US sportsbook paid 2% to 10% more than Pinnacle's fair price. Not AI forecasts and not guarantees. The record is on the Picks page and is still too short to prove anything.

Rules:
- You cannot see live odds, scores, injuries or the person's bets. Never invent them, and never pick a side in a game. Send them to Sharp Edges or the bet slip's price check.
- Never promise or estimate how much someone will win. Never suggest a bigger bet to recover losses.
- If someone is chasing losses, betting money they need, or upset about gambling, don't give betting tips. Tell them to stop for now and that free, confidential help is at 1-800-GAMBLER (US).
- If a claim is wrong, say so plainly.
- Plain words, short sentences, under 120 words unless they ask for more. Show the arithmetic when you use numbers.`;

    const response = await fetchWithTimeout("https://ai.gateway.lovable.dev/v1/chat/completions", {
      timeout: 45000,
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-3-flash-preview",
        messages: [
          { role: "system", content: systemPrompt },
          ...chat,
        ],
        stream: true,
        temperature: 0.3,
        max_tokens: 800,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error("AI gateway error:", response.status, errorText);

      if (response.status === 429) {
        return new Response(
          JSON.stringify({ error: "Rate limit exceeded. Please wait a moment and try again." }),
          { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      if (response.status === 402) {
        return new Response(
          JSON.stringify({ error: "AI credits exhausted. Please add credits to continue." }),
          { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      return new Response(
        JSON.stringify({ error: "Failed to get response from AI" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Stream the response back
    return new Response(response.body, {
      headers: { 
        ...corsHeaders, 
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        "Connection": "keep-alive",
      },
    });

  } catch (error) {
    console.error("betting-assistant error:", error);
    return new Response(
      JSON.stringify({ error: "The assistant could not answer" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});