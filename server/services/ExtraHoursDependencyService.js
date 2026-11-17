/** Explicit integration boundaries; never simulate a successful financial operation. */
const Term = require("../models/AcademicTerm");
const { httpError } = require("./RequestReviewService");

async function beginGatewayPayment() {
  // TODO: clarification dependency — supply the team's chosen sandbox gateway adapter,
  // authenticated callback verification and provider idempotency before enabling gateway payments (req 91/93).
  throw httpError(503, "Sandbox payment gateway is not configured; no payment was created or charged");
}

async function nextInstallment(session, now = new Date()) {
  // User-confirmed convention: the next future academic term labels the university installment.
  const terms = await Term.find({ termStart: { $gt: now } }).sort({ termStart: 1, _id: 1 }).limit(2).session(session).lean();
  if (!terms.length) throw httpError(409, "No future academic term exists to identify the next installment");
  if (terms[1] && +terms[0].termStart === +terms[1].termStart) throw httpError(409, "Next installment is ambiguous: multiple terms start at the same time");
  return { id: terms[0]._id, label: `${terms[0].season} ${terms[0].year}` };
}
module.exports = { beginGatewayPayment, nextInstallment };
