# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project state

GoldenSpot is a single ASP.NET Core Web API project (`GoldenSpot.Api`, .NET 9) for sharing photo spots. PostgreSQL 16 (via Docker) is wired up through EF Core. It has JWT auth (`/api/auth`), CRUD for photo spots (`/api/spots`), and golden-hour/weather conditions (`/api/spots/{id}/conditions`, `/api/conditions`). There is no test project and no README yet.

## Commands

Run from the repository root (`GoldenSpot.sln`):

```bash
dotnet restore
dotnet build
dotnet run --project GoldenSpot.Api                      # http://localhost:5109 ("http" profile)
dotnet run --project GoldenSpot.Api --launch-profile https  # https://localhost:7137 + http://localhost:5109
```

- Database: `docker compose up -d` (Postgres 16, `postgres`/`postgres`, DB `goldenspot_db`, port 5432). Connection string `DefaultConnection` lives in `appsettings.Development.json`.
- Migrations (run in `GoldenSpot.Api/`): `dotnet ef migrations add <Name>`, `dotnet ef database update`.
- API docs (Development only): OpenAPI JSON at `/openapi/v1.json`, Scalar UI at `/scalar/v1`. To call protected endpoints in Scalar, get a token from `/api/auth/login` and paste it into the Bearer auth field (no `Bearer ` prefix).
- `Scalar.AspNetCore` is pinned to 2.x because 3.x only supports .NET 10+. Keep ASP.NET Core packages (`JwtBearer`, `OpenApi`) on 9.0.x.
- `GoldenSpot.Api/GoldenSpot.Api.http` holds sample requests for the VS / VS Code REST client. Update it when you add endpoints.
- No tests exist yet. If you add an xUnit project (for example `GoldenSpot.Api.Tests`), add it to the solution with `dotnet sln add`, then run `dotnet test`. To run one test: `dotnet test --filter "FullyQualifiedName~TestName"`.

## Architecture

- `Program.cs` uses the minimal hosting model: register services on `builder.Services`, then set up the middleware pipeline (HTTPS redirection, `UseAuthentication`, `UseAuthorization`, `MapControllers`). Endpoints are attribute-routed MVC controllers in `Controllers/` (`[ApiController]`, explicit `api/...` routes), not minimal-API `Map*` calls.
- Data layer: `Data/AppDbContext.cs` (Npgsql) holds all Fluent API config (max lengths, unique indexes on `User.Email`/`Username`/`Tag.Name`). Entities live in `Entities/`. `PhotoSpot` belongs to a `User` (cascade delete). `PhotoSpot`↔`Tag` is many-to-many through the implicit join table `PhotoSpotTags`. `BestTimeOfDay` is the `TimeOfDay` enum stored as a string.
- Layering: thin controllers → services in `Services/` (registered as scoped interfaces in `Program.cs`) → `AppDbContext`. Request/response records live in `DTOs/` and are validated with DataAnnotations (`[ApiController]` returns 400 automatically). Services report outcomes with enums (`RegisterError`, `SpotOperationStatus`), and controllers map them to 404/403/409. They don't throw for these cases.
- Auth: `AuthController` (`/api/auth/register`, `/api/auth/login`) uses `AuthService` (BCrypt hashing, emails stored lower-cased, usernames unique case-insensitively) and `TokenService` (HS256 JWT). Settings are bound from the `Jwt` section to `Options/JwtOptions` and validated at startup. The dev key is in `appsettings.Development.json`, so other environments must supply `Jwt__Key` etc. `MapInboundClaims = false`, so claims keep their JWT names. Get the current user id with `User.GetUserId()` (`Extensions/ClaimsPrincipalExtensions.cs`, reads `sub`).
- Spots: `PhotoSpotsController` (`/api/spots`). GET endpoints are public. GET list filters with `?tag=` and `?bestTimeOfDay=`. POST/PUT/DELETE need `[Authorize]`, and PUT/DELETE are owner-only (403 otherwise). `PhotoSpotService` projects to `PhotoSpotResponse` through a shared expression. Tag names are trimmed and lower-cased, and missing tags are created on the fly. On PUT the tag list replaces the existing one.
- Conditions: `GET /api/spots/{id}/conditions?date=` and `GET /api/conditions?lat=&lon=&date=` are public. `date` is the local calendar date at the location (`yyyy-MM-dd`) and defaults to today there. `SunAndWeatherService` puts together:
  - `SunCalculator`: pure NOAA solar formulas, no NuGet dependency. Golden hour is the sun between -4° and +6°, blue hour between -6° and -4°, sunrise/sunset at -0.833°. Polar night/day and "golden all day" are reported in `sun.note`.
  - `OpenMeteoClient` (`IWeatherClient`, typed `HttpClient`): one Open-Meteo call per location returns current weather plus a 16-day hourly forecast with `timezone=auto` and `timeformat=unixtime`. Results are cached in `IMemoryCache` per coordinates rounded to 2 decimals (15 min by default). Failures (timeout, HTTP error, bad JSON) are logged, return `null`, and are cached briefly (`FailureCacheSeconds`). It never throws except on caller cancellation.
  - The weather call runs first because it supplies the location's IANA time zone. Times in the response are `DateTimeOffset` in that zone, or UTC if weather is unavailable. When Open-Meteo is down the endpoint still returns 200 with sun times and `weather.available = false`.
  - The rating (`ShootingRating` plus a Polish `assessment`) is a heuristic in `SunAndWeatherService.Rate`, applied to the forecast hour nearest the middle of each golden hour. User-facing messages are in Polish.
  - Settings live in the `OpenMeteo` section (`Options/OpenMeteoOptions`: `BaseUrl`, `TimeoutSeconds`, `CacheMinutes`, `FailureCacheSeconds`). To simulate an outage locally, set `OpenMeteo__BaseUrl=https://open-meteo.invalid/`.
- Enums are serialized as strings in JSON (`JsonStringEnumConverter`), for example `"bestTimeOfDay": "Sunset"`.
- `OpenApi/BearerSecurityTransformer.cs` adds the Bearer security scheme and attaches it to operations with `[Authorize]` metadata. New protected endpoints get it automatically.
- `DateTime` values go to `timestamp with time zone`, and Npgsql rejects non-UTC `DateTime`s, so always use `DateTime.UtcNow`.
- Configuration comes from `appsettings.json`, overlaid by `appsettings.{Environment}.json`. The launch profiles set `ASPNETCORE_ENVIRONMENT=Development`.
- `Nullable` and `ImplicitUsings` are enabled in the csproj.

## Git

The working branch is `master`, but the main branch used for PRs is `main`.
