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
    List<string> Tags);

public record PhotoSpotQuery(string? Tag, TimeOfDay? BestTimeOfDay);

/// <summary>Result of <c>POST /api/spots/upload-image</c>: relative URL to pass as <c>ImageUrl</c> when creating a spot.</summary>
public record ImageUploadResponse(string ImageUrl);
