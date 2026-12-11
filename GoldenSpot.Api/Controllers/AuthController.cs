using GoldenSpot.Api.DTOs;
using GoldenSpot.Api.Extensions;
using GoldenSpot.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace GoldenSpot.Api.Controllers;

[ApiController]
[Route("api/auth")]
[Produces("application/json")]
public class AuthController(IAuthService authService) : ControllerBase
{
    /// <summary>
    /// Creates an account and logs it in. A taken e-mail or username returns 409 with the error under
    /// <c>errors.Email</c> / <c>errors.Username</c>, like a 400 validation error, so clients can show it at the field.
    /// </summary>
    [HttpPost("register")]
    [ProducesResponseType<AuthResponse>(StatusCodes.Status201Created)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<AuthResponse>> Register(RegisterRequest request, CancellationToken ct)
    {
        var (response, error) = await authService.RegisterAsync(request, ct);

        switch (error)
        {
            case RegisterError.EmailTaken:
                ModelState.AddModelError(nameof(RegisterRequest.Email), "Ten adres e-mail jest już zarejestrowany.");
                return ValidationProblem(statusCode: StatusCodes.Status409Conflict, modelStateDictionary: ModelState);
            case RegisterError.UsernameTaken:
                ModelState.AddModelError(nameof(RegisterRequest.Username), "Ta nazwa użytkownika jest już zajęta.");
                return ValidationProblem(statusCode: StatusCodes.Status409Conflict, modelStateDictionary: ModelState);
            default:
                return StatusCode(StatusCodes.Status201Created, response);
        }
    }

    [HttpPost("login")]
    [ProducesResponseType<AuthResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    public async Task<ActionResult<AuthResponse>> Login(LoginRequest request, CancellationToken ct)
    {
        var response = await authService.LoginAsync(request, ct);
        return response is null
            ? Problem("Nieprawidłowy e-mail lub hasło.", statusCode: StatusCodes.Status401Unauthorized)
            : Ok(response);
    }

    /// <summary>
    /// The logged-in user. Clients call it at startup to check that a stored token still works and to
    /// refresh <c>isAdmin</c>. 401 when the token is missing, invalid or expired; 404 when the account was deleted.
    /// </summary>
    [Authorize]
    [HttpGet("me")]
    [ProducesResponseType<UserResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<UserResponse>> Me(CancellationToken ct)
    {
        var user = await authService.GetCurrentUserAsync(User.GetUserId(), ct);
        return user is null
            ? Problem("Konto nie istnieje.", statusCode: StatusCodes.Status404NotFound)
            : Ok(user);
    }
}
