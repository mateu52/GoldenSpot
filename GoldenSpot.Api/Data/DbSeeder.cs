using System.Text.Json;
using System.Text.Json.Serialization;
using GoldenSpot.Api.Entities;
using Microsoft.EntityFrameworkCore;

namespace GoldenSpot.Api.Data;

/// <summary>
/// Sample data: the "explorer" user, 10 real photo spots in Poland (below) and
/// 100 iconic spots across Europe (<c>Data/SeedSpotsEurope.json</c>, embedded in the assembly).
/// Runs from Program.cs at every start in Development, and in other environments (e.g. Railway) when
/// <c>Seed:ExplorerPassword</c> is set:
/// <list type="bullet">
/// <item>explorer's password comes from the <c>Seed:ExplorerPassword</c> setting (appsettings.Development.json,
/// not in Git). Without it, a missing explorer account and its spots are not created,</item>
/// <item>explorer's seed spots (matched by title) with an empty ImageUrl get their photo,</item>
/// <item>while the PhotoSpots table has fewer than <see cref="MinSpotCount"/> rows, missing seed spots
/// are added (the user and tags are reused, spots already present are skipped),</item>
/// <item>the European spots are added once, in one transaction, while explorer has none of them; spots
/// deleted later (e.g. by an admin) don't come back,</item>
/// <item>explorer's spots that still point at the remote seed photo get a local copy in
/// <c>wwwroot/uploads/seed-NN.jpg</c> / <c>seed-eu-NNN.jpg</c> (see <see cref="StoreSeedPhotosLocallyAsync"/>,
/// which Program.cs runs in the background so the API starts at once).</item>
/// </list>
/// </summary>
public static class DbSeeder
{
    public const int MinSpotCount = 10;
    public const string ExplorerEmail = "explorer@goldenspot.pl";
    public const string ExplorerUsername = "explorer";

    /// <summary>Pause between two photo downloads, so Wikimedia doesn't start answering 429.</summary>
    private static readonly TimeSpan DownloadPause = TimeSpan.FromSeconds(1.5);

    private record SeedSpot(
        string Title,
        string Description,
        double Latitude,
        double Longitude,
        TimeOfDay BestTimeOfDay,
        string CameraSettings,
        string[] Tags,
        string ImageUrl);

    /// <summary>
    /// Data/SeedSpotsEurope.json: coordinates and lead photo (1280 px Wikimedia Commons thumbnail) of each
    /// place's Wikipedia article; <c>source</c> is the Commons file page with author and license.
    /// </summary>
    private static readonly Lazy<SeedSpot[]> EuropeSpots = new(() =>
    {
        using var stream = typeof(DbSeeder).Assembly.GetManifestResourceStream("SeedSpotsEurope.json")
            ?? throw new InvalidOperationException("Embedded resource SeedSpotsEurope.json is missing");
        var options = new JsonSerializerOptions(JsonSerializerDefaults.Web) { Converters = { new JsonStringEnumConverter() } };
        return JsonSerializer.Deserialize<SeedSpot[]>(stream, options) ?? [];
    });

    /// <summary>Every seed spot with the local file its photo is stored in.</summary>
    private static IEnumerable<(SeedSpot Spot, string FileName)> SeedPhotos =>
        Spots.Select((s, i) => (s, $"seed-{i + 1:00}.jpg"))
            .Concat(EuropeSpots.Value.Select((s, i) => (s, $"seed-eu-{i + 1:000}.jpg")));

