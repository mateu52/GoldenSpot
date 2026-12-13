using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using System.Text.Json.Serialization;
using GoldenSpot.Api.Data;
using GoldenSpot.Api.Legal;
using GoldenSpot.Api.OpenApi;
using GoldenSpot.Api.Options;
using GoldenSpot.Api.Services;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;
using Scalar.AspNetCore;

var builder = WebApplication.CreateBuilder(args);

// Hosting platforms (Railway, Render, Heroku) tell the app which port to listen on through PORT.
if (int.TryParse(Environment.GetEnvironmentVariable("PORT"), out var platformPort) && platformPort > 0)
    builder.WebHost.UseUrls($"http://0.0.0.0:{platformPort}");

// Static files: uploaded spot photos live in wwwroot/uploads and are served as /uploads/{name}.
// If wwwroot doesn't exist when the host starts, ASP.NET Core leaves WebRootPath unset and serves
// nothing, so create the folder up front and point the web root at it.
var webRootPath = builder.Environment.WebRootPath ?? Path.Combine(builder.Environment.ContentRootPath, "wwwroot");
Directory.CreateDirectory(Path.Combine(webRootPath, ImageFiles.UploadsFolder));
builder.Environment.WebRootPath = webRootPath;
builder.Environment.WebRootFileProvider = new PhysicalFileProvider(webRootPath);

// Database: ConnectionStrings:DefaultConnection, or the platform's DATABASE_URL (postgres://user:pass@host:port/db).
var connectionString = builder.Configuration.GetConnectionString("DefaultConnection");
if (string.IsNullOrWhiteSpace(connectionString) && builder.Configuration["DATABASE_URL"] is { Length: > 0 } databaseUrl)
    connectionString = DatabaseUrl.ToNpgsqlConnectionString(databaseUrl);
if (string.IsNullOrWhiteSpace(connectionString))
    throw new InvalidOperationException("Set ConnectionStrings:DefaultConnection or DATABASE_URL.");
builder.Services.AddDbContext<AppDbContext>(options => options.UseNpgsql(connectionString));

// JWT authentication
builder.Services.AddOptions<JwtOptions>()
    .Bind(builder.Configuration.GetSection(JwtOptions.SectionName))
    .ValidateDataAnnotations()
    .ValidateOnStart();

var jwt = builder.Configuration.GetSection(JwtOptions.SectionName).Get<JwtOptions>()
    ?? throw new InvalidOperationException($"Missing '{JwtOptions.SectionName}' configuration section.");

builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        // Keep JWT claim names ("sub", "email") instead of mapping them to ClaimTypes.* URIs.
        options.MapInboundClaims = false;
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = jwt.Issuer,
            ValidateAudience = true,
            ValidAudience = jwt.Audience,
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwt.Key)),
            ValidateLifetime = true,
            ClockSkew = TimeSpan.FromMinutes(1),
            NameClaimType = "unique_name",
            RoleClaimType = "role",
        };
        // A 401 with a Polish ProblemDetails body instead of an empty one, so the app can show it as-is.
        options.Events = new JwtBearerEvents
        {
            // Tokens issued before the user's last password change (older SecurityStamp) are rejected.
            // Tokens without the claim belong to accounts from before stamps existed, whose stamp is "".
            OnTokenValidated = async context =>
            {
                var principal = context.Principal!;
                var stamp = principal.FindFirstValue(ITokenService.SecurityStampClaim) ?? "";
                var validator = context.HttpContext.RequestServices.GetRequiredService<ISecurityStampValidator>();
                if (!int.TryParse(principal.FindFirstValue(JwtRegisteredClaimNames.Sub), out var userId)
                    || !await validator.IsValidAsync(userId, stamp, context.HttpContext.RequestAborted))
                {
                    context.Fail("The session is no longer valid.");
                }
            },
            OnChallenge = async context =>
            {
                context.HandleResponse();
                var hadToken = context.Request.Headers.Authorization.Count > 0;
                context.Response.StatusCode = StatusCodes.Status401Unauthorized;
                context.Response.Headers.WWWAuthenticate = "Bearer";
                var problems = context.HttpContext.RequestServices.GetRequiredService<IProblemDetailsService>();
                await problems.WriteAsync(new ProblemDetailsContext
                {
                    HttpContext = context.HttpContext,
                    ProblemDetails =
                    {
                        Status = StatusCodes.Status401Unauthorized,
                        Title = "Unauthorized",
                        Detail = hadToken
                            ? "Sesja wygasła lub jest nieprawidłowa. Zaloguj się ponownie."
                            : "Musisz być zalogowany.",
                    },
                });
            },
        };
    });
builder.Services.AddAuthorization(options =>
    options.AddPolicy(AdminRequirement.PolicyName, policy => policy.AddRequirements(new AdminRequirement())));
