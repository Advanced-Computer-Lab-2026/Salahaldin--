import { api } from './api.js';

/*
 * Exam rooms (exam timetabling, req TBD (exams)). Routes are in server/routes/RoomsRoutes.js, handlers in
 * server/controllers/RoomsController.js. Administrator manages them; the Coordinator can read them.
 *
 * GET   /api/rooms?active=true|false   -> [Room], sorted by building then code (H2 before H10). Search, sorting and
 *                                         paging happen in the client, as on every other list.
 * GET   /api/rooms/:id                 -> Room (400 invalid id, 404 not found)
 * POST  /api/rooms                     { code, building?, capacity, isActive? } -> 201 Room
 * PATCH /api/rooms/:id                 any of { code, building, capacity, isActive } -> Room; building null or "" clears it
 *   Room: { _id, code, building, capacity (exam seats), isActive, createdAt, updatedAt }
 *   400: every problem in one message (code required, at most 30 characters, letters/digits/spaces and . - ( ) /;
 *        building at most 40 characters; capacity a whole number from 1 to 1000)
 *   409: "A room with code H12 already exists." (codes compare ignoring case)
 * There is no delete: a room is deactivated (isActive: false), because exams keep pointing at it.
 */
export const roomsApi = {
  list: (options) => api.get('/rooms', options),
  get: (id, options) => api.get(`/rooms/${id}`, options),
  create: (body, options) => api.post('/rooms', body, options),
  update: (id, changes, options) => api.patch(`/rooms/${id}`, changes, options)
};
