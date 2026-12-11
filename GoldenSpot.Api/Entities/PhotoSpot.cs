namespace GoldenSpot.Api.Entities;

public class PhotoSpot
{
    public int Id { get; set; }
    public required string Title { get; set; }
    public string? Description { get; set; }
    public double Latitude { get; set; }
    public double Longitude { get; set; }
    public TimeOfDay BestTimeOfDay { get; set; } = TimeOfDay.Any;
    public string? CameraSettings { get; set; }
    public string? ImageUrl { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public int UserId { get; set; }
    public User User { get; set; } = null!;

    public ICollection<Tag> Tags { get; set; } = new List<Tag>();
    public ICollection<SpotLike> Likes { get; set; } = new List<SpotLike>();
    public ICollection<SpotComment> Comments { get; set; } = new List<SpotComment>();
}