    // Coordinates point at the shooting position (pier, viewpoint, bank across the river), not
    // necessarily at the subject itself.
    // Photos: 1280 px thumbnails from Wikimedia Commons (free licenses; author and license on the
    // linked file page). They are downloaded once into wwwroot/uploads and served by the API, because
    // Wikimedia rate-limits hotlinked images (429), so phones often got no photo at all.
    private static readonly SeedSpot[] Spots =
    [
        new("Jezioro Paprocańskie – Molo",
            "Drewniane molo na północnym brzegu Paprocan w Tychach. Wieczorem słońce chowa się za lasem po drugiej stronie jeziora, a przy bezwietrznej pogodzie woda robi lustro. Dobre miejsce na długie naświetlanie z pomostem jako linią prowadzącą.",
            50.0858, 18.9890, TimeOfDay.Sunset,
            "16-35mm, f/11, ISO 100, filtr ND 1000x (30 s)",
            ["jezioro", "molo", "tychy", "śląsk", "długi czas"],
            // https://commons.wikimedia.org/wiki/File:Tychy-_Jezioro_Paprocany_-_panoramio.jpg
            "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/95/Tychy-_Jezioro_Paprocany_-_panoramio.jpg/1280px-Tychy-_Jezioro_Paprocany_-_panoramio.jpg"),
        new("Spodek i Strefa Kultury",
            "Spodek, NOSPR i Międzynarodowe Centrum Kongresowe z zielonym dachem. Najlepiej w niebieskiej godzinie, gdy zapala się podświetlenie Spodka, a niebo ma jeszcze kolor. Ciekawe ujęcia z dachu MCK i z ronda nad aleją Korfantego.",
            50.2661, 19.0253, TimeOfDay.BlueHour,
            "24mm, f/8, ISO 100, 4–8 s, statyw",
            ["katowice", "architektura", "miasto", "śląsk", "noc"],
            // https://commons.wikimedia.org/wiki/File:Katowice_-_Spodek_by_night.jpg
            "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d4/Katowice_-_Spodek_by_night.jpg/1280px-Katowice_-_Spodek_by_night.jpg"),
        new("Nikiszowiec",
            "Zabytkowe osiedle górnicze z czerwonej cegły, z kościołem św. Anny w środku. W złotej godzinie ceglane elewacje świecą na pomarańczowo. Warto szukać detali: okien z czerwonymi ramami, bram i podwórek.",
            50.2414, 19.0836, TimeOfDay.GoldenHourEvening,
            "35mm, f/5.6, ISO 200, 1/250 s",
            ["katowice", "architektura", "cegła", "śląsk", "ulica"],
            // https://commons.wikimedia.org/wiki/File:Osiedle_Nikiszowiec,_Katowice,001,_2021-3.jpg
            "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/46/Osiedle_Nikiszowiec%2C_Katowice%2C001%2C_2021-3.jpg/1280px-Osiedle_Nikiszowiec%2C_Katowice%2C001%2C_2021-3.jpg"),
        new("Pustynia Błędowska – punkt widokowy Dąbrówka",
            "Największy w Polsce obszar lotnych piasków. O świcie mgła leży nisko nad piaskiem, a niskie słońce wydobywa fakturę wydm. Weź teleobiektyw do kompresji planów i uważaj na piasek przy wymianie obiektywu.",
            50.3500, 19.5250, TimeOfDay.Sunrise,
            "70-200mm, f/8, ISO 100, 1/500 s",
            ["pustynia", "mgła", "krajobraz", "śląsk", "małopolska"],
            // https://commons.wikimedia.org/wiki/File:B%C5%82%C4%99d%C3%B3w_Desert_(5).jpg
            "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/64/B%C5%82%C4%99d%C3%B3w_Desert_%285%29.jpg/1280px-B%C5%82%C4%99d%C3%B3w_Desert_%285%29.jpg"),
        new("Zamek Ogrodzieniec",
            "Ruiny zamku na Szlaku Orlich Gniazd, zbudowane na wapiennych skałach Jury. Wieczorem zachodnie światło oświetla mury i skały, a od strony łąk widać całą sylwetkę zamku.",
            50.4531, 19.5536, TimeOfDay.GoldenHourEvening,
            "24-70mm, f/9, ISO 100, 1/125 s",
            ["zamek", "jura", "ruiny", "śląsk", "skały"],
            // https://commons.wikimedia.org/wiki/File:Ogrodzieniec_zamek_2.jpg
            "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/52/Ogrodzieniec_zamek_2.jpg/1280px-Ogrodzieniec_zamek_2.jpg"),
        new("Zamek w Mosznej",
            "Bajkowy zamek z 99 wieżyczkami w otoczeniu parku i stawów. Rano nad wodą unosi się mgła, a wschodnie światło pada na fasadę. Odbicie w stawie najlepiej łapać przy braku wiatru.",
            50.4389, 17.7656, TimeOfDay.GoldenHourMorning,
            "24mm, f/8, ISO 100, 1/60 s, filtr połówkowy",
            ["zamek", "opolskie", "odbicie", "mgła", "architektura"],
            // https://commons.wikimedia.org/wiki/File:Zamek_w_Mosznej_%C5%82adny.jpg
            "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d2/Zamek_w_Mosznej_%C5%82adny.jpg/1280px-Zamek_w_Mosznej_%C5%82adny.jpg"),
        new("Dolina Pięciu Stawów Polskich",
            "Polodowcowa dolina z pięcioma stawami w otoczeniu tatrzańskich szczytów. Przy schronisku można przenocować i wstać na wschód słońca, gdy pierwsze światło zapala szczyty nad Wielkim Stawem.",
            49.2132, 20.0486, TimeOfDay.Sunrise,
            "14-24mm, f/11, ISO 100, 1/30 s, bracketing",
            ["góry", "tatry", "jezioro", "krajobraz", "szlak"],
            // https://commons.wikimedia.org/wiki/File:Dolina_Pi%C4%99ciu_Staw%C3%B3w_Polskich,_Tatry,_20201010_0932_1783.jpg
            "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/82/Dolina_Pi%C4%99ciu_Staw%C3%B3w_Polskich%2C_Tatry%2C_20201010_0932_1783.jpg/1280px-Dolina_Pi%C4%99ciu_Staw%C3%B3w_Polskich%2C_Tatry%2C_20201010_0932_1783.jpg"),
        new("Molo w Sopocie",
            "Najdłuższe drewniane molo w Europie (ponad 500 m). Ustawione w stronę wschodzącego słońca, więc najlepiej przyjść o świcie, kiedy jest pusto. Długie naświetlanie wygładza Bałtyk.",
            54.4465, 18.5735, TimeOfDay.Sunrise,
            "16-35mm, f/11, ISO 50, 15 s, filtr ND",
            ["morze", "molo", "sopot", "bałtyk", "długi czas"],
            // https://commons.wikimedia.org/wiki/File:Muelle_de_Sopot,_Polonia,_2013-05-22,_DD_21.jpg
            "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/69/Muelle_de_Sopot%2C_Polonia%2C_2013-05-22%2C_DD_21.jpg/1280px-Muelle_de_Sopot%2C_Polonia%2C_2013-05-22%2C_DD_21.jpg"),
        new("Wawel z bulwarów wiślanych",
            "Widok na Wzgórze Wawelskie z brzegu Wisły po stronie Dębnik. W niebieskiej godzinie zamek i katedra są już podświetlone, a niebo nad Krakowem ma jeszcze kolor. Odbicie świateł w Wiśle daje dodatkowy plan.",
            50.0526, 19.9318, TimeOfDay.BlueHour,
            "24-70mm, f/8, ISO 100, 6 s, statyw",
            ["kraków", "zamek", "rzeka", "miasto", "noc"],
            // https://commons.wikimedia.org/wiki/File:Krakow_-_Wawel_from_Vistula_-_4.jpg
            "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/6f/Krakow_-_Wawel_from_Vistula_-_4.jpg/1280px-Krakow_-_Wawel_from_Vistula_-_4.jpg"),
        new("Zamek w Malborku znad Nogatu",
            "Największy ceglany zamek świata widziany z lewego brzegu Nogatu. Zachodzące słońce świeci prosto na mury od strony rzeki, a sylwetka zamku odbija się w wodzie.",
            54.0403, 19.0222, TimeOfDay.Sunset,
            "24-105mm, f/8, ISO 100, 1/60 s",
            ["zamek", "rzeka", "pomorze", "cegła", "odbicie"],
            // https://commons.wikimedia.org/wiki/File:Panorama_of_Malbork_Castle,_part_4.jpg
            "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/82/Panorama_of_Malbork_Castle%2C_part_4.jpg/1280px-Panorama_of_Malbork_Castle%2C_part_4.jpg"),
    ];

