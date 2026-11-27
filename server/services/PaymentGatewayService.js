/**
 * services/PaymentGatewayService.js
 *
 * The third-party sandbox payment gateway for req 91 and 93: Stripe in TEST mode, through Stripe Checkout (a page
 * Stripe hosts). The student types the card there, so the platform never sees or stores a card number, CVV or password.
 * This file only talks to Stripe; the payment rules are in ExtraHoursGatewayService.js.
 *
 * Only a test secret key (sk_test_...) is accepted: with any other key every call is refused, so real money can never
 * move. The key stays on the server and is never logged or returned.
 *
 * Deliverable: createCheckout, readCheckout, expireCheckout and refundPayment. A gateway failure is a 502 with a short
 * message; a missing or non-test key is a 503.
 */

const config = require("../config");

const API = "https://api.stripe.com/v1";
// Keep Checkout parameters stable regardless of the account's default API version.
const API_VERSION = "2026-09-30.endive";
const CURRENCY = "egp";
const CHECKOUT_MINUTES = 31; // Stripe's shortest life for a Checkout page is 30 minutes
const TIMEOUT_MS = 15000;

function httpError(statusCode, message) {
  return Object.assign(new Error(message), { statusCode });
}

const isConfigured = () => String(config.stripeSecretKey || "").startsWith("sk_test_");

// Amounts go to Stripe in the smallest unit (piasters).
const toMinorUnits = (amount) => Math.round(amount * 100);

async function stripe(method, path, form, idempotencyKey) {
  if (!isConfigured()) {
    throw httpError(503, "The sandbox payment gateway is not set up on the server (a Stripe test key is needed). Nothing was charged.");
  }
  let response;
  let body;
  try {
    response = await fetch(`${API}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${config.stripeSecretKey}`,
        "Stripe-Version": API_VERSION,
        ...(form ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
        ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
      },
      ...(form ? { body: new URLSearchParams(form).toString() } : {}),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    body = await response.json();
  } catch (error) {
    console.error(`Payment gateway unreachable (${method} ${path.split("?")[0]}): ${error.name}`);
    throw httpError(502, "The payment gateway could not be reached. Try again in a moment.");
  }
  if (!response.ok) {
    console.error(`Payment gateway refused ${method} ${path.split("?")[0]}: ${response.status} ${body?.error?.code || body?.error?.type || ""}`);
    throw httpError(502, "The payment gateway refused the request. Try again in a moment.");
  }
  return body;
}

// A Checkout page for one payment attempt. `reference` (our settlement id) comes back with the session, and makes a
// repeated call for the same attempt return the same page instead of a second one.
async function createCheckout({ amount, description, reference, successUrl, cancelUrl }) {
  const session = await stripe("POST", "/checkout/sessions", {
    mode: "payment",
    "allowed_payment_method_types[0]": "card",
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": CURRENCY,
    "line_items[0][price_data][unit_amount]": String(toMinorUnits(amount)),
    "line_items[0][price_data][product_data][name]": description,
    client_reference_id: reference,
    "metadata[settlement]": reference,
    success_url: successUrl,
    cancel_url: cancelUrl,
    expires_at: String(Math.floor(Date.now() / 1000) + CHECKOUT_MINUTES * 60),
  }, `checkout-${reference}`);
  return { id: session.id, url: session.url };
}

// What Stripe itself says about a Checkout page: the only source a payment's result is ever taken from.
// { state: "paid" | "open" | "expired", amountMinor, currency, reference, paymentId, declined }.
async function readCheckout(sessionId) {
  const session = await stripe("GET", `/checkout/sessions/${encodeURIComponent(sessionId)}?expand[]=payment_intent`);
  const intent = typeof session.payment_intent === "object" ? session.payment_intent : null;
  let state = "open";
  if (session.status === "complete" && session.payment_status === "paid") state = "paid";
  else if (session.status === "expired") state = "expired";
  return {
    state,
    amountMinor: session.amount_total,
    currency: session.currency,
    reference: session.client_reference_id,
    paymentId: intent?.id || (typeof session.payment_intent === "string" ? session.payment_intent : null),
    declined: Boolean(intent?.last_payment_error), // a card was tried and refused on this page
  };
}

// Close an unpaid Checkout page, so it can no longer be paid.
const expireCheckout = (sessionId) => stripe("POST", `/checkout/sessions/${encodeURIComponent(sessionId)}/expire`, {});

// Give a card payment back in full. Repeating it for the same attempt refunds only once.
const refundPayment = (paymentId, reference) => stripe("POST", "/refunds", { payment_intent: paymentId }, `refund-${reference}`);

module.exports = { CURRENCY, isConfigured, toMinorUnits, createCheckout, readCheckout, expireCheckout, refundPayment };
