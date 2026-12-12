using System.ComponentModel.DataAnnotations;
using GoldenSpot.Api.Entities;
using GoldenSpot.Api.Validation;

namespace GoldenSpot.Api.DTOs;

/// <summary>Result of <c>GET /api/profile</c>.</summary>
public record ProfileResponse(
    int UserId,
    string Username,
    string Email,
    bool IsAdmin,
    DateTime CreatedAt,
    ProfileStats Stats);

/// <summary>
/// Result of the public <c>GET /api/users/{id}</c>, visible to anyone without logging in.
/// Never add private data here (e-mail, admin flag, anything about the account itself).
/// </summary>
public record PublicProfileResponse(
    int UserId,
    string Username,
    bool IsAdmin,
    DateTime CreatedAt,
    ProfileStats Stats,
    List<PhotoSpotResponse> Spots);

/// <summary>Counters computed from the user's spots (the model has no likes or ratings).</summary>
public record ProfileStats(
    int SpotsCount,
    int SpotsWithPhotoCount,
    int TagsCount,
    TimeOfDay? FavoriteTimeOfDay,
    DateTime? LastSpotAt);

/// <summary>Body of <c>PUT /api/profile/username</c>; same rules as at registration.</summary>
public record UpdateUsernameRequest(
    [Required(ErrorMessage = AuthRules.UsernameRequired),
     MinLength(AuthRules.UsernameMinLength, ErrorMessage = AuthRules.UsernameTooShort),
     MaxLength(AuthRules.UsernameMaxLength, ErrorMessage = AuthRules.UsernameTooLong),
     RegularExpression(AuthRules.UsernamePattern, ErrorMessage = AuthRules.UsernameInvalid)]
    string Username);

/// <summary>Body of <c>PUT /api/profile/password</c>; the new password follows the registration rules.</summary>
public record DeleteAccountRequest(
    [Required(ErrorMessage = "Podaj obecne hasło.")]
    string CurrentPassword);

public record ChangePasswordRequest(
    [Required(ErrorMessage = "Podaj obecne hasło.")]
    string CurrentPassword,
    [Required(ErrorMessage = "Podaj nowe hasło."),
     MinLength(AuthRules.PasswordMinLength, ErrorMessage = AuthRules.PasswordTooShort),
     MaxLength(AuthRules.PasswordMaxLength, ErrorMessage = AuthRules.PasswordTooLong),
     RegularExpression(AuthRules.PasswordPattern, ErrorMessage = AuthRules.PasswordWeak)]
    string NewPassword);
