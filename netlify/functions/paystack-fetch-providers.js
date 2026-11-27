
// netlify/functions/folange-paystack-fetch-providers.js
// Folange Beauty Spa: lists available Paystack DVA banks without writing Firestore.
const PAYSTACK_BASE_URL = "https://api.paystack.co";
 
const reply = (statusCode, payload) => ({
  statusCode,
  headers: {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
  },
  body: JSON.stringify(payload),
});
 
exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 204, headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
    }, body: "" };
  }
  if (event.httpMethod !== "GET") {
    return reply(405, { success: false, message: "Method not allowed. Use GET." });
  }
 
  // This key is server-side ONLY. Never use REACT_APP_ prefixes for secrets.
  const secretKey = String(process.env.FOLANGE_PAYSTACK_SECRET_KEY || "").trim();
  if (!secretKey.startsWith("sk_live_")) {
    return reply(503, {
      success: false,
      message: "Folange Paystack live secret key is not configured on the server.",
    });
  }
  try {
    const response = await fetch(`${PAYSTACK_BASE_URL}/dedicated_account/available_providers`, {
      method: "GET",
      headers: { Authorization: `Bearer ${secretKey}` },
    });
    let body;
    try {
      body = await response.json();
    } catch {
      return reply(502, { success: false, message: "Paystack returned an unreadable response." });
    }
    if (!response.ok || body?.status !== true) {
      console.error("Folange Paystack provider lookup failed:", response.status);
      return reply(response.status >= 400 ? response.status : 502, {
        success: false,
        provider: "paystack",
        message: body?.message || "Unable to retrieve DVA providers.",
      });
    }
    const providers = (Array.isArray(body?.data) ? body.data : [])
      .map((p) => ({
        provider_slug: p?.provider_slug || "",
        bank_id: p?.bank_id ?? null,
        bank_name: p?.bank_name || "",
        id: p?.id ?? null,
      }))
      .filter((p) => p.provider_slug && p.bank_name);
    return reply(200, {
      success: true,
      provider: "paystack",
      message: body?.message || "Dedicated account providers retrieved.",
      data: providers,
    });
  } catch (error) {
    console.error("Folange provider request error:", error?.message);
    return reply(502, {
      success: false,
      provider: "paystack",
      message: "Unable to communicate with Paystack right now.",
    });
  }
};