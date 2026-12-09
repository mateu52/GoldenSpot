using System.ComponentModel.DataAnnotations;
using System.Text.RegularExpressions;

namespace GoldenSpot.Api.Validation;

/// <summary>
/// Accepts an absolute http(s) URL or a relative path to a photo uploaded through
/// <c>POST /api/spots/upload-image</c> (<c>/uploads/{name}.jpg|png|webp</c>). Null/empty is valid.
/// </summary>
[AttributeUsage(AttributeTargets.Property | AttributeTargets.Field | AttributeTargets.Parameter)]
public partial class ImageUrlAttribute() : ValidationAttribute("The {0} field must be an http(s) URL or an /uploads/ path.")
{
    [GeneratedRegex(@"^/uploads/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$", RegexOptions.IgnoreCase)]
    private static partial Regex UploadPath();

    public override bool IsValid(object? value) => value switch
    {
        null => true,
        string s when s.Length == 0 => true,
        string s when s.StartsWith('/') => UploadPath().IsMatch(s),
        string s => Uri.TryCreate(s, UriKind.Absolute, out var uri)
                    && (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps),
        _ => false,
    };
}
