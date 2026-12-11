using System.ComponentModel.DataAnnotations;

namespace GoldenSpot.Api.DTOs;

public record RegisterRequest(
    [Required, EmailAddress, MaxLength(256)] string Email,
    [Required, MinLength(3), MaxLength(50), RegularExpression("^[a-zA-Z0-9_.-]+$",
        ErrorMessage = "Username may contain only letters, digits, '_', '.' and '-'.")] string Username,
    [Required, MinLength(8), MaxLength(100)] string Password);

public record LoginRequest(
    [Required, EmailAddress] string Email,
    [Required] string Password);

public record AuthResponse(
    string Token,
    DateTime ExpiresAt,
    int UserId,
    string Username,
    string Email,
    bool IsAdmin);
