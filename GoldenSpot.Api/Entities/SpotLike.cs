namespace GoldenSpot.Api.Entities;

/// <summary>A user's like of a spot. Key (UserId, PhotoSpotId): one like per user and spot.</summary>
public class SpotLike
{
    public int UserId { get; set; }
    public User User { get; set; } = null!;

    public int PhotoSpotId { get; set; }
    public PhotoSpot PhotoSpot { get; set; } = null!;

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
