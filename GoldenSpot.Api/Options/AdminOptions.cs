namespace GoldenSpot.Api.Options;

/// <summary>
/// Users whose e-mail is listed here are admins: they may edit, delete and change the photo of any spot,
/// and use the admin panel (/api/admin). Checked live through <c>IAdminAccess</c>.
/// Set it e.g. with <c>Admin__Emails__0=me@example.com</c>.
/// </summary>
public class AdminOptions
{
    public const string SectionName = "Admin";
    /// <summary>Informational "role" claim value in issued tokens; authorization never relies on it.</summary>
    public const string Role = "admin";

    public string[] Emails { get; set; } = [];
}
