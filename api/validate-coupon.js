// Server-side coupon validation endpoint (Vercel CommonJS Serverless Function).
// Never trusts frontend prices or discount amounts. Reads official plan prices server-side
// and validates coupon records against Supabase PostgreSQL when configured.
const OFFICIAL_PLAN_PRICES = {
  BASIC: 599,
  STANDARD: 999,
  NOBEL: 1999,
  SUPREME: 9999
};

const BILLING_LABELS = {
  BASIC: "per month",
  STANDARD: "per month",
  NOBEL: "per month",
  SUPREME: "one-time"
};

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

  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  const tier = String(body?.tier || "").trim().toUpperCase();
  const code = String(body?.code || "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");

  if (!OFFICIAL_PLAN_PRICES[tier]) {
    return res.status(400).json({ error: "Invalid membership tier." });
  }
  if (!code || code.length > 32) {
    return res.status(400).json({ error: "Enter a valid coupon code." });
  }

  const supabaseUrl = getEnv("SUPABASE_URL");
  const serviceKey = getEnv("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) {
    return res.status(503).json({
      configured: false,
      error: "Server-side coupon validation requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY."
    });
  }

  try {
    const queryUrl = `${supabaseUrl.replace(/\/$/, "")}/rest/v1/coupons?code=eq.${encodeURIComponent(code)}&select=*&limit=1`;
    const r = await fetch(queryUrl, {
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`
      }
    });
    if (!r.ok) {
      return res.status(502).json({ error: "Failed to query coupon database." });
    }
    const rows = await r.json();
    const coupon = Array.isArray(rows) ? rows[0] : null;
    if (!coupon || !coupon.is_active) {
      return res.status(404).json({ error: "Coupon not found or inactive." });
    }

    const now = Date.now();
    if (coupon.starts_at && new Date(coupon.starts_at).getTime() > now) {
      return res.status(400).json({ error: "This coupon is not active yet." });
    }
    if (coupon.expires_at && new Date(coupon.expires_at).getTime() < now) {
      return res.status(400).json({ error: "This coupon has expired." });
    }

    const allowedTiers = Array.isArray(coupon.applicable_tiers) ? coupon.applicable_tiers : ["ALL"];
    if (!allowedTiers.includes("ALL") && !allowedTiers.includes(tier)) {
      return res.status(400).json({ error: `This coupon does not apply to ${tier}.` });
    }
    if (coupon.max_uses && Number(coupon.used_count || 0) >= Number(coupon.max_uses)) {
      return res.status(400).json({ error: "This coupon has reached its maximum usage limit." });
    }

    const originalPrice = OFFICIAL_PLAN_PRICES[tier];
    const discountType = String(coupon.discount_type || "PERCENTAGE").toUpperCase();
    const discountValue = Math.max(0, Number(coupon.discount_value || 0));
    const discountAmount = discountType === "FIXED"
      ? Math.min(originalPrice, Math.round(discountValue))
      : Math.min(originalPrice, Math.round((originalPrice * Math.min(100, discountValue)) / 100));
    const finalPrice = Math.max(0, originalPrice - discountAmount);

    return res.status(200).json({
      configured: true,
      valid: true,
      code: coupon.code,
      tier,
      billingCycle: BILLING_LABELS[tier],
      discountType,
      discountValue,
      cycleDuration: coupon.subscription_duration || "FIRST_CYCLE",
      originalPrice,
      discountAmount,
      finalPrice,
      zeroCostEnrollment: finalPrice === 0
    });
  } catch {
    return res.status(500).json({ error: "Unexpected error validating coupon." });
  }
};
