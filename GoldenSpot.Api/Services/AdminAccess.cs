using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using GoldenSpot.Api.Options;
using Microsoft.AspNetCore.Authorization;
using Microsoft.Extensions.Options;

namespace GoldenSpot.Api.Services;

/// <summary>
/// Who is an admin, checked against the current <c>Admin:Emails</c> setting on every call (IOptionsMonitor,
/// so editing appsettings takes effect without a restart). Never trust the "role" claim in a token for this:
/// tokens live 30 days and would keep admin rights after an e-mail is removed from the list.
/// </summary>
public interface IAdminAccess
{
    bool IsAdmin(string email);

    /// <summary>Admin check for the caller, by the token's "email" claim (e-mails can't be changed in the app).</summary>
    bool IsAdmin(ClaimsPrincipal user);

    /// <summary>Admin e-mails trimmed and lower-cased like <c>User.Email</c>, for use inside EF queries.</summary>
    IReadOnlyList<string> NormalizedEmails { get; }
}

public class AdminAccess(IOptionsMonitor<AdminOptions> options) : IAdminAccess
{
    public IReadOnlyList<string> NormalizedEmails =>
        options.CurrentValue.Emails
            .Where(e => !string.IsNullOrWhiteSpace(e))
            .Select(e => e.Trim().ToLowerInvariant())
            .Distinct()
            .ToList();

    public bool IsAdmin(string email) => NormalizedEmails.Contains(email.Trim().ToLowerInvariant());

    public bool IsAdmin(ClaimsPrincipal user) =>
        user.FindFirstValue(JwtRegisteredClaimNames.Email) is { } email && IsAdmin(email);
}

/// <summary>Requirement of the "Admin" authorization policy (see Program.cs).</summary>
public class AdminRequirement : IAuthorizationRequirement
{
    public const string PolicyName = "Admin";
}

public class AdminRequirementHandler(IAdminAccess admins) : AuthorizationHandler<AdminRequirement>
{
    protected override Task HandleRequirementAsync(AuthorizationHandlerContext context, AdminRequirement requirement)
    {
        if (admins.IsAdmin(context.User))
            context.Succeed(requirement);
        return Task.CompletedTask;
    }
}
