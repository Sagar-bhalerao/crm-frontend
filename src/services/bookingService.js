import CryptoJS from "crypto-js";

/**
 * Imagicaa booking backend (nucleus_api): ticket products and prices for the
 * quotation builder. Called straight from the browser, so these values end up
 * in the frontend bundle. Keep them in .env.local so they stay out of git.
 */
const BASE_URL = process.env.NEXT_PUBLIC_BOOKING_API_URL || "https://booking-backend.imagicaaworld.com/nucleus_api";
const USERNAME = process.env.NEXT_PUBLIC_BOOKING_API_USER;
const PASSWORD = process.env.NEXT_PUBLIC_BOOKING_API_PASSWORD;
const SECRET = process.env.NEXT_PUBLIC_BOOKING_API_SECRET;

// The token's lifetime isn't published, so reuse it for a while and fetch a
// new one early, or straight away if the API rejects it
const TOKEN_TTL_MS = 30 * 60 * 1000;
let cached = null; // { token, expiresAt }
let pending = null; // shared by searches that start while a token is on its way

/** Same as the Postman pre-request script: AES-CBC with a fresh key and IV each time. */
function encryptCredentials() {
  const key = CryptoJS.lib.WordArray.random(32);
  const iv = CryptoJS.lib.WordArray.random(16);
  const encrypted = CryptoJS.AES.encrypt(`${USERNAME}:${PASSWORD}:${SECRET}`, key, {
    iv,
    mode: CryptoJS.mode.CBC,
    padding: CryptoJS.pad.Pkcs7,
  }).toString();
  return { encrypted, key: key.toString(CryptoJS.enc.Hex), iv: iv.toString(CryptoJS.enc.Hex) };
}

export async function getToken({ fresh = false } = {}) {
  if (!fresh && cached && cached.expiresAt > Date.now()) return cached.token;
  if (pending) return pending;

  pending = (async () => {
    const res = await fetch(`${BASE_URL}/generate_token.php`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(encryptCredentials()),
    });
    const body = await res.json().catch(() => ({}));
    const token = body.token ?? body.Data?.token ?? body.data?.token ?? body.access_token;
    if (!res.ok || !token) throw new Error(body.Message || body.message || "Couldn't sign in to the booking API.");
    cached = { token, expiresAt: Date.now() + TOKEN_TTL_MS };
    return token;
  })();

  try {
    return await pending;
  } finally {
    pending = null;
  }
}

/** Turns "Food &amp; Beverage" back into "Food & Beverage". */
/** "<p>TP Lunch &amp; Hi-Tea</p>" → "TP Lunch & Hi-Tea": the catalogue's titles carry HTML. */
function decode(text) {
  if (!text) return "";
  return new DOMParser().parseFromString(String(text), "text/html").body.textContent.trim();
}

const toNumber = (v) => (v === undefined || v === null || v === "" ? undefined : Number(v));

/**
 * Products for one business unit on one visit date, matching a name or PLU code.
 * Returns { sku, title, ticketType, sellingPrice, mrp, cgst, sgst }[].
 */
export async function getProducts({ destination, visitDate, searchTerm }) {
  const query = new URLSearchParams({ destination, visit_date: visitDate, search_term: searchTerm });

  const call = async (token) =>
    fetch(`${BASE_URL}/get_plu.php?${query}`, { headers: { Authorization: `Bearer ${token}` } });

  let res = await call(await getToken());
  if (res.status === 401 || res.status === 403) {
    res = await call(await getToken({ fresh: true }));
  }

  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.Message || "Product search failed.");

  return (Array.isArray(body.Data) ? body.Data : []).map((p) => ({
    sku: p.sku,
    title: decode(p.title),
    ticketType: decode(p.ticket_type),
    sellingPrice: toNumber(p.selling_price) ?? 0,
    mrp: toNumber(p.mrp),
    cgst: toNumber(p.cgst),
    sgst: toNumber(p.sgst),
  }));
}