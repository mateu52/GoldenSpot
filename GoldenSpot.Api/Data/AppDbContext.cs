using GoldenSpot.Api.Entities;
using Microsoft.EntityFrameworkCore;

namespace GoldenSpot.Api.Data;

public class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    public DbSet<User> Users => Set<User>();
    public DbSet<PhotoSpot> PhotoSpots => Set<PhotoSpot>();
    public DbSet<Tag> Tags => Set<Tag>();
    public DbSet<SpotLike> SpotLikes => Set<SpotLike>();
    public DbSet<SpotComment> SpotComments => Set<SpotComment>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<User>(e =>
        {
            e.Property(u => u.Email).HasMaxLength(256);
            e.Property(u => u.Username).HasMaxLength(50);
            e.Property(u => u.SecurityStamp).HasMaxLength(64).HasDefaultValue("");
            e.HasIndex(u => u.Email).IsUnique();
            e.HasIndex(u => u.Username).IsUnique();
        });

        modelBuilder.Entity<PhotoSpot>(e =>
        {
            e.Property(p => p.Title).HasMaxLength(200);
            e.Property(p => p.Description).HasMaxLength(2000);
            e.Property(p => p.CameraSettings).HasMaxLength(500);
            e.Property(p => p.ImageUrl).HasMaxLength(2048);
            e.Property(p => p.BestTimeOfDay).HasConversion<string>().HasMaxLength(32);

            e.HasOne(p => p.User)
                .WithMany(u => u.PhotoSpots)
                .HasForeignKey(p => p.UserId)
                .OnDelete(DeleteBehavior.Cascade);

            e.HasMany(p => p.Tags)
                .WithMany(t => t.PhotoSpots)
                .UsingEntity(j => j.ToTable("PhotoSpotTags"));
        });

        // Likes and comments go with their spot and with their author's account (cascade in the database,
        // so deleting a spot or an account via the admin panel needs no extra code).
        modelBuilder.Entity<SpotLike>(e =>
        {
            e.HasKey(l => new { l.UserId, l.PhotoSpotId });
            e.HasIndex(l => l.PhotoSpotId);
            e.HasOne(l => l.User).WithMany(u => u.Likes).HasForeignKey(l => l.UserId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(l => l.PhotoSpot).WithMany(p => p.Likes).HasForeignKey(l => l.PhotoSpotId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<SpotComment>(e =>
        {
            e.Property(c => c.Content).HasMaxLength(SpotComment.MaxContentLength);
            e.HasIndex(c => new { c.PhotoSpotId, c.CreatedAt });
            e.HasOne(c => c.User).WithMany(u => u.Comments).HasForeignKey(c => c.UserId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(c => c.PhotoSpot).WithMany(p => p.Comments).HasForeignKey(c => c.PhotoSpotId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<Tag>(e =>
        {
            e.Property(t => t.Name).HasMaxLength(50);
            e.HasIndex(t => t.Name).IsUnique();
        });
    }
}
