using GoldenSpot.Api.DTOs;
using GoldenSpot.Api.Extensions;
using GoldenSpot.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace GoldenSpot.Api.Controllers;

[ApiController]
[Route("api/spots")]
[Produces("application/json")]
public class PhotoSpotsController(
    IPhotoSpotService spotService,
    ISunAndWeatherService conditions,
    IImageStorageService imageStorage,
    IAdminAccess admins) : ControllerBase
{
    // Headroom over the 10 MB file limit for multipart boundaries/headers, so a slightly too large
    // file still reaches the service and gets a clear 400 instead of a bare 413.
    private const long UploadRequestLimit = ImageStorageService.MaxFileBytes + 1024 * 1024;

    /// <summary>Lists all spots, optionally filtered by tag and/or best time of day.</summary>
    [HttpGet]
    [ProducesResponseType<List<PhotoSpotResponse>>(StatusCodes.Status200OK)]
    public async Task<ActionResult<List<PhotoSpotResponse>>> GetAll([FromQuery] PhotoSpotQuery query, CancellationToken ct) =>
        Ok(await spotService.GetAllAsync(query, ct));

    /// <summary>Spots added by the logged-in user, newest first (the "Moje spoty" list in the profile).</summary>
    [Authorize]
    [HttpGet("mine")]
    [ProducesResponseType<List<PhotoSpotResponse>>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<ActionResult<List<PhotoSpotResponse>>> GetMine(CancellationToken ct) =>
        Ok(await spotService.GetByAuthorAsync(User.GetUserId(), ct));

    /// <summary>Spots the logged-in user liked, most recently liked first (the "Polubione" list in the profile).</summary>
    [Authorize]
    [HttpGet("liked")]
    [ProducesResponseType<List<PhotoSpotResponse>>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<ActionResult<List<PhotoSpotResponse>>> GetLiked(CancellationToken ct) =>
        Ok(await spotService.GetLikedAsync(User.GetUserId(), ct));

    /// <summary>Likes the spot, or takes the like back if the caller already liked it.</summary>
    [Authorize]
    [HttpPost("{id:int}/like")]
    [ProducesResponseType<LikeResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<LikeResponse>> ToggleLike(int id, CancellationToken ct)
    {
        var result = await spotService.ToggleLikeAsync(id, User.GetUserId(), ct);
        return result is null
            ? Problem("Nie znaleziono spotu.", statusCode: StatusCodes.Status404NotFound)
            : Ok(result);
    }

    [HttpGet("{id:int}")]
    [ProducesResponseType<PhotoSpotResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<PhotoSpotResponse>> GetById(int id, CancellationToken ct)
    {
        var spot = await spotService.GetByIdAsync(id, ct);
        return spot is null ? NotFound() : Ok(spot);
    }

    /// <summary>Golden/blue hour times and cloud forecast at the spot. <c>date</c> (yyyy-MM-dd) defaults to today at the spot.</summary>
    [HttpGet("{id:int}/conditions")]
    [ProducesResponseType<ConditionsResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<ConditionsResponse>> GetConditions(int id, [FromQuery] DateOnly? date, CancellationToken ct)
    {
        var spot = await spotService.GetByIdAsync(id, ct);
        if (spot is null)
            return NotFound();

        return Ok(await conditions.GetConditionsAsync(spot.Latitude, spot.Longitude, date, ct));
    }

    [Authorize]
    [HttpPost]
    [ProducesResponseType<PhotoSpotResponse>(StatusCodes.Status201Created)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<ActionResult<PhotoSpotResponse>> Create(PhotoSpotRequest request, CancellationToken ct)
    {
        var spot = await spotService.CreateAsync(request, User.GetUserId(), ct);
        return CreatedAtAction(nameof(GetById), new { id = spot.Id }, spot);
    }

    /// <summary>
    /// Uploads a spot photo (.jpg/.jpeg/.png/.webp, max 10 MB) and returns its relative URL
    /// (e.g. <c>/uploads/{guid}.jpg</c>) to send as <c>imageUrl</c> in POST/PUT /api/spots.
    /// </summary>
    [Authorize]
    [HttpPost("upload-image")]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(UploadRequestLimit)]
    [RequestFormLimits(MultipartBodyLengthLimit = UploadRequestLimit)]
    [ProducesResponseType<ImageUploadResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<ActionResult<ImageUploadResponse>> UploadImage(IFormFile file, CancellationToken ct)
    {
        var result = await imageStorage.SaveAsync(file, ct);
        if (result.Error != ImageUploadError.None)
            return ImageValidationProblem(result.Error, nameof(file));

        return Ok(new ImageUploadResponse(result.ImageUrl!));
    }

    /// <summary>
    /// Replaces the photo of an existing spot (.jpg/.jpeg/.png/.webp, max 10 MB). Allowed for the
    /// spot's author and for admins (<c>Admin:Emails</c>). A previously uploaded photo is deleted.
    /// </summary>
    [Authorize]
    [HttpPut("{id:int}/image")]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(UploadRequestLimit)]
    [RequestFormLimits(MultipartBodyLengthLimit = UploadRequestLimit)]
    [ProducesResponseType<PhotoSpotResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<PhotoSpotResponse>> ReplaceImage(int id, IFormFile file, CancellationToken ct)
    {
        var result = await spotService.ReplaceImageAsync(id, file, User.GetUserId(), admins.IsAdmin(User), ct);
        return result switch
        {
            { Status: SpotOperationStatus.NotFound } => NotFound(),
            { Status: SpotOperationStatus.Forbidden } => Forbid(),
            { ImageError: not ImageUploadError.None } => ImageValidationProblem(result.ImageError, nameof(file)),
            _ => Ok(result.Spot),
        };
    }

    private ActionResult ImageValidationProblem(ImageUploadError error, string field)
    {
        ModelState.AddModelError(field, error switch
        {
            ImageUploadError.Empty => "Plik jest pusty.",
            ImageUploadError.TooLarge => "Zdjęcie jest za duże (maksymalnie 10 MB).",
            _ => "Nieobsługiwany format pliku. Dozwolone: JPG, PNG, WEBP.",
        });
        return ValidationProblem(ModelState);
    }

    [Authorize]
    [HttpPut("{id:int}")]
    [ProducesResponseType<PhotoSpotResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<PhotoSpotResponse>> Update(int id, PhotoSpotRequest request, CancellationToken ct)
    {
        var (status, spot) = await spotService.UpdateAsync(id, request, User.GetUserId(), admins.IsAdmin(User), ct);
        return status switch
        {
            SpotOperationStatus.NotFound => NotFound(),
            SpotOperationStatus.Forbidden => Forbid(),
            _ => Ok(spot),
        };
    }

    [Authorize]
    [HttpDelete("{id:int}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Delete(int id, CancellationToken ct)
    {
        var status = await spotService.DeleteAsync(id, User.GetUserId(), admins.IsAdmin(User), ct);
        return status switch
        {
            SpotOperationStatus.NotFound => NotFound(),
            SpotOperationStatus.Forbidden => Forbid(),
            _ => NoContent(),
        };
    }
}
