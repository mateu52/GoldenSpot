using System.ComponentModel.DataAnnotations;
using GoldenSpot.Api.Validation;

namespace GoldenSpot.Api.DTOs;

// Messages are shown in the mobile app as-is, so they are in Polish.
public record RegisterRequest(
    [Required(ErrorMessage = "Podaj adres e-mail."),
     EmailAddress(ErrorMessage = "Podaj poprawny adres e-mail."),
     MaxLength(256, ErrorMessage = "Adres e-mail może mieć najwyżej 256 znaków.")]
    string Email,
    [Required(ErrorMessage = AuthRules.UsernameRequired),
     MinLength(AuthRules.UsernameMinLength, ErrorMessage = AuthRules.UsernameTooShort),
     MaxLength(AuthRules.UsernameMaxLength, ErrorMessage = AuthRules.UsernameTooLong),
     RegularExpression(AuthRules.UsernamePattern, ErrorMessage = AuthRules.UsernameInvalid)]
    string Username,
    [Required(ErrorMessage = AuthRules.PasswordRequired),
     MinLength(AuthRules.PasswordMinLength, ErrorMessage = AuthRules.PasswordTooShort),
     MaxLength(AuthRules.PasswordMaxLength, ErrorMessage = AuthRules.PasswordTooLong),
     RegularExpression(AuthRules.PasswordPattern, ErrorMessage = AuthRules.PasswordWeak)]
    string Password);

/// <summary>Only checks that both fields are present: password rules apply to registration, not to existing accounts.</summary>
public record LoginRequest(
    [Required(ErrorMessage = "Podaj adres e-mail."),
     EmailAddress(ErrorMessage = "Podaj poprawny adres e-mail.")]
    string Email,
    [Required(ErrorMessage = "Podaj hasło.")]
    string Password);

public record AuthResponse(
    string Token,
    DateTime ExpiresAt,
    int UserId,
    string Username,
    string Email,
    bool IsAdmin);

/// <summary>Result of <c>GET /api/auth/me</c>: the current user, with <c>IsAdmin</c> computed now (not from the token).</summary>
public record UserResponse(
    int UserId,
    string Username,
    string Email,
    bool IsAdmin);
