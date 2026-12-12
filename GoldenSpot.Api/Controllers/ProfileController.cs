using GoldenSpot.Api.DTOs;
using GoldenSpot.Api.Extensions;
using GoldenSpot.Api.Services;
using GoldenSpot.Api.Validation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace GoldenSpot.Api.Controllers;

/// <summary>
/// The logged-in user's profile. Field errors come back as ValidationProblemDetails (400/409) under
/// <c>errors.&lt;Field&gt;</c>. A wrong current password is a 400, not a 401, because a 401 means
/// "your session is invalid" to clients.
/// </summary>
[Authorize]
[ApiController]
[Route("api/profile")]
[Produces("application/json")]
public class ProfileController(IProfileService profileService) : ControllerBase
{
    /// <summary>User data, join date and statistics of the user's spots.</summary>
    [HttpGet]
    [ProducesResponseType<ProfileResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<ProfileResponse>> Get(CancellationToken ct)
    {
        var profile = await profileService.GetAsync(User.GetUserId(), ct);
        return profile is null ? AccountNotFound() : Ok(profile);
    }

    /// <summary>Changes the username and returns a new token (the username is in the JWT).</summary>
    [HttpPut("username")]
    [ProducesResponseType<AuthResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<AuthResponse>> UpdateUsername(UpdateUsernameRequest request, CancellationToken ct)
    {
        var (response, error) = await profileService.ChangeUsernameAsync(User.GetUserId(), request.Username, ct);
        return error switch
        {
            ProfileError.NotFound => AccountNotFound(),
            ProfileError.UsernameTaken => FieldProblem(nameof(request.Username), AuthRules.UsernameTaken, StatusCodes.Status409Conflict),
            _ => Ok(response),
        };
    }

    /// <summary>
    /// Changes the password. All other sessions are logged out (their tokens get 401); the response carries
    /// a new token for this device.
    /// </summary>
    [HttpPut("password")]
    [ProducesResponseType<AuthResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    public async Task<ActionResult<AuthResponse>> ChangePassword(ChangePasswordRequest request, CancellationToken ct)
    {
        var (response, error) = await profileService.ChangePasswordAsync(
            User.GetUserId(), request.CurrentPassword, request.NewPassword, ct);
        return error switch
        {
            ProfileError.NotFound => AccountNotFound(),
            ProfileError.WrongPassword => FieldProblem(nameof(request.CurrentPassword), "Obecne hasło jest nieprawidłowe."),
            ProfileError.SamePassword => FieldProblem(nameof(request.NewPassword), "Nowe hasło musi się różnić od obecnego."),
            _ => Ok(response),
        };
    }

    /// <summary>
    /// Deletes the caller's own account for good, after checking the current password: their spots, likes,
    /// comments and uploaded photos go with it, and every token of the account gets 401 afterwards.
    /// </summary>
    [HttpDelete]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> DeleteAccount([FromBody] DeleteAccountRequest request, CancellationToken ct)
    {
        var error = await profileService.DeleteAccountAsync(User.GetUserId(), request.CurrentPassword, ct);
        return error switch
        {
            ProfileError.NotFound => AccountNotFound(),
            ProfileError.WrongPassword => FieldProblem(nameof(request.CurrentPassword), "Nieprawidłowe hasło."),
            _ => NoContent(),
        };
    }

    private ObjectResult AccountNotFound() => Problem("Konto nie istnieje.", statusCode: StatusCodes.Status404NotFound);

    private ActionResult FieldProblem(string field, string message, int statusCode = StatusCodes.Status400BadRequest)
    {
        ModelState.AddModelError(field, message);
        return ValidationProblem(statusCode: statusCode, modelStateDictionary: ModelState);
    }
}
