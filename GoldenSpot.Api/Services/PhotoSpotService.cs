using GoldenSpot.Api.Data;
using GoldenSpot.Api.DTOs;
using GoldenSpot.Api.Entities;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace GoldenSpot.Api.Services;

public enum SpotOperationStatus
{
    Success,
    NotFound,
    Forbidden,
}

public interface IPhotoSpotService
{
    /// <summary>Spots matching the filters (text, tag, time of day, radius), newest or nearest first.</summary>
    Task<List<PhotoSpotResponse>> GetAllAsync(PhotoSpotQuery query, CancellationToken ct);
    /// <summary>Spots the user liked, most recently liked first.</summary>
    Task<List<PhotoSpotResponse>> GetLikedAsync(int userId, CancellationToken ct);

    /// <summary>Likes the spot or takes the like back. Null when the spot doesn't exist.</summary>
    Task<LikeResponse?> ToggleLikeAsync(int spotId, int userId, CancellationToken ct);

    /// <summary>Tags used by at least one spot, most used first.</summary>
    Task<List<TagCountResponse>> GetPopularTagsAsync(int limit, CancellationToken ct);
    Task<PhotoSpotResponse?> GetByIdAsync(int id, CancellationToken ct);
    /// <summary>Spots added by this user, newest first.</summary>
    Task<List<PhotoSpotResponse>> GetByAuthorAsync(int userId, CancellationToken ct);
    Task<PhotoSpotResponse> CreateAsync(PhotoSpotRequest request, int userId, CancellationToken ct);
    /// <summary>Allowed for the spot's author and for admins. A replaced uploaded photo is deleted if unused.</summary>
    Task<(SpotOperationStatus Status, PhotoSpotResponse? Spot)> UpdateAsync(
        int id, PhotoSpotRequest request, int userId, bool isAdmin, CancellationToken ct);

    /// <summary>Allowed for the spot's author and for admins. Its uploaded photo is deleted if no other spot uses it.</summary>
    Task<SpotOperationStatus> DeleteAsync(int id, int userId, bool isAdmin, CancellationToken ct);

    /// <summary>
    /// Stores <paramref name="file"/> as the spot's new photo. Allowed for the spot's author and for admins.
    /// The previous photo is deleted if it was an upload. <c>ImageError</c> is set when the file is rejected.
    /// </summary>
    Task<SpotImageResult> ReplaceImageAsync(int id, IFormFile file, int userId, bool isAdmin, CancellationToken ct);
}

public record SpotImageResult(
    SpotOperationStatus Status,
    ImageUploadError ImageError = ImageUploadError.None,
    PhotoSpotResponse? Spot = null);

