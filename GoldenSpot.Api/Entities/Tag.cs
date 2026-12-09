namespace GoldenSpot.Api.Entities;

public class Tag
{
    public int Id { get; set; }
    public required string Name { get; set; }

    public ICollection<PhotoSpot> PhotoSpots { get; set; } = new List<PhotoSpot>();
}
