// Official WhatsApp Business Cloud API template sender (Vercel CommonJS Serverless Function).
// Enforces explicit opt-in consent and returns 503 honestly when credentials are missing.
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

  const accessToken = getEnv("WHATSAPP_ACCESS_TOKEN");
  const phoneNumberId = getEnv("WHATSAPP_PHONE_NUMBER_ID");
  if (!accessToken || !phoneNumberId) {
    return res.status(503).json({
      configured: false,
      error: "Official WhatsApp Business API credentials (WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID) are not configured."
    });
  }

  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  const to = String(body?.to || "").replace(/[^\d]/g, "");
  const optedIn = Boolean(body?.optedIn);
  const triggerType = body?.triggerType === "LIVE_START" ? "LIVE_START" : "REMINDER";
  const templateName = triggerType === "LIVE_START"
    ? getEnv("WHATSAPP_TEMPLATE_LIVE_START")
    : getEnv("WHATSAPP_TEMPLATE_REMINDER");

  if (!optedIn) {
    return res.status(403).json({ error: "Recipient has not explicitly opted in to WhatsApp notifications." });
  }
  if (to.length < 10 || to.length > 15) {
    return res.status(400).json({ error: "Provide a valid E.164 phone number without symbols." });
  }
  if (!templateName) {
    return res.status(503).json({ error: `Approved WhatsApp template env var for ${triggerType} is missing.` });
  }

  try {
    const waRes = await fetch(`https://graph.facebook.com/v20.0/${encodeURIComponent(phoneNumberId)}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to,
        type: "template",
        template: {
          name: templateName,
          language: { code: "en" }
        }
      })
    });
    const waData = await waRes.json();
    if (!waRes.ok) {
      return res.status(502).json({ error: waData?.error?.message || "WhatsApp API rejected message." });
    }
    return res.status(200).json({
      configured: true,
      accepted: true,
      messageId: waData?.messages?.[0]?.id || null,
      triggerType
    });
  } catch {
    return res.status(500).json({ error: "Unexpected error contacting WhatsApp Business API." });
  }
};
