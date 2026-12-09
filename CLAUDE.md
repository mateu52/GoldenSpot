# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project state

GoldenSpot is at the initial-scaffold stage: a single ASP.NET Core Web API project (`GoldenSpot.Api`, .NET 9) created from the default `webapi` template with controllers. The only endpoint is the template's `WeatherForecastController`, which is placeholder code and is likely to be replaced. PostgreSQL 16 (via Docker) is wired up through EF Core. There is no test project or auth yet, and no README.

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
- OpenAPI document (Development only): `GET /openapi/v1.json`. No Swagger UI is installed.
- `GoldenSpot.Api/GoldenSpot.Api.http` holds sample requests for the VS / VS Code REST client. Update it when you add endpoints.
- No tests exist yet. If you add an xUnit project (for example `GoldenSpot.Api.Tests`), add it to the solution with `dotnet sln add`, then run `dotnet test`. To run one test: `dotnet test --filter "FullyQualifiedName~TestName"`.

## Architecture

- `Program.cs` uses the minimal hosting model: register services on `builder.Services`, then set up the middleware pipeline (HTTPS redirection, authorization, `MapControllers`). Endpoints are attribute-routed MVC controllers in `Controllers/` (`[ApiController]`, `[Route("[controller]")]`), not minimal-API `Map*` calls.
- Data layer: `Data/AppDbContext.cs` (Npgsql) holds all Fluent API config (max lengths, unique indexes on `User.Email`/`Username`/`Tag.Name`). Entities live in `Entities/`. `PhotoSpot` belongs to a `User` (cascade delete). `PhotoSpot`↔`Tag` is many-to-many through the implicit join table `PhotoSpotTags`. `BestTimeOfDay` is the `TimeOfDay` enum stored as a string.
- `DateTime` values go to `timestamp with time zone`, and Npgsql rejects non-UTC `DateTime`s, so always use `DateTime.UtcNow`.
- Configuration comes from `appsettings.json`, overlaid by `appsettings.{Environment}.json`. The launch profiles set `ASPNETCORE_ENVIRONMENT=Development`.
- `Nullable` and `ImplicitUsings` are enabled in the csproj.

## Git

The working branch is `master`, but the main branch used for PRs is `main`.
