namespace GoldenSpot.Api.Services;

/// <summary>
/// Solar position math based on the NOAA Solar Calculator formulas (accurate to about a minute
/// for latitudes between ±72°). All times are UTC. The calendar date is interpreted as the solar
/// day at the given longitude.
/// </summary>
public static class SunCalculator
{
    /// <summary>Upper limb touching the horizon, including atmospheric refraction.</summary>
    public const double SunriseAltitude = -0.833;
    /// <summary>Golden hour: sun between -4° and +6°.</summary>
    public const double GoldenHourHigh = 6.0;
    public const double GoldenHourLow = -4.0;
    /// <summary>Blue hour: sun between -6° and -4°.</summary>
    public const double BlueHourLow = -6.0;

    public static DateTime SolarNoon(DateOnly date, double longitude)
    {
        var midnight = date.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc);
        var noon = midnight.AddMinutes(720 - 4 * longitude);
        for (var i = 0; i < 2; i++)
        {
            var (_, eqTime) = SolarParameters(noon);
            noon = midnight.AddMinutes(720 - 4 * longitude - eqTime);
        }
        return TruncateToSeconds(noon);
    }

    /// <summary>
    /// Time at which the sun's centre crosses <paramref name="altitude"/> degrees, rising (morning)
    /// or setting (evening). Returns null if the sun stays above or below that altitude all day.
    /// </summary>
    public static DateTime? TimeAtAltitude(DateOnly date, double latitude, double longitude, double altitude, bool rising)
    {
        var midnight = date.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc);
        var t = SolarNoon(date, longitude);

        // Re-evaluate declination and equation of time at the event itself for better accuracy.
        for (var i = 0; i < 3; i++)
        {
            var (declination, eqTime) = SolarParameters(t);
            var cosH = (Math.Sin(Rad(altitude)) - Math.Sin(Rad(latitude)) * Math.Sin(Rad(declination)))
                       / (Math.Cos(Rad(latitude)) * Math.Cos(Rad(declination)));
            if (double.IsNaN(cosH) || cosH < -1 || cosH > 1)
                return null;

            var hourAngle = Deg(Math.Acos(cosH));
            var noonMinutes = 720 - 4 * longitude - eqTime;
            t = midnight.AddMinutes(noonMinutes + (rising ? -4 : 4) * hourAngle);
        }

        return TruncateToSeconds(t);
    }

    /// <summary>Highest (solar noon) and lowest (solar midnight) sun altitude of the day, without refraction.</summary>
    public static (double Max, double Min) AltitudeRange(DateOnly date, double latitude, double longitude)
    {
        var (declination, _) = SolarParameters(SolarNoon(date, longitude));
        return (90 - Math.Abs(latitude - declination), Math.Abs(latitude + declination) - 90);
    }

    /// <summary>Solar declination (degrees) and equation of time (minutes) for a UTC instant.</summary>
    private static (double Declination, double EquationOfTime) SolarParameters(DateTime utc)
    {
        var julianDay = utc.ToOADate() + 2415018.5;
        var t = (julianDay - 2451545.0) / 36525.0; // Julian centuries since J2000.0

        var meanLong = Normalize(280.46646 + t * (36000.76983 + t * 0.0003032));
        var meanAnomaly = 357.52911 + t * (35999.05029 - 0.0001537 * t);
        var eccentricity = 0.016708634 - t * (0.000042037 + 0.0000001267 * t);

        var center = Math.Sin(Rad(meanAnomaly)) * (1.914602 - t * (0.004817 + 0.000014 * t))
                     + Math.Sin(Rad(2 * meanAnomaly)) * (0.019993 - 0.000101 * t)
                     + Math.Sin(Rad(3 * meanAnomaly)) * 0.000289;
        var trueLong = meanLong + center;
        var omega = 125.04 - 1934.136 * t;
        var apparentLong = trueLong - 0.00569 - 0.00478 * Math.Sin(Rad(omega));

        var meanObliquity = 23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60;
        var obliquity = meanObliquity + 0.00256 * Math.Cos(Rad(omega));

        var declination = Deg(Math.Asin(Math.Sin(Rad(obliquity)) * Math.Sin(Rad(apparentLong))));

        var y = Math.Pow(Math.Tan(Rad(obliquity / 2)), 2);
        var l0 = Rad(meanLong);
        var m = Rad(meanAnomaly);
        var eqTime = 4 * Deg(
            y * Math.Sin(2 * l0)
            - 2 * eccentricity * Math.Sin(m)
            + 4 * eccentricity * y * Math.Sin(m) * Math.Cos(2 * l0)
            - 0.5 * y * y * Math.Sin(4 * l0)
            - 1.25 * eccentricity * eccentricity * Math.Sin(2 * m));

        return (declination, eqTime);
    }

    private static double Rad(double deg) => deg * Math.PI / 180;
    private static double Deg(double rad) => rad * 180 / Math.PI;
    private static double Normalize(double deg) => ((deg % 360) + 360) % 360;

    private static DateTime TruncateToSeconds(DateTime t) =>
        new(t.Ticks - t.Ticks % TimeSpan.TicksPerSecond, DateTimeKind.Utc);
}
