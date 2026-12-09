using System.Globalization;
using System.Text.Json;
using System.Text.Json.Serialization;
using GoldenSpot.Api.Options;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Options;

namespace GoldenSpot.Api.Services;

public sealed record WeatherForecast(
    string? TimeZone,
    int UtcOffsetSeconds,
    CurrentWeatherData? Current,
    IReadOnlyList<HourlyWeather> Hourly);

public sealed record CurrentWeatherData(
    DateTime TimeUtc, double? TemperatureC, int? CloudCover, double? VisibilityMeters, int? WeatherCode);

public sealed record HourlyWeather(
    DateTime TimeUtc,
    int? CloudCover,
    int? CloudCoverLow,
    int? CloudCoverMid,
    int? CloudCoverHigh,
    double? VisibilityMeters,
    int? WeatherCode);

public interface IWeatherClient
{
    /// <summary>
    /// Current weather plus a 16-day hourly forecast. Returns null when the provider is unavailable;
    /// never throws except for caller cancellation.
    /// </summary>
    Task<WeatherForecast?> GetForecastAsync(double latitude, double longitude, CancellationToken ct);
}

/// <summary>Typed HttpClient for https://open-meteo.com (free, no API key). Results are cached per ~1 km grid cell.</summary>
public class OpenMeteoClient(
    HttpClient http,
    IMemoryCache cache,
    IOptions<OpenMeteoOptions> options,
    ILogger<OpenMeteoClient> logger) : IWeatherClient
{
    private const string HourlyFields = "cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,visibility,weather_code";
    private const string CurrentFields = "temperature_2m,cloud_cover,visibility,weather_code";

    // Wrapper so failures can be cached too (IMemoryCache can't tell a cached null from a miss).
    private sealed record CacheEntry(WeatherForecast? Forecast);

    public async Task<WeatherForecast?> GetForecastAsync(double latitude, double longitude, CancellationToken ct)
    {
        // Round to 2 decimals (~1 km): Open-Meteo's grid is coarser, so nearby spots share one entry.
        var lat = Math.Round(latitude, 2);
        var lon = Math.Round(longitude, 2);
        var key = string.Create(CultureInfo.InvariantCulture, $"open-meteo:{lat:F2}:{lon:F2}");

        if (cache.TryGetValue(key, out CacheEntry? cached) && cached is not null)
            return cached.Forecast;

        var forecast = await FetchAsync(lat, lon, ct);

        var ttl = forecast is not null
            ? TimeSpan.FromMinutes(options.Value.CacheMinutes)
            : TimeSpan.FromSeconds(options.Value.FailureCacheSeconds);
        if (ttl > TimeSpan.Zero)
            cache.Set(key, new CacheEntry(forecast), ttl);

        return forecast;
    }

    private async Task<WeatherForecast?> FetchAsync(double lat, double lon, CancellationToken ct)
    {
        var url = string.Create(CultureInfo.InvariantCulture,
            $"v1/forecast?latitude={lat}&longitude={lon}&current={CurrentFields}&hourly={HourlyFields}&timezone=auto&timeformat=unixtime&forecast_days=16");

        try
        {
            using var response = await http.GetAsync(url, ct);
            if (!response.IsSuccessStatusCode)
            {
                logger.LogWarning("Open-Meteo returned {StatusCode} for {Lat},{Lon}", (int)response.StatusCode, lat, lon);
                return null;
            }

            var body = await response.Content.ReadFromJsonAsync<OpenMeteoResponse>(ct);
            return body is null ? null : Map(body);
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            logger.LogWarning("Open-Meteo timed out for {Lat},{Lon}", lat, lon);
        }
        catch (Exception ex) when (ex is HttpRequestException or JsonException or NotSupportedException)
        {
            logger.LogWarning(ex, "Open-Meteo request failed for {Lat},{Lon}", lat, lon);
        }
        return null;
    }

    private static WeatherForecast Map(OpenMeteoResponse r)
    {
        var hourly = new List<HourlyWeather>();
        if (r.Hourly is { Time: { } times } h)
        {
            for (var i = 0; i < times.Length; i++)
            {
                hourly.Add(new HourlyWeather(
                    DateTime.UnixEpoch.AddSeconds(times[i]),
                    ToInt(At(h.CloudCover, i)),
                    ToInt(At(h.CloudCoverLow, i)),
                    ToInt(At(h.CloudCoverMid, i)),
                    ToInt(At(h.CloudCoverHigh, i)),
                    At(h.Visibility, i),
                    ToInt(At(h.WeatherCode, i))));
            }
        }

        var current = r.Current is { Time: { } time } c
            ? new CurrentWeatherData(
                DateTime.UnixEpoch.AddSeconds(time),
                c.Temperature,
                ToInt(c.CloudCover),
                c.Visibility,
                ToInt(c.WeatherCode))
            : null;

        return new WeatherForecast(r.Timezone, r.UtcOffsetSeconds, current, hourly);
    }

    private static double? At(double?[]? values, int i) => values is not null && i < values.Length ? values[i] : null;
    private static int? ToInt(double? value) => value is { } v ? (int)Math.Round(v) : null;

    private sealed class OpenMeteoResponse
    {
        [JsonPropertyName("timezone")] public string? Timezone { get; set; }
        [JsonPropertyName("utc_offset_seconds")] public int UtcOffsetSeconds { get; set; }
        [JsonPropertyName("current")] public CurrentBlock? Current { get; set; }
        [JsonPropertyName("hourly")] public HourlyBlock? Hourly { get; set; }
    }

    private sealed class CurrentBlock
    {
        [JsonPropertyName("time")] public long? Time { get; set; }
        [JsonPropertyName("temperature_2m")] public double? Temperature { get; set; }
        [JsonPropertyName("cloud_cover")] public double? CloudCover { get; set; }
        [JsonPropertyName("visibility")] public double? Visibility { get; set; }
        [JsonPropertyName("weather_code")] public double? WeatherCode { get; set; }
    }

    private sealed class HourlyBlock
    {
        [JsonPropertyName("time")] public long[]? Time { get; set; }
        [JsonPropertyName("cloud_cover")] public double?[]? CloudCover { get; set; }
        [JsonPropertyName("cloud_cover_low")] public double?[]? CloudCoverLow { get; set; }
        [JsonPropertyName("cloud_cover_mid")] public double?[]? CloudCoverMid { get; set; }
        [JsonPropertyName("cloud_cover_high")] public double?[]? CloudCoverHigh { get; set; }
        [JsonPropertyName("visibility")] public double?[]? Visibility { get; set; }
        [JsonPropertyName("weather_code")] public double?[]? WeatherCode { get; set; }
    }
}
