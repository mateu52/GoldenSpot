# GoldenSpot.Api for Railway (or any container host). Build from the repository root:
#   docker build -t goldenspot-api .
# Configuration comes from environment variables (see CLAUDE.md, "Deployment"):
#   DATABASE_URL or ConnectionStrings__DefaultConnection, Jwt__Key, optional Seed__ExplorerPassword,
#   Admin__Emails__0. PORT is set by Railway; without it the app listens on 8080.
# Uploaded and seeded photos live in /app/wwwroot/uploads: mount a volume there to keep them.

FROM mcr.microsoft.com/dotnet/sdk:9.0 AS build
WORKDIR /src

# Restore first, so this layer is cached until the project file changes.
COPY GoldenSpot.Api/GoldenSpot.Api.csproj GoldenSpot.Api/
RUN dotnet restore GoldenSpot.Api/GoldenSpot.Api.csproj

# Data/SeedSpotsEurope.json is part of this copy and is embedded in the assembly at publish.
COPY GoldenSpot.Api/ GoldenSpot.Api/
RUN dotnet publish GoldenSpot.Api/GoldenSpot.Api.csproj -c Release -o /app/publish /p:UseAppHost=false --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:9.0 AS runtime
WORKDIR /app
COPY --from=build /app/publish .

# The upload folder must exist and be writable. The app runs as root on purpose: Railway mounts
# volumes owned by root, so a non-root user (the image's "app") could not write photos to the volume.
RUN mkdir -p /app/wwwroot/uploads && chmod 755 /app/wwwroot/uploads

# The container itself speaks plain HTTP; Railway terminates TLS. ASPNETCORE_HTTPS_PORT tells the HTTPS
# redirection (with X-Forwarded-Proto from the proxy) where to send http:// requests.
ENV ASPNETCORE_ENVIRONMENT=Production \
    ASPNETCORE_HTTP_PORTS=8080 \
    ASPNETCORE_HTTPS_PORT=443 \
    DOTNET_CLI_TELEMETRY_OPTOUT=1
EXPOSE 8080

ENTRYPOINT ["dotnet", "GoldenSpot.Api.dll"]
