namespace GoldenSpot.Api.DTOs;

/// <summary>A row of <c>GET /api/admin/users</c> (admins only, so the e-mail is included).</summary>
public record AdminUserResponse(
    int Id,
    string Username,
    string Email,
    DateTime CreatedAt,
    int SpotsCount,
    bool IsAdmin);
