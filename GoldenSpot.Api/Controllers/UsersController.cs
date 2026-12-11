using GoldenSpot.Api.DTOs;
using GoldenSpot.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace GoldenSpot.Api.Controllers;

/// <summary>Public user profiles, e.g. the author of a spot. No login needed and no private data returned.</summary>
[ApiController]
[Route("api/users")]
[Produces("application/json")]
public class UsersController(IProfileService profileService) : ControllerBase
{
    /// <summary>Username, join date, spot statistics and spots (newest first). Never includes the e-mail.</summary>
    [AllowAnonymous]
    [HttpGet("{id:int}")]
    [ProducesResponseType<PublicProfileResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<PublicProfileResponse>> Get(int id, CancellationToken ct)
    {
        var profile = await profileService.GetPublicAsync(id, ct);
        return profile is null
            ? Problem("Nie znaleziono użytkownika.", statusCode: StatusCodes.Status404NotFound)
            : Ok(profile);
    }
}
