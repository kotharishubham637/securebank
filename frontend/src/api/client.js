import axios from 'axios';

export const TOKEN_KEY = 'securebank_token';

export const getToken = () => {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
};
export const setToken = (t) => {
  try {
    if (t) localStorage.setItem(TOKEN_KEY, t);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* storage unavailable (private mode); session simply won't persist */
  }
};

const api = axios.create({ baseURL: '/api', timeout: 15000 });

api.interceptors.request.use((config) => {
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// An expired/invalid token on an authenticated call logs the user out.
api.interceptors.response.use(
  (r) => r,
  (error) => {
    const url = error.config?.url || '';
    const isAuthAttempt = url.startsWith('/auth/login') || url.startsWith('/auth/register');
    if (error.response?.status === 401 && !isAuthAttempt) {
      setToken(null);
      window.dispatchEvent(new Event('securebank:unauthorized'));
    }
    return Promise.reject(error);
  }
);

export const authApi = {
  register: (body) => api.post('/auth/register', body).then((r) => r.data.data),
  login: (body) => api.post('/auth/login', body).then((r) => r.data.data),
  profile: () => api.get('/auth/profile').then((r) => r.data.data.user),
  updateProfile: (body) => api.put('/auth/profile', body).then((r) => r.data.data.user),
};

export const accountApi = {
  list: () => api.get('/accounts').then((r) => r.data.data.accounts),
};

export const txApi = {
  deposit: (body, key) =>
    api.post('/transactions/deposit', body, { headers: { 'Idempotency-Key': key } }).then((r) => r.data.data),
  withdraw: (body, key) =>
    api.post('/transactions/withdraw', body, { headers: { 'Idempotency-Key': key } }).then((r) => r.data.data),
  transfer: (body, key) =>
    api.post('/transactions/transfer', body, { headers: { 'Idempotency-Key': key } }).then((r) => r.data.data),
  history: (params) => api.get('/transactions/history', { params }).then((r) => r.data.data),
  get: (id) => api.get(`/transactions/${id}`).then((r) => r.data.data.transaction),
};

export default api;
