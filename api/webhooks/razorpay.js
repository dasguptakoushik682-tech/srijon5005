// Verified Razorpay webhook handler (Vercel CommonJS Serverless Function).
// Verifies HMAC-SHA256 signature with timingSafeEqual before accepting any payment event.
const crypto = require("crypto");

function getEnv(name) {
  const v = process.env[name];
  return v && String(v).trim().length > 0 ? String(v).trim() : null;
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const webhookSecret = getEnv("RAZORPAY_WEBHOOK_SECRET");
  if (!webhookSecret) {
    return res.status(503).json({ error: "RAZORPAY_WEBHOOK_SECRET is not configured." });
  }

  const signature = String(req.headers["x-razorpay-signature"] || "");
  if (!signature) {
    return res.status(401).json({ error: "Missing x-razorpay-signature header." });
  }

  const rawBody = typeof req.body === "string" ? req.body : JSON.stringify(req.body || {});
  const expected = crypto.createHmac("sha256", webhookSecret).update(rawBody).digest("hex");

  const sigBuf = Buffer.from(signature, "utf8");
  const expBuf = Buffer.from(expected, "utf8");
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return res.status(401).json({ error: "Invalid webhook signature." });
  }

  const eventId = String(req.headers["x-razorpay-event-id"] || "");
  const payload = typeof req.body === "object" && req.body ? req.body : (() => {
    try { return JSON.parse(rawBody); } catch { return {}; }
  })();
  const eventType = String(payload.event || "unknown");

  const supabaseUrl = getEnv("SUPABASE_URL");
  const serviceKey = getEnv("SUPABASE_SERVICE_ROLE_KEY");
  let deduplicated = false;

  if (supabaseUrl && serviceKey && eventId) {
    try {
      const base = supabaseUrl.replace(/\/$/, "");
      const checkRes = await fetch(
        `${base}/rest/v1/webhook_events?event_id=eq.${encodeURIComponent(eventId)}&select=event_id&limit=1`,
        { headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` } }
      );
      const existing = checkRes.ok ? await checkRes.json() : [];
      if (Array.isArray(existing) && existing.length > 0) {
        deduplicated = true;
      } else {
        await fetch(`${base}/rest/v1/webhook_events`, {
          method: "POST",
          headers: {
            apikey: serviceKey,
            Authorization: `Bearer ${serviceKey}`,
            "Content-Type": "application/json",
            Prefer: "return=minimal"
          },
          body: JSON.stringify({
            event_id: eventId,
            provider: "RAZORPAY",
            event_type: eventType
          })
        });
      }
    } catch {
      return res.status(502).json({ error: "Failed to persist webhook event idempotency record." });
    }
  }

  return res.status(200).json({
    received: true,
    verified: true,
    deduplicated,
    event: eventType,
    eventId: eventId || null
  });
};
