// Safe public client config endpoint (Vercel CommonJS Serverless Function).
// NEVER returns SUPABASE_SERVICE_ROLE_KEY or any private API secret.
function getEnv(name) {
  const v = process.env[name];
  return v && String(v).trim().length > 0 ? String(v).trim() : null;
}

module.exports = function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const rawUrl = getEnv("SUPABASE_URL");
  const supabaseUrl = rawUrl ? rawUrl.replace(/\/+$/, "") : null;
  const supabaseAnonKey = getEnv("SUPABASE_ANON_KEY");
  const configured = Boolean(supabaseUrl && supabaseAnonKey);

  return res.status(200).json({
    supabaseConfigured: configured,
    supabaseUrl: configured ? supabaseUrl : null,
    supabaseAnonKey: configured ? supabaseAnonKey : null,
    missingEnv: [
      !supabaseUrl ? "SUPABASE_URL" : null,
      !supabaseAnonKey ? "SUPABASE_ANON_KEY" : null
    ].filter(Boolean)
  });
};
