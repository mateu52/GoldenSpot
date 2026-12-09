using GoldenSpot.Api.DTOs;
using GoldenSpot.Api.Services;
using Microsoft.AspNetCore.Mvc;

namespace GoldenSpot.Api.Controllers;

[ApiController]
[Route("api/conditions")]
[Produces("application/json")]
public class ConditionsController(ISunAndWeatherService conditions) : ControllerBase
{
    /// <summary>Golden/blue hour times and cloud forecast for any coordinates.</summary>
    [HttpGet]
    [ProducesResponseType<ConditionsResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<ConditionsResponse>> Get([FromQuery] ConditionsQuery query, CancellationToken ct) =>
        Ok(await conditions.GetConditionsAsync(query.Lat!.Value, query.Lon!.Value, query.Date, ct));
}
