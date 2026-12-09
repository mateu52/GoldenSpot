using GoldenSpot.Api.DTOs;
using GoldenSpot.Api.Extensions;
using GoldenSpot.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace GoldenSpot.Api.Controllers;

[ApiController]
[Route("api/spots")]
[Produces("application/json")]
public class PhotoSpotsController(IPhotoSpotService spotService, ISunAndWeatherService conditions) : ControllerBase
{
    /// <summary>Lists all spots, optionally filtered by tag and/or best time of day.</summary>
    [HttpGet]
    [ProducesResponseType<List<PhotoSpotResponse>>(StatusCodes.Status200OK)]
    public async Task<ActionResult<List<PhotoSpotResponse>>> GetAll([FromQuery] PhotoSpotQuery query, CancellationToken ct) =>
        Ok(await spotService.GetAllAsync(query, ct));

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

    [Authorize]
    [HttpPut("{id:int}")]
    [ProducesResponseType<PhotoSpotResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<PhotoSpotResponse>> Update(int id, PhotoSpotRequest request, CancellationToken ct)
    {
        var (status, spot) = await spotService.UpdateAsync(id, request, User.GetUserId(), ct);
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
        var status = await spotService.DeleteAsync(id, User.GetUserId(), ct);
        return status switch
        {
            SpotOperationStatus.NotFound => NotFound(),
            SpotOperationStatus.Forbidden => Forbid(),
            _ => NoContent(),
        };
    }
}
