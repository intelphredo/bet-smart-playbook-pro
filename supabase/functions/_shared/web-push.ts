/**
 * Web Push without a library: message encryption (RFC 8291) and sender identification (RFC 8292).
 * Only Web Crypto and fetch, so the app's test suite covers it.
 */
export interface PushTarget {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}
export interface VapidKeys {
  public_key: string;
  private_key: JsonWebKey;
}

const text = new TextEncoder();
const EC = { name: "ECDH", namedCurve: "P-256" } as const;

export const toBase64Url = (bytes: ArrayBuffer | Uint8Array): string => {
  let binary = "";
  for (const b of bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
export const fromBase64Url = (value: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

const join = (...parts: Uint8Array[]): Uint8Array<ArrayBuffer> => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};

const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /\.push\.apple\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/];

/** A subscription from a real push service. Anything else could point the server at any address. */
export function readTarget(value: unknown): PushTarget | null {
  const v = value as Partial<PushTarget> | null;
  if (typeof v?.endpoint !== "string" || v.endpoint.length > 1000) return null;
  if (typeof v.keys?.p256dh !== "string" || typeof v.keys?.auth !== "string") return null;
  try {
    const url = new URL(v.endpoint);
    if (url.protocol !== "https:" || url.port || url.username || !PUSH_HOSTS.some((h) => h.test(url.hostname))) return null;
    if (fromBase64Url(v.keys.p256dh).length !== 65 || fromBase64Url(v.keys.auth).length !== 16) return null;
  } catch {
    return null;
  }
  return { endpoint: v.endpoint, keys: { p256dh: v.keys.p256dh, auth: v.keys.auth } };
}

export async function createVapidKeys(): Promise<VapidKeys> {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]) as CryptoKeyPair;
  return {
    public_key: toBase64Url(await crypto.subtle.exportKey("raw", pair.publicKey)),
    private_key: await crypto.subtle.exportKey("jwk", pair.privateKey),
  };
}

async function hkdf(secret: Uint8Array<ArrayBuffer>, salt: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, length: number) {
  const key = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, length * 8));
}

/** `fixed` is only for checking against the RFC's worked example. */
export async function encrypt(message: string, target: PushTarget, fixed?: { salt: Uint8Array<ArrayBuffer>; pair: CryptoKeyPair }) {
  const pair = fixed?.pair ?? await crypto.subtle.generateKey(EC, true, ["deriveBits"]) as CryptoKeyPair;
  const salt = fixed?.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const ours = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const theirs = fromBase64Url(target.keys.p256dh);
  const theirKey = await crypto.subtle.importKey("raw", theirs, EC, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: theirKey }, pair.privateKey, 256));

  const ikm = await hkdf(shared, fromBase64Url(target.keys.auth), join(text.encode("WebPush: info\0"), theirs, ours), 32);
  const key = await hkdf(ikm, salt, text.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(ikm, salt, text.encode("Content-Encoding: nonce\0"), 12);

  const aes = await crypto.subtle.importKey("raw", key, "AES-GCM", false, ["encrypt"]);
  // 2 marks the last (only) record
  const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aes, join(text.encode(message), new Uint8Array([2])));
  const header = new Uint8Array(21);
  header.set(salt);
  new DataView(header.buffer).setUint32(16, 4096);
  header[20] = ours.length;
  return join(header, ours, new Uint8Array(sealed));
}

/** Proves to the push service who is sending. */
export async function vapidHeader(endpoint: string, keys: VapidKeys, contact: string, now = Date.now()): Promise<string> {
  const part = (value: unknown) => toBase64Url(text.encode(JSON.stringify(value)));
  const claims = { aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: contact };
  const unsigned = `${part({ typ: "JWT", alg: "ES256" })}.${part(claims)}`;
  const key = await crypto.subtle.importKey("jwk", keys.private_key, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, text.encode(unsigned));
  return `vapid t=${unsigned}.${toBase64Url(signature)}, k=${keys.public_key}`;
}

export interface PushMessage {
  title: string;
  body: string;
  /** Page to open, within the app */
  url: string;
  /** A newer message with the same tag replaces the older one */
  tag: string;
}

/** "gone" means the device turned alerts off, so its subscription can be removed. */
export async function sendPush(
  target: PushTarget, message: PushMessage, keys: VapidKeys, contact: string, ttlSeconds: number,
): Promise<"sent" | "gone" | "failed"> {
  const response = await fetch(target.endpoint, {
    method: "POST",
    redirect: "manual",
    signal: AbortSignal.timeout(10_000),
    headers: {
      Authorization: await vapidHeader(target.endpoint, keys, contact),
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: String(ttlSeconds),
      Urgency: "high",
    },
    body: await encrypt(JSON.stringify(message), target),
  });
  if (response.ok) return "sent";
  if (response.status === 404 || response.status === 410) return "gone";
  console.error(`Push refused: ${response.status} ${(await response.text()).slice(0, 200)}`);
  return "failed";
}
