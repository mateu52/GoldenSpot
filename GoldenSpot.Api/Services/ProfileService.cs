using GoldenSpot.Api.Data;
using GoldenSpot.Api.DTOs;
using GoldenSpot.Api.Entities;
using Microsoft.EntityFrameworkCore;

namespace GoldenSpot.Api.Services;

public enum ProfileError
{
    None,
    NotFound,
    UsernameTaken,
    WrongPassword,
    SamePassword,
}

public interface IProfileService
{
    Task<ProfileResponse?> GetAsync(int userId, CancellationToken ct);

    /// <summary>Renames the user and returns a new token (the username is a JWT claim).</summary>
    Task<(AuthResponse? Response, ProfileError Error)> ChangeUsernameAsync(int userId, string username, CancellationToken ct);

    /// <summary>
    /// Changes the password after checking the current one, and rotates the security stamp so all
    /// other sessions are logged out. Returns a new token for the device that made the change.
    /// </summary>
    Task<(AuthResponse? Response, ProfileError Error)> ChangePasswordAsync(
        int userId, string currentPassword, string newPassword, CancellationToken ct);
}

public class ProfileService(AppDbContext db, ITokenService tokenService, ISecurityStampValidator stamps) : IProfileService
{
    public async Task<ProfileResponse?> GetAsync(int userId, CancellationToken ct)
    {
        var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user is null)
            return null;

        var spots = db.PhotoSpots.AsNoTracking().Where(s => s.UserId == userId);
        var stats = new ProfileStats(
            SpotsCount: await spots.CountAsync(ct),
            SpotsWithPhotoCount: await spots.CountAsync(s => s.ImageUrl != null && s.ImageUrl != "", ct),
            TagsCount: await spots.SelectMany(s => s.Tags).Select(t => t.Id).Distinct().CountAsync(ct),
            FavoriteTimeOfDay: await spots
                .GroupBy(s => s.BestTimeOfDay)
                .OrderByDescending(g => g.Count())
                .ThenBy(g => g.Key)
                .Select(g => (TimeOfDay?)g.Key)
                .FirstOrDefaultAsync(ct),
            LastSpotAt: await spots.MaxAsync(s => (DateTime?)s.CreatedAt, ct));

        return new ProfileResponse(user.Id, user.Username, user.Email, tokenService.IsAdmin(user), user.CreatedAt, stats);
    }

    public async Task<(AuthResponse? Response, ProfileError Error)> ChangeUsernameAsync(
        int userId, string username, CancellationToken ct)
    {
        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user is null)
            return (null, ProfileError.NotFound);

        username = username.Trim();
        // Usernames are unique case-insensitively; changing only the letter case of your own name is fine.
        var usernameLower = username.ToLower();
        if (await db.Users.AnyAsync(u => u.Id != userId && u.Username.ToLower() == usernameLower, ct))
            return (null, ProfileError.UsernameTaken);

        user.Username = username;
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            // Someone else took the name between the check and the save (unique index).
            return (null, ProfileError.UsernameTaken);
        }

        return (tokenService.CreateAuthResponse(user), ProfileError.None);
    }

    public async Task<(AuthResponse? Response, ProfileError Error)> ChangePasswordAsync(
        int userId, string currentPassword, string newPassword, CancellationToken ct)
    {
        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user is null)
            return (null, ProfileError.NotFound);
        if (!BCrypt.Net.BCrypt.Verify(currentPassword, user.PasswordHash))
            return (null, ProfileError.WrongPassword);
        if (currentPassword == newPassword)
            return (null, ProfileError.SamePassword);

        user.PasswordHash = BCrypt.Net.BCrypt.HashPassword(newPassword);
        user.SecurityStamp = User.NewSecurityStamp();
        await db.SaveChangesAsync(ct);
        stamps.Invalidate(userId);

        return (tokenService.CreateAuthResponse(user), ProfileError.None);
    }
}
