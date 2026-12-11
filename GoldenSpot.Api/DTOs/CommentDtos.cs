using System.ComponentModel.DataAnnotations;
using GoldenSpot.Api.Entities;

namespace GoldenSpot.Api.DTOs;

/// <summary>Body of <c>POST /api/spots/{id}/comments</c>. Whitespace-only content counts as empty.</summary>
public record CommentRequest(
    [Required(ErrorMessage = "Komentarz nie może być pusty.")]
    [MaxLength(SpotComment.MaxContentLength, ErrorMessage = "Komentarz może mieć najwyżej 500 znaków.")]
    string Content);

/// <summary>
/// A comment under a spot. <c>CanDelete</c> is for the caller: the comment's author, the spot's author or
/// an admin (always false for guests).
/// </summary>
public record CommentResponse(
    int Id,
    string Content,
    DateTime CreatedAt,
    int AuthorId,
    string AuthorUsername,
    bool AuthorIsAdmin,
    bool CanDelete);
