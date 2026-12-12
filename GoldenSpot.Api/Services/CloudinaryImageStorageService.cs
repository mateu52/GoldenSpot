using System.Text.RegularExpressions;
using CloudinaryDotNet;
using CloudinaryDotNet.Actions;
using GoldenSpot.Api.Options;
using Microsoft.Extensions.Options;

namespace GoldenSpot.Api.Services;

/// <summary>
/// Stores uploaded spot photos in Cloudinary (folder <see cref="CloudinaryOptions.Folder"/>), so they survive
/// restarts of hosts with an ephemeral disk (Render free tier). ImageUrl gets the full
/// <c>https://res.cloudinary.com/{cloud}/image/upload/f_auto,q_auto/v…/goldenspot/spots/….jpg</c> URL:
/// <c>f_auto,q_auto</c> lets Cloudinary pick the format and quality per device. Uploads larger than
/// <see cref="MaxStoredSide"/> px are scaled down on the way in. Local <c>/uploads/...</c> files (older
/// uploads) are still deleted from disk through <see cref="LocalImageStorageService"/>.
/// </summary>
public partial class CloudinaryImageStorageService(
    Cloudinary cloudinary,
    IOptions<CloudinaryOptions> options,
    LocalImageStorageService local,
    ILogger<CloudinaryImageStorageService> logger) : IImageStorageService
{
    private const int MaxStoredSide = 2560;
    private const string DeliveryTransformation = "f_auto,q_auto";

    private readonly CloudinaryOptions _options = options.Value;

    public async Task<ImageUploadResult> SaveAsync(IFormFile file, CancellationToken ct)
    {
        var (error, extension) = await ImageFiles.Validate(file, ct);
        if (error != ImageUploadError.None)
            return new(error);

        await using var stream = file.OpenReadStream();
        var upload = new ImageUploadParams
        {
            File = new FileDescription($"{Guid.NewGuid():N}{extension}", stream),
            Folder = _options.Folder,
            UseFilename = false,
            UniqueFilename = true,
            Overwrite = false,
            Transformation = new Transformation().Width(MaxStoredSide).Height(MaxStoredSide).Crop("limit"),
        };
        var result = await cloudinary.UploadAsync(upload, ct);
        if (result.Error is not null || result.SecureUrl is null)
            throw new InvalidOperationException($"Cloudinary upload failed: {result.Error?.Message ?? "no URL returned"}");

        var url = result.SecureUrl.ToString().Replace("/image/upload/", $"/image/upload/{DeliveryTransformation}/");
        logger.LogInformation("Stored uploaded image in Cloudinary as {PublicId} ({Bytes} bytes)", result.PublicId, file.Length);
        return new(ImageUploadError.None, url);
    }

    public async Task DeleteAsync(string? imageUrl)
    {
        if (LocalImageStorageService.IsLocalUrl(imageUrl))
        {
            await local.DeleteAsync(imageUrl);
            return;
        }

        var publicId = PublicIdOf(imageUrl, _options.CloudName!, _options.Folder);
        if (publicId is null)
            return; // not ours (remote photo, another Cloudinary account or folder)

        try
        {
            var result = await cloudinary.DestroyAsync(new DeletionParams(publicId) { ResourceType = ResourceType.Image, Invalidate = true });
            if (result.Error is not null)
                logger.LogWarning("Could not delete Cloudinary image {PublicId}: {Error}", publicId, result.Error.Message);
            else
                logger.LogInformation("Deleted Cloudinary image {PublicId} ({Result})", publicId, result.Result);
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Could not delete Cloudinary image {PublicId}", publicId);
        }
    }

    /// <summary>
    /// The public id of an image in our Cloudinary account and folder, from its delivery URL
    /// (<c>https://res.cloudinary.com/{cloud}/image/upload/[transformations/][v123/]{folder}/{id}.{ext}</c>),
    /// or null for any other URL.
    /// </summary>
    public static string? PublicIdOf(string? imageUrl, string cloudName, string folder)
    {
        if (!Uri.TryCreate(imageUrl, UriKind.Absolute, out var uri)
            || !uri.Host.Equals("res.cloudinary.com", StringComparison.OrdinalIgnoreCase))
            return null;

        var segments = uri.AbsolutePath.Split('/', StringSplitOptions.RemoveEmptyEntries)
            .Select(Uri.UnescapeDataString)
            .ToList();
        // {cloud}/image/upload/...
        if (segments.Count < 4 || segments[0] != cloudName || segments[1] != "image" || segments[2] != "upload")
            return null;

        var rest = segments.Skip(3).ToList();
        var version = rest.FindIndex(s => VersionSegment().IsMatch(s));
        rest = version >= 0 ? rest.Skip(version + 1).ToList() : rest.SkipWhile(s => TransformationSegment().IsMatch(s)).ToList();
        if (rest.Count == 0)
            return null;

        var last = rest[^1];
        var dot = last.LastIndexOf('.');
        rest[^1] = dot > 0 ? last[..dot] : last;
        var publicId = string.Join('/', rest);

        return publicId.StartsWith(folder.TrimEnd('/') + "/", StringComparison.Ordinal) ? publicId : null;
    }

    [GeneratedRegex(@"^v\d+$")]
    private static partial Regex VersionSegment();

    /// <summary>A transformation segment such as <c>f_auto,q_auto</c> or <c>c_limit,w_2560</c>.</summary>
    [GeneratedRegex(@"^[a-z]{1,3}_[^,/]+(,[a-z]{1,3}_[^,/]+)*$")]
    private static partial Regex TransformationSegment();
}
