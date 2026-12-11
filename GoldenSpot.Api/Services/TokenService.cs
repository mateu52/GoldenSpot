using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using GoldenSpot.Api.DTOs;
using GoldenSpot.Api.Entities;
using GoldenSpot.Api.Options;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;

namespace GoldenSpot.Api.Services;

public interface ITokenService
{
    public const string SecurityStampClaim = "sstamp";

    (string Token, DateTime ExpiresAt) CreateToken(User user);
    bool IsAdmin(User user);

    /// <summary>A fresh token plus the user fields, as returned by login/register and profile changes.</summary>
    AuthResponse CreateAuthResponse(User user);
}

public class TokenService(IOptions<JwtOptions> options, IOptions<AdminOptions> adminOptions) : ITokenService
{
    private readonly JwtOptions _jwt = options.Value;

    public (string Token, DateTime ExpiresAt) CreateToken(User user)
    {
        var expiresAt = DateTime.UtcNow.AddMinutes(_jwt.ExpiresInMinutes);

        var claims = new List<Claim>
        {
            new Claim(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
            new Claim(JwtRegisteredClaimNames.UniqueName, user.Username),
            new Claim(JwtRegisteredClaimNames.Email, user.Email),
            new Claim(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString()),
            new Claim(ITokenService.SecurityStampClaim, user.SecurityStamp),
        };
        if (IsAdmin(user))
            claims.Add(new Claim("role", AdminOptions.Role));

        var credentials = new SigningCredentials(
            new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_jwt.Key)),
            SecurityAlgorithms.HmacSha256);

        var token = new JwtSecurityToken(
            issuer: _jwt.Issuer,
            audience: _jwt.Audience,
            claims: claims,
            expires: expiresAt,
            signingCredentials: credentials);

        return (new JwtSecurityTokenHandler().WriteToken(token), expiresAt);
    }

    public bool IsAdmin(User user) => adminOptions.Value.IsAdmin(user.Email);

    public AuthResponse CreateAuthResponse(User user)
    {
        var (token, expiresAt) = CreateToken(user);
        return new AuthResponse(token, expiresAt, user.Id, user.Username, user.Email, IsAdmin(user));
    }
}
