/**
 * controllers/FriendsController.js
 *
 * Friends between students (Sprint 3, new requirement): send a friend request, accept or decline one received, cancel
 * one sent, remove a friend, and list them all. Wired in routes/FriendsRoutes.js, mounted at /api/friends, for Normal
 * and Advising Students only.
 *
 * Privacy rules:
 *   - A student is found only by their exact student ID or GUC email: there is no list or search of students.
 *   - Only active students can be friends. Staff and deactivated accounts answer the same 404 as an unknown one, so
 *     the reply never reveals that such an account exists; a deactivated friend no longer appears in the lists.
 *   - Friends see each other's name, student ID, major and semester; nothing else is shared yet.
 *   - The other student is notified of a new request and of an acceptance; a decline, a cancelled request and a
 *     removed friend send nothing.
 * Consistency: one Friendship per pair (unique pairKey). Every change is one conditional write on the request's
 * current status, so two actions at the same moment (accept vs cancel, two accepts, crossing requests) never both apply.
 */

const mongoose = require("mongoose");
const Friendship = require("../models/Friendship");
const User = require("../models/User");
const NotificationService = require("../services/NotificationService");
const FriendSchedules = require("../services/FriendScheduleService");

function httpError(statusCode, message) {
  return Object.assign(new Error(message), { statusCode });
}

const STUDENT_ROLES = ["NormalStudent", "AdvisingStudent"];
const PUBLIC_FIELDS = "fullName studentId major currentSemester role isActive";
const MAX_PENDING_SENT = 20; // a student may wait on at most this many sent requests at once
const MAX_FRIENDS = 200;

function readId(value, label) {
  if (typeof value !== "string" || !mongoose.isObjectIdOrHexString(value)) throw httpError(400, `Invalid ${label}`);
  return value;
}

// The other student as their friends see them.
const person = (u) => ({ _id: u._id, fullName: u.fullName, studentId: u.studentId ?? null, major: u.major ?? null, currentSemester: u.currentSemester ?? null });

// A friendship as `me` sees it: who the other student is, and for a request which way it went.
function rowFor(friendship, me, other) {
  const outgoing = String(friendship.requester._id ?? friendship.requester) === String(me);
  return {
    id: friendship._id,
    status: friendship.status,
    direction: friendship.status === "Pending" ? (outgoing ? "outgoing" : "incoming") : null,
    friend: person(other),
    requestedAt: friendship.createdAt,
    acceptedAt: friendship.acceptedAt ?? null,
  };
}

// GET /api/friends — my friends, the requests I received and the requests I sent.
// 200 -> { friends: [row], incoming: [row], outgoing: [row], counts: { friends, incoming, outgoing } }
//   row: { id, status, direction ("incoming" | "outgoing" | null for a friend), friend: { _id, fullName, studentId,
//          major, currentSemester }, requestedAt, acceptedAt }
// Friends by name; requests newest first. A friendship whose other student is deactivated is left out.
async function listFriends(req, res) {
  const me = req.user._id;
  const all = await Friendship.find({ $or: [{ requester: me }, { recipient: me }] })
    .populate("requester", PUBLIC_FIELDS)
    .populate("recipient", PUBLIC_FIELDS)
    .lean();
  const friends = [], incoming = [], outgoing = [];
  for (const f of all) {
    const other = String(f.requester?._id) === String(me) ? f.recipient : f.requester;
    if (!other || other.isActive === false || !STUDENT_ROLES.includes(other.role)) continue;
    const row = rowFor(f, me, other);
    if (f.status === "Accepted") friends.push(row);
    else (row.direction === "incoming" ? incoming : outgoing).push(row);
  }
  friends.sort((a, b) => a.friend.fullName.localeCompare(b.friend.fullName));
  const newest = (a, b) => new Date(b.requestedAt) - new Date(a.requestedAt);
  incoming.sort(newest);
  outgoing.sort(newest);
  res.json({ success: true, data: { friends, incoming, outgoing, counts: { friends: friends.length, incoming: incoming.length, outgoing: outgoing.length } }, error: null });
}

