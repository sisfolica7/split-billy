// Split Billy: receipt scanner using Google Gemini (free tier).
// Receives a receipt photo from the app, asks Gemini to read it, and returns the items as JSON.
// Your GEMINI_API_KEY stays here on the server and is never sent to the browser.

// Models to try in order: if the first is busy or out of free quota, the next one is used.
// Flash-Lite goes first: it thinks the least, so it answers fastest, and reading a receipt doesn't need deep thinking.
const MODELS = (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite,gemini-3.6-flash,gemini-3.8-flash')
  .split(',').map(s => s.trim()).filter(Boolean);
// Lowest thinking level each model accepts (less thinking = much faster answers).
const THINK = { 'gemini-3.8-flash': 'low' };
const thinkingFor = m => THINK[m] || 'minimal';
const DAILY_LIMIT = parseInt(process.env.DAILY_SCAN_LIMIT || '20', 10); // scans per person (IP) per day
const MAX_BYTES = 4 * 1024 * 1024;
const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];

const PROMPT = `You are reading a photo of a restaurant or shop bill/receipt. Extract every purchased line item.
Return ONLY JSON in this exact shape:
{"merchant":string,"currency":ISO 4217 code (use "IDR" for Rp/Rupiah),"items":[{"name":string,"price":number}],"tax":number,"service":number,"discount":number,"total":number}
Rules:
- "merchant" is the shop/restaurant name only (e.g. "Udonku - Midplaza 1"), not the address.
- "price" is the LINE TOTAL for that row (qty x unit price, after any per-item discount). If qty > 1, add " xN" to the name.
- Write item names in normal capitalisation (e.g. "Chicken Carbonara Udon").
- Numbers are plain JSON numbers with no separators. Indonesian bills use "." for thousands (45.000 means 45000, 19.635 means 19635).
- tax = PB1/PPN/VAT/GST/restaurant tax amount.
- service = service charge (SC/Service/Svc) PLUS any other fees such as platform fee, packaging or delivery fee, added together.
- discount = bill-level discount/promo/voucher as a positive number.
- Use 0 when something is absent. total = the final grand total printed on the bill, or 0 if unreadable.
- Skip subtotal rows, payment/change rows, item counts and headers. If the image is not a bill, return {"items":[]}.`;

// ---- Daily limit per person ---------------------------------------------
// With Upstash Redis connected (free, see README) the limit is exact.
// Without it, a best-effort in-memory counter is used.
const mem = new Map();
async function overLimit(ip) {
  const key = `scan:${new Date().toISOString().slice(0, 10)}:${ip}`;
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (url && token) {
    try {
      const r = await fetch(`${url}/pipeline`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify([['INCR', key], ['EXPIRE', key, '90000']]),
      });
      const out = await r.json();
      return Number(out?.[0]?.result || 0) > DAILY_LIMIT;
    } catch (e) { /* fall back to memory */ }
  }
  const n = (mem.get(key) || 0) + 1;
  mem.set(key, n);
  return n > DAILY_LIMIT;
}

async function askGemini(model, image, type, ms, think = true) {
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ inline_data: { mime_type: type, data: image } }, { text: PROMPT }] }],
      generationConfig: {
        temperature: 0,
        responseMimeType: 'application/json',
        ...(think ? { thinkingConfig: { thinkingLevel: thinkingFor(model) } } : {}),
      },
    }),
    signal: AbortSignal.timeout(ms), // never wait forever on one model
  });
  if (!r.ok) {
    const body = (await r.text()).slice(0, 400);
    const err = new Error(`Gemini ${model} ${r.status}: ${body}`);
    err.status = r.status;
    err.badKey = /api[_ ]?key/i.test(body);
    throw err;
  }
  const data = await r.json();
  const text = (data.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
  return JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!process.env.GEMINI_API_KEY) return res.status(500).json({ error: 'Server is missing GEMINI_API_KEY' });

  const { image, type } = req.body || {};
  if (typeof image !== 'string' || !image) return res.status(400).json({ error: 'No image' });
  if (!TYPES.includes(type)) return res.status(415).json({ error: 'Unsupported image type' });
  if (image.length * 0.75 > MAX_BYTES) return res.status(413).json({ error: 'Image too large' });

  const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  if (await overLimit(ip)) return res.status(429).json({ error: 'Daily scan limit reached' });

  let reason = 'error';
  const started = Date.now();
  const BUDGET = 50000; // whole request must finish well inside Vercel's 60s limit
  for (const model of MODELS) {
    const left = BUDGET - (Date.now() - started);
    if (left < 5000) break;
    const t0 = Date.now();
    try {
      let out;
      try {
        out = await askGemini(model, image, type, Math.min(20000, left));
      } catch (e) {
        // a 400 that isn't about the key may mean this model rejects the thinking setting: retry once without it
        if (e.status === 400 && !e.badKey) out = await askGemini(model, image, type, Math.min(20000, BUDGET - (Date.now() - started)), false);
        else throw e;
      }
      console.log(`scan ok: ${model} in ${Date.now() - t0}ms, ${out?.items?.length || 0} items`);
      return res.status(200).json(out);
    } catch (e) {
      const timedOut = e.name === 'TimeoutError' || e.name === 'AbortError';
      console.error(`scan failed: ${model} after ${Date.now() - t0}ms:`, timedOut ? 'timeout' : e.message);
      if (e.badKey || [401, 403].includes(e.status)) return res.status(500).json({ error: 'API key missing or wrong', reason: 'key' });
      reason = timedOut ? 'timeout' : e.status === 429 ? 'quota' : 'error';
      // timeout, 429 (free quota used up), 404 (model not available), 5xx: try the next model.
    }
  }
  return res.status(reason === 'error' ? 502 : 503).json({ error: 'Could not read the bill', reason });
}
