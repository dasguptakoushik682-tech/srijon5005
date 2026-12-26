// Transactional Email API endpoint using Resend (Vercel CommonJS Serverless Function).
// Used for staff/teacher invitations, class confirmations, and academy notifications.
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

  const apiKey = getEnv("EMAIL_API_KEY");
  const fromEmail = getEnv("EMAIL_FROM");
  if (!apiKey || !fromEmail) {
    return res.status(503).json({
      configured: false,
      error: "Transactional email credentials (EMAIL_API_KEY, EMAIL_FROM) are not configured."
    });
  }

  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  const to = String(body?.to || "").trim();
  const subject = String(body?.subject || "").trim().slice(0, 140);
  const text = String(body?.text || "").trim().slice(0, 4000);

  if (!to || !to.includes("@") || !subject || !text) {
    return res.status(400).json({ error: "Provide valid recipient email, subject, and plain-text body." });
  }

  try {
    const mailRes = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [to],
        subject,
        text
      })
    });
    const mailData = await mailRes.json();
    if (!mailRes.ok) {
      return res.status(502).json({ error: mailData?.message || "Email provider rejected request." });
    }
    return res.status(200).json({
      configured: true,
      accepted: true,
      messageId: mailData?.id || null
    });
  } catch {
    return res.status(500).json({ error: "Unexpected error sending transactional email." });
  }
};
