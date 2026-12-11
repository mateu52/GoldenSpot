using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using GoldenSpot.Api.Options;

namespace GoldenSpot.Api.Extensions;

public static class ClaimsPrincipalExtensions
{
    /// <summary>
    /// Reads the user id from the JWT "sub" claim. Inbound claim mapping is disabled in
    /// Program.cs, so the claim keeps its JWT name instead of ClaimTypes.NameIdentifier.
    /// </summary>
    public static int GetUserId(this ClaimsPrincipal user)
    {
        var sub = user.FindFirstValue(JwtRegisteredClaimNames.Sub);
        return int.TryParse(sub, out var id)
            ? id
            : throw new InvalidOperationException("Authenticated user has no valid 'sub' claim.");
    }

    /// <summary>True when the token carries the admin role (granted from the <c>Admin:Emails</c> setting).</summary>
    public static bool IsAdmin(this ClaimsPrincipal user) => user.IsInRole(AdminOptions.Role);
}
