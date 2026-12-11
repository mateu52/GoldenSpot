# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project state

GoldenSpot is an app for sharing photo spots. It has two projects:

- `GoldenSpot.Api`: ASP.NET Core Web API (.NET 9). PostgreSQL 16 (via Docker) is wired up through EF Core. It has JWT auth (`/api/auth`), CRUD for photo spots (`/api/spots`), and golden-hour/weather conditions (`/api/spots/{id}/conditions`, `/api/conditions`).
- `GoldenSpot.Mobile`: React Native app (Expo SDK 58, TypeScript, React Navigation). It is not part of `GoldenSpot.sln`.

There is no test project and no README yet.

## Commands

Run from the repository root (`GoldenSpot.sln`):

```bash
dotnet restore
dotnet build
dotnet run --project GoldenSpot.Api                      # http://localhost:5109 ("http" profile)
dotnet run --project GoldenSpot.Api --launch-profile https  # https://localhost:7137 + http://localhost:5109
dotnet run --project GoldenSpot.Api --launch-profile lan    # http://0.0.0.0:5109, reachable from a phone on the same Wi-Fi
```

- Local secrets: `appsettings.Development.json` is gitignored. Copy `appsettings.Development.example.json` to it and fill in `ConnectionStrings:DefaultConnection`, `Jwt:Key` (at least 32 characters), `Seed:ExplorerPassword` and optionally `Admin:Emails`. Never put secrets in `appsettings.json` (tracked). Non-secret JWT settings (`Issuer`, `Audience`, `ExpiresInMinutes` = 30 days) are there.
- Database: `docker compose up -d` (Postgres 16, `postgres`/`postgres`, DB `goldenspot_db`, port 5432).
- Seed data (Development only): at startup `Data/DbSeeder.SeedAsync` runs when `PhotoSpots` has fewer than 10 rows. It adds the user `explorer` (`explorer@goldenspot.pl`, password from `Seed:ExplorerPassword`; without that setting the account and spots are not created) and 10 real Polish spots with Wikimedia Commons photos, reuses existing tags, and skips titles that are already there. On every Development start it also fills in the photo of any explorer seed spot whose `ImageUrl` is empty, and downloads each seed photo that still points at Wikimedia into `wwwroot/uploads/seed-NN.jpg` (then `ImageUrl` becomes `/uploads/seed-NN.jpg`), because Wikimedia answers hotlinked images with 429. A failed download keeps the remote URL and is retried at the next start. A failure (for example, unapplied migrations) is logged and doesn't stop the API.
- Migrations (run in `GoldenSpot.Api/`): `dotnet ef migrations add <Name>`, `dotnet ef database update`.
- API docs (Development only): OpenAPI JSON at `/openapi/v1.json`, Scalar UI at `/scalar/v1`. To call protected endpoints in Scalar, get a token from `/api/auth/login` and paste it into the Bearer auth field (no `Bearer ` prefix).
- `Scalar.AspNetCore` is pinned to 2.x because 3.x only supports .NET 10+. Keep ASP.NET Core packages (`JwtBearer`, `OpenApi`) on 9.0.x.
- `GoldenSpot.Api/GoldenSpot.Api.http` holds sample requests for the VS / VS Code REST client. Update it when you add endpoints.
- No tests exist yet. If you add an xUnit project (for example `GoldenSpot.Api.Tests`), add it to the solution with `dotnet sln add`, then run `dotnet test`. To run one test: `dotnet test --filter "FullyQualifiedName~TestName"`.

### Mobile (`GoldenSpot.Mobile/`)

Run these inside `GoldenSpot.Mobile/`:

```bash
npm install
npx expo start              # dev server; press a = Android emulator, or scan the QR code with Expo Go
npx expo start --android    # same as: npm run android
npx tsc --noEmit            # typecheck (there is no ESLint config yet)
npx expo install <package>  # always use this instead of npm install, so versions match the Expo SDK
```

