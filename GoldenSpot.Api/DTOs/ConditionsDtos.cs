using System.ComponentModel.DataAnnotations;

namespace GoldenSpot.Api.DTOs;

/// <summary>Query for GET /api/conditions. <c>Date</c> is the local calendar date (yyyy-MM-dd); defaults to today at the location.</summary>
public record ConditionsQuery(
    [Required, Range(-90.0, 90.0)] double? Lat,
    [Required, Range(-180.0, 180.0)] double? Lon,
    DateOnly? Date);

public enum ShootingRating
{
    Excellent,
    Good,
    Fair,
    Poor,
}

public record TimeWindow(DateTimeOffset? Start, DateTimeOffset? End);

/// <summary>
/// Golden hour = sun between -4° and +6°, blue hour = sun between -6° and -4°.
/// Times are in the location's time zone (UTC if it couldn't be determined).
/// </summary>
public record SunTimesResponse(
    DateTimeOffset? Sunrise,
    DateTimeOffset SolarNoon,
    DateTimeOffset? Sunset,
    TimeSpan DayLength,
    TimeWindow MorningBlueHour,
    TimeWindow MorningGoldenHour,
    TimeWindow EveningGoldenHour,
    TimeWindow EveningBlueHour,
    string? Note);

public record CurrentWeatherResponse(
    DateTimeOffset Time,
    double? TemperatureC,
    int? CloudCover,
    double? VisibilityMeters,
    int? WeatherCode,
    string? Description);

/// <summary>Forecast for the hour closest to the middle of a golden hour, with a shooting assessment.</summary>
public record GoldenHourWeatherResponse(
    DateTimeOffset ForecastTime,
    int? CloudCover,
    int? CloudCoverLow,
    int? CloudCoverMid,
    int? CloudCoverHigh,
    double? VisibilityMeters,
    int? WeatherCode,
    string? Description,
    ShootingRating Rating,
    string Assessment);

public record WeatherResponse(
    bool Available,
    string? Message,
    CurrentWeatherResponse? Current,
    GoldenHourWeatherResponse? MorningGoldenHour,
    GoldenHourWeatherResponse? EveningGoldenHour);

public record ConditionsResponse(
    double Latitude,
    double Longitude,
    DateOnly Date,
    string TimeZone,
    SunTimesResponse Sun,
    WeatherResponse Weather,
    string Summary);
