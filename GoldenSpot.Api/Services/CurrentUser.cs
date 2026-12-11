using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;

namespace GoldenSpot.Api.Services;

/// <summary>
/// The caller of the current request, also on public endpoints: the JwtBearer scheme authenticates any
/// request that carries a valid token, so e.g. <c>IsLikedByMe</c> works without [Authorize]. An invalid or
/// expired token there just means "guest" (no 401).
/// </summary>
public interface ICurrentUser
{
    /// <summary>The logged-in user's id, or null for a guest.</summary>
    int? UserId { get; }
}

public class CurrentUser(IHttpContextAccessor accessor) : ICurrentUser
{
    public int? UserId =>
        accessor.HttpContext?.User is { Identity.IsAuthenticated: true } user &&
        int.TryParse(user.FindFirstValue(JwtRegisteredClaimNames.Sub), out var id)
            ? id
            : null;
}
