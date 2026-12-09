using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.OpenApi;
using Microsoft.OpenApi.Models;

namespace GoldenSpot.Api.OpenApi;

/// <summary>
/// Adds a "Bearer" HTTP security scheme to the OpenAPI document and marks every
/// [Authorize] endpoint as requiring it, so Scalar shows a token field and sends
/// the Authorization header for protected endpoints.
/// </summary>
public sealed class BearerSecurityTransformer : IOpenApiDocumentTransformer, IOpenApiOperationTransformer
{
    public const string SchemeName = "Bearer";

    private static readonly OpenApiSecurityScheme SchemeReference = new()
    {
        Reference = new OpenApiReference { Type = ReferenceType.SecurityScheme, Id = SchemeName },
    };

    public Task TransformAsync(OpenApiDocument document, OpenApiDocumentTransformerContext context, CancellationToken ct)
    {
        document.Components ??= new OpenApiComponents();
        document.Components.SecuritySchemes[SchemeName] = new OpenApiSecurityScheme
        {
            Type = SecuritySchemeType.Http,
            Scheme = "bearer",
            BearerFormat = "JWT",
            In = ParameterLocation.Header,
            Description = "Paste the token returned by /api/auth/login (without the 'Bearer ' prefix).",
        };
        return Task.CompletedTask;
    }

    public Task TransformAsync(OpenApiOperation operation, OpenApiOperationTransformerContext context, CancellationToken ct)
    {
        var metadata = context.Description.ActionDescriptor.EndpointMetadata;
        var requiresAuth = metadata.OfType<IAuthorizeData>().Any() && !metadata.OfType<IAllowAnonymous>().Any();

        if (requiresAuth)
        {
            operation.Security.Add(new OpenApiSecurityRequirement { [SchemeReference] = [] });
        }
        return Task.CompletedTask;
    }
}