    /// <summary>Adds the sample user and spots (fast; the photos are stored by <see cref="StoreSeedPhotosLocallyAsync"/>).</summary>
    public static Task SeedAsync(AppDbContext db, ILogger logger, string? explorerPassword, CancellationToken ct = default) =>
        AddSpotsAndPhotoUrlsAsync(db, logger, explorerPassword, ct);

    private static async Task AddSpotsAndPhotoUrlsAsync(
        AppDbContext db, ILogger logger, string? explorerPassword, CancellationToken ct)
    {
        var explorer = await db.Users.FirstOrDefaultAsync(
            u => u.Email == ExplorerEmail || u.Username.ToLower() == ExplorerUsername, ct);

        // Explorer's spots, tracked, so photos can be filled in on spots seeded before they had any.
        var existing = explorer is null
            ? []
            : await db.PhotoSpots.Where(s => s.UserId == explorer.Id).ToListAsync(ct);
        var existingByTitle = existing.ToLookup(s => s.Title);

        var imagesFilled = 0;
        foreach (var (seed, _) in SeedPhotos)
        {
            foreach (var spot in existingByTitle[seed.Title].Where(s => string.IsNullOrWhiteSpace(s.ImageUrl)))
            {
                spot.ImageUrl = seed.ImageUrl;
                imagesFilled++;
            }
        }

        // Polish spots only while the database is (almost) empty; the European batch once.
        var spotCount = await db.PhotoSpots.CountAsync(ct);
        var toAdd = new List<SeedSpot>();
        if (spotCount < MinSpotCount)
            toAdd.AddRange(Spots);
        if (!EuropeSpots.Value.Any(s => existingByTitle.Contains(s.Title)))
            toAdd.AddRange(EuropeSpots.Value);
        toAdd.RemoveAll(s => existingByTitle.Contains(s.Title));

        var added = 0;
        if (toAdd.Count > 0 && explorer is null && string.IsNullOrWhiteSpace(explorerPassword))
        {
            logger.LogWarning(
                "Seed: '{Username}' and the sample spots were not created because Seed:ExplorerPassword is not set " +
                "(see appsettings.Development.example.json)", ExplorerUsername);
        }
        else if (toAdd.Count > 0)
        {
            explorer ??= db.Users.Add(new User
            {
                Email = ExplorerEmail,
                Username = ExplorerUsername,
                PasswordHash = BCrypt.Net.BCrypt.HashPassword(explorerPassword),
            }).Entity;
            var tagNames = toAdd.SelectMany(s => s.Tags).Distinct().ToList();
            var tags = await db.Tags.Where(t => tagNames.Contains(t.Name)).ToDictionaryAsync(t => t.Name, ct);
            added = AddSpots(db, explorer, toAdd, tags);
        }

        if (added == 0 && imagesFilled == 0)
        {
            logger.LogDebug("Seeding skipped: {Count} photo spots exist and explorer's photos are set", spotCount);
            return;
        }

        await db.SaveChangesAsync(ct);
        logger.LogInformation(
            "Seed: added {Added} spots and filled {Images} missing photos for '{Username}' (password: Seed:ExplorerPassword)",
            added, imagesFilled, ExplorerUsername);
    }

