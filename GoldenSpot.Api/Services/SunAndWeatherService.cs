using GoldenSpot.Api.DTOs;
using static GoldenSpot.Api.Services.SunCalculator;

namespace GoldenSpot.Api.Services;

public interface ISunAndWeatherService
{
    /// <summary>
    /// Sun times (golden/blue hour) for a local calendar date plus the cloud forecast around both golden hours.
    /// Weather is best-effort: if the provider fails, sun times are still returned.
    /// </summary>
    Task<ConditionsResponse> GetConditionsAsync(double latitude, double longitude, DateOnly? date, CancellationToken ct);
}

public class SunAndWeatherService(IWeatherClient weatherClient, TimeProvider clock) : ISunAndWeatherService
{
    /// <summary>The nearest forecast hour must be this close to the golden hour, otherwise the date is out of range.</summary>
    private static readonly TimeSpan MaxForecastDistance = TimeSpan.FromMinutes(90);

    private const string WeatherUnavailableMessage =
        "Dane pogodowe są chwilowo niedostępne. Godziny słońca zostały wyliczone lokalnie.";
    private const string OutOfRangeMessage =
        "Brak prognozy dla tej daty (Open-Meteo udostępnia prognozę do 16 dni naprzód).";

    public async Task<ConditionsResponse> GetConditionsAsync(
        double latitude, double longitude, DateOnly? date, CancellationToken ct)
    {
        // Fetch weather first: it tells us the location's time zone, which defines "today".
        var forecast = await weatherClient.GetForecastAsync(latitude, longitude, ct);
        var timeZone = ResolveTimeZone(forecast);
        var nowUtc = clock.GetUtcNow().UtcDateTime;
        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(nowUtc, timeZone));
        var day = date ?? today;

        var sun = ComputeSun(day, latitude, longitude);
        DateTimeOffset Local(DateTime utc) => TimeZoneInfo.ConvertTime(new DateTimeOffset(utc, TimeSpan.Zero), timeZone);
        DateTimeOffset? LocalOrNull(DateTime? utc) => utc is { } u ? Local(u) : null;
        TimeWindow Window(DateTime? start, DateTime? end) => new(LocalOrNull(start), LocalOrNull(end));

        var sunResponse = new SunTimesResponse(
            LocalOrNull(sun.Sunrise),
            Local(sun.SolarNoon),
            LocalOrNull(sun.Sunset),
            sun.DayLength,
            Window(sun.MorningBlueStart, sun.MorningGoldenStart),
            Window(sun.MorningGoldenStart, sun.MorningGoldenEnd),
            Window(sun.EveningGoldenStart, sun.EveningGoldenEnd),
            Window(sun.EveningGoldenEnd, sun.EveningBlueEnd),
            sun.Note);

        WeatherResponse weather;
        if (forecast is null)
        {
            weather = new WeatherResponse(false, WeatherUnavailableMessage, null, null, null);
        }
        else
        {
            var current = day == today && forecast.Current is { } c
                ? new CurrentWeatherResponse(Local(c.TimeUtc), c.TemperatureC, c.CloudCover,
                    c.VisibilityMeters, c.WeatherCode, WeatherCodes.Describe(c.WeatherCode))
                : null;

            var morning = GoldenHourWeather(forecast,
                Midpoint(sun.MorningGoldenStart, sun.MorningGoldenEnd) ?? sun.Sunrise, Local);
            var evening = GoldenHourWeather(forecast,
                Midpoint(sun.EveningGoldenStart, sun.EveningGoldenEnd) ?? sun.Sunset, Local);

            var message = morning is null && evening is null ? OutOfRangeMessage : null;
            weather = new WeatherResponse(true, message, current, morning, evening);
        }

        var summary = BuildSummary(weather, sun, nowUtc);