builder.Services.AddSingleton<IAdminAccess, AdminAccess>();
builder.Services.AddSingleton<IAuthorizationHandler, AdminRequirementHandler>();

builder.Services.AddOptions<AdminOptions>()
    .Bind(builder.Configuration.GetSection(AdminOptions.SectionName));

// Application services
builder.Services.AddScoped<ITokenService, TokenService>();
builder.Services.AddScoped<IAuthService, AuthService>();
builder.Services.AddScoped<ISecurityStampValidator, SecurityStampValidator>();
builder.Services.AddScoped<IAccountDeletionService, AccountDeletionService>();
builder.Services.AddScoped<IProfileService, ProfileService>();
builder.Services.AddScoped<IAdminUserService, AdminUserService>();
builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<ICurrentUser, CurrentUser>();
builder.Services.AddScoped<IPhotoSpotService, PhotoSpotService>();
builder.Services.AddScoped<ISpotCommentService, SpotCommentService>();
builder.Services.AddScoped<ISunAndWeatherService, SunAndWeatherService>();
// Spot photos: Cloudinary when Cloudinary:CloudName/ApiKey/ApiSecret are set (durable), else wwwroot/uploads.
var cloudinaryOptions = builder.Configuration.GetSection(CloudinaryOptions.SectionName).Get<CloudinaryOptions>() ?? new();
builder.Services.Configure<CloudinaryOptions>(builder.Configuration.GetSection(CloudinaryOptions.SectionName));
builder.Services.AddScoped<LocalImageStorageService>();
if (cloudinaryOptions.IsConfigured)
{
    builder.Services.AddSingleton(_ => new CloudinaryDotNet.Cloudinary(
        new CloudinaryDotNet.Account(cloudinaryOptions.CloudName, cloudinaryOptions.ApiKey, cloudinaryOptions.ApiSecret))
    {
        Api = { Secure = true },
    });
    builder.Services.AddScoped<IImageStorageService, CloudinaryImageStorageService>();
}
else
{
    builder.Services.AddScoped<IImageStorageService>(sp => sp.GetRequiredService<LocalImageStorageService>());
}
builder.Services.AddSingleton(TimeProvider.System);

// Weather (Open-Meteo) with in-memory caching
builder.Services.AddMemoryCache();
builder.Services.AddOptions<OpenMeteoOptions>()
    .Bind(builder.Configuration.GetSection(OpenMeteoOptions.SectionName))
    .ValidateDataAnnotations()
    .ValidateOnStart();
builder.Services.AddHttpClient<IWeatherClient, OpenMeteoClient>((sp, client) =>
{
    var options = sp.GetRequiredService<IOptions<OpenMeteoOptions>>().Value;
    client.BaseAddress = new Uri(options.BaseUrl);
    client.Timeout = TimeSpan.FromSeconds(options.TimeoutSeconds);
});

// Seed photos: restored from Wikimedia Commons when the disk lost them (ephemeral disks, e.g. Render).
builder.Services.AddHttpClient(SeedPhotoStore.HttpClientName, client =>
{
    client.Timeout = TimeSpan.FromSeconds(30);
    client.DefaultRequestHeaders.UserAgent.ParseAdd(SeedPhotoStore.UserAgent);
});
builder.Services.AddSingleton<SeedPhotoStore>();

builder.Services.AddControllers()
    .AddJsonOptions(o => o.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()));

builder.Services.AddProblemDetails();

// Behind a TLS-terminating proxy (Railway): trust X-Forwarded-Proto/-For, so the app sees https and
// the client's IP. The proxy's address isn't known in advance, hence the cleared lists.
builder.Services.Configure<ForwardedHeadersOptions>(options =>
{
    options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    options.KnownNetworks.Clear();
    options.KnownProxies.Clear();
});

// CORS for the Expo dev tooling (Expo web on :8081, browser-based debuggers). Native Android/iOS
// requests don't use CORS at all, so this only matters for browser origins. Development only.
const string DevCorsPolicy = "DevCors";
builder.Services.AddCors(options =>
    options.AddPolicy(DevCorsPolicy, policy => policy
        .AllowAnyOrigin()
        .AllowAnyHeader()
        .AllowAnyMethod()));

builder.Services.AddOpenApi(options =>
{
    options.AddDocumentTransformer<BearerSecurityTransformer>();
    options.AddOperationTransformer<BearerSecurityTransformer>();
});

var app = builder.Build();

