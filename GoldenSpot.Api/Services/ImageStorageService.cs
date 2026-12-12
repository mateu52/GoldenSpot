namespace GoldenSpot.Api.Services;

public enum ImageUploadError
{
    None,
    Empty,
    TooLarge,
    UnsupportedType,
}

public record ImageUploadResult(ImageUploadError Error, string? ImageUrl = null);

/// <summary>
/// Where user-uploaded spot photos live: <see cref="CloudinaryImageStorageService"/> when Cloudinary is
/// configured (<c>Cloudinary:*</c>), otherwise <see cref="LocalImageStorageService"/> (<c>wwwroot/uploads</c>).
/// </summary>
public interface IImageStorageService
{
    /// <summary>Validates (<see cref="ImageFiles.Validate"/>) and stores a photo; returns the URL to put in ImageUrl.</summary>
    Task<ImageUploadResult> SaveAsync(IFormFile file, CancellationToken ct);

    /// <summary>
    /// Deletes a photo stored by this API, given its ImageUrl: a local <c>/uploads/...</c> file or an asset in our
    /// Cloudinary folder. Other URLs (remote photos, other Cloudinary accounts) and the seed photos (<c>seed-*</c>)
    /// are ignored. Never throws: a failure is only logged.
    /// </summary>
    Task DeleteAsync(string? imageUrl);
}

/// <summary>Upload rules shared by every storage: size, allowed extensions and the file's real type.</summary>
public static class ImageFiles
{
    public const string UploadsFolder = "uploads";
    public const long MaxFileBytes = 10 * 1024 * 1024;

    /// <summary>Allowed extensions mapped to the extension the file is saved with.</summary>
    private static readonly Dictionary<string, string> AllowedExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        [".jpg"] = ".jpg",
        [".jpeg"] = ".jpg",
        [".png"] = ".png",
        [".webp"] = ".webp",
    };

    /// <summary>
    /// Checks the size and the extension, and that the first bytes match it (the name and Content-Type
    /// aren't trusted). Returns the extension to store the file with.
    /// </summary>
    public static async Task<(ImageUploadError Error, string? Extension)> Validate(IFormFile file, CancellationToken ct)
    {
        if (file.Length == 0)
            return (ImageUploadError.Empty, null);
        if (file.Length > MaxFileBytes)
            return (ImageUploadError.TooLarge, null);

        if (!AllowedExtensions.TryGetValue(Path.GetExtension(file.FileName), out var extension))
            return (ImageUploadError.UnsupportedType, null);

        var header = new byte[12];
        await using var peek = file.OpenReadStream();
        var read = await peek.ReadAtLeastAsync(header, header.Length, throwOnEndOfStream: false, ct);
        return DetectExtension(header.AsSpan(0, read)) == extension
            ? (ImageUploadError.None, extension)
            : (ImageUploadError.UnsupportedType, null);
    }

    private static string? DetectExtension(ReadOnlySpan<byte> h)
    {
        if (h.Length >= 3 && h[0] == 0xFF && h[1] == 0xD8 && h[2] == 0xFF)
            return ".jpg";
        if (h.Length >= 8 && h[..8].SequenceEqual(new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A }))
            return ".png";
        if (h.Length >= 12 && h[..4].SequenceEqual("RIFF"u8) && h[8..12].SequenceEqual("WEBP"u8))
            return ".webp";
        return null;
    }
}

/// <summary>
/// Stores uploaded spot photos in <c>wwwroot/uploads</c> under a random GUID name and returns the
/// relative URL (<c>/uploads/{guid}.{ext}</c>) served by the static files middleware. Used when Cloudinary
/// isn't configured; also deletes legacy local files when it is.
/// </summary>
public class LocalImageStorageService(IWebHostEnvironment env, ILogger<LocalImageStorageService> logger) : IImageStorageService
{
    private const string Prefix = $"/{ImageFiles.UploadsFolder}/";

    public async Task<ImageUploadResult> SaveAsync(IFormFile file, CancellationToken ct)
    {
        var (error, extension) = await ImageFiles.Validate(file, ct);
        if (error != ImageUploadError.None)
            return new(error);

        var directory = Path.Combine(env.WebRootPath, ImageFiles.UploadsFolder);
        Directory.CreateDirectory(directory);
        var fileName = $"{Guid.NewGuid():N}{extension}";
        var path = Path.Combine(directory, fileName);

        try
        {
            await using var target = new FileStream(path, FileMode.CreateNew, FileAccess.Write, FileShare.None, 81920, useAsync: true);
            await file.CopyToAsync(target, ct);
        }
        catch
        {
            File.Delete(path); // don't leave a half-written file behind
            throw;
        }

        logger.LogInformation("Stored uploaded image {FileName} ({Bytes} bytes)", fileName, file.Length);
        return new(ImageUploadError.None, Prefix + fileName);
    }

    public static bool IsLocalUrl(string? imageUrl) => imageUrl?.StartsWith(Prefix, StringComparison.Ordinal) == true;

    public Task DeleteAsync(string? imageUrl)
    {
        if (!IsLocalUrl(imageUrl))
            return Task.CompletedTask;

        // Only a bare file name inside uploads/, never a path that could point elsewhere.
        var fileName = imageUrl![Prefix.Length..];
        if (fileName.Length == 0 || fileName != Path.GetFileName(fileName) || fileName.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0)
            return Task.CompletedTask;
        // Seed photos (seed-NN.jpg / seed-eu-NNN.jpg) belong to the sample data, not to whoever deletes a spot or an account.
        if (fileName.StartsWith("seed-", StringComparison.OrdinalIgnoreCase))
            return Task.CompletedTask;

        try
        {
            File.Delete(Path.Combine(env.WebRootPath, ImageFiles.UploadsFolder, fileName));
            logger.LogInformation("Deleted image {FileName}", fileName);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            logger.LogWarning(ex, "Could not delete image {FileName}", fileName);
        }
        return Task.CompletedTask;
    }
}