- API address: `src/config.ts`. With `API_TARGET = 'emulator'` (the default) the Android emulator uses `http://10.0.2.2:5109`, and the iOS simulator and web use `http://localhost:5109`. For a real phone, set `API_TARGET = 'device'` and `DEV_MACHINE_LAN_IP` to the computer's Wi-Fi IP (`ipconfig`), then run the API with `--launch-profile lan`. Windows Firewall must allow inbound TCP 5109. `EXPO_PUBLIC_API_URL` (for example in `.env.local`, which is gitignored) overrides both without code changes. Restart `expo start` after you change env vars.
- The app uses plain HTTP to the dev API. `app.config.ts` (layered on top of `app.json`) sets `expo-build-properties` `usesCleartextTraffic`, so this works in release APKs too. The exception is the EAS `production` profile (`EAS_BUILD_PROFILE`), which needs an HTTPS API.
- EAS Build (`eas.json`): `preview` builds an installable `.apk` (internal distribution, `EXPO_PUBLIC_API_URL` set to the dev machine's LAN IP), and `production` builds an `.aab` for Google Play (build numbers auto-incremented remotely). Android package / iOS bundle id: `com.goldenspot.app`. Builds outside Expo Go need `GOOGLE_MAPS_ANDROID_API_KEY` (EAS environment variable) for `react-native-maps`, or the map screens crash. First run: `npx eas-cli login`, `npx eas-cli init` (adds the projectId), then `npx eas-cli build -p android --profile preview`.
- `GoldenSpot.Mobile/AGENTS.md` (generated by create-expo-app) has Expo-specific agent guidance. Expo APIs change every SDK, so check the docs for the SDK version in `package.json`.

## Architecture

- `Program.cs` uses the minimal hosting model: register services on `builder.Services`, then set up the middleware pipeline (HTTPS redirection, `UseAuthentication`, `UseAuthorization`, `MapControllers`). Endpoints are attribute-routed MVC controllers in `Controllers/` (`[ApiController]`, explicit `api/...` routes), not minimal-API `Map*` calls.
- Data layer: `Data/AppDbContext.cs` (Npgsql) holds all Fluent API config (max lengths, unique indexes on `User.Email`/`Username`/`Tag.Name`). Entities live in `Entities/`. `PhotoSpot` belongs to a `User` (cascade delete). `PhotoSpot`↔`Tag` is many-to-many through the implicit join table `PhotoSpotTags`. `BestTimeOfDay` is the `TimeOfDay` enum stored as a string.
- Layering: thin controllers → services in `Services/` (registered as scoped interfaces in `Program.cs`) → `AppDbContext`. Request/response records live in `DTOs/` and are validated with DataAnnotations (`[ApiController]` returns 400 automatically). Services report outcomes with enums (`RegisterError`, `SpotOperationStatus`), and controllers map them to 404/403/409. They don't throw for these cases.
- Auth: `AuthController` (`/api/auth/register`, `/api/auth/login`, `[Authorize] GET /api/auth/me`) uses `AuthService` (BCrypt hashing, emails stored lower-cased, usernames unique case-insensitively) and `TokenService` (HS256 JWT). Settings are bound from the `Jwt` section to `Options/JwtOptions` and validated at startup. The dev key is in `appsettings.Development.json`, so other environments must supply `Jwt__Key` etc. `MapInboundClaims = false`, so claims keep their JWT names. Get the current user id with `User.GetUserId()` (`Extensions/ClaimsPrincipalExtensions.cs`, reads `sub`). Auth messages are Polish: DataAnnotations `ErrorMessage`s in `DTOs/AuthDtos.cs` (registration password: 8+ chars with a letter and a digit), a taken e-mail/username is a 409 `ValidationProblemDetails` with the error under `errors.Email`/`errors.Username`, and the JwtBearer `OnChallenge` in `Program.cs` writes every 401 as ProblemDetails with a Polish `detail`. `/me` returns `UserResponse` with `IsAdmin` computed now, not from the token. Username/password rules and their Polish messages are constants in `Validation/AuthRules.cs`, shared by the auth and profile DTOs.
- Profile: `ProfileController` (`[Authorize]`, `/api/profile`) uses `ProfileService`. `GET` returns the user, `CreatedAt` and `ProfileStats` (spot count, spots with a photo, distinct tags, most common `BestTimeOfDay`, last spot date; there are no likes or ratings). `PUT /username` and `PUT /password` return a new `AuthResponse` (the username is a claim). Field errors are `ValidationProblemDetails` (409 for a taken username, 400 with `errors.CurrentPassword` for a wrong password). Never use 401 for these: the app treats any 401 as "session invalid" and logs out. `GET /api/spots/mine` lists the caller's spots.
- Public profiles: `UsersController` (`[AllowAnonymous] GET /api/users/{id}`) returns `PublicProfileResponse` (username, `CreatedAt`, the same `ProfileStats`, spots newest first), or 404 "Nie znaleziono użytkownika.". It must never contain the e-mail or other account data: `ProfileService.GetPublicAsync` reads only `Id`/`Username`/`CreatedAt`. Both profiles share the private `GetStatsAsync`, and the spots come from `IPhotoSpotService.GetByAuthorAsync`.
- Security stamp: `User.SecurityStamp` goes into every JWT as `sstamp`. `OnTokenValidated` in `Program.cs` compares it with the database through `SecurityStampValidator` (cached for 1 minute in `IMemoryCache`), so changing the password (new stamp) gets every older token a 401. Accounts from before the column existed have stamp `""`, which matches their old tokens without the claim.
- Spots: `PhotoSpotsController` (`/api/spots`). GET endpoints are public. GET list filters with `?tag=` and `?bestTimeOfDay=`. POST/PUT/DELETE need `[Authorize]`, and PUT/DELETE are owner-only (403 otherwise). `PhotoSpotService` projects to `PhotoSpotResponse` through a shared expression. Tag names are trimmed and lower-cased, and missing tags are created on the fly. On PUT the tag list replaces the existing one.
- Conditions: `GET /api/spots/{id}/conditions?date=` and `GET /api/conditions?lat=&lon=&date=` are public. `date` is the local calendar date at the location (`yyyy-MM-dd`) and defaults to today there. `SunAndWeatherService` puts together:
  - `SunCalculator`: pure NOAA solar formulas, no NuGet dependency. Golden hour is the sun between -4° and +6°, blue hour between -6° and -4°, sunrise/sunset at -0.833°. Polar night/day and "golden all day" are reported in `sun.note`.
  - `OpenMeteoClient` (`IWeatherClient`, typed `HttpClient`): one Open-Meteo call per location returns current weather plus a 16-day hourly forecast with `timezone=auto` and `timeformat=unixtime`. Results are cached in `IMemoryCache` per coordinates rounded to 2 decimals (15 min by default). Failures (timeout, HTTP error, bad JSON) are logged, return `null`, and are cached briefly (`FailureCacheSeconds`). It never throws except on caller cancellation.
  - The weather call runs first because it supplies the location's IANA time zone. Times in the response are `DateTimeOffset` in that zone, or UTC if weather is unavailable. When Open-Meteo is down the endpoint still returns 200 with sun times and `weather.available = false`.
  - The rating (`ShootingRating` plus a Polish `assessment`) is a heuristic in `SunAndWeatherService.Rate`, applied to the forecast hour nearest the middle of each golden hour. User-facing messages are in Polish.
  - Settings live in the `OpenMeteo` section (`Options/OpenMeteoOptions`: `BaseUrl`, `TimeoutSeconds`, `CacheMinutes`, `FailureCacheSeconds`). To simulate an outage locally, set `OpenMeteo__BaseUrl=https://open-meteo.invalid/`.
- Photo uploads: `POST /api/spots/upload-image` (`[Authorize]`, multipart field `file`) → `ImageStorageService` checks the extension (.jpg/.jpeg/.png/.webp), the magic bytes and the 10 MB limit, saves `wwwroot/uploads/{guid}.{ext}`, and returns `{ "imageUrl": "/uploads/..." }`. `UseStaticFiles` serves it publicly. `Program.cs` creates `wwwroot/uploads` at startup, because ASP.NET Core serves nothing if wwwroot is missing. Uploaded files are gitignored (only `.gitkeep` is tracked). `PhotoSpotRequest.ImageUrl` uses `Validation/ImageUrlAttribute`, which accepts an absolute http(s) URL or an `/uploads/<name>.<ext>` path.
- Replacing a photo: `PUT /api/spots/{id}/image` (multipart `file`) is allowed for the spot's author and for admins. It saves the file, sets `ImageUrl`, deletes the previous file if it was an `/uploads/` one, and returns the updated spot. Admins are the e-mails in the `Admin:Emails` setting (`Options/AdminOptions`, empty by default; set e.g. `Admin__Emails__0=...`). `TokenService` adds a `role: admin` claim (`RoleClaimType = "role"`), `User.IsAdmin()` reads it, and `AuthResponse.IsAdmin` tells the app. The flag is fixed in the token, so a change to the list takes effect at the next login.
- CORS: in Development, the `DevCors` policy (any origin, header, and method) is applied. It is only needed for browser origins such as Expo web on :8081, because native apps don't send CORS preflights. HTTPS redirection is only enabled outside Development, since a redirect to `https://localhost` would be unreachable from the emulator or a phone.
- Enums are serialized as strings in JSON (`JsonStringEnumConverter`), for example `"bestTimeOfDay": "Sunset"`.
- `OpenApi/BearerSecurityTransformer.cs` adds the Bearer security scheme and attaches it to operations with `[Authorize]` metadata. New protected endpoints get it automatically.
- `DateTime` values go to `timestamp with time zone`, and Npgsql rejects non-UTC `DateTime`s, so always use `DateTime.UtcNow`.
- Configuration comes from `appsettings.json`, overlaid by `appsettings.{Environment}.json`. The launch profiles set `ASPNETCORE_ENVIRONMENT=Development`.
- `Nullable` and `ImplicitUsings` are enabled in the csproj.

## Mobile architecture (`GoldenSpot.Mobile/src`)

- `App.tsx`: `SafeAreaProvider` → `AuthProvider` → `NavigationContainer` (dark theme from `theme.ts`) → `RootNavigator`.
- `navigation/`: bottom tabs `SpotsTab` (a native stack with `SpotsList { refreshAt? }` → `SpotDetails { spotId, spot? }`), `AddSpotTab` and `ProfileTab` (a native stack: `ProfileHome { notice? }` → `SpotDetails`, `EditUsername`, `ChangePassword`). `SpotDetails` and `UserProfile { userId, username? }` are mounted in both stacks (`SharedStackParamList`, `SharedScreenProps`). They open each other with `navigation.push`, so spot → author → spot → … stacks up and "back" walks it in order. In `SpotDetailsScreen` the author is a link: someone else's opens `UserProfile`, your own goes to `navigate('ProfileTab', { screen: 'ProfileHome', pop: true })`. `components/ProfileParts.tsx` (`Avatar`, `ProfileStatsGrid`) is shared by `ProfileScreen` and `UserProfileScreen`. Bumping `SpotsList`'s `refreshAt` param reloads the list. `AddSpotScreen` does this after a successful POST, using `navigate('SpotsTab', { screen: 'SpotsList', params, pop: true })`.
- Shared form pieces `TextField` (label, hint, error) and `ErrorBox` live in `components/ui.tsx`. Param lists live in `navigation/types.ts`. The app uses React Navigation, not Expo Router, even though AGENTS.md describes Expo Router as the Expo default.
- `api/types.ts` mirrors the C# DTOs (camelCase, enums as string unions, `DateTimeOffset` as ISO strings). Keep it in sync when DTOs change. `api/client.ts` holds the axios instance, typed `authApi` / `spotsApi` / `conditionsApi`, and `getErrorMessage`, which turns `ProblemDetails`/`ValidationProblemDetails` or network errors into a Polish message.
- Auth: `auth/AuthContext.tsx` keeps the `AuthResponse` through `auth/sessionStorage.ts` (expo-secure-store on native, AsyncStorage on web, one-time migration from the old AsyncStorage copy) and pushes the token into axios with `setAuthToken`. On startup it drops expired sessions, opens the app at once, then calls `authApi.me()` in the background (refreshes `username`/`isAdmin`; 404 logs out; network errors keep the session). A response interceptor in `api/client.ts` calls `setUnauthorizedHandler`'s handler on any 401 for a request that carried a token (except login/register), and AuthContext then logs out and sets `sessionExpired`. A timer and an `AppState` check log out when `expiresAt` passes. Screens don't handle 401 themselves. Use `useAuth()`. `getFieldErrors(e)` maps a `ValidationProblemDetails` to camelCase field errors for forms. After a username or password change, store the returned session with `updateSession`.
- Profile tab: logged out → `AuthScreen` (login/register); logged in → `ProfileScreen` (header, stats, "Moje spoty" with `components/SpotRow.tsx`, reloads with `useFocusEffect` and pull-to-refresh). `EditUsernameScreen` and `ChangePasswordScreen` go back with `navigation.popTo('ProfileHome', { notice })`. Form rules live in `utils/validation.ts` (they mirror `AuthRules`). For password inputs use `PasswordField` (eye toggle) from `components/ui.tsx`.
- Times from `/conditions` are shown as wall-clock time at the spot. `utils/format.ts` `formatClock` reads `HH:mm` straight from the ISO string and does not convert to the phone's time zone. The "Jutro" toggle uses the `date` from the first (today) response plus 1 day.
- Photos: `AddSpotScreen` uses expo-image-picker (camera or gallery, `quality: 0.8`, HEIC→JPEG on iOS). On submit it uploads first through `spotsApi.uploadImage` (multipart), then creates the spot with the returned `imageUrl`. `SpotDetailsScreen` shows "Nowe zdjęcie / Zmień z galerii" to the author or an admin (`session.isAdmin`) and calls `spotsApi.replaceImage`. The camera/gallery logic is shared in `utils/photoPicker.ts`. Render spot photos with `<Image source={imageSource(url)}>` (`api/client.ts`). It prefixes `/uploads/...` with `API_BASE_URL` and sends a `GoldenSpot/1.0` User-Agent, because Wikimedia returns 403 to Android's default okhttp UA.
- Maps (`react-native-maps`, Google Maps on Android and Apple Maps on iOS; Expo Go needs no API key, a dev or release build needs a Google Maps key in the config plugin): `SpotsListScreen` has a "Lista | Mapa" toggle. `components/SpotsMap.tsx` shows gold pins whose tooltip callout opens `SpotDetails`, plus a "Wyśrodkuj na mnie" button. It starts framed on all spots, then on the user's position, then on Poland. `components/LocationPickerMap.tsx` is the mini-map in `AddSpotScreen` (tap or drag the pin to set coordinates; the form ScrollView stops scrolling while the map is touched). Shared regions and the dark Google map style are in `utils/map.ts`.
- `hooks/useUserLocation.ts` (expo-location, foreground permission) shows distances on the spot cards. If permission is denied, distances are hidden. The permission text is set in the `expo-location` plugin in `app.json`.
- Theme tokens (`colors`, `spacing`, `radius`, rating colors and labels) are in `theme.ts`. Shared UI (`Button`, `Section`, `TagChip`, `CenteredMessage`) is in `components/ui.tsx`. UI text is in Polish.

## Git

The working branch is `master`, but the main branch used for PRs is `main`.