using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    var startupLogger = scope.ServiceProvider.GetRequiredService<ILogger<Program>>();
    if (cloudinaryOptions.IsConfigured)
        startupLogger.LogInformation("Spot photos are stored in Cloudinary (cloud {CloudName}, folder {Folder})",
            cloudinaryOptions.CloudName, cloudinaryOptions.Folder);
    else
        startupLogger.LogInformation("Spot photos are stored on the local disk (wwwroot/uploads); set Cloudinary:* to use Cloudinary");

    // Apply pending EF Core migrations (an empty database gets all tables). Outside Development a failure
    // stops the app, so the platform marks the deployment as failed; in Development it is only logged.
    if (app.Configuration.GetValue("Database:MigrateOnStartup", true))
    {
        try
        {
            await db.Database.MigrateAsync();
        }
        catch (Exception ex) when (app.Environment.IsDevelopment())
        {
            startupLogger.LogError(ex, "Applying database migrations failed");
        }
    }

    // Sample data: user "explorer", 10 Polish spots when the database is (almost) empty, 100 European spots
    // once. Always in Development; elsewhere only when Seed:ExplorerPassword is set (e.g. Seed__ExplorerPassword
    // on Railway). A failure is logged and doesn't stop the API.
    var explorerPassword = app.Configuration["Seed:ExplorerPassword"];
    if (app.Environment.IsDevelopment() || !string.IsNullOrWhiteSpace(explorerPassword))
    {
        try
        {
            await DbSeeder.SeedAsync(db, startupLogger, explorerPassword);
        }
        catch (Exception ex)
        {
            startupLogger.LogError(ex, "Database seeding failed. Are the migrations applied?");
        }
    }

    // Seed photos (over 100 downloads on the first start, and again after every restart on a host whose
    // disk doesn't survive it) are stored in the background, so the API answers at once. Not tied to
    // seeding: in production Seed:ExplorerPassword may be unset while the spots are already in the database.
    var services = app.Services;
    var stopping = app.Lifetime.ApplicationStopping;
    _ = Task.Run(async () =>
    {
        using var photoScope = services.CreateScope();
        var logger = photoScope.ServiceProvider.GetRequiredService<ILogger<Program>>();
        try
        {
            await DbSeeder.StoreSeedPhotosLocallyAsync(
                photoScope.ServiceProvider.GetRequiredService<AppDbContext>(),
                photoScope.ServiceProvider.GetRequiredService<SeedPhotoStore>(),
                logger,
                stopping);
        }
        catch (OperationCanceledException) when (stopping.IsCancellationRequested)
        {
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Storing seed photos failed; they are retried at the next start");
        }
    });
}

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();                 // /openapi/v1.json
    app.MapScalarApiReference(o =>    // /scalar/v1
    {
        o.WithTitle("GoldenSpot API")
         .AddPreferredSecuritySchemes(BearerSecurityTransformer.SchemeName);
    });
}

app.UseForwardedHeaders();

if (app.Environment.IsDevelopment())
{
    app.UseCors(DevCorsPolicy);
}
else
{
    // In Development the mobile app talks plain HTTP (10.0.2.2 / LAN IP), and a redirect to
    // https://localhost would be unreachable from the emulator or phone. /health is exempt: the
    // platform's health check calls the container over plain HTTP, without the proxy's headers.
    app.UseWhen(
        context => !context.Request.Path.StartsWithSegments("/health"),
        branch => branch.UseHttpsRedirection());
}

// A seed photo missing on disk (ephemeral disk after a restart) is downloaded from its source
// before the static file middleware looks for it, so clients never get a 404 for it.
app.Use(async (context, next) =>
{
    var request = context.Request;
    if ((HttpMethods.IsGet(request.Method) || HttpMethods.IsHead(request.Method))
        && request.Path.StartsWithSegments("/uploads", out var rest)
        && rest.Value is { Length: > 1 } name)
    {
        var store = context.RequestServices.GetRequiredService<SeedPhotoStore>();
        var fileName = name[1..];
        if (store.IsSeedFile(fileName) && !store.Exists(fileName))
            await store.EnsureAsync(fileName, patient: false, context.RequestAborted);
    }
    await next();
});

app.UseStaticFiles();   // /uploads/... (public, no auth)

app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();

// Health check for the hosting platform (Railway healthcheckPath): 200 when the database answers, else 503.
app.MapGet("/health", async (AppDbContext db, CancellationToken ct) =>
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(5));
        bool databaseUp;
        try
        {
            databaseUp = await db.Database.CanConnectAsync(timeout.Token);
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            databaseUp = false;
        }
        return databaseUp
            ? Results.Ok(new { status = "ok" })
            : Results.Json(new { status = "database unavailable" }, statusCode: StatusCodes.Status503ServiceUnavailable);
    })
    .AllowAnonymous()
    .ExcludeFromDescription();

// Public privacy policy (required by Google Play; linked from the store listing and the app).
app.MapGet("/privacy", (IConfiguration config) => Results.Content(
        PrivacyPolicyPage.Render(config[PrivacyPolicyPage.ContactEmailSetting]),
        "text/html; charset=utf-8"))
    .AllowAnonymous()
    .ExcludeFromDescription();

app.Run();
