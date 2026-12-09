using System.ComponentModel.DataAnnotations;

namespace GoldenSpot.Api.Options;

public class OpenMeteoOptions
{
    public const string SectionName = "OpenMeteo";

    [Required, Url]
    public string BaseUrl { get; set; } = "https://api.open-meteo.com/";

    [Range(1, 60)]
    public int TimeoutSeconds { get; set; } = 5;

    /// <summary>How long a successful forecast is cached per location.</summary>
    [Range(1, 24 * 60)]
    public int CacheMinutes { get; set; } = 15;

    /// <summary>How long a failed call is remembered, so an outage doesn't make every request wait for the timeout.</summary>
    [Range(0, 3600)]
    public int FailureCacheSeconds { get; set; } = 60;
}