    /// <summary>
    /// Downloads the remote photo of every explorer seed spot that still uses it into
    /// <c>wwwroot/uploads/seed-NN.jpg</c> / <c>seed-eu-NNN.jpg</c> and points ImageUrl at that file.
    /// A file already on disk is reused without downloading. Photos that a user replaced are left alone.
    /// A failed download keeps the remote URL and is retried at the next start.
    /// </summary>
    public static async Task StoreSeedPhotosLocallyAsync(
        AppDbContext db, ILogger logger, string webRootPath, HttpClient http, CancellationToken ct = default)
    {
        var fileByUrl = new Dictionary<string, string>();
        foreach (var (seed, fileName) in SeedPhotos)
            fileByUrl.TryAdd(seed.ImageUrl, fileName);
        var remoteUrls = fileByUrl.Keys.ToList();
        var spots = await db.PhotoSpots
            .Where(s => s.User.Email == ExplorerEmail && s.ImageUrl != null && remoteUrls.Contains(s.ImageUrl))
            .ToListAsync(ct);
        if (spots.Count == 0)
            return;

        var directory = Path.Combine(webRootPath, "uploads");
        Directory.CreateDirectory(directory);

        logger.LogInformation("Seed photos: storing {Count} photos in wwwroot/uploads in the background", spots.Count);
        var stored = 0;
        var downloaded = false;
        foreach (var spot in spots)
        {
            var fileName = fileByUrl[spot.ImageUrl!];
            var path = Path.Combine(directory, fileName);

            if (!File.Exists(path))
            {
                if (downloaded)
                    await Task.Delay(DownloadPause, ct);
                downloaded = true;
                if (!await DownloadJpegAsync(http, spot.ImageUrl!, path, logger, ct))
                    continue;
            }

            spot.ImageUrl = $"/uploads/{fileName}";
            stored++;
            // Save as we go: photos show up in the app one batch at a time, and a stop keeps what is done.
            if (stored % 10 == 0)
                await db.SaveChangesAsync(ct);
        }

        await db.SaveChangesAsync(ct);
        logger.LogInformation("Seed photos: {Stored} of {Total} stored locally in wwwroot/uploads", stored, spots.Count);
    }

