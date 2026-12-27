// Live broadcast authorization & provider gate (Vercel CommonJS Serverless Function).
// Verifies active staff JWT + start_live_classes permission and refuses to fake broadcasts
// when no real streaming provider credentials are configured.
function getEnv(name) {
  const v = process.env[name];
  return v && String(v).trim().length > 0 ? String(v).trim() : null;
}

async function verifyLiveStaffAuth(req) {
  const supabaseUrl = (getEnv("SUPABASE_URL") || "").replace(/\/+$/, "");
  const anonKey = getEnv("SUPABASE_ANON_KEY");
  const serviceKey = getEnv("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey) {
    return { ok: false, status: 503, error: "Supabase Auth is not configured on the server." };
  }

  const authHeader = String(req.headers?.authorization || "");
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match || !match[1]) {
    return { ok: false, status: 401, error: "Sign in as an authorized administrator to control live broadcasts." };
  }
  const token = match[1].trim();

  const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
    method: "GET",
    headers: { apikey: anonKey, Authorization: `Bearer ${token}` }
  });
  if (!userRes.ok) {
    return { ok: false, status: 401, error: "Invalid or expired authentication session." };
  }
  const user = await userRes.json();
  if (!user?.id) {
    return { ok: false, status: 401, error: "Unable to resolve authenticated user." };
  }

  const restKey = serviceKey || anonKey;
  const restAuth = serviceKey ? `Bearer ${serviceKey}` : `Bearer ${token}`;
  const staffRes = await fetch(
    `${supabaseUrl}/rest/v1/staff_accounts?user_id=eq.${encodeURIComponent(user.id)}&select=user_id,role,status,permissions`,
    { headers: { apikey: restKey, Authorization: restAuth, Accept: "application/json" } }
  );
  if (!staffRes.ok) {
    return { ok: false, status: 502, error: "Could not verify staff authorization." };
  }
  const rows = await staffRes.json();
  const staff = Array.isArray(rows) ? rows[0] : null;
  if (!staff || String(staff.status || "").toUpperCase() !== "ACTIVE") {
    return { ok: false, status: 403, error: "Access denied: active staff account required." };
  }

  const role = String(staff.role || "").toUpperCase();
  const perms = Array.isArray(staff.permissions) ? staff.permissions : [];
  if (role !== "SUPER_ADMIN" && !(perms.includes("start_live_classes") || perms.includes("schedule_live_classes"))) {
    return { ok: false, status: 403, error: "Access denied: start_live_classes permission required." };
  }

  return { ok: true, userId: user.id, role };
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
  const action = String(body?.action || "start").toLowerCase();
  const classId = String(body?.classId || "").trim();
  if (!["start", "end"].includes(action)) {
    return res.status(400).json({ error: "Invalid action. Expected 'start' or 'end'." });
  }
  if (!classId) {
    return res.status(400).json({ error: "Select a scheduled live class before starting or ending a broadcast." });
  }

  let auth;
  try {
    auth = await verifyLiveStaffAuth(req);
  } catch {
    return res.status(502).json({ error: "Failed to verify administrator authorization." });
  }
  if (!auth.ok) {
    return res.status(auth.status).json({ error: auth.error });
  }

  const provider = getEnv("LIVE_STREAM_PROVIDER");
  const apiKey = getEnv("LIVE_STREAM_API_KEY");
  const apiSecret = getEnv("LIVE_STREAM_API_SECRET");
  const verifiedCapacity = Number(getEnv("LIVE_STREAM_VERIFIED_CAPACITY") || 0) || null;

  if (!provider || !apiKey || !apiSecret) {
    return res.status(503).json({
      configured: false,
      started: false,
      error: "Live broadcasting requires streaming service configuration."
    });
  }

  // Provider credentials exist, but provider-specific ingest API adapters must be wired
  // to your exact provider account (e.g. Mux / LiveKit / Cloudflare Stream Live / Agora)
  // before confirming a live broadcast. Never fabricate a fake stream URL or LIVE state.
  return res.status(501).json({
    configured: true,
    started: false,
    provider,
    verifiedCapacity,
    classId,
    action,
    error: `Streaming provider "${provider}" credentials detected, but the live ingest adapter for this provider must be connected and load-tested before broadcasting.`
  });
};
