using GoldenSpot.Api.DTOs;
using GoldenSpot.Api.Services;
using Microsoft.AspNetCore.Mvc;

namespace GoldenSpot.Api.Controllers;

[ApiController]
[Route("api/auth")]
[Produces("application/json")]
public class AuthController(IAuthService authService) : ControllerBase
{
    [HttpPost("register")]
    [ProducesResponseType<AuthResponse>(StatusCodes.Status201Created)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<AuthResponse>> Register(RegisterRequest request, CancellationToken ct)
    {
        var (response, error) = await authService.RegisterAsync(request, ct);

        return error switch
        {
            RegisterError.EmailTaken => Problem("Email is already registered.", statusCode: StatusCodes.Status409Conflict),
            RegisterError.UsernameTaken => Problem("Username is already taken.", statusCode: StatusCodes.Status409Conflict),
            _ => StatusCode(StatusCodes.Status201Created, response),
        };
    }

    [HttpPost("login")]
    [ProducesResponseType<AuthResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    public async Task<ActionResult<AuthResponse>> Login(LoginRequest request, CancellationToken ct)
    {
        var response = await authService.LoginAsync(request, ct);
        return response is null
            ? Problem("Invalid email or password.", statusCode: StatusCodes.Status401Unauthorized)
            : Ok(response);
    }
}
