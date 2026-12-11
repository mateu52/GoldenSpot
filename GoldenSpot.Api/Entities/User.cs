namespace GoldenSpot.Api.Entities;

public class User
{
    public int Id { get; set; }
    public required string Email { get; set; }
    public required string Username { get; set; }
    public required string PasswordHash { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    /// <summary>
    /// Copied into every JWT ("sstamp"); changing it (on password change) invalidates all earlier tokens.
    /// Accounts created before this column existed have "" and so do their old tokens without the claim.
    /// </summary>
    public string SecurityStamp { get; set; } = NewSecurityStamp();

    public static string NewSecurityStamp() => Guid.NewGuid().ToString("N");

    public ICollection<PhotoSpot> PhotoSpots { get; set; } = new List<PhotoSpot>();
    public ICollection<SpotLike> Likes { get; set; } = new List<SpotLike>();
    public ICollection<SpotComment> Comments { get; set; } = new List<SpotComment>();
}
