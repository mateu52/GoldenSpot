using GoldenSpot.Api.Data;
using GoldenSpot.Api.DTOs;
using Microsoft.EntityFrameworkCore;

namespace GoldenSpot.Api.Services;

public enum AdminDeleteUserResult
{
    Deleted,
    NotFound,
    Self,
    TargetIsAdmin,
}

public interface IAdminUserService
{
    /// <summary>All accounts by username; <paramref name="query"/> filters by username or e-mail (case-insensitive).</summary>
    Task<List<AdminUserResponse>> GetUsersAsync(string? query, CancellationToken ct);

    /// <summary>
    /// Deletes an account with its spots (cascade) and their uploaded photos. Refuses the caller's own account
    /// and other admins' accounts.
    /// </summary>
    Task<AdminDeleteUserResult> DeleteUserAsync(int id, int callerId, CancellationToken ct);
}

public class AdminUserService(
    AppDbContext db,
    IAdminAccess admins,
    IImageStorageService imageStorage,
    ISecurityStampValidator stamps,
    ILogger<AdminUserService> logger) : IAdminUserService
{
    public async Task<List<AdminUserResponse>> GetUsersAsync(string? query, CancellationToken ct)
    {
        var users = db.Users.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(query))
        {
            // Escape LIKE wildcards so "_" in a username matches literally. The escape character must be passed
            // explicitly: without it Npgsql emits ESCAPE '' and the backslashes would be matched as text.
            const string escape = @"\";
            var pattern = "%" + query.Trim().Replace(escape, escape + escape).Replace("%", escape + "%").Replace("_", escape + "_") + "%";
            users = users.Where(u =>
                EF.Functions.ILike(u.Username, pattern, escape) || EF.Functions.ILike(u.Email, pattern, escape));
        }

        var adminEmails = admins.NormalizedEmails;
        return await users
            .OrderBy(u => u.Username)
            .Select(u => new AdminUserResponse(
                u.Id, u.Username, u.Email, u.CreatedAt, u.PhotoSpots.Count, adminEmails.Contains(u.Email)))
            .ToListAsync(ct);
    }

    public async Task<AdminDeleteUserResult> DeleteUserAsync(int id, int callerId, CancellationToken ct)
    {
        if (id == callerId)
            return AdminDeleteUserResult.Self;

        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == id, ct);
        if (user is null)
            return AdminDeleteUserResult.NotFound;
        if (admins.IsAdmin(user.Email))
            return AdminDeleteUserResult.TargetIsAdmin;

        // Collected before the cascade delete removes the spots.
        var imageUrls = await db.PhotoSpots
            .Where(s => s.UserId == id && s.ImageUrl != null)
            .Select(s => s.ImageUrl!)
            .Distinct()
            .ToListAsync(ct);

        db.Users.Remove(user); // PhotoSpots (and their tag links) go with it: cascade delete
        await db.SaveChangesAsync(ct);
        stamps.Invalidate(id); // the deleted user's tokens get 401 right away

        foreach (var url in imageUrls)
        {
            if (!await db.PhotoSpots.AnyAsync(s => s.ImageUrl == url, CancellationToken.None))
                imageStorage.Delete(url); // ignores remote URLs
        }

        logger.LogInformation("Admin {AdminId} deleted user {UserId} ({Username}) with {Photos} photo URL(s)",
            callerId, id, user.Username, imageUrls.Count);
        return AdminDeleteUserResult.Deleted;
    }
}
