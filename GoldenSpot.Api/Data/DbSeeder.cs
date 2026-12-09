using GoldenSpot.Api.Entities;
using Microsoft.EntityFrameworkCore;

namespace GoldenSpot.Api.Data;

/// <summary>
/// Development-only sample data: the "explorer" user and 10 real photo spots in Poland.
/// Runs from Program.cs when the PhotoSpots table has fewer than <see cref="MinSpotCount"/> rows.
/// Safe to re-run: the user and tags are reused, and spots already present (same title) are skipped.
/// </summary>
public static class DbSeeder
{
    public const int MinSpotCount = 10;
    public const string ExplorerEmail = "explorer@goldenspot.pl";
    public const string ExplorerUsername = "explorer";
    /// <summary>Development password for the seeded account (log in with it in the app or Scalar).</summary>
    public const string ExplorerPassword = "Explorer123!";

    private record SeedSpot(
        string Title,
        string Description,
        double Latitude,
        double Longitude,
        TimeOfDay BestTimeOfDay,
        string CameraSettings,
        string[] Tags);

    // Coordinates point at the shooting position (pier, viewpoint, bank across the river), not
    // necessarily at the subject itself.
    private static readonly SeedSpot[] Spots =
    [
        new("Jezioro Paprocańskie – Molo",
            "Drewniane molo na północnym brzegu Paprocan w Tychach. Wieczorem słońce chowa się za lasem po drugiej stronie jeziora, a przy bezwietrznej pogodzie woda robi lustro. Dobre miejsce na długie naświetlanie z pomostem jako linią prowadzącą.",
            50.0858, 18.9890, TimeOfDay.Sunset,
            "16-35mm, f/11, ISO 100, filtr ND 1000x (30 s)",
            ["jezioro", "molo", "tychy", "śląsk", "długi czas"]),
        new("Spodek i Strefa Kultury",
            "Spodek, NOSPR i Międzynarodowe Centrum Kongresowe z zielonym dachem. Najlepiej w niebieskiej godzinie, gdy zapala się podświetlenie Spodka, a niebo ma jeszcze kolor. Ciekawe ujęcia z dachu MCK i z ronda nad aleją Korfantego.",
            50.2661, 19.0253, TimeOfDay.BlueHour,
            "24mm, f/8, ISO 100, 4–8 s, statyw",
            ["katowice", "architektura", "miasto", "śląsk", "noc"]),
        new("Nikiszowiec",
            "Zabytkowe osiedle górnicze z czerwonej cegły, z kościołem św. Anny w środku. W złotej godzinie ceglane elewacje świecą na pomarańczowo. Warto szukać detali: okien z czerwonymi ramami, bram i podwórek.",
            50.2414, 19.0836, TimeOfDay.GoldenHourEvening,
            "35mm, f/5.6, ISO 200, 1/250 s",
            ["katowice", "architektura", "cegła", "śląsk", "ulica"]),
        new("Pustynia Błędowska – punkt widokowy Dąbrówka",
            "Największy w Polsce obszar lotnych piasków. O świcie mgła leży nisko nad piaskiem, a niskie słońce wydobywa fakturę wydm. Weź teleobiektyw do kompresji planów i uważaj na piasek przy wymianie obiektywu.",
            50.3500, 19.5250, TimeOfDay.Sunrise,
            "70-200mm, f/8, ISO 100, 1/500 s",
            ["pustynia", "mgła", "krajobraz", "śląsk", "małopolska"]),
        new("Zamek Ogrodzieniec",
            "Ruiny zamku na Szlaku Orlich Gniazd, zbudowane na wapiennych skałach Jury. Wieczorem zachodnie światło oświetla mury i skały, a od strony łąk widać całą sylwetkę zamku.",
            50.4531, 19.5536, TimeOfDay.GoldenHourEvening,
            "24-70mm, f/9, ISO 100, 1/125 s",
            ["zamek", "jura", "ruiny", "śląsk", "skały"]),
        new("Zamek w Mosznej",
            "Bajkowy zamek z 99 wieżyczkami w otoczeniu parku i stawów. Rano nad wodą unosi się mgła, a wschodnie światło pada na fasadę. Odbicie w stawie najlepiej łapać przy braku wiatru.",
            50.4389, 17.7656, TimeOfDay.GoldenHourMorning,
            "24mm, f/8, ISO 100, 1/60 s, filtr połówkowy",
            ["zamek", "opolskie", "odbicie", "mgła", "architektura"]),
        new("Dolina Pięciu Stawów Polskich",
            "Polodowcowa dolina z pięcioma stawami w otoczeniu tatrzańskich szczytów. Przy schronisku można przenocować i wstać na wschód słońca, gdy pierwsze światło zapala szczyty nad Wielkim Stawem.",
            49.2132, 20.0486, TimeOfDay.Sunrise,
            "14-24mm, f/11, ISO 100, 1/30 s, bracketing",
            ["góry", "tatry", "jezioro", "krajobraz", "szlak"]),
        new("Molo w Sopocie",
            "Najdłuższe drewniane molo w Europie (ponad 500 m). Ustawione w stronę wschodzącego słońca, więc najlepiej przyjść o świcie, kiedy jest pusto. Długie naświetlanie wygładza Bałtyk.",
            54.4465, 18.5735, TimeOfDay.Sunrise,
            "16-35mm, f/11, ISO 50, 15 s, filtr ND",
            ["morze", "molo", "sopot", "bałtyk", "długi czas"]),
        new("Wawel z bulwarów wiślanych",
            "Widok na Wzgórze Wawelskie z brzegu Wisły po stronie Dębnik. W niebieskiej godzinie zamek i katedra są już podświetlone, a niebo nad Krakowem ma jeszcze kolor. Odbicie świateł w Wiśle daje dodatkowy plan.",
            50.0526, 19.9318, TimeOfDay.BlueHour,
            "24-70mm, f/8, ISO 100, 6 s, statyw",
            ["kraków", "zamek", "rzeka", "miasto", "noc"]),
        new("Zamek w Malborku znad Nogatu",
            "Największy ceglany zamek świata widziany z lewego brzegu Nogatu. Zachodzące słońce świeci prosto na mury od strony rzeki, a sylwetka zamku odbija się w wodzie.",
            54.0403, 19.0222, TimeOfDay.Sunset,
            "24-105mm, f/8, ISO 100, 1/60 s",
            ["zamek", "rzeka", "pomorze", "cegła", "odbicie"]),
    ];

