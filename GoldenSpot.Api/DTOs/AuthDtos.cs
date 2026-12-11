using System.ComponentModel.DataAnnotations;

namespace GoldenSpot.Api.DTOs;

// Messages are shown in the mobile app as-is, so they are in Polish.
public record RegisterRequest(
    [Required(ErrorMessage = "Podaj adres e-mail."),
     EmailAddress(ErrorMessage = "Podaj poprawny adres e-mail."),
     MaxLength(256, ErrorMessage = "Adres e-mail może mieć najwyżej 256 znaków.")]
    string Email,
    [Required(ErrorMessage = "Podaj nazwę użytkownika."),
     MinLength(3, ErrorMessage = "Nazwa użytkownika musi mieć co najmniej 3 znaki."),
     MaxLength(50, ErrorMessage = "Nazwa użytkownika może mieć najwyżej 50 znaków."),
     RegularExpression("^[a-zA-Z0-9_.-]+$",
        ErrorMessage = "Nazwa użytkownika może zawierać tylko litery, cyfry oraz znaki _ . -")]
    string Username,
    [Required(ErrorMessage = "Podaj hasło."),
     MinLength(8, ErrorMessage = "Hasło musi mieć co najmniej 8 znaków."),
     MaxLength(100, ErrorMessage = "Hasło może mieć najwyżej 100 znaków."),
     RegularExpression(@"^(?=.*\p{L})(?=.*\d).+$",
        ErrorMessage = "Hasło musi zawierać co najmniej jedną literę i jedną cyfrę.")]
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
