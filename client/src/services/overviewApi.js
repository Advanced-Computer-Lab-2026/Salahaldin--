import { api } from './api.js';

export const overviewApi = {
  get: (options) => api.get('/users/me', options)
};