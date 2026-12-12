import axios, { AxiosError } from 'axios';
import { Platform, type ImageURISource } from 'react-native';

import { API_BASE_URL } from '../config';
import type {
  AdminUserResponse,
  AuthResponse,
  ChangePasswordRequest,
  DeleteAccountRequest,
  CommentResponse,
  ConditionsResponse,
  ImageUploadResponse,
  IsoDate,
  LikeResponse,
  LoginRequest,
  PhotoSpotQuery,
  PhotoSpotRequest,
  PhotoSpotResponse,
  ProblemDetails,
  TagCountResponse,
  ProfileResponse,
  PublicProfileResponse,
  RegisterRequest,
  UpdateUsernameRequest,
  UserResponse,
} from './types';

// Generous on purpose: the hosted API (Render free instance) sleeps when idle, and the first
// request after that waits ~30–40 s for it to wake up.
const API_TIMEOUT_MS = 60_000;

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

// Called when the API rejects our token (401), so AuthContext can log out instead of the UI
// carrying on as if logged in. Registered by AuthProvider.
let onUnauthorized: ((rejectedToken: string) => void) | null = null;

/** `handler` gets the token the rejected request carried, so a newer session isn't logged out by an old request. */
export function setUnauthorizedHandler(handler: ((rejectedToken: string) => void) | null) {
  onUnauthorized = handler;
}

/** Login/register answer 401/409 for bad input, which says nothing about the stored session. */
const AUTH_FORM_PATHS = ['/api/auth/login', '/api/auth/register'];

http.interceptors.response.use(undefined, (error: unknown) => {
  if (axios.isAxiosError(error) && error.response?.status === 401) {
    const header = error.config?.headers?.Authorization;
    const sentToken = typeof header === 'string' && header.startsWith('Bearer ') ? header.slice(7) : null;
    const url = error.config?.url ?? '';
    if (sentToken && !AUTH_FORM_PATHS.some((p) => url.startsWith(p))) onUnauthorized?.(sentToken);
  }
  return Promise.reject(error); // the screen still gets the error and leaves its loading state
});

/** Field names the auth forms know, as they come back (camelCase) from `getFieldErrors`. */
export type FieldErrors = Partial<Record<string, string>>;

/** Validation errors per field from a 400/409 ValidationProblemDetails; keys are lower-camel-cased ("Email" -> "email"). */
export function getFieldErrors(error: unknown): FieldErrors {
  if (!axios.isAxiosError(error)) return {};
  const errors = (error.response?.data as ProblemDetails | undefined)?.errors;
  if (!errors) return {};
  const result: FieldErrors = {};
  for (const [key, messages] of Object.entries(errors)) {
    if (!messages?.length) continue;
    const field = key.charAt(0).toLowerCase() + key.slice(1);
    result[field] = messages.join('\n');
  }
  return result;
}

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
  /** Checks the stored token (401 if it no longer works) and returns a fresh `isAdmin`. */
  me: () => http.get<UserResponse>('/api/auth/me').then((r) => r.data),
};

/** Public profiles of other users (no login needed). */
export const usersApi = {
  get: (id: number) => http.get<PublicProfileResponse>(`/api/users/${id}`).then((r) => r.data),
};

/**
 * The logged-in user's profile. Username/password changes return a new session (AuthResponse) to
 * store with `updateSession`; a password change logs out every other device.
 */
export const profileApi = {
  get: () => http.get<ProfileResponse>('/api/profile').then((r) => r.data),
  updateUsername: (body: UpdateUsernameRequest) =>
    http.put<AuthResponse>('/api/profile/username', body).then((r) => r.data),
  changePassword: (body: ChangePasswordRequest) =>
    http.put<AuthResponse>('/api/profile/password', body).then((r) => r.data),
  /** Deletes the account for good (204). */
  deleteAccount: (body: DeleteAccountRequest) => http.delete<void>('/api/profile', { data: body }).then(() => undefined),
};

/** A local photo (camera/gallery) to upload, as returned by expo-image-picker. */
export interface LocalImage {
  uri: string;
  fileName: string;
  mimeType: string;
}

/**
 * Spot photos are either "/uploads/..." paths on our API (seed photos, and uploads when the API has no
 * Cloudinary) – made absolute here – or full https URLs (Cloudinary, Wikimedia), which are used as they are.
 */
export function resolveImageUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  return url.startsWith('/uploads/') ? `${API_BASE_URL}${url}` : url;
}

/**
 * Wikimedia (the seed photos) answers 403 to the default okhttp User-Agent that Android uses
 * for images, and asks clients to identify themselves, so remote images send this one.
 */
const IMAGE_HEADERS = { 'User-Agent': 'GoldenSpot/1.0 (React Native)' };

/** `<Image source>` for a spot photo (relative /uploads/ path or absolute URL), or null if none. */
export function imageSource(url: string | null | undefined): ImageURISource | null {
  const uri = resolveImageUrl(url);
  return uri ? { uri, headers: IMAGE_HEADERS } : null;
}

