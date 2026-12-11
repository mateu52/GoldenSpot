namespace GoldenSpot.Api.Options;

/// <summary>
/// Users whose e-mail is listed here get the "admin" role in their JWT (see <c>TokenService</c>).
/// Admins may change the photo of any spot. Set it e.g. with <c>Admin__Emails__0=me@example.com</c>.
/// </summary>
public class AdminOptions
{
    public const string SectionName = "Admin";
    public const string Role = "admin";

    public string[] Emails { get; set; } = [];

    public bool IsAdmin(string email) =>
        Emails.Any(e => string.Equals(e.Trim(), email, StringComparison.OrdinalIgnoreCase));
}
