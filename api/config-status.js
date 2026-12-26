// Safe read-only Vercel Serverless Function reporting which server integrations are configured.
// Never returns secret values—only booleans and non-sensitive public labels.
module.exports = function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const has = (name) => Boolean(process.env[name] && String(process.env[name]).trim().length > 0);

  const status = {
    supabase: {
      configured: has("SUPABASE_URL") && has("SUPABASE_ANON_KEY"),
      serviceRole: has("SUPABASE_SERVICE_ROLE_KEY"),
      url: has("SUPABASE_URL") ? process.env.SUPABASE_URL : null
    },
    razorpay: {
      configured: has("RAZORPAY_KEY_ID") && has("RAZORPAY_KEY_SECRET") && has("RAZORPAY_WEBHOOK_SECRET")
    },
    zoom: {
      configured: has("ZOOM_ACCOUNT_ID") && has("ZOOM_CLIENT_ID") && has("ZOOM_CLIENT_SECRET")
    },
    whatsapp: {
      configured: has("WHATSAPP_ACCESS_TOKEN") && has("WHATSAPP_PHONE_NUMBER_ID"),
      templatesConfigured: has("WHATSAPP_TEMPLATE_REMINDER") && has("WHATSAPP_TEMPLATE_LIVE_START")
    },
    liveStreaming: {
      configured: has("LIVE_STREAM_PROVIDER") && has("LIVE_STREAM_API_KEY") && has("LIVE_STREAM_API_SECRET"),
      provider: has("LIVE_STREAM_PROVIDER") ? process.env.LIVE_STREAM_PROVIDER : null,
      verifiedCapacity: Number(process.env.LIVE_STREAM_VERIFIED_CAPACITY || 0) || null
    },
    cloudflareStream: {
      configured: has("CLOUDFLARE_ACCOUNT_ID") && has("CLOUDFLARE_STREAM_API_TOKEN")
    },
    email: {
      configured: has("EMAIL_API_KEY"),
      fromConfigured: has("EMAIL_FROM")
    }
  };

  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  return res.status(200).json(status);
}
