// Server-side Zoom Server-to-Server OAuth meeting creation endpoint.
// Never exposes Zoom credentials to the browser and returns 503 when unconfigured.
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

  const accountId = getEnv("ZOOM_ACCOUNT_ID");
  const clientId = getEnv("ZOOM_CLIENT_ID");
  const clientSecret = getEnv("ZOOM_CLIENT_SECRET");
  if (!accountId || !clientId || !clientSecret) {
    return res.status(503).json({
      configured: false,
      error: "Zoom Server-to-Server OAuth credentials (ZOOM_ACCOUNT_ID, ZOOM_CLIENT_ID, ZOOM_CLIENT_SECRET) are not configured."
    });
  }

  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  const topic = String(body?.title || "").trim().slice(0, 120);
  const startTime = String(body?.startTime || "").trim();
  const duration = Math.min(240, Math.max(15, Number(body?.durationMinutes || 60)));
  if (!topic || !startTime) {
    return res.status(400).json({ error: "Provide meeting title and ISO startTime." });
  }

  try {
    const authHeader = "Basic " + Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
    const tokenRes = await fetch(
      `https://zoom.us/oauth/token?grant_type=account_credentials&account_id=${encodeURIComponent(accountId)}`,
      { method: "POST", headers: { Authorization: authHeader } }
    );
    const tokenData = await tokenRes.json();
    if (!tokenRes.ok || !tokenData.access_token) {
      return res.status(502).json({ error: "Failed to authenticate with Zoom OAuth." });
    }

    const meetRes = await fetch("https://api.zoom.us/v2/users/me/meetings", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tokenData.access_token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        topic,
        type: 2,
        start_time: startTime,
        duration,
        timezone: "Asia/Kolkata",
        settings: { waiting_room: true, join_before_host: false }
      })
    });
    const meetData = await meetRes.json();
    if (!meetRes.ok) {
      return res.status(502).json({ error: meetData?.message || "Failed to create Zoom meeting." });
    }

    return res.status(200).json({
      configured: true,
      meetingId: String(meetData.id),
      joinUrl: meetData.join_url,
      startTime: meetData.start_time,
      duration: meetData.duration
    });
  } catch {
    return res.status(500).json({ error: "Unexpected error contacting Zoom API." });
  }
};
