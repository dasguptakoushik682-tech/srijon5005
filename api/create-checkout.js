// Server-side Razorpay checkout order endpoint (Vercel CommonJS Serverless Function).
// Derives prices strictly on the server (never trusts frontend amounts) and returns
// honest 503 status when Razorpay keys are not configured.
const OFFICIAL_PLAN_PRICES = {
  BASIC: 599,
  STANDARD: 999,
  NOBEL: 1999,
  SUPREME: 9999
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
  if (!OFFICIAL_PLAN_PRICES[tier]) {
    return res.status(400).json({ error: "Invalid membership tier." });
  }

  const keyId = getEnv("RAZORPAY_KEY_ID");
  const keySecret = getEnv("RAZORPAY_KEY_SECRET");
  if (!keyId || !keySecret) {
    return res.status(503).json({
      configured: false,
      error: "Razorpay server credentials (RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET) are not configured. No payment was charged."
    });
  }

  const supabaseUrl = getEnv("SUPABASE_URL");
  const serviceKey = getEnv("SUPABASE_SERVICE_ROLE_KEY");
  const couponCode = String(body?.couponCode || "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");

  let finalPrice = OFFICIAL_PLAN_PRICES[tier];
  let appliedCoupon = null;

  // Verify coupon server-side if provided (never trust frontend discount values)
  if (couponCode) {
    if (!supabaseUrl || !serviceKey) {
      return res.status(503).json({
        error: "Server-side coupon verification requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY."
      });
    }
    const q = `${supabaseUrl.replace(/\/$/, "")}/rest/v1/coupons?code=eq.${encodeURIComponent(couponCode)}&select=*&limit=1`;
    const cr = await fetch(q, {
      headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` }
    });
    const rows = cr.ok ? await cr.json() : [];
    const coupon = Array.isArray(rows) ? rows[0] : null;
    if (!coupon || !coupon.is_active) {
      return res.status(400).json({ error: "Coupon is invalid or inactive." });
    }
    const now = Date.now();
    if (coupon.starts_at && new Date(coupon.starts_at).getTime() > now) {
      return res.status(400).json({ error: "Coupon is not active yet." });
    }
    if (coupon.expires_at && new Date(coupon.expires_at).getTime() < now) {
      return res.status(400).json({ error: "Coupon has expired." });
    }
    const allowedTiers = Array.isArray(coupon.applicable_tiers) ? coupon.applicable_tiers : ["ALL"];
    if (!allowedTiers.includes("ALL") && !allowedTiers.includes(tier)) {
      return res.status(400).json({ error: `Coupon is not valid for ${tier}.` });
    }
    if (coupon.max_uses && Number(coupon.used_count || 0) >= Number(coupon.max_uses)) {
      return res.status(400).json({ error: "Coupon usage limit reached." });
    }
    const dtype = String(coupon.discount_type || "PERCENTAGE").toUpperCase();
    const dval = Math.max(0, Number(coupon.discount_value || 0));
    const discount = dtype === "FIXED"
      ? Math.min(finalPrice, Math.round(dval))
      : Math.min(finalPrice, Math.round((finalPrice * Math.min(100, dval)) / 100));
    finalPrice = Math.max(0, finalPrice - discount);
    appliedCoupon = coupon.code;
  }

  // Legitimate 100% discount coupon path: never create a fake ₹0 payment transaction.
  if (finalPrice === 0) {
    return res.status(200).json({
      configured: true,
      zeroCostEnrollment: true,
      tier,
      couponCode: appliedCoupon,
      amount: 0,
      currency: "INR",
      message: "Verified 100% coupon eligible for zero-cost enrollment via server authorization."
    });
  }

  try {
    const authHeader = "Basic " + Buffer.from(`${keyId}:${keySecret}`).toString("base64");
    const orderRes = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        Authorization: authHeader,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        amount: finalPrice * 100, // INR paise
        currency: "INR",
        receipt: `gv_${tier.toLowerCase()}_${Date.now()}`,
        notes: {
          tier,
          couponCode: appliedCoupon || ""
        }
      })
    });
    const orderData = await orderRes.json();
    if (!orderRes.ok) {
      return res.status(502).json({ error: orderData?.error?.description || "Failed to create Razorpay order." });
    }

    return res.status(200).json({
      configured: true,
      zeroCostEnrollment: false,
      keyId,
      orderId: orderData.id,
      amount: orderData.amount,
      currency: orderData.currency,
      tier,
      couponCode: appliedCoupon
    });
  } catch {
    return res.status(500).json({ error: "Unexpected error contacting payment provider." });
  }
};
