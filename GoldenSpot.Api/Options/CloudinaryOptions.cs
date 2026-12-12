namespace GoldenSpot.Api.Options;

/// <summary>
/// Cloudinary account for user-uploaded spot photos (durable storage, unlike an ephemeral container disk).
/// When CloudName, ApiKey and ApiSecret are all set (e.g. <c>Cloudinary__CloudName</c>, <c>Cloudinary__ApiKey</c>,
/// <c>Cloudinary__ApiSecret</c>), new photos go to Cloudinary; otherwise they are stored in <c>wwwroot/uploads</c>.
/// Never commit the secret: use appsettings.Development.json (gitignored) or environment variables.
/// </summary>
public class CloudinaryOptions
{
    public const string SectionName = "Cloudinary";

    public string? CloudName { get; set; }
    public string? ApiKey { get; set; }
    public string? ApiSecret { get; set; }

    /// <summary>Folder (public id prefix) of uploaded photos. Only assets under it are ever deleted.</summary>
    public string Folder { get; set; } = "goldenspot/spots";

    public bool IsConfigured =>
        !string.IsNullOrWhiteSpace(CloudName) && !string.IsNullOrWhiteSpace(ApiKey) && !string.IsNullOrWhiteSpace(ApiSecret);
}