public class PhotoSpotService(
    AppDbContext db,
    IImageStorageService imageStorage,
    IAdminAccess admins,
    ICurrentUser currentUser) : IPhotoSpotService
{
    public async Task<List<PhotoSpotResponse>> GetAllAsync(PhotoSpotQuery query, CancellationToken ct)
    {
        var spots = db.PhotoSpots.AsNoTracking();

        if (!string.IsNullOrWhiteSpace(query.Tag))
        {
            var tag = NormalizeTag(query.Tag);
            spots = spots.Where(s => s.Tags.Any(t => t.Name == tag));
        }

        if (query.BestTimeOfDay is { } time)
            spots = spots.Where(s => s.BestTimeOfDay == time);

        if (!string.IsNullOrWhiteSpace(query.Q))
        {
            var pattern = ContainsPattern(query.Q);
            spots = spots.Where(s =>
                EF.Functions.ILike(s.Title, pattern, LikeEscape) ||
                (s.Description != null && EF.Functions.ILike(s.Description, pattern, LikeEscape)) ||
                s.Tags.Any(t => EF.Functions.ILike(t.Name, pattern, LikeEscape)));
        }

        if (query is { Lat: { } boxLat, Lon: { } boxLon, RadiusKm: { } boxRadius })
        {
            // Cheap pre-filter in SQL; the exact distance check runs below.
            var box = GeoMath.BoundingBox(boxLat, boxLon, boxRadius);
            spots = spots.Where(s => s.Latitude >= box.MinLat && s.Latitude <= box.MaxLat);
            spots = box.LonWraps
                ? spots.Where(s => s.Longitude >= box.MinLon || s.Longitude <= box.MaxLon)
                : spots.Where(s => s.Longitude >= box.MinLon && s.Longitude <= box.MaxLon);
        }

        var results = await spots
            .OrderByDescending(s => s.CreatedAt)
            .Select(Projection)
            .ToListAsync(ct);

        if (query is not { Lat: { } lat, Lon: { } lon })
            return results;

        IEnumerable<PhotoSpotResponse> withDistance = results.Select(s =>
            s with { DistanceKm = Math.Round(GeoMath.DistanceKm(lat, lon, s.Latitude, s.Longitude), 2) });
        if (query.RadiusKm is { } radius)
            withDistance = withDistance.Where(s => s.DistanceKm <= radius);
        if (query.Sort == SpotSort.Nearest)
            withDistance = withDistance.OrderBy(s => s.DistanceKm).ThenByDescending(s => s.CreatedAt);
        return withDistance.ToList();
    }

    public Task<List<PhotoSpotResponse>> GetLikedAsync(int userId, CancellationToken ct) =>
        db.SpotLikes.AsNoTracking()
            .Where(l => l.UserId == userId)
            .OrderByDescending(l => l.CreatedAt)
            .Select(l => l.PhotoSpot)
            .Select(Projection)
            .ToListAsync(ct);

    public async Task<LikeResponse?> ToggleLikeAsync(int spotId, int userId, CancellationToken ct)
    {
        if (!await db.PhotoSpots.AnyAsync(s => s.Id == spotId, ct))
            return null;

        var existing = await db.SpotLikes.FirstOrDefaultAsync(l => l.UserId == userId && l.PhotoSpotId == spotId, ct);
        if (existing is not null)
        {
            db.SpotLikes.Remove(existing);
            try
            {
                await db.SaveChangesAsync(ct);
            }
            catch (DbUpdateConcurrencyException)
            {
                // A parallel request (double tap) removed it first: the result is the same.
            }
        }
        else
        {
            var like = new SpotLike { UserId = userId, PhotoSpotId = spotId };
            db.SpotLikes.Add(like);
            try
            {
                await db.SaveChangesAsync(ct);
            }
            catch (DbUpdateException e) when (e.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
            {
                // A parallel request (double tap) added it first: it is liked either way.
                db.Entry(like).State = EntityState.Detached;
            }
            catch (DbUpdateException e) when (e.InnerException is PostgresException { SqlState: PostgresErrorCodes.ForeignKeyViolation })
            {
                return null; // the spot was deleted meanwhile
            }
        }

        var count = await db.SpotLikes.CountAsync(l => l.PhotoSpotId == spotId, ct);
        var liked = await db.SpotLikes.AnyAsync(l => l.PhotoSpotId == spotId && l.UserId == userId, ct);
        return new LikeResponse(count, liked);
    }

    public Task<List<TagCountResponse>> GetPopularTagsAsync(int limit, CancellationToken ct) =>
        db.Tags.AsNoTracking()
            .Select(t => new { t.Name, Count = t.PhotoSpots.Count })
            .Where(t => t.Count > 0)
            .OrderByDescending(t => t.Count)
            .ThenBy(t => t.Name)
            .Take(limit)
            .Select(t => new TagCountResponse(t.Name, t.Count))
            .ToListAsync(ct);

    private const string LikeEscape = @"\";

    /// <summary>"%text%" for ILIKE, with %, _ and the escape character matched literally.</summary>
    private static string ContainsPattern(string text) =>
        "%" + text.Trim()
            .Replace(LikeEscape, LikeEscape + LikeEscape)
            .Replace("%", LikeEscape + "%")
            .Replace("_", LikeEscape + "_") + "%";

    public Task<List<PhotoSpotResponse>> GetByAuthorAsync(int userId, CancellationToken ct) =>
        db.PhotoSpots.AsNoTracking()
            .Where(s => s.UserId == userId)
            .OrderByDescending(s => s.CreatedAt)
            .Select(Projection)
            .ToListAsync(ct);

    public Task<PhotoSpotResponse?> GetByIdAsync(int id, CancellationToken ct) =>
        db.PhotoSpots.AsNoTracking()
            .Where(s => s.Id == id)
            .Select(Projection)
            .FirstOrDefaultAsync(ct);

    public async Task<PhotoSpotResponse> CreateAsync(PhotoSpotRequest request, int userId, CancellationToken ct)
    {
        var spot = new PhotoSpot { Title = request.Title, UserId = userId };
        Apply(spot, request);
        spot.Tags = await ResolveTagsAsync(request.Tags, ct);

        db.PhotoSpots.Add(spot);
        await db.SaveChangesAsync(ct);

        return (await GetByIdAsync(spot.Id, ct))!;
    }

    public async Task<(SpotOperationStatus Status, PhotoSpotResponse? Spot)> UpdateAsync(
        int id, PhotoSpotRequest request, int userId, bool isAdmin, CancellationToken ct)
    {
        var spot = await db.PhotoSpots.Include(s => s.Tags).FirstOrDefaultAsync(s => s.Id == id, ct);
        if (spot is null)
            return (SpotOperationStatus.NotFound, null);
        if (spot.UserId != userId && !isAdmin)
            return (SpotOperationStatus.Forbidden, null);

        var previousImage = spot.ImageUrl;
        Apply(spot, request);
        var tags = await ResolveTagsAsync(request.Tags, ct);
        spot.Tags.Clear();
        foreach (var tag in tags)
            spot.Tags.Add(tag);

        await db.SaveChangesAsync(ct);
        if (previousImage != spot.ImageUrl)
            await DeleteUploadIfUnusedAsync(previousImage, ct);

        return (SpotOperationStatus.Success, await GetByIdAsync(spot.Id, ct));
    }

    public async Task<SpotOperationStatus> DeleteAsync(int id, int userId, bool isAdmin, CancellationToken ct)
    {
        var spot = await db.PhotoSpots.FirstOrDefaultAsync(s => s.Id == id, ct);
        if (spot is null)
            return SpotOperationStatus.NotFound;
        if (spot.UserId != userId && !isAdmin)
            return SpotOperationStatus.Forbidden;

        db.PhotoSpots.Remove(spot);
        await db.SaveChangesAsync(ct);
        await DeleteUploadIfUnusedAsync(spot.ImageUrl, ct);
        return SpotOperationStatus.Success;
    }

    public async Task<SpotImageResult> ReplaceImageAsync(
        int id, IFormFile file, int userId, bool isAdmin, CancellationToken ct)
    {
        var spot = await db.PhotoSpots.FirstOrDefaultAsync(s => s.Id == id, ct);
        if (spot is null)
            return new(SpotOperationStatus.NotFound);
        if (spot.UserId != userId && !isAdmin)
            return new(SpotOperationStatus.Forbidden);

        // Checked before saving anything, so a rejected request leaves no file behind.
        var upload = await imageStorage.SaveAsync(file, ct);
        if (upload.Error != ImageUploadError.None)
            return new(SpotOperationStatus.Success, upload.Error);

        var previous = spot.ImageUrl;
        spot.ImageUrl = upload.ImageUrl;
        try
        {
            await db.SaveChangesAsync(CancellationToken.None); // the file is already written; keep them in step
        }
        catch
        {
            await imageStorage.DeleteAsync(upload.ImageUrl);
            throw;
        }

        if (previous != spot.ImageUrl)
            await DeleteUploadIfUnusedAsync(previous, CancellationToken.None);

        return new(SpotOperationStatus.Success, Spot: await GetByIdAsync(spot.Id, ct));
    }

    /// <summary>
    /// Deletes an uploaded photo (<c>/uploads/...</c>) from disk unless another spot still points at it.
    /// Call after the change is saved. Remote URLs are ignored by <see cref="IImageStorageService.DeleteAsync"/>.
    /// </summary>
    private async Task DeleteUploadIfUnusedAsync(string? imageUrl, CancellationToken ct)
    {
        if (string.IsNullOrEmpty(imageUrl) || await db.PhotoSpots.AnyAsync(s => s.ImageUrl == imageUrl, ct))
            return;
        await imageStorage.DeleteAsync(imageUrl);
    }

    private static void Apply(PhotoSpot spot, PhotoSpotRequest request)
    {
        spot.Title = request.Title.Trim();
        spot.Description = request.Description;
        spot.Latitude = request.Latitude;
        spot.Longitude = request.Longitude;
        spot.BestTimeOfDay = request.BestTimeOfDay;
        spot.CameraSettings = request.CameraSettings;
        spot.ImageUrl = request.ImageUrl;
    }

    /// <summary>
    /// Returns tracked Tag entities for the given names, creating any that don't exist yet.
    /// Names are trimmed, lower-cased and de-duplicated.
    /// </summary>
    private async Task<List<Tag>> ResolveTagsAsync(IEnumerable<string>? names, CancellationToken ct)
    {
        var normalized = (names ?? [])
            .Where(n => !string.IsNullOrWhiteSpace(n))
            .Select(NormalizeTag)
            .Distinct()
            .ToList();

        if (normalized.Count == 0)
            return [];

        var existing = await db.Tags.Where(t => normalized.Contains(t.Name)).ToListAsync(ct);
        var missing = normalized
            .Except(existing.Select(t => t.Name))
            .Select(name => new Tag { Name = name });

        return [.. existing, .. missing];
    }

    private static string NormalizeTag(string name)
    {
        var tag = name.Trim().ToLowerInvariant();
        return tag.Length > 50 ? tag[..50] : tag;
    }

    /// <summary>The projection for the current request (admin list and caller for IsLikedByMe).</summary>
    private System.Linq.Expressions.Expression<Func<PhotoSpot, PhotoSpotResponse>> Projection =>
        ToResponse(admins.NormalizedEmails, currentUser.UserId);

    /// <summary>
    /// Projection used by every read. <paramref name="adminEmails"/> (lower-case) is turned into SQL, so the
    /// author's e-mail is compared in the database and never loaded. Counts and IsLikedByMe are subqueries;
    /// <paramref name="callerId"/> is null for guests.
    /// </summary>
    private static System.Linq.Expressions.Expression<Func<PhotoSpot, PhotoSpotResponse>> ToResponse(
        IReadOnlyList<string> adminEmails, int? callerId) =>
        s => new PhotoSpotResponse(
            s.Id,
            s.Title,
            s.Description,
            s.Latitude,
            s.Longitude,
            s.BestTimeOfDay,
            s.CameraSettings,
            s.ImageUrl,
            s.CreatedAt,
            s.UserId,
            s.User.Username,
            adminEmails.Contains(s.User.Email),
            s.Tags.OrderBy(t => t.Name).Select(t => t.Name).ToList(),
            s.Likes.Count,
            s.Comments.Count,
            callerId != null && s.Likes.Any(l => l.UserId == callerId),
            null); // DistanceKm: filled in by GetAllAsync when the caller sent lat/lon
}
