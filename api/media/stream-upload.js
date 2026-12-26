// Cloudflare Stream direct creator upload URL endpoint (Vercel CommonJS Serverless Function).
// Enforces requireSignedURLs: true so paid course videos are never exposed publicly.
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

  const accountId = getEnv("CLOUDFLARE_ACCOUNT_ID");
  const apiToken = getEnv("CLOUDFLARE_STREAM_API_TOKEN");
  if (!accountId || !apiToken) {
    return res.status(503).json({
      configured: false,
      error: "Cloudflare Stream credentials (CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_STREAM_API_TOKEN) are not configured."
    });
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
          meta: { name: title, academy: "guitarverse" }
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
      requireSignedURLs: true
    });
  } catch {
    return res.status(500).json({ error: "Unexpected error contacting Cloudflare Stream." });
  }
};
