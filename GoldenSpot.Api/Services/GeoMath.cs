namespace GoldenSpot.Api.Services;

/// <summary>Great-circle helpers for the spot list's distance filter (no PostGIS needed at this scale).</summary>
public static class GeoMath
{
    public const double EarthRadiusKm = 6371.0088;
    private const double KmPerDegreeLatitude = 111.32;

    /// <summary>Haversine distance between two points, in kilometres.</summary>
    public static double DistanceKm(double lat1, double lon1, double lat2, double lon2)
    {
        static double Rad(double deg) => deg * Math.PI / 180;
        var dLat = Rad(lat2 - lat1);
        var dLon = Rad(lon2 - lon1);
        var a = Math.Pow(Math.Sin(dLat / 2), 2)
                + Math.Cos(Rad(lat1)) * Math.Cos(Rad(lat2)) * Math.Pow(Math.Sin(dLon / 2), 2);
        return 2 * EarthRadiusKm * Math.Asin(Math.Min(1, Math.Sqrt(a)));
    }

    /// <summary>
    /// A latitude/longitude box that contains every point within <paramref name="radiusKm"/> of the centre.
    /// It is a cheap SQL pre-filter; the exact check is <see cref="DistanceKm"/>. <c>LonWraps</c> is true when
    /// the box crosses the 180° meridian (then a point matches if lon ≥ MinLon OR lon ≤ MaxLon), and the
    /// longitude range is the whole globe when the box reaches a pole.
    /// </summary>
    public static (double MinLat, double MaxLat, double MinLon, double MaxLon, bool LonWraps) BoundingBox(
        double lat, double lon, double radiusKm)
    {
        var dLat = radiusKm / KmPerDegreeLatitude;
        var minLat = lat - dLat;
        var maxLat = lat + dLat;
        if (minLat <= -90 || maxLat >= 90)
            return (Math.Max(minLat, -90), Math.Min(maxLat, 90), -180, 180, false);

        // Widest at the box's edge nearest the pole.
        var cos = Math.Cos(Math.Max(Math.Abs(minLat), Math.Abs(maxLat)) * Math.PI / 180);
        var dLon = radiusKm / (KmPerDegreeLatitude * cos);
        if (dLon >= 180)
            return (minLat, maxLat, -180, 180, false);

        var minLon = lon - dLon;
        var maxLon = lon + dLon;
        if (minLon < -180)
            return (minLat, maxLat, minLon + 360, maxLon, true);
        if (maxLon > 180)
            return (minLat, maxLat, minLon, maxLon - 360, true);
        return (minLat, maxLat, minLon, maxLon, false);
    }
}
