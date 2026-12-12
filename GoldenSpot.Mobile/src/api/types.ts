// TypeScript mirrors of the C# DTOs in GoldenSpot.Api/DTOs and Entities.
// Enums are serialized as strings (JsonStringEnumConverter). DateTime/DateTimeOffset arrive as
// ISO 8601 strings; DateTimeOffset values carry the spot's local UTC offset.

/** ISO 8601 timestamp, e.g. "2026-12-09T15:12:00+01:00". */
export type IsoDateTime = string;
/** Calendar date "yyyy-MM-dd" (C# DateOnly). */
export type IsoDate = string;
/** C# TimeSpan, e.g. "07:45:12.3456789". */
export type TimeSpanString = string;

// ---- Entities/TimeOfDay.cs ----
export type TimeOfDay =
  | 'Any'
  | 'Sunrise'
  | 'GoldenHourMorning'
  | 'Morning'
  | 'Midday'
  | 'Afternoon'
  | 'GoldenHourEvening'
  | 'Sunset'
  | 'BlueHour'
  | 'Night';

// ---- DTOs/AuthDtos.cs ----
export interface RegisterRequest {
  email: string;
  username: string;
  password: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface AuthResponse {
  token: string;
  expiresAt: IsoDateTime;
  userId: number;
  username: string;
  email: string;
  /** Admins (Admin:Emails on the API) may change any spot's photo. Missing in sessions stored before it existed. */
  isAdmin?: boolean;
}

/** GET /api/auth/me: the current user, with `isAdmin` computed by the server now. */
export interface UserResponse {
  userId: number;
  username: string;
  email: string;
  isAdmin: boolean;
}

// ---- DTOs/ProfileDtos.cs ----
/** Counters from the user's spots (the API has no likes or ratings). */
export interface ProfileStats {
  spotsCount: number;
  spotsWithPhotoCount: number;
  tagsCount: number;
  favoriteTimeOfDay: TimeOfDay | null;
  lastSpotAt: IsoDateTime | null;
}

/** GET /api/profile */
export interface ProfileResponse {
  userId: number;
  username: string;
  email: string;
  isAdmin: boolean;
  createdAt: IsoDateTime;
  stats: ProfileStats;
}

/** GET /api/users/{id}: a public profile (never contains the e-mail). */
export interface PublicProfileResponse {
  userId: number;
  username: string;
  isAdmin: boolean;
  createdAt: IsoDateTime;
  stats: ProfileStats;
  /** Newest first. */
  spots: PhotoSpotResponse[];
}

export interface UpdateUsernameRequest {
  username: string;
}

/** DELETE /api/profile: 400 with errors.CurrentPassword when the password is wrong. */
export interface DeleteAccountRequest {
  currentPassword: string;
}

export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}

// ---- DTOs/PhotoSpotDtos.cs ----
/** Response of POST /api/spots/upload-image; `imageUrl` is relative ("/uploads/{guid}.jpg"). */
export interface ImageUploadResponse {
  imageUrl: string;
}

export interface PhotoSpotRequest {
  title: string;
  description?: string | null;
  latitude: number;
  longitude: number;
  bestTimeOfDay: TimeOfDay;
  cameraSettings?: string | null;
  imageUrl?: string | null;
  tags?: string[] | null;
}

export interface PhotoSpotResponse {
  id: number;
  title: string;
  description: string | null;
  latitude: number;
  longitude: number;
  bestTimeOfDay: TimeOfDay;
  cameraSettings: string | null;
  imageUrl: string | null;
  createdAt: IsoDateTime;
  authorId: number;
  authorUsername: string;
  /** The author is an admin right now (Admin:Emails on the server). */
  authorIsAdmin: boolean;
  tags: string[];
  likesCount: number;
  commentsCount: number;
  /** false for guests. */
  isLikedByMe: boolean;
  /** Kilometres from the lat/lon sent to GET /api/spots; null/absent everywhere else. */
  distanceKm?: number | null;
}

export type SpotSort = 'Newest' | 'Nearest';

/** Filters of GET /api/spots. `radiusKm` and sort 'Nearest' need `lat`/`lon`. */
export interface PhotoSpotQuery {
  /** Searched in the title, the description and the tags (case-insensitive). */
  q?: string;
  tag?: string;
  bestTimeOfDay?: TimeOfDay;
  lat?: number;
  lon?: number;
  radiusKm?: number;
  sort?: SpotSort;
}

/** A row of GET /api/tags/popular. */
export interface TagCountResponse {
  name: string;
  spotsCount: number;
}

// ---- DTOs/ConditionsDtos.cs ----
export type ShootingRating = 'Excellent' | 'Good' | 'Fair' | 'Poor';

export interface TimeWindow {
  start: IsoDateTime | null;
  end: IsoDateTime | null;
}

export interface SunTimesResponse {
  sunrise: IsoDateTime | null;
  solarNoon: IsoDateTime;
  sunset: IsoDateTime | null;
  dayLength: TimeSpanString;
  morningBlueHour: TimeWindow;
  morningGoldenHour: TimeWindow;
  eveningGoldenHour: TimeWindow;
  eveningBlueHour: TimeWindow;
  note: string | null;
}

export interface CurrentWeatherResponse {
  time: IsoDateTime;
  temperatureC: number | null;
  cloudCover: number | null;
  visibilityMeters: number | null;
  weatherCode: number | null;
  description: string | null;
}

export interface GoldenHourWeatherResponse {
  forecastTime: IsoDateTime;
  cloudCover: number | null;
  cloudCoverLow: number | null;
  cloudCoverMid: number | null;
  cloudCoverHigh: number | null;
  visibilityMeters: number | null;
  weatherCode: number | null;
  description: string | null;
  rating: ShootingRating;
  assessment: string;
}

export interface WeatherResponse {
  available: boolean;
  message: string | null;
  current: CurrentWeatherResponse | null;
  morningGoldenHour: GoldenHourWeatherResponse | null;
  eveningGoldenHour: GoldenHourWeatherResponse | null;
}

export interface ConditionsResponse {
  latitude: number;
  longitude: number;
  date: IsoDate;
  timeZone: string;
  sun: SunTimesResponse;
  weather: WeatherResponse;
  summary: string;
}

// ---- ASP.NET Core error bodies ----
export interface ProblemDetails {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  /** Present on 400 ValidationProblemDetails: field name -> messages. */
  errors?: Record<string, string[]>;
}

// ---- DTOs/AdminDtos.cs ----
/** A row of GET /api/admin/users (admins only). */
export interface AdminUserResponse {
  id: number;
  username: string;
  email: string;
  createdAt: IsoDateTime;
  spotsCount: number;
  isAdmin: boolean;
}

// ---- likes and comments ----
/** Result of POST /api/spots/{id}/like (toggles the caller's like). */
export interface LikeResponse {
  likesCount: number;
  isLikedByMe: boolean;
}

/** DTOs/CommentDtos.cs. `canDelete`: own comment, comment under own spot, or admin. */
export interface CommentResponse {
  id: number;
  content: string;
  createdAt: IsoDateTime;
  authorId: number;
  authorUsername: string;
  authorIsAdmin: boolean;
  canDelete: boolean;
}

export interface CommentRequest {
  content: string;
}