    public static async Task SeedAsync(AppDbContext db, ILogger logger, CancellationToken ct = default)
    {
        var spotCount = await db.PhotoSpots.CountAsync(ct);
        if (spotCount >= MinSpotCount)
        {
            logger.LogDebug("Seeding skipped: {Count} photo spots already exist", spotCount);
            return;
        }

        var explorer = await db.Users.FirstOrDefaultAsync(
            u => u.Email == ExplorerEmail || u.Username.ToLower() == ExplorerUsername, ct);
        if (explorer is null)
        {
            explorer = new User
            {
                Email = ExplorerEmail,
                Username = ExplorerUsername,
                PasswordHash = BCrypt.Net.BCrypt.HashPassword(ExplorerPassword),
            };
            db.Users.Add(explorer);
        }

        var existingTitles = await db.PhotoSpots
            .Where(s => s.UserId == explorer.Id)
            .Select(s => s.Title)
            .ToListAsync(ct);

        var tagNames = Spots.SelectMany(s => s.Tags).Distinct().ToList();
        var tags = await db.Tags.Where(t => tagNames.Contains(t.Name)).ToDictionaryAsync(t => t.Name, ct);
        Tag GetTag(string name)
        {
            if (!tags.TryGetValue(name, out var tag))
                tags[name] = tag = new Tag { Name = name };
            return tag;
        }

        // Stagger CreatedAt so the list (newest first) shows the spots in the order above.
        var now = DateTime.UtcNow;
        var added = 0;
        for (var i = 0; i < Spots.Length; i++)
        {
            var s = Spots[i];
            if (existingTitles.Contains(s.Title))
                continue;

            db.PhotoSpots.Add(new PhotoSpot
            {
                Title = s.Title,
                Description = s.Description,
                Latitude = s.Latitude,
                Longitude = s.Longitude,
                BestTimeOfDay = s.BestTimeOfDay,
                CameraSettings = s.CameraSettings,
                CreatedAt = now.AddMinutes(-i),
                User = explorer,
                Tags = s.Tags.Select(GetTag).ToList(),
            });
            added++;
        }

        await db.SaveChangesAsync(ct);
        logger.LogInformation(
            "Seeded {Added} photo spots for '{Username}' (password: {Password})",
            added, ExplorerUsername, ExplorerPassword);
    }
}
