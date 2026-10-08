import { api } from './api.js';

export const walletApi = {
  mine: (options) => api.get('/users/me/wallet', options)
};