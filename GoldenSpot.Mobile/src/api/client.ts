import axios, { AxiosError } from 'axios';

import { API_BASE_URL, API_TIMEOUT_MS } from '../config';
import type {
  AuthResponse,
  ConditionsResponse,
  IsoDate,
  LoginRequest,
  PhotoSpotQuery,
  PhotoSpotRequest,
  PhotoSpotResponse,
  ProblemDetails,
  RegisterRequest,
} from './types';

export const http = axios.create({
  baseURL: API_BASE_URL,
  timeout: API_TIMEOUT_MS,
  headers: { Accept: 'application/json' },
});

// The JWT is kept in memory here (AuthContext persists it in AsyncStorage and calls setAuthToken).
let authToken: string | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
}

http.interceptors.request.use((config) => {
  if (authToken) {
    config.headers.Authorization = `Bearer ${authToken}`;
  }
  return config;
});

/** Turns an axios error (incl. ASP.NET ProblemDetails) into a user-facing Polish message. */
export function getErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const err = error as AxiosError<ProblemDetails>;
    if (!err.response) {
      if (err.code === 'ECONNABORTED') return 'Serwer nie odpowiada (przekroczono czas oczekiwania).';
      return `Brak połączenia z API (${API_BASE_URL}). Sprawdź, czy backend działa i adres w src/config.ts.`;
    }
    const body = err.response.data;
    if (body?.errors) {
      const messages = Object.values(body.errors).flat();
      if (messages.length) return messages.join('\n');
    }
    if (body?.detail) return body.detail;
    if (err.response.status === 401) return 'Musisz być zalogowany.';
    if (err.response.status === 403) return 'Brak uprawnień do tej operacji.';
    if (err.response.status === 404) return 'Nie znaleziono.';
    return body?.title ?? `Błąd serwera (${err.response.status}).`;
  }
  return error instanceof Error ? error.message : 'Nieznany błąd.';
}

export const authApi = {
  login: (body: LoginRequest) =>
    http.post<AuthResponse>('/api/auth/login', body).then((r) => r.data),
  register: (body: RegisterRequest) =>
    http.post<AuthResponse>('/api/auth/register', body).then((r) => r.data),
};

export const spotsApi = {
  list: (query?: PhotoSpotQuery) =>
    http.get<PhotoSpotResponse[]>('/api/spots', { params: query }).then((r) => r.data),
  get: (id: number) => http.get<PhotoSpotResponse>(`/api/spots/${id}`).then((r) => r.data),
  create: (body: PhotoSpotRequest) =>
    http.post<PhotoSpotResponse>('/api/spots', body).then((r) => r.data),
  update: (id: number, body: PhotoSpotRequest) =>
    http.put<PhotoSpotResponse>(`/api/spots/${id}`, body).then((r) => r.data),
  remove: (id: number) => http.delete(`/api/spots/${id}`).then(() => undefined),
  /** `date` is the local calendar date at the spot; omit for "today there". */
  conditions: (id: number, date?: IsoDate) =>
    http
      .get<ConditionsResponse>(`/api/spots/${id}/conditions`, { params: date ? { date } : undefined })
      .then((r) => r.data),
};

export const conditionsApi = {
  forLocation: (lat: number, lon: number, date?: IsoDate) =>
    http
      .get<ConditionsResponse>('/api/conditions', { params: { lat, lon, ...(date ? { date } : {}) } })
      .then((r) => r.data),
};
