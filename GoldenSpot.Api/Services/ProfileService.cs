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

    /// <summary>The public profile of any user (no e-mail), with their spots newest first; null if not found.</summary>
    Task<PublicProfileResponse?> GetPublicAsync(int userId, CancellationToken ct);

    /// <summary>Renames the user and returns a new token (the username is a JWT claim).</summary>
    Task<(AuthResponse? Response, ProfileError Error)> ChangeUsernameAsync(int userId, string username, CancellationToken ct);

    /// <summary>
    /// Changes the password after checking the current one, and rotates the security stamp so all
    /// other sessions are logged out. Returns a new token for the device that made the change.
    /// </summary>
    Task<(AuthResponse? Response, ProfileError Error)> ChangePasswordAsync(
        int userId, string currentPassword, string newPassword, CancellationToken ct);

    /// <summary>
    /// Deletes the user's own account after checking the password, with their spots, likes, comments and
    /// uploaded photos (see <see cref="IAccountDeletionService"/>).
    /// </summary>
    Task<ProfileError> DeleteAccountAsync(int userId, string currentPassword, CancellationToken ct);
}

public class ProfileService(
    AppDbContext db,
    ITokenService tokenService,
    ISecurityStampValidator stamps,
    IPhotoSpotService spotService,
    IAdminAccess admins,
    IAccountDeletionService accountDeletion,
    ILogger<ProfileService> logger) : IProfileService
{
    public async Task<ProfileResponse?> GetAsync(int userId, CancellationToken ct)
    {
        var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user is null)
            return null;

        var stats = await GetStatsAsync(userId, ct);
        return new ProfileResponse(user.Id, user.Username, user.Email, tokenService.IsAdmin(user), user.CreatedAt, stats);
    }

    public async Task<PublicProfileResponse?> GetPublicAsync(int userId, CancellationToken ct)
    {
        // Only the public columns are read (the e-mail is compared in SQL), so private data can't leak.
        var adminEmails = admins.NormalizedEmails;
        var user = await db.Users.AsNoTracking()
            .Where(u => u.Id == userId)
            .Select(u => new { u.Id, u.Username, u.CreatedAt, IsAdmin = adminEmails.Contains(u.Email) })
            .FirstOrDefaultAsync(ct);
        if (user is null)
            return null;

        var stats = await GetStatsAsync(userId, ct);
        var spots = await spotService.GetByAuthorAsync(userId, ct);
        return new PublicProfileResponse(user.Id, user.Username, user.IsAdmin, user.CreatedAt, stats, spots);
    }

    /// <summary>Statistics of a user's spots, shared by the private and the public profile.</summary>
    private async Task<ProfileStats> GetStatsAsync(int userId, CancellationToken ct)
    {
        var spots = db.PhotoSpots.AsNoTracking().Where(s => s.UserId == userId);
        return new ProfileStats(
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

    public async Task<ProfileError> DeleteAccountAsync(int userId, string currentPassword, CancellationToken ct)
    {
        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user is null)
            return ProfileError.NotFound;
        if (!BCrypt.Net.BCrypt.Verify(currentPassword, user.PasswordHash))
            return ProfileError.WrongPassword;

        await accountDeletion.DeleteAsync(user, ct);
        logger.LogInformation("User {UserId} ({Username}) deleted their account", userId, user.Username);
        return ProfileError.None;
    }
}
