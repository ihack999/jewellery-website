// Netlify invokes this event function after verifying a form submission.
const LABELS = {
  "request-reference": "Request reference", "product-slug": "Product ID",
  "full-name": "Name", "first-name": "First name", name: "Name", "email-address": "Email", email: "Email", "phone-number": "Phone", phone: "Phone",
  product: "Product", "selected-options": "Options", order: "Order", "order-total": "Total", "piece-type": "Piece",
  budget: "Budget", topic: "Topic", message: "Message", notes: "Notes", description: "Description", "design-summary": "Design"
};

function buildMessage(formName, fields) {
  const titles = {
    "custom-request": "New custom request",
    "order-request": "New order request",
    "product-inquiry": "New product enquiry",
    contact: "New contact message",
    "contact-inquiry": "New contact inquiry",
    "vip-welcome": "New private-list signup"
  };
  const title = titles[formName] || "New site submission";
  const message = [title, ...fields.map(({ label, value }) => `${label}: ${value}`)].join("\n");
  return message.length > 1500 ? `${message.slice(0, 1497)}...` : message;
}

exports.handler = async (event) => {
  const {
    TWILIO_ACCOUNT_SID: accountSid,
    TWILIO_AUTH_TOKEN: authToken,
    TWILIO_FROM_PHONE: fromPhone,
    TWILIO_MESSAGING_SERVICE_SID: messagingServiceSid,
    TWILIO_TO_PHONE: toPhone
  } = process.env;
  if (!accountSid || !authToken || !toPhone || (!fromPhone && !messagingServiceSid)) {
    return { statusCode: 200, body: "SMS not configured" };
  }
  let payload = {};
  try { payload = JSON.parse(event.body || "{}").payload || {}; } catch { return { statusCode: 200, body: "ignored" }; }
  if (!payload.form_name || !payload.data) return { statusCode: 200, body: "ignored" };
  const data = payload.data;
  const fields = Object.entries(LABELS)
    .filter(([key]) => data[key])
    .map(([key, label]) => ({ label, value: String(data[key]).slice(0, 300) }));
  if (payload.id) fields.unshift({ label: "Netlify submission", value: String(payload.id).slice(0, 100) });
  const params = new URLSearchParams({ To: toPhone, Body: buildMessage(payload.form_name, fields) });
  if (messagingServiceSid) {
    params.set("MessagingServiceSid", messagingServiceSid);
  } else {
    params.set("From", fromPhone);
  }

  const auth = Buffer.from(`${accountSid}:${authToken}`).toString("base64");
  const twilioResponse = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: params
  });

  return twilioResponse.ok
    ? { statusCode: 200, body: "Notification sent" }
    : { statusCode: 502, body: "Notification failed" };
};
