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
    IAccountDeletionService accountDeletion,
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

        await accountDeletion.DeleteAsync(user, ct);

        logger.LogInformation("Admin {AdminId} deleted user {UserId} ({Username})", callerId, id, user.Username);
        return AdminDeleteUserResult.Deleted;
    }
}
