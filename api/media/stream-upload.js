// Cloudflare Stream direct creator upload URL endpoint (Vercel CommonJS Serverless Function).
// Enforces Supabase Bearer auth + active staff role/upload_videos permission AND requireSignedURLs: true.
function getEnv(name) {
  const v = process.env[name];
  return v && String(v).trim().length > 0 ? String(v).trim() : null;
}

async function verifyStaffUploadAuth(req, requiredPermissions) {
  const supabaseUrl = (getEnv("SUPABASE_URL") || "").replace(/\/+$/, "");
  const anonKey = getEnv("SUPABASE_ANON_KEY");
  const serviceKey = getEnv("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey) {
    return { ok: false, status: 503, error: "Supabase Auth is not configured on the server." };
  }

  const authHeader = String(req.headers?.authorization || "");
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match || !match[1]) {
    return { ok: false, status: 401, error: "Authentication required. Sign in as an active staff member." };
  }
  const token = match[1].trim();

  // 1. Validate JWT against Supabase Auth server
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

  // 2. Fetch authoritative staff account row (service key if available, else caller RLS)
  const restKey = serviceKey || anonKey;
  const restAuth = serviceKey ? `Bearer ${serviceKey}` : `Bearer ${token}`;
  const staffRes = await fetch(
    `${supabaseUrl}/rest/v1/staff_accounts?user_id=eq.${encodeURIComponent(user.id)}&select=user_id,role,status,permissions`,
    { headers: { apikey: restKey, Authorization: restAuth, Accept: "application/json" } }
  );
  if (!staffRes.ok) {
    return { ok: false, status: 502, error: "Could not verify staff authorization on the database." };
  }
  const rows = await staffRes.json();
  const staff = Array.isArray(rows) ? rows[0] : null;
  if (!staff || String(staff.status || "").toUpperCase() !== "ACTIVE") {
    return { ok: false, status: 403, error: "Access denied: active staff account required." };
  }

  const role = String(staff.role || "").toUpperCase();
  if (!["SUPER_ADMIN", "ADMIN", "TEACHER"].includes(role)) {
    return { ok: false, status: 403, error: "Access denied: insufficient staff role." };
  }

  const perms = Array.isArray(staff.permissions) ? staff.permissions : [];
  if (role !== "SUPER_ADMIN" && Array.isArray(requiredPermissions) && requiredPermissions.length > 0) {
    const allowed = requiredPermissions.some((p) => perms.includes(p));
    if (!allowed) {
      return {
        ok: false,
        status: 403,
        error: `Access denied: missing required permission (${requiredPermissions.join(" or ")}).`
      };
    }
  }

  return { ok: true, userId: user.id, role, permissions: perms };
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const accountId = getEnv("CLOUDFLARE_ACCOUNT_ID");
  const apiToken = getEnv("CLOUDFLARE_STREAM_API_TOKEN");
  if (!accountId || !apiToken) {
    return res.status(503).json({
      configured: false,
      error: "Cloudflare Stream credentials (CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_STREAM_API_TOKEN) are not configured."
    });
  }

  let auth;
  try {
    auth = await verifyStaffUploadAuth(req, ["upload_videos", "publish_videos"]);
  } catch {
    return res.status(502).json({ error: "Failed to verify staff credentials with Supabase." });
  }
  if (!auth.ok) {
    return res.status(auth.status).json({ error: auth.error });
  }

  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  const title = String(body?.title || "Untitled Lesson").trim().slice(0, 120);
  const maxDurationSeconds = Math.min(7200, Math.max(60, Number(body?.maxDurationSeconds || 3600)));

  try {
    const cfRes = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/stream/direct_upload`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          maxDurationSeconds,
          requireSignedURLs: true,
          meta: {
            name: title,
            academy: "guitarverse",
            uploadedBy: auth.userId,
            role: auth.role
          }
        })
      }
    );
    const cfData = await cfRes.json();
    if (!cfRes.ok || !cfData?.success) {
      return res.status(502).json({ error: cfData?.errors?.[0]?.message || "Cloudflare Stream upload request failed." });
    }
    return res.status(200).json({
      configured: true,
      assetId: cfData.result.uid,
      uploadUrl: cfData.result.uploadURL,
      requireSignedURLs: true,
      initialStatus: "UPLOADING",
      uploadedBy: auth.userId
    });
  } catch {
    return res.status(500).json({ error: "Unexpected error contacting Cloudflare Stream." });
  }
};