// The active student a request is addressed to, by exact student ID or GUC email. 404 for anyone else.
async function findStudent(to) {
  const text = typeof to === "string" ? to.trim() : "";
  if (!text) throw httpError(400, "Enter the student ID or GUC email of the student to add.");
  if (text.length > 254) throw httpError(400, "That student ID or GUC email is too long.");
  const student = await User.findOne({
    role: { $in: STUDENT_ROLES },
    isActive: true,
    $or: [{ studentId: text }, { gucEmail: text.toLowerCase() }],
  }).select(PUBLIC_FIELDS).lean();
  if (!student) throw httpError(404, "No student was found with that student ID or GUC email.");
  return student;
}

// POST /api/friends/requests — send a friend request.
// Body: { to: "<student ID>" | "<GUC email>" } (exact; ignoring the email's case and surrounding spaces).
// If that student already sent me a request, it is accepted instead: we become friends (200, accepted: true).
// 201 -> { request: row, accepted: false }   200 -> { request: row (status Accepted), accepted: true }
// 400 -> nothing or too long sent, or my own ID. 404 -> no active student with that ID or email.
// 409 -> already friends, a request already sent, too many requests waiting, or too many friends.
async function sendRequest(req, res) {
  const me = req.user;
  const target = await findStudent(req.body?.to);
  if (String(target._id) === String(me._id)) throw httpError(400, "You can't send a friend request to yourself.");
  const pairKey = Friendship.pairKeyOf(me._id, target._id);

  // Twice at most: if a request between us appears between the check and the insert (a double click, or both of us at
  // the same moment), the unique pairKey refuses the insert and the second pass treats it as already existing.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const existing = await Friendship.findOne({ pairKey }).lean();
    if (existing) {
      if (existing.status === "Accepted") throw httpError(409, `You are already friends with ${target.fullName}.`);
      if (String(existing.requester) === String(me._id)) throw httpError(409, `You already sent ${target.fullName} a friend request.`);
      // They asked me first: accepting theirs is what both of us want.
      const accepted = await acceptPending(existing._id, me);
      if (!accepted) continue; // it was cancelled or declined meanwhile: start over
      res.status(200).json({ success: true, data: { request: rowFor(accepted, me._id, target), accepted: true }, error: null });
      return;
    }
    const [waiting, friends] = await Promise.all([
      Friendship.countDocuments({ requester: me._id, status: "Pending" }),
      Friendship.countDocuments({ status: "Accepted", $or: [{ requester: me._id }, { recipient: me._id }] }),
    ]);
    if (waiting >= MAX_PENDING_SENT) throw httpError(409, `You already have ${MAX_PENDING_SENT} friend requests waiting for an answer. Cancel some first.`);
    if (friends >= MAX_FRIENDS) throw httpError(409, `You already have ${MAX_FRIENDS} friends, the most allowed.`);
    try {
      const created = await Friendship.create({ requester: me._id, recipient: target._id, pairKey, status: "Pending" });
      await NotificationService.notifyFriendRequestReceived(target._id, me.fullName);
      res.status(201).json({ success: true, data: { request: rowFor(created.toObject(), me._id, target), accepted: false }, error: null });
      return;
    } catch (error) {
      if (error?.code !== 11000) throw error;
    }
  }
  throw httpError(409, "A friend request between you changed at the same moment. Reload and try again.");
}

// Pending -> Accepted, only by its recipient and only while still Pending; notifies the student who asked. The
// accepted document, or null when it is no longer a Pending request to `me` (accepted, declined or cancelled meanwhile).
async function acceptPending(id, me) {
  const accepted = await Friendship.findOneAndUpdate(
    { _id: id, recipient: me._id, status: "Pending" },
    { $set: { status: "Accepted", acceptedAt: new Date() } },
    { returnDocument: "after" }
  ).lean();
  if (accepted) await NotificationService.notifyFriendRequestAccepted(accepted.requester, me.fullName);
  return accepted;
}

// Why an action on friendship `id` did not apply to `me`: 404 when it is not theirs (or gone), else 403/409.
async function refusal(id, me, action) {
  const f = await Friendship.findById(id).lean();
  const mine = f && [String(f.requester), String(f.recipient)].includes(String(me));
  if (!mine) return httpError(404, "Friend request not found");
  if (action === "remove") return httpError(409, "This is a friend request, not a friend: accept, decline or cancel it instead.");
  if (f.status === "Accepted") return httpError(409, "You are already friends; remove the friend instead.");
  const isRequester = String(f.requester) === String(me);
  if (action === "cancel") return httpError(403, "Only the student who sent a friend request can cancel it.");
  return httpError(isRequester ? 403 : 409, isRequester ? `Only the student who received a friend request can ${action} it.` : "This friend request was already answered.");
}

