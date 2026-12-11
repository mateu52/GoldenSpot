using GoldenSpot.Api.DTOs;
using GoldenSpot.Api.Extensions;
using GoldenSpot.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace GoldenSpot.Api.Controllers;

/// <summary>Comments under a spot. Reading is public; adding and deleting need a login.</summary>
[ApiController]
[Route("api/spots/{spotId:int}/comments")]
[Produces("application/json")]
public class SpotCommentsController(ISpotCommentService comments, IAdminAccess admins) : ControllerBase
{
    /// <summary>Comments, oldest first. <c>canDelete</c> is computed for the caller (false for guests).</summary>
    [HttpGet]
    [ProducesResponseType<List<CommentResponse>>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<List<CommentResponse>>> GetAll(int spotId, CancellationToken ct)
    {
        var result = await comments.GetAsync(spotId, ct);
        return result is null ? SpotNotFound() : Ok(result);
    }

    /// <summary>Adds a comment (1–500 characters after trimming).</summary>
    [Authorize]
    [HttpPost]
    [ProducesResponseType<CommentResponse>(StatusCodes.Status201Created)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<CommentResponse>> Add(int spotId, CommentRequest request, CancellationToken ct)
    {
        var comment = await comments.AddAsync(spotId, request.Content, User.GetUserId(), ct);
        return comment is null
            ? SpotNotFound()
            : Created($"/api/spots/{spotId}/comments/{comment.Id}", comment);
    }

    /// <summary>Deletes a comment: its author, the spot's author or an admin (403 for others).</summary>
    [Authorize]
    [HttpDelete("{commentId:int}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Delete(int spotId, int commentId, CancellationToken ct)
    {
        var status = await comments.DeleteAsync(spotId, commentId, User.GetUserId(), admins.IsAdmin(User), ct);
        return status switch
        {
            CommentDeleteStatus.NotFound => Problem("Nie znaleziono komentarza.", statusCode: StatusCodes.Status404NotFound),
            CommentDeleteStatus.Forbidden => Problem("Możesz usuwać tylko swoje komentarze i komentarze pod swoimi spotami.", statusCode: StatusCodes.Status403Forbidden),
            _ => NoContent(),
        };
    }

    private ObjectResult SpotNotFound() => Problem("Nie znaleziono spotu.", statusCode: StatusCodes.Status404NotFound);
}
