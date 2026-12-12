namespace GoldenSpot.Api.Data;

/// <summary>
/// Keeps the seed photos (<c>wwwroot/uploads/seed-NN.jpg</c> / <c>seed-eu-NNN.jpg</c>) on disk.
/// On hosts with an ephemeral disk (Render free tier, Railway without a volume) the files vanish on
/// every restart while the database still points at them, so a missing file is downloaded again from
/// its Wikimedia Commons source:
/// <list type="bullet">
/// <item>on demand, by the middleware in Program.cs, when a client asks for it (the request waits),</item>
/// <item>and for all of them in the background at startup (<see cref="DbSeeder.StoreSeedPhotosLocallyAsync"/>).</item>
/// </list>
/// Downloads run one at a time with a short pause, because Wikimedia answers bursts with 429.
/// Photos uploaded by users can't be restored this way (they have no other copy).
/// </summary>
public sealed class SeedPhotoStore(IWebHostEnvironment environment, IHttpClientFactory httpClientFactory, ILogger<SeedPhotoStore> logger)
{
    public const string HttpClientName = "seed-photos";

    /// <summary>Wikimedia asks automated clients for a descriptive User-Agent.</summary>
    public const string UserAgent = "GoldenSpotSeeder/1.1 (GoldenSpot photo-spot app; seed photo cache)";

    private static readonly TimeSpan MinGapBetweenDownloads = TimeSpan.FromSeconds(0.5);

    private readonly Dictionary<string, string> _sourceByFile = DbSeeder.SeedPhotoFiles
        .GroupBy(p => p.FileName)
        .ToDictionary(g => g.Key, g => g.First().RemoteUrl, StringComparer.OrdinalIgnoreCase);

    private readonly SemaphoreSlim _downloadLock = new(1, 1);
    private DateTime _lastDownloadUtc = DateTime.MinValue;

    private string UploadsDirectory => Path.Combine(environment.WebRootPath, "uploads");

    public bool IsSeedFile(string fileName) => _sourceByFile.ContainsKey(fileName);

    public bool Exists(string fileName) => File.Exists(Path.Combine(UploadsDirectory, fileName));

    /// <summary>
    /// Makes sure the seed photo <paramref name="fileName"/> is on disk, downloading it if needed.
    /// Returns false (and logs) when it isn't a seed file or the download failed. <paramref name="patient"/>
    /// (background) retries longer on 429/5xx than a client request, which shouldn't wait that long.
    /// </summary>
    public async Task<bool> EnsureAsync(string fileName, bool patient, CancellationToken ct = default)
    {
        if (!_sourceByFile.TryGetValue(fileName, out var url))
            return false;
        if (Exists(fileName))
            return true;

        await _downloadLock.WaitAsync(ct);
        try
        {
            if (Exists(fileName)) // another request got it meanwhile
                return true;

            var gap = _lastDownloadUtc + MinGapBetweenDownloads - DateTime.UtcNow;
            if (gap > TimeSpan.Zero)
                await Task.Delay(gap, ct);

            var ok = await DownloadAsync(url, fileName, patient ? 4 : 2, ct);
            _lastDownloadUtc = DateTime.UtcNow;
            return ok;
        }
        finally
        {
            _downloadLock.Release();
        }
    }

    /// <summary>Downloads a JPEG, retrying on 429/5xx. Writes to a temp file first, so no one is served half a file.</summary>
    private async Task<bool> DownloadAsync(string url, string fileName, int attempts, CancellationToken ct)
    {
        var http = httpClientFactory.CreateClient(HttpClientName);
        for (var attempt = 1; attempt <= attempts; attempt++)
        {
            try
            {
                using var response = await http.GetAsync(url, ct);
                var status = (int)response.StatusCode;
                if (status == 429 || status >= 500)
                {
                    var wait = response.Headers.RetryAfter?.Delta ?? TimeSpan.FromSeconds(3 * attempt);
                    var max = TimeSpan.FromSeconds(attempts > 2 ? 30 : 5);
                    logger.LogDebug("Seed photo {File}: HTTP {Status}, retrying in {Wait}", fileName, status, wait);
                    if (attempt < attempts)
                        await Task.Delay(wait < max ? wait : max, ct);
                    continue;
                }
                if (!response.IsSuccessStatusCode)
                {
                    logger.LogWarning("Seed photo {File} ({Url}): HTTP {Status}", fileName, url, status);
                    return false;
                }

                var bytes = await response.Content.ReadAsByteArrayAsync(ct);
                if (bytes.Length < 3 || bytes[0] != 0xFF || bytes[1] != 0xD8 || bytes[2] != 0xFF)
                {
                    logger.LogWarning("Seed photo {File} ({Url}): response is not a JPEG", fileName, url);
                    return false;
                }

                Directory.CreateDirectory(UploadsDirectory);
                var path = Path.Combine(UploadsDirectory, fileName);
                var temp = path + ".part";
                await File.WriteAllBytesAsync(temp, bytes, ct);
                File.Move(temp, path, overwrite: true);
                return true;
            }
            catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException && !ct.IsCancellationRequested)
            {
                logger.LogDebug(ex, "Seed photo {File}: attempt {Attempt} failed", fileName, attempt);
                if (attempt < attempts)
                    await Task.Delay(TimeSpan.FromSeconds(2 * attempt), ct);
            }
        }

        logger.LogWarning("Seed photo {File} ({Url}): giving up after {Attempts} attempts", fileName, url, attempts);
        return false;
    }
}
