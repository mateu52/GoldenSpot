using GoldenSpot.Api.DTOs;
using GoldenSpot.Api.Services;
using Microsoft.AspNetCore.Mvc;

namespace GoldenSpot.Api.Controllers;

[ApiController]
[Route("api/tags")]
[Produces("application/json")]
public class TagsController(IPhotoSpotService spotService) : ControllerBase
{
    /// <summary>Tags used by at least one spot, most used first (the tag chips of the spot filters).</summary>
    [HttpGet("popular")]
    [ProducesResponseType<List<TagCountResponse>>(StatusCodes.Status200OK)]
    public async Task<ActionResult<List<TagCountResponse>>> GetPopular([FromQuery] int limit = 12, CancellationToken ct = default) =>
        Ok(await spotService.GetPopularTagsAsync(Math.Clamp(limit, 1, 50), ct));
}
