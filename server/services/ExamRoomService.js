/**
 * services/ExamRoomService.js
 *
 * Which rooms the sittings of one date + session use (exam timetabling, req TBD (exams)). Pure: no database.
 *
 * A room is a pool of seats: several sittings can share it, and a large sitting is split over several rooms.
 *   - Largest sitting first.
 *   - It takes the single room with the fewest free seats that still fits it (so big rooms stay free for big exams).
 *   - If no single room fits, it is split over as few rooms as possible, inside one building when one building has
 *     the seats, else across buildings.
 *   - Room order (for ties): the Exam Halls, then the other non-H rooms (C7.01, C7.02, D1.001-D1.003), then H1-H20,
 *     codes in natural order (H2 before H10).
 *   - Seats it cannot find are returned as a shortfall instead of failing.
 * Only pass active rooms. Sittings are generic, so second-chance sittings (step 5) go through the same function.
 *
 * Deliverable: assignRooms(items, rooms), orderRooms(rooms).
 */

const naturalCode = (a, b) => a.code.localeCompare(b.code, "en", { numeric: true, sensitivity: "base" });
const rank = (room) => (/^exam hall/i.test(room.code) || room.building === "Exam Hall building" ? 0 : /^H\d+$/i.test(room.code) ? 2 : 1);

const orderRooms = (rooms) => [...rooms].sort((a, b) => rank(a) - rank(b) || naturalCode(a, b));

// items: [{ id, seats }]; rooms: [{ _id, code, building, capacity }].
// Returns { assignments: Map id -> [{ room: roomId, seats }], shortfalls: [{ id, missing }] }.
function assignRooms(items, rooms) {
  const ordered = orderRooms(rooms);
  const free = new Map(ordered.map((room) => [String(room._id), room.capacity]));
  const freeOf = (room) => free.get(String(room._id));
  const assignments = new Map();
  const shortfalls = [];

  const sorted = [...items].sort((a, b) => b.seats - a.seats || String(a.id).localeCompare(String(b.id)));
  for (const item of sorted) {
    let need = item.seats;
    const given = [];
    const take = (room, seats) => {
      given.push({ room: room._id, seats });
      free.set(String(room._id), freeOf(room) - seats);
      need -= seats;
    };

    if (need > 0) {
      let single = null;
      for (const room of ordered) {
        if (freeOf(room) >= need && (!single || freeOf(room) < freeOf(single))) single = room;
      }
      if (single) {
        take(single, need);
      } else {
        // Fewest rooms: the biggest free rooms first. Prefer the building that needs the fewest; else all of them.
        const biggestFirst = (list) => list.filter((room) => freeOf(room) > 0).sort((a, b) => freeOf(b) - freeOf(a) || ordered.indexOf(a) - ordered.indexOf(b));
        const roomsNeeded = (list) => {
          let left = need;
          let count = 0;
          for (const room of list) {
            if (left <= 0) break;
            left -= freeOf(room);
            count++;
          }
          return left <= 0 ? count : Infinity;
        };
        const buildings = [...new Set(ordered.map((room) => room.building || ""))];
        let pool = null;
        let fewest = Infinity;
        for (const building of buildings) {
          const list = biggestFirst(ordered.filter((room) => (room.building || "") === building));
          const count = roomsNeeded(list);
          if (count < fewest) {
            fewest = count;
            pool = list;
          }
        }
        for (const room of pool || biggestFirst(ordered)) {
          if (need <= 0) break;
          take(room, Math.min(need, freeOf(room)));
        }
      }
    }
    if (need > 0) shortfalls.push({ id: item.id, missing: need });
    assignments.set(item.id, given);
  }
  return { assignments, shortfalls };
}

module.exports = { assignRooms, orderRooms };