async function buildImageForm(image: LocalImage): Promise<FormData> {
  const form = new FormData();
  if (Platform.OS === 'web') {
    // On web the picker gives a blob:/data: URI, and FormData needs a real Blob.
    const blob = await (await fetch(image.uri)).blob();
    form.append('file', blob, image.fileName);
  } else {
    // React Native's FormData streams the file straight from this { uri, name, type } descriptor.
    form.append('file', { uri: image.uri, name: image.fileName, type: image.mimeType } as unknown as Blob);
  }
  return form;
}

export const spotsApi = {
  /** Empty/undefined filters are left out of the query string. */
  list: (query?: PhotoSpotQuery) =>
    http
      .get<PhotoSpotResponse[]>('/api/spots', {
        params: query
          ? Object.fromEntries(Object.entries(query).filter(([, v]) => v !== undefined && v !== null && v !== ''))
          : undefined,
      })
      .then((r) => r.data),
  get: (id: number) => http.get<PhotoSpotResponse>(`/api/spots/${id}`).then((r) => r.data),
  /** Spots added by the logged-in user, newest first. */
  mine: () => http.get<PhotoSpotResponse[]>('/api/spots/mine').then((r) => r.data),
  /** Spots the logged-in user liked, most recently liked first. */
  liked: () => http.get<PhotoSpotResponse[]>('/api/spots/liked').then((r) => r.data),
  /** Likes the spot, or takes the like back; returns the new state. */
  toggleLike: (id: number) => http.post<LikeResponse>(`/api/spots/${id}/like`).then((r) => r.data),
  create: (body: PhotoSpotRequest) =>
    http.post<PhotoSpotResponse>('/api/spots', body).then((r) => r.data),
  update: (id: number, body: PhotoSpotRequest) =>
    http.put<PhotoSpotResponse>(`/api/spots/${id}`, body).then((r) => r.data),
  /** Uploads a photo (multipart, field "file") and returns its relative URL for `imageUrl`. */
  uploadImage: async (image: LocalImage) =>
    http
      .post<ImageUploadResponse>('/api/spots/upload-image', await buildImageForm(image), {
        // Native: RN adds the multipart boundary itself. Web: let the browser set the whole header.
        headers: Platform.OS === 'web' ? {} : { 'Content-Type': 'multipart/form-data' },
        transformRequest: (data) => data,
        timeout: 120_000, // large photos over Wi-Fi/mobile data
      })
      .then((r) => r.data),
  /** Replaces the photo of an existing spot (author or admin only) and returns the updated spot. */
  replaceImage: async (id: number, image: LocalImage) =>
    http
      .put<PhotoSpotResponse>(`/api/spots/${id}/image`, await buildImageForm(image), {
        headers: Platform.OS === 'web' ? {} : { 'Content-Type': 'multipart/form-data' },
        transformRequest: (data) => data,
        timeout: 120_000,
      })
      .then((r) => r.data),
  remove: (id: number) => http.delete(`/api/spots/${id}`).then(() => undefined),
  /** `date` is the local calendar date at the spot; omit for "today there". */
  conditions: (id: number, date?: IsoDate) =>
    http
      .get<ConditionsResponse>(`/api/spots/${id}/conditions`, { params: date ? { date } : undefined })
      .then((r) => r.data),
};

/**
 * Admin panel (403 for non-admins). Deleting refuses your own account and other admins (400 with a
 * Polish `detail`).
 */
export const adminApi = {
  users: (q?: string) =>
    http.get<AdminUserResponse[]>('/api/admin/users', { params: q ? { q } : undefined }).then((r) => r.data),
  deleteUser: (id: number) => http.delete(`/api/admin/users/${id}`).then(() => undefined),
};

/** Comments under a spot: reading is public, adding/deleting needs a login. */
export const commentsApi = {
  /** Oldest first. */
  list: (spotId: number) => http.get<CommentResponse[]>(`/api/spots/${spotId}/comments`).then((r) => r.data),
  add: (spotId: number, content: string) =>
    http.post<CommentResponse>(`/api/spots/${spotId}/comments`, { content }).then((r) => r.data),
  remove: (spotId: number, commentId: number) =>
    http.delete(`/api/spots/${spotId}/comments/${commentId}`).then(() => undefined),
};

export const tagsApi = {
  /** Tags used by at least one spot, most used first. */
  popular: (limit = 12) =>
    http.get<TagCountResponse[]>('/api/tags/popular', { params: { limit } }).then((r) => r.data),
};

export const conditionsApi = {
  forLocation: (lat: number, lon: number, date?: IsoDate) =>
    http
      .get<ConditionsResponse>('/api/conditions', { params: { lat, lon, ...(date ? { date } : {}) } })
      .then((r) => r.data),
};
