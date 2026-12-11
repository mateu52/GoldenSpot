using GoldenSpot.Api.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;

namespace GoldenSpot.Api.Services;

/// <summary>
/// Checks a token's "sstamp" claim against the user's current <c>SecurityStamp</c>, so tokens issued
/// before a password change stop working. Stamps are cached briefly to avoid a query per request.
/// </summary>
public interface ISecurityStampValidator
{
    /// <summary>False when the user no longer exists or the stamp is outdated.</summary>
    Task<bool> IsValidAsync(int userId, string stamp, CancellationToken ct);

    /// <summary>Drops the cached stamp, e.g. right after it changed.</summary>
    void Invalidate(int userId);
}

public class SecurityStampValidator(AppDbContext db, IMemoryCache cache) : ISecurityStampValidator
{
    // Another API instance may accept an old token for up to this long after a password change.
    private static readonly TimeSpan CacheDuration = TimeSpan.FromMinutes(1);

    private static string Key(int userId) => $"security-stamp:{userId}";

    public async Task<bool> IsValidAsync(int userId, string stamp, CancellationToken ct)
    {
        if (!cache.TryGetValue(Key(userId), out string? current))
        {
            current = await db.Users.AsNoTracking()
                .Where(u => u.Id == userId)
                .Select(u => u.SecurityStamp)
                .FirstOrDefaultAsync(ct);
            // A deleted user is cached as null, so their tokens are rejected without a query each time.
            cache.Set(Key(userId), current, CacheDuration);
        }
        return current is not null && current == stamp;
    }

    public void Invalidate(int userId) => cache.Remove(Key(userId));
}
