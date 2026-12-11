using GoldenSpot.Api.DTOs;
using GoldenSpot.Api.Extensions;
using GoldenSpot.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace GoldenSpot.Api.Controllers;

/// <summary>
/// Admin panel: user accounts. Only for admins (policy checks the current Admin:Emails; others get 403).
/// </summary>
[Authorize(Policy = AdminRequirement.PolicyName)]
[ApiController]
[Route("api/admin/users")]
[Produces("application/json")]
public class AdminUsersController(IAdminUserService adminUsers) : ControllerBase
{
    /// <summary>All accounts sorted by username; <c>q</c> filters by username or e-mail.</summary>
    [HttpGet]
    [ProducesResponseType<List<AdminUserResponse>>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<ActionResult<List<AdminUserResponse>>> GetAll([FromQuery] string? q, CancellationToken ct) =>
        Ok(await adminUsers.GetUsersAsync(q, ct));

    /// <summary>
    /// Deletes a regular account with its spots and uploaded photos. 400 for your own account or another
    /// admin's; 404 if the account doesn't exist.
    /// </summary>
    [HttpDelete("{id:int}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Delete(int id, CancellationToken ct)
    {
        var result = await adminUsers.DeleteUserAsync(id, User.GetUserId(), ct);
        return result switch
        {
            AdminDeleteUserResult.NotFound => Problem("Nie znaleziono użytkownika.", statusCode: StatusCodes.Status404NotFound),
            AdminDeleteUserResult.Self => Problem("Nie możesz usunąć własnego konta.", statusCode: StatusCodes.Status400BadRequest),
            AdminDeleteUserResult.TargetIsAdmin => Problem("Nie można usunąć konta administratora.", statusCode: StatusCodes.Status400BadRequest),
            _ => NoContent(),
        };
    }
}
