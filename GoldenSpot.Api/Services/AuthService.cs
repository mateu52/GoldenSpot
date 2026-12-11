using GoldenSpot.Api.Data;
using GoldenSpot.Api.DTOs;
using GoldenSpot.Api.Entities;
using Microsoft.EntityFrameworkCore;

namespace GoldenSpot.Api.Services;

public enum RegisterError
{
    None,
    EmailTaken,
    UsernameTaken,
}

public interface IAuthService
{
    Task<(AuthResponse? Response, RegisterError Error)> RegisterAsync(RegisterRequest request, CancellationToken ct);
    Task<AuthResponse?> LoginAsync(LoginRequest request, CancellationToken ct);

    /// <summary>The user with this id, or null if the account no longer exists.</summary>
    Task<UserResponse?> GetCurrentUserAsync(int userId, CancellationToken ct);
}

public class AuthService(AppDbContext db, ITokenService tokenService) : IAuthService
{
    public async Task<(AuthResponse? Response, RegisterError Error)> RegisterAsync(
        RegisterRequest request, CancellationToken ct)
    {
        var email = NormalizeEmail(request.Email);
        var username = request.Username.Trim();

        if (await db.Users.AnyAsync(u => u.Email == email, ct))
            return (null, RegisterError.EmailTaken);

        // Usernames are compared case-insensitively so "Anna" and "anna" can't both exist.
        var usernameLower = username.ToLower();
        if (await db.Users.AnyAsync(u => u.Username.ToLower() == usernameLower, ct))
            return (null, RegisterError.UsernameTaken);

        var user = new User
        {
            Email = email,
            Username = username,
            PasswordHash = BCrypt.Net.BCrypt.HashPassword(request.Password),
        };

        db.Users.Add(user);
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            // A concurrent registration won the race for the unique index.
            var emailTaken = await db.Users.AnyAsync(u => u.Email == email, ct);
            return (null, emailTaken ? RegisterError.EmailTaken : RegisterError.UsernameTaken);
        }

        return (ToResponse(user), RegisterError.None);
    }

    public async Task<AuthResponse?> LoginAsync(LoginRequest request, CancellationToken ct)
    {
        var email = NormalizeEmail(request.Email);
        var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Email == email, ct);

        if (user is null || !BCrypt.Net.BCrypt.Verify(request.Password, user.PasswordHash))
            return null;

        return ToResponse(user);
    }

    public async Task<UserResponse?> GetCurrentUserAsync(int userId, CancellationToken ct)
    {
        var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == userId, ct);
        return user is null ? null : new UserResponse(user.Id, user.Username, user.Email, tokenService.IsAdmin(user));
    }

    private AuthResponse ToResponse(User user)
    {
        var (token, expiresAt) = tokenService.CreateToken(user);
        return new AuthResponse(token, expiresAt, user.Id, user.Username, user.Email, tokenService.IsAdmin(user));
    }

    private static string NormalizeEmail(string email) => email.Trim().ToLowerInvariant();
}
