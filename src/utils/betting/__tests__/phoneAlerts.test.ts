import { afterEach, describe, expect, it, vi } from "vitest";
import { FeedEvent } from "../../../../supabase/functions/_shared/bet-math";
import { isQuietTime, pickFor, priceMessage } from "../../../../supabase/functions/_shared/alerts";
import { createVapidKeys, encrypt, fromBase64Url, readTarget, sendPush, toBase64Url, vapidHeader } from "../../../../supabase/functions/_shared/web-push";

// The worked example in RFC 8291, section 5 and appendix A
const RFC = {
  target: { endpoint: "https://fcm.googleapis.com/x", keys: { p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", auth: "BTBZMqHH6r4Tts7J_aSIgg" } },
  senderPublic: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
  senderPrivate: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
  salt: "DGv6ra1nlYgDCS1FRnbzlw",
  body: "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
};

afterEach(() => vi.unstubAllGlobals());

describe("sending to phones", () => {
  it("encrypts exactly as the standard's example", async () => {
    const pub = fromBase64Url(RFC.senderPublic);
    const jwk = { kty: "EC", crv: "P-256", x: toBase64Url(pub.slice(1, 33)), y: toBase64Url(pub.slice(33)) };
    const algorithm = { name: "ECDH", namedCurve: "P-256" };
    const pair = {
      publicKey: await crypto.subtle.importKey("jwk", jwk, algorithm, true, []),
      privateKey: await crypto.subtle.importKey("jwk", { ...jwk, d: RFC.senderPrivate }, algorithm, true, ["deriveBits"]),
    };
    const body = await encrypt("When I grow up, I want to be a watermelon", RFC.target, { salt: fromBase64Url(RFC.salt), pair });
    expect(toBase64Url(body)).toBe(RFC.body);
  });
  it("signs for the right service, for less than a day", async () => {
    const keys = await createVapidKeys();
    const header = await vapidHeader("https://web.push.apple.com/abc", keys, "https://edgeiq.lovable.app", 1_800_000_000_000);
    const [, jwt, k] = header.match(/^vapid t=(.+), k=(.+)$/)!;
    const [head, claims, signature] = jwt.split(".");
    expect(k).toBe(keys.public_key);
    expect(JSON.parse(new TextDecoder().decode(fromBase64Url(claims)))).toEqual({ aud: "https://web.push.apple.com", exp: 1_800_043_200, sub: "https://edgeiq.lovable.app" });
    const key = await crypto.subtle.importKey("raw", fromBase64Url(k), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    expect(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, fromBase64Url(signature), new TextEncoder().encode(`${head}.${claims}`))).toBe(true);
  });
  it("only accepts addresses of real push services", () => {
    const at = (endpoint: string) => readTarget({ ...RFC.target, endpoint });
    for (const ok of ["https://fcm.googleapis.com/fcm/send/a", "https://web.push.apple.com/a", "https://updates.push.services.mozilla.com/wpush/v2/a"]) expect(at(ok)).not.toBeNull();
    for (const bad of ["http://fcm.googleapis.com/a", "https://169.254.169.254/", "https://fcm.googleapis.com.evil.com/a", "https://evil.com/?fcm.googleapis.com", "https://fcm.googleapis.com:8080/a", "nope"]) expect(at(bad)).toBeNull();
    expect(readTarget({ ...RFC.target, keys: { p256dh: "AAAA", auth: RFC.target.keys.auth } })).toBeNull();
  });
  it("knows when a device has turned alerts off", async () => {
    const keys = await createVapidKeys();
    const message = { title: "t", body: "b", url: "/", tag: "x" };
    for (const [status, result] of [[201, "sent"], [410, "gone"], [404, "gone"], [500, "failed"]] as const) {
      const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => new Response(null, { status }));
      vi.stubGlobal("fetch", fetchMock);
      expect(await sendPush(RFC.target, message, keys, "https://edgeiq.lovable.app", 900)).toBe(result);
      expect((fetchMock.mock.calls[0][1].headers as Record<string, string>).TTL).toBe("900");
    }
  });
});

describe("what gets sent", () => {
  const now = Date.parse("2027-01-01T20:00:00Z");
  const book = (key: string, title: string, home: number, away: number) => ({
    key, title, last_update: new Date(now - 60_000).toISOString(),
    markets: [{ key: "h2h", outcomes: [{ name: "Denver Broncos", price: home }, { name: "Kansas City Chiefs", price: away }] }],
  });
  const event: FeedEvent = {
    id: "g1", home_team: "Denver Broncos", away_team: "Kansas City Chiefs", commence_time: "2027-01-02T20:25:00Z",
    bookmakers: [book("pinnacle", "Pinnacle", -120, 110), book("fanduel", "FanDuel", -125, 122), book("hardrockbet", "Hard Rock Bet", -140, 128)],
  };
  it("uses only the person's sportsbooks", () => {
    expect(pickFor(event, [], now)?.book).toBe("Hard Rock Bet");
    expect(pickFor(event, ["fanduel"], now)?.book).toBe("FanDuel");
    expect(pickFor(event, ["draftkings"], now)).toBeNull();
  });
  it("says where, what, the price and why", () => {
    const m = priceMessage(event, pickFor(event, ["fanduel"], now)!);
    expect(m.title).toBe("FanDuel: Kansas City Chiefs to win +122");
    expect(m.body).toBe("Fair price +115, a 3.2% edge. Kansas City Chiefs @ Denver Broncos, Sat 1:25 PM. Check the price before you bet.");
    expect(m.url).toBe("/game/g1?bet=moneyline.away.fanduel");
  });
  it("stays quiet at night in Denver", () => {
    expect(isQuietTime(Date.parse("2027-01-01T05:59:00Z"))).toBe(false); // 10:59 PM
    expect(isQuietTime(Date.parse("2027-01-01T06:00:00Z"))).toBe(true); // 11 PM
    expect(isQuietTime(Date.parse("2027-01-01T13:59:00Z"))).toBe(true); // 6:59 AM
    expect(isQuietTime(Date.parse("2027-01-01T14:10:00Z"))).toBe(false); // 7:10 AM
    expect(isQuietTime(Date.parse("2027-07-01T12:30:00Z"))).toBe(true); // 6:30 AM in summer
  });
});
