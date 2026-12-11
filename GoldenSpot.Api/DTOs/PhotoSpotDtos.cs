using System.ComponentModel.DataAnnotations;
using GoldenSpot.Api.Entities;
using GoldenSpot.Api.Validation;

namespace GoldenSpot.Api.DTOs;

/// <summary>Body for both POST and PUT. On PUT the tag list replaces the existing tags.</summary>
public record PhotoSpotRequest(
    [Required, MaxLength(200)] string Title,
    [MaxLength(2000)] string? Description,
    [Range(-90, 90)] double Latitude,
    [Range(-180, 180)] double Longitude,
    TimeOfDay BestTimeOfDay,
    [MaxLength(500)] string? CameraSettings,
    [MaxLength(2048), ImageUrl] string? ImageUrl,
    List<string>? Tags);

public record PhotoSpotResponse(
    int Id,
    string Title,
    string? Description,
    double Latitude,
    double Longitude,
    TimeOfDay BestTimeOfDay,
    string? CameraSettings,
    string? ImageUrl,
    DateTime CreatedAt,
    int AuthorId,
    string AuthorUsername,
    bool AuthorIsAdmin, // the author is an admin right now (Admin:Emails); the e-mail itself is never returned
    List<string> Tags,
    int LikesCount,
    int CommentsCount,
    bool IsLikedByMe, // false for guests
    // Kilometres from the lat/lon given to GET /api/spots (rounded to 0.01); null everywhere else.
    double? DistanceKm = null);

public enum SpotSort
{
    Newest,
    Nearest,
}

/// <summary>
/// Filters of <c>GET /api/spots</c>. All optional and combinable. <c>Lat</c>/<c>Lon</c> (the user's position)
/// fill <c>DistanceKm</c> in the results and are required by <c>RadiusKm</c> and <c>sort=nearest</c>.
/// </summary>
public class PhotoSpotQuery : IValidatableObject
{
    /// <summary>Text searched (case-insensitive) in the title, the description and the tag names.</summary>
    [MaxLength(100, ErrorMessage = "Wyszukiwany tekst może mieć najwyżej 100 znaków.")]
    public string? Q { get; init; }

    public string? Tag { get; init; }

    public TimeOfDay? BestTimeOfDay { get; init; }

    [Range(-90, 90, ErrorMessage = "Szerokość geograficzna musi być w zakresie od -90 do 90.")]
    public double? Lat { get; init; }

    [Range(-180, 180, ErrorMessage = "Długość geograficzna musi być w zakresie od -180 do 180.")]
    public double? Lon { get; init; }

    /// <summary>Only spots within this many kilometres of Lat/Lon.</summary>
    [Range(0.01, 20000, ErrorMessage = "Promień musi być w zakresie od 0,01 do 20000 km.")]
    public double? RadiusKm { get; init; }

    /// <summary><c>newest</c> (default) or <c>nearest</c> (needs Lat/Lon).</summary>
    public SpotSort Sort { get; init; } = SpotSort.Newest;

    public bool HasLocation => Lat is not null && Lon is not null;

    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if ((Lat is null) != (Lon is null))
            yield return new ValidationResult("Podaj obie współrzędne: lat i lon.", [Lat is null ? nameof(Lat) : nameof(Lon)]);
        if (RadiusKm is not null && !HasLocation)
            yield return new ValidationResult("Filtr odległości wymaga współrzędnych lat i lon.", [nameof(RadiusKm)]);
        if (Sort == SpotSort.Nearest && !HasLocation)
            yield return new ValidationResult("Sortowanie od najbliższych wymaga współrzędnych lat i lon.", [nameof(Sort)]);
    }
}

/// <summary>Result of <c>POST /api/spots/{id}/like</c> (toggles the caller's like).</summary>
public record LikeResponse(int LikesCount, bool IsLikedByMe);

/// <summary>A row of <c>GET /api/tags/popular</c>.</summary>
public record TagCountResponse(string Name, int SpotsCount);

/// <summary>Result of <c>POST /api/spots/upload-image</c>: relative URL to pass as <c>ImageUrl</c> when creating a spot.</summary>
public record ImageUploadResponse(string ImageUrl);