// The other student of a friendship, active, or 404 (a deactivated student's request can no longer be accepted).
async function activeStudent(id) {
  const u = await User.findById(id).select(PUBLIC_FIELDS).lean();
  if (!u || u.isActive === false || !STUDENT_ROLES.includes(u.role)) throw httpError(404, "That student is no longer available.");
  return u;
}

// POST /api/friends/requests/:id/accept — accept a request I received. 200 -> { friend: row (status Accepted) }
// 400 bad id. 404 not one of mine, gone, or its sender is deactivated. 403 I sent it. 409 already friends.
async function acceptRequest(req, res) {
  const id = readId(req.params.id, "friend request id");
  const pending = await Friendship.findOne({ _id: id, recipient: req.user._id, status: "Pending" }).lean();
  if (pending) await activeStudent(pending.requester);
  const accepted = pending && (await acceptPending(id, req.user));
  if (!accepted) throw await refusal(id, req.user._id, "accept");
  const other = await User.findById(accepted.requester).select(PUBLIC_FIELDS).lean();
  res.json({ success: true, data: { friend: rowFor(accepted, req.user._id, other) }, error: null });
}

// POST /api/friends/requests/:id/decline — decline a request I received; it is deleted, and its sender may ask again.
// The sender is not notified. 200 -> { declined: id }   400 / 403 / 404 / 409 as accept.
async function declineRequest(req, res) {
  const id = readId(req.params.id, "friend request id");
  const gone = await Friendship.findOneAndDelete({ _id: id, recipient: req.user._id, status: "Pending" }).lean();
  if (!gone) throw await refusal(id, req.user._id, "decline");
  res.json({ success: true, data: { declined: gone._id }, error: null });
}

// DELETE /api/friends/requests/:id — cancel a request I sent, while it is still Pending. 200 -> { cancelled: id }
// 400 bad id. 404 not one of mine or gone. 403 I received it (decline it instead). 409 already accepted.
async function cancelRequest(req, res) {
  const id = readId(req.params.id, "friend request id");
  const gone = await Friendship.findOneAndDelete({ _id: id, requester: req.user._id, status: "Pending" }).lean();
  if (!gone) throw await refusal(id, req.user._id, "cancel");
  res.json({ success: true, data: { cancelled: gone._id }, error: null });
}

// DELETE /api/friends/:id — remove a friend (either of us may); the friendship is deleted and either may ask again.
// :id is the friendship's id (row.id from GET /api/friends). Nobody is notified. 200 -> { removed: id }
// 400 bad id. 404 not one of mine or gone. 409 it is still a request (accept, decline or cancel it instead).
async function removeFriend(req, res) {
  const id = readId(req.params.id, "friend id");
  const me = req.user._id;
  const gone = await Friendship.findOneAndDelete({ _id: id, status: "Accepted", $or: [{ requester: me }, { recipient: me }] }).lean();
  if (!gone) throw await refusal(id, me, "remove");
  res.json({ success: true, data: { removed: gone._id }, error: null });
}

// GET /api/friends/:userId/schedule — a friend's whole weekly timetable (Sprint 3: friends' timetables).
// :userId is the friend's user id (row.friend._id from GET /api/friends). Optional ?academicTermId (default: the
// current term). The friend's timetable is exactly what they see of their own: an Advising Student's draft that is
// still hidden from them is not shown. Only the timetable is shared (FriendScheduleService).
// 200 -> { friend: { _id, fullName, studentId, major, currentSemester }, academicTerm: { _id, season, year },
//          schedule: { student, groupNumber, isFinal, courses: [{ course: { _id, courseCode, courseName, creditHours },
//          slots: [{ slotId, type, groupNumber, day, startTime, endTime, room }] }], totalCreditHours, weekly } | null,
//          reason: null | why there is no schedule }
// 400 bad id or term id, or my own id. 404 not a friend (or unknown, pending, deactivated: all the same), or no such term.
async function getFriendSchedule(req, res) {
  const friend = await FriendSchedules.readFriend(req.user, req.params.userId);
  const term = await FriendSchedules.readTerm(req.query.academicTermId);
  const [schedule, joinGroup] = await Promise.all([FriendSchedules.timetableOf(friend, term), FriendSchedules.joinOffer(req.user, friend, term)]);
  res.json({
    success: true,
    data: {
      friend: person(friend),
      academicTerm: { _id: term._id, season: term.season, year: term.year },
      schedule,
      reason: schedule ? null : `${friend.fullName} ${FriendSchedules.NO_SCHEDULE}`,
      joinGroup, // see POST /:userId/join-group
    },
    error: null,
  });
}

