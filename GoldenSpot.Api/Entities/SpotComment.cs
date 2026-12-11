namespace GoldenSpot.Api.Entities;

/// <summary>A comment under a spot. Deleted with the spot or with its author's account.</summary>
public class SpotComment
{
    public const int MaxContentLength = 500;

    public int Id { get; set; }

    public int PhotoSpotId { get; set; }
    public PhotoSpot PhotoSpot { get; set; } = null!;

    public int UserId { get; set; }
    public User User { get; set; } = null!;

    public required string Content { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
