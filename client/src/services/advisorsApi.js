import { api } from './api.js';

export const advisorsApi = {
  list: (options) => api.get('/users/advisors', options),
  add: (gucEmail, options) => api.post('/users/advisors', { email: gucEmail }, options)
};