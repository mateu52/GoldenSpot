using System.ComponentModel.DataAnnotations;

namespace GoldenSpot.Api.Options;

public class JwtOptions
{
    public const string SectionName = "Jwt";

    // HS256 needs a key of at least 256 bits (32 bytes).
    [Required, MinLength(32)]
    public string Key { get; set; } = string.Empty;

    [Required]
    public string Issuer { get; set; } = string.Empty;

    [Required]
    public string Audience { get; set; } = string.Empty;

    [Range(1, 60 * 24 * 30)]
    public int ExpiresInMinutes { get; set; } = 60;
}
