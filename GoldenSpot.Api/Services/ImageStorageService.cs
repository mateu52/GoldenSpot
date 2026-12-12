namespace GoldenSpot.Api.Services;

public enum ImageUploadError
{
    None,
    Empty,
    TooLarge,
    UnsupportedType,
}

public record ImageUploadResult(ImageUploadError Error, string? ImageUrl = null);

public interface IImageStorageService
{
    Task<ImageUploadResult> SaveAsync(IFormFile file, CancellationToken ct);

    /// <summary>
    /// Deletes a photo stored by <see cref="SaveAsync"/>, given its <c>/uploads/...</c> URL. Other URLs
    /// (e.g. remote seed photos) and the local seed photos (<c>seed-*</c>) are ignored. Never throws: a failure is only logged.
    /// </summary>
    void Delete(string? imageUrl);
}

/// <summary>
/// Stores uploaded spot photos in <c>wwwroot/uploads</c> under a random GUID name and returns the
/// relative URL (<c>/uploads/{guid}.{ext}</c>) served by the static files middleware.
/// </summary>
public class ImageStorageService(IWebHostEnvironment env, ILogger<ImageStorageService> logger) : IImageStorageService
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

    public async Task<ImageUploadResult> SaveAsync(IFormFile file, CancellationToken ct)
    {
        if (file.Length == 0)
            return new(ImageUploadError.Empty);
        if (file.Length > MaxFileBytes)
            return new(ImageUploadError.TooLarge);

        var extension = Path.GetExtension(file.FileName);
        if (!AllowedExtensions.TryGetValue(extension, out var savedExtension))
            return new(ImageUploadError.UnsupportedType);

        // Don't trust the name or Content-Type: the file's first bytes must match the extension.
        var header = new byte[12];
        await using (var peek = file.OpenReadStream())
        {
            var read = await peek.ReadAtLeastAsync(header, header.Length, throwOnEndOfStream: false, ct);
            if (DetectExtension(header.AsSpan(0, read)) != savedExtension)
                return new(ImageUploadError.UnsupportedType);
        }

        var directory = Path.Combine(env.WebRootPath, UploadsFolder);
        Directory.CreateDirectory(directory);
        var fileName = $"{Guid.NewGuid():N}{savedExtension}";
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
        return new(ImageUploadError.None, $"/{UploadsFolder}/{fileName}");
    }

    public void Delete(string? imageUrl)
    {
        const string prefix = $"/{UploadsFolder}/";
        if (imageUrl is null || !imageUrl.StartsWith(prefix, StringComparison.Ordinal))
            return;

        // Only a bare file name inside uploads/, never a path that could point elsewhere.
        var fileName = imageUrl[prefix.Length..];
        if (fileName.Length == 0 || fileName != Path.GetFileName(fileName) || fileName.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0)
            return;
        // Seed photos (seed-NN.jpg / seed-eu-NNN.jpg) belong to the sample data, not to whoever deletes a spot or an account.
        if (fileName.StartsWith("seed-", StringComparison.OrdinalIgnoreCase))
            return;

        try
        {
            File.Delete(Path.Combine(env.WebRootPath, UploadsFolder, fileName));
            logger.LogInformation("Deleted replaced image {FileName}", fileName);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            logger.LogWarning(ex, "Could not delete replaced image {FileName}", fileName);
        }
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