        return new ConditionsResponse(
            latitude, longitude, day, timeZone.Id, sunResponse, weather, summary);
    }

    private sealed record SunDay(
        DateTime SolarNoon,
        DateTime? Sunrise,
        DateTime? Sunset,
        TimeSpan DayLength,
        DateTime? MorningBlueStart,
        DateTime? MorningGoldenStart,
        DateTime? MorningGoldenEnd,
        DateTime? EveningGoldenStart,
        DateTime? EveningGoldenEnd,
        DateTime? EveningBlueEnd,
        string? Note);

    private static SunDay ComputeSun(DateOnly day, double lat, double lon)
    {
        DateTime? Rise(double altitude) => TimeAtAltitude(day, lat, lon, altitude, rising: true);
        DateTime? Set(double altitude) => TimeAtAltitude(day, lat, lon, altitude, rising: false);

        var noon = SolarNoon(day, lon);
        var (maxAltitude, _) = AltitudeRange(day, lat, lon);
        var sunrise = Rise(SunriseAltitude);
        var sunset = Set(SunriseAltitude);

        var morningGoldenEnd = Rise(GoldenHourHigh);
        var eveningGoldenStart = Set(GoldenHourHigh);

        string? note = null;
        TimeSpan dayLength;
        if (sunrise is { } r && sunset is { } s)
        {
            dayLength = s - r;
        }
        else if (maxAltitude < SunriseAltitude)
        {
            dayLength = TimeSpan.Zero;
            note = "Noc polarna – słońce dziś nie wschodzi.";
        }
        else
        {
            dayLength = TimeSpan.FromHours(24);
            note = "Dzień polarny – słońce dziś nie zachodzi.";
        }

        // Low winter sun at high latitudes: it never climbs above 6°, so the light stays golden all day.
        if (morningGoldenEnd is null && maxAltitude > GoldenHourLow && maxAltitude < GoldenHourHigh)
        {
            morningGoldenEnd = noon;
            eveningGoldenStart = noon;
            note ??= "Słońce nie wznosi się dziś wyżej niż 6° – złote światło przez cały dzień.";
        }

        return new SunDay(
            noon, sunrise, sunset, dayLength,
            Rise(BlueHourLow), Rise(GoldenHourLow), morningGoldenEnd,
            eveningGoldenStart, Set(GoldenHourLow), Set(BlueHourLow),
            note);
    }

    private static GoldenHourWeatherResponse? GoldenHourWeather(
        WeatherForecast forecast, DateTime? targetUtc, Func<DateTime, DateTimeOffset> toLocal)
    {
        if (targetUtc is not { } target || forecast.Hourly.Count == 0)
            return null;

        var nearest = forecast.Hourly.MinBy(h => (h.TimeUtc - target).Duration())!;
        if ((nearest.TimeUtc - target).Duration() > MaxForecastDistance)
            return null;

        var (rating, assessment) = Rate(nearest);
        return new GoldenHourWeatherResponse(
            toLocal(nearest.TimeUtc),
            nearest.CloudCover,
            nearest.CloudCoverLow,
            nearest.CloudCoverMid,
            nearest.CloudCoverHigh,
            nearest.VisibilityMeters,
            nearest.WeatherCode,
            WeatherCodes.Describe(nearest.WeatherCode),
            rating,
            assessment);
    }

    /// <summary>
    /// Simple heuristic: the best golden hours have some mid/high clouds (they catch the colour)
    /// but no thick low layer blocking the sun at the horizon.
    /// </summary>
    internal static (ShootingRating Rating, string Assessment) Rate(HourlyWeather h)
    {
        if (h.WeatherCode is { } code)
        {
            if (WeatherCodes.IsThunderstorm(code))
                return (ShootingRating.Poor, "Burza – lepiej odpuścić wyjście w plener.");
            if (WeatherCodes.IsPrecipitation(code))
                return (ShootingRating.Poor, "Opady – słabe warunki do zdjęć.");
            if (WeatherCodes.IsFog(code))
                return (ShootingRating.Fair, "Mgła – klimatyczne kadry, ale ograniczona widoczność.");
        }

        if (h.VisibilityMeters < 1000)
            return (ShootingRating.Fair, "Bardzo słaba widoczność – możliwa mgła lub zamglenie.");

        if (h.CloudCover is not { } total)
            return (ShootingRating.Fair, "Brak danych o zachmurzeniu.");

        var low = h.CloudCoverLow ?? 0;
        if (low >= 70 || total >= 90)
            return (ShootingRating.Poor, "Duże zachmurzenie – złote światło raczej nie przebije się przez chmury.");
        if (total < 15)
            return (ShootingRating.Good, "Czyste niebo – ciepłe, miękkie światło, ale bez efektownych chmur.");
        if (low < 40 && total <= 75)
            return (ShootingRating.Excellent, "Świetne warunki na Złotą Godzinę – chmury średnie i wysokie mogą pięknie się wybarwić.");
        return (ShootingRating.Fair, "Umiarkowane zachmurzenie – warunki zmienne, warto obserwować niebo.");
    }

    private static string BuildSummary(WeatherResponse weather, SunDay sun, DateTime nowUtc)
    {
        if (!weather.Available)
            return "Pogoda chwilowo niedostępna – podano tylko godziny Złotej i Niebieskiej Godziny.";
        if (weather.Message is not null)
            return weather.Message;

        // Skip golden hours that are already over (relevant when asking about today).
        var candidates = new List<(string Label, GoldenHourWeatherResponse Forecast)>();
        if (weather.MorningGoldenHour is { } m && (sun.MorningGoldenEnd ?? sun.SolarNoon) > nowUtc)
            candidates.Add(("Poranna Złota Godzina", m));
        if (weather.EveningGoldenHour is { } e && (sun.EveningGoldenEnd ?? sun.SolarNoon.AddHours(12)) > nowUtc)
            candidates.Add(("Wieczorna Złota Godzina", e));

        if (candidates.Count == 0)
            return "Złota Godzina na ten dzień już minęła.";

        // Lower enum value = better rating; on a tie prefer the earlier one.
        var best = candidates.OrderBy(c => c.Forecast.Rating).First();
        return $"{best.Label} ({best.Forecast.ForecastTime:HH:mm}): {best.Forecast.Assessment}";
    }

    private static DateTime? Midpoint(DateTime? a, DateTime? b) =>
        a is { } x && b is { } y ? x + (y - x) / 2 : a ?? b;

    private static TimeZoneInfo ResolveTimeZone(WeatherForecast? forecast)
    {
        if (forecast is null)
            return TimeZoneInfo.Utc;

        // .NET resolves IANA ids on Windows too (via ICU); fall back to the fixed offset Open-Meteo reported.
        if (!string.IsNullOrEmpty(forecast.TimeZone) &&
            TimeZoneInfo.TryFindSystemTimeZoneById(forecast.TimeZone, out var tz))
            return tz;

        var offset = TimeSpan.FromSeconds(forecast.UtcOffsetSeconds);
        return offset == TimeSpan.Zero
            ? TimeZoneInfo.Utc
            : TimeZoneInfo.CreateCustomTimeZone(
                $"UTC{(offset < TimeSpan.Zero ? "-" : "+")}{offset:hh\\:mm}", offset, null, null);
    }
}
