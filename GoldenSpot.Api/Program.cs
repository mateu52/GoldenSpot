using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using System.Text.Json.Serialization;
using GoldenSpot.Api.Data;
using GoldenSpot.Api.OpenApi;
using GoldenSpot.Api.Options;
using GoldenSpot.Api.Services;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;
using Scalar.AspNetCore;

var builder = WebApplication.CreateBuilder(args);

// Static files: uploaded spot photos live in wwwroot/uploads and are served as /uploads/{name}.
// If wwwroot doesn't exist when the host starts, ASP.NET Core leaves WebRootPath unset and serves
// nothing, so create the folder up front and point the web root at it.
var webRootPath = builder.Environment.WebRootPath ?? Path.Combine(builder.Environment.ContentRootPath, "wwwroot");
Directory.CreateDirectory(Path.Combine(webRootPath, ImageStorageService.UploadsFolder));
builder.Environment.WebRootPath = webRootPath;
builder.Environment.WebRootFileProvider = new PhysicalFileProvider(webRootPath);

// Database
builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseNpgsql(builder.Configuration.GetConnectionString("DefaultConnection")));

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
builder.Services.AddScoped<IProfileService, ProfileService>();
builder.Services.AddScoped<IAdminUserService, AdminUserService>();
builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<ICurrentUser, CurrentUser>();
builder.Services.AddScoped<IPhotoSpotService, PhotoSpotService>();
builder.Services.AddScoped<ISpotCommentService, SpotCommentService>();
builder.Services.AddScoped<ISunAndWeatherService, SunAndWeatherService>();
builder.Services.AddScoped<IImageStorageService, ImageStorageService>();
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

builder.Services.AddControllers()
    .AddJsonOptions(o => o.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()));

builder.Services.AddProblemDetails();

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

if (app.Environment.IsDevelopment())
{
    // Sample data: user "explorer", 10 Polish spots when the database is (almost) empty, 100 European spots once.
    // A failure (e.g. migrations not applied yet) is logged and doesn't stop the API.
    using var scope = app.Services.CreateScope();
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    var seedLogger = scope.ServiceProvider.GetRequiredService<ILogger<Program>>();
    var seeded = false;
    try
    {
        await DbSeeder.SeedAsync(db, seedLogger, app.Configuration["Seed:ExplorerPassword"]);
        seeded = true;
    }
    catch (Exception ex)
    {
        seedLogger.LogError(ex, "Database seeding failed. Did you run 'dotnet ef database update'?");
    }

    // Seed photos (over 100 downloads on the first start) are stored in the background, so the API
    // answers at once; a spot shows its remote photo URL until its local copy is ready.
    if (seeded)
    {
        var services = app.Services;
        var stopping = app.Lifetime.ApplicationStopping;
        var webRoot = app.Environment.WebRootPath;
        _ = Task.Run(async () =>
        {
            using var photoScope = services.CreateScope();
            var logger = photoScope.ServiceProvider.GetRequiredService<ILogger<Program>>();
            try
            {
                // Wikimedia asks automated clients for a descriptive User-Agent.
                using var http = new HttpClient { Timeout = TimeSpan.FromSeconds(30) };
                http.DefaultRequestHeaders.UserAgent.ParseAdd("GoldenSpotDevSeeder/1.0 (development sample data)");
                await DbSeeder.StoreSeedPhotosLocallyAsync(
                    photoScope.ServiceProvider.GetRequiredService<AppDbContext>(), logger, webRoot, http, stopping);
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

    app.MapOpenApi();                 // /openapi/v1.json
    app.MapScalarApiReference(o =>    // /scalar/v1
    {
        o.WithTitle("GoldenSpot API")
         .AddPreferredSecuritySchemes(BearerSecurityTransformer.SchemeName);
    });
}

if (app.Environment.IsDevelopment())
{
    app.UseCors(DevCorsPolicy);
}
else
{
    // In Development the mobile app talks plain HTTP (10.0.2.2 / LAN IP), and a redirect to
    // https://localhost would be unreachable from the emulator or phone.
    app.UseHttpsRedirection();
}

app.UseStaticFiles();   // /uploads/... (public, no auth)

app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();

app.Run();
