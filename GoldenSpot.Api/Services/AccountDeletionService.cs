using GoldenSpot.Api.Data;
using GoldenSpot.Api.Entities;
using Microsoft.EntityFrameworkCore;

namespace GoldenSpot.Api.Services;

public interface IAccountDeletionService
{
    /// <summary>
    /// Deletes <paramref name="user"/> (tracked by the same <see cref="AppDbContext"/>) with everything that is theirs:
    /// spots, likes and comments go by cascade delete; the uploaded photos of their spots are removed from
    /// <c>wwwroot/uploads</c> unless another spot still uses them (seed photos are never removed). The
    /// user's tokens get 401 at once.
    /// </summary>
    Task DeleteAsync(User user, CancellationToken ct);
}

/// <summary>Shared by self-service account deletion (<c>DELETE /api/profile</c>) and the admin panel.</summary>
public class AccountDeletionService(
    AppDbContext db,
    IImageStorageService imageStorage,
    ISecurityStampValidator stamps) : IAccountDeletionService
{
    public async Task DeleteAsync(User user, CancellationToken ct)
    {
        // Collected before the cascade delete removes the spots.
        var imageUrls = await db.PhotoSpots
            .Where(s => s.UserId == user.Id && s.ImageUrl != null)
            .Select(s => s.ImageUrl!)
            .Distinct()
            .ToListAsync(ct);

        db.Users.Remove(user); // PhotoSpots (with tag links, likes, comments), the user's likes and comments: cascade
        await db.SaveChangesAsync(ct);
        stamps.Invalidate(user.Id); // the deleted user's tokens get 401 right away

        // The account is gone already, so the cleanup isn't cancelled halfway.
        foreach (var url in imageUrls)
        {
            if (!await db.PhotoSpots.AnyAsync(s => s.ImageUrl == url, CancellationToken.None))
                await imageStorage.DeleteAsync(url); // ignores remote URLs and seed photos
        }
    }
}