// POST /api/friends/:userId/join-group — "Join Adam's group": a one-click whole-schedule swap request into my friend's
// group (Sprint 3). No body, or { academicTermId } (default: the current term).
// Normal Students only, and only by the swap rules every request follows (SwapRequestService, req 35): the term's swap
// deadline, the friend's group has exactly my courses, it isn't my group, and I have no other active swap request.
// The request is an ordinary one: it shows in My swap requests (req 38), can be withdrawn (req 39), and any student
// of that group with the same courses can complete it (req 36-37). The friend gets the usual anonymous "a swap request
// matching your group is open" alert like the rest of the group, nothing that names me.
// Whether it can be offered (and why not) is in GET /:userId/schedule and /:userId/compare as joinGroup:
//   null (not two Normal Students, or the friend has no group that term) or
//   { groupNumber, available, requested, reason, requestId }.
// 201 -> { request: the swap request (as POST /api/swapRequests answers it), groupNumber, friend }
// 400 bad id or term id. 403 not a Normal Student. 404 not a friend. 409 it can't be offered (the message says why).
async function joinFriendGroup(req, res) {
  const friend = await FriendSchedules.readFriend(req.user, req.params.userId);
  const term = await FriendSchedules.readTerm(req.body?.academicTermId);
  const { request, groupNumber } = await FriendSchedules.joinGroup(req.user, friend, term);
  res.status(201).json({
    success: true,
    data: { request: require("../services/SwapRequestService").requestView(request, term), groupNumber, friend: person(friend) },
    error: null,
  });
}

// GET /api/friends/:userId/compare — my timetable and a friend's, side by side, with what we share.
// Optional ?academicTermId (default: the current term); both timetables are of that term.
// 200 -> { academicTerm, friend, mine: schedule | null, theirs: schedule | null,
//          shared: { classes: [{ slotId, courseCode, courseName, type, groupNumber, day, startTime, endTime, room }],
//                    courses: [{ course, sameGroups, sharedSessions }],
//                    freePeriods: [{ day, periods: [{ startTime, endTime }] }], daysOffTogether: [day] },
//          counts: { sharedClasses, sharedCourses, freePeriods }, reasons: { mine, theirs } }
// shared.classes are the very same sessions (same slot), the ones to highlight. freePeriods are the GUC's five daily
// slots neither of us has a session in. 400 / 404 as GET /:userId/schedule.
async function compareSchedules(req, res) {
  const friend = await FriendSchedules.readFriend(req.user, req.params.userId);
  const term = await FriendSchedules.readTerm(req.query.academicTermId);
  const meUser = await User.findById(req.user._id).select("fullName studentId role").lean();
  const [mine, theirs, joinGroup] = await Promise.all([
    FriendSchedules.timetableOf(meUser, term),
    FriendSchedules.timetableOf(friend, term),
    FriendSchedules.joinOffer(meUser, friend, term),
  ]);
  const shared = FriendSchedules.compare(mine, theirs);
  res.json({
    success: true,
    data: {
      academicTerm: { _id: term._id, season: term.season, year: term.year },
      friend: person(friend),
      mine,
      theirs,
      shared,
      joinGroup,
      counts: {
        sharedClasses: shared.classes.length,
        sharedCourses: shared.courses.length,
        freePeriods: shared.freePeriods.reduce((n, d) => n + d.periods.length, 0),
      },
      reasons: {
        mine: mine ? null : `You ${FriendSchedules.NO_SCHEDULE.replace("has", "have")}`,
        theirs: theirs ? null : `${friend.fullName} ${FriendSchedules.NO_SCHEDULE}`,
      },
    },
    error: null,
  });
}

module.exports = { listFriends, sendRequest, acceptRequest, declineRequest, cancelRequest, removeFriend, getFriendSchedule, compareSchedules, joinFriendGroup };