    /// <summary>Downloads a JPEG, retrying on 429/5xx with a growing pause. Returns false (and logs) on failure.</summary>
    private static async Task<bool> DownloadJpegAsync(HttpClient http, string url, string path, ILogger logger, CancellationToken ct)
    {
        for (var attempt = 1; attempt <= 4; attempt++)
        {
            try
            {
                using var response = await http.GetAsync(url, ct);
                if ((int)response.StatusCode == 429 || (int)response.StatusCode >= 500)
                {
                    var wait = response.Headers.RetryAfter?.Delta ?? TimeSpan.FromSeconds(3 * attempt);
                    logger.LogDebug("Seed photo {Url}: HTTP {Status}, retrying in {Wait}", url, (int)response.StatusCode, wait);
                    await Task.Delay(wait < TimeSpan.FromSeconds(30) ? wait : TimeSpan.FromSeconds(30), ct);
                    continue;
                }
                if (!response.IsSuccessStatusCode)
                {
                    logger.LogWarning("Seed photo {Url}: HTTP {Status}", url, (int)response.StatusCode);
                    return false;
                }

                var bytes = await response.Content.ReadAsByteArrayAsync(ct);
                if (bytes.Length < 3 || bytes[0] != 0xFF || bytes[1] != 0xD8 || bytes[2] != 0xFF)
                {
                    logger.LogWarning("Seed photo {Url}: response is not a JPEG", url);
                    return false;
                }

                await File.WriteAllBytesAsync(path, bytes, ct);
                return true;
            }
            catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException && !ct.IsCancellationRequested)
            {
                logger.LogDebug(ex, "Seed photo {Url}: attempt {Attempt} failed", url, attempt);
                await Task.Delay(TimeSpan.FromSeconds(2 * attempt), ct);
            }
        }

        logger.LogWarning("Seed photo {Url}: giving up, the remote URL stays and will be retried at the next start", url);
        return false;
    }

    /// <summary>Adds <paramref name="spots"/> for explorer; <paramref name="tags"/> holds existing tags by name.</summary>
    private static int AddSpots(AppDbContext db, User explorer, List<SeedSpot> spots, Dictionary<string, Tag> tags)
    {
        Tag GetTag(string name)
        {
            if (!tags.TryGetValue(name, out var tag))
                tags[name] = tag = new Tag { Name = name };
            return tag;
        }

        // Stagger CreatedAt so the list (newest first) shows the spots in their order. The European spots
        // are dated a month back, so they don't push users' own spots down the "Najnowsze" list.
        var now = DateTime.UtcNow;
        var europe = EuropeSpots.Value.Select(s => s.Title).ToHashSet();
        var added = 0;
        for (var i = 0; i < spots.Count; i++)
        {
            var s = spots[i];
            db.PhotoSpots.Add(new PhotoSpot
            {
                Title = s.Title,
                Description = s.Description,
                Latitude = s.Latitude,
                Longitude = s.Longitude,
                BestTimeOfDay = s.BestTimeOfDay,
                CameraSettings = s.CameraSettings,
                ImageUrl = s.ImageUrl,
                CreatedAt = (europe.Contains(s.Title) ? now.AddDays(-30) : now).AddMinutes(-i),
                User = explorer,
                Tags = s.Tags.Select(GetTag).ToList(),
            });
            added++;
        }
        return added;
    }
}
