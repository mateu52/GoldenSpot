using GoldenSpot.Api.Data;
using GoldenSpot.Api.DTOs;
using GoldenSpot.Api.Entities;
using Microsoft.EntityFrameworkCore;

namespace GoldenSpot.Api.Services;

public enum CommentDeleteStatus
{
    Deleted,
    NotFound,
    Forbidden,
}

public interface ISpotCommentService
{
    /// <summary>Comments under the spot, oldest first; null when the spot doesn't exist.</summary>
    Task<List<CommentResponse>?> GetAsync(int spotId, CancellationToken ct);

    /// <summary>Adds a comment (content trimmed); null when the spot doesn't exist.</summary>
    Task<CommentResponse?> AddAsync(int spotId, string content, int userId, CancellationToken ct);

    /// <summary>Allowed for the comment's author, the spot's author and admins.</summary>
    Task<CommentDeleteStatus> DeleteAsync(int spotId, int commentId, int userId, bool isAdmin, CancellationToken ct);
}

public class SpotCommentService(AppDbContext db, IAdminAccess admins, ICurrentUser currentUser) : ISpotCommentService
{
    public async Task<List<CommentResponse>?> GetAsync(int spotId, CancellationToken ct)
    {
        var spotAuthorId = await db.PhotoSpots.Where(s => s.Id == spotId).Select(s => (int?)s.UserId).FirstOrDefaultAsync(ct);
        if (spotAuthorId is null)
            return null;

        // Whether the caller may delete: their own comments, every comment under their own spot, all as admin.
        var callerId = currentUser.UserId;
        var callerIsAdmin = callerId is not null && await db.Users
            .Where(u => u.Id == callerId)
            .Select(u => u.Email)
            .FirstOrDefaultAsync(ct) is { } email && admins.IsAdmin(email);
        var deleteAll = callerIsAdmin || (callerId is not null && callerId == spotAuthorId);

        var adminEmails = admins.NormalizedEmails;
        return await db.SpotComments.AsNoTracking()
            .Where(c => c.PhotoSpotId == spotId)
            .OrderBy(c => c.CreatedAt)
            .ThenBy(c => c.Id)
            .Select(c => new CommentResponse(
                c.Id,
                c.Content,
                c.CreatedAt,
                c.UserId,
                c.User.Username,
                adminEmails.Contains(c.User.Email),
                deleteAll || (callerId != null && c.UserId == callerId)))
            .ToListAsync(ct);
    }

    public async Task<CommentResponse?> AddAsync(int spotId, string content, int userId, CancellationToken ct)
    {
        if (!await db.PhotoSpots.AnyAsync(s => s.Id == spotId, ct))
            return null;

        var comment = new SpotComment { PhotoSpotId = spotId, UserId = userId, Content = content.Trim() };
        db.SpotComments.Add(comment);
        await db.SaveChangesAsync(ct);

        var author = await db.Users.Where(u => u.Id == userId).Select(u => new { u.Username, u.Email }).FirstAsync(ct);
        return new CommentResponse(
            comment.Id, comment.Content, comment.CreatedAt, userId, author.Username, admins.IsAdmin(author.Email), true);
    }

    public async Task<CommentDeleteStatus> DeleteAsync(int spotId, int commentId, int userId, bool isAdmin, CancellationToken ct)
    {
        var comment = await db.SpotComments
            .Include(c => c.PhotoSpot)
            .FirstOrDefaultAsync(c => c.Id == commentId && c.PhotoSpotId == spotId, ct);
        if (comment is null)
            return CommentDeleteStatus.NotFound;
        if (comment.UserId != userId && comment.PhotoSpot.UserId != userId && !isAdmin)
            return CommentDeleteStatus.Forbidden;

        db.SpotComments.Remove(comment);
        await db.SaveChangesAsync(ct);
        return CommentDeleteStatus.Deleted;
    }
}
