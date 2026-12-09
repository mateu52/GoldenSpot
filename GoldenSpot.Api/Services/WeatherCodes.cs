namespace GoldenSpot.Api.Services;

/// <summary>Polish descriptions of WMO weather interpretation codes used by Open-Meteo.</summary>
public static class WeatherCodes
{
    public static string? Describe(int? code) => code switch
    {
        null => null,
        0 => "Bezchmurnie",
        1 => "Przeważnie bezchmurnie",
        2 => "Częściowe zachmurzenie",
        3 => "Pochmurno",
        45 => "Mgła",
        48 => "Mgła osadzająca szadź",
        51 => "Słaba mżawka",
        53 => "Umiarkowana mżawka",
        55 => "Gęsta mżawka",
        56 or 57 => "Marznąca mżawka",
        61 => "Słaby deszcz",
        63 => "Umiarkowany deszcz",
        65 => "Silny deszcz",
        66 or 67 => "Marznący deszcz",
        71 => "Słaby śnieg",
        73 => "Umiarkowany śnieg",
        75 => "Intensywny śnieg",
        77 => "Ziarna śniegu",
        80 => "Słabe przelotne opady deszczu",
        81 => "Umiarkowane przelotne opady deszczu",
        82 => "Gwałtowne przelotne opady deszczu",
        85 or 86 => "Przelotne opady śniegu",
        95 => "Burza",
        96 or 99 => "Burza z gradem",
        _ => $"Kod pogody {code}",
    };

    public static bool IsThunderstorm(int code) => code >= 95;
    public static bool IsPrecipitation(int code) => code is >= 51 and < 95;
    public static bool IsFog(int code) => code is 45 or 48;
}
