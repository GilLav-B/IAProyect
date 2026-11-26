using System.Text.Json;
using InteriorDesign.Api.Services;
using InteriorDesign.Domain.Entities;
using InteriorDesign.Domain.State;
using InteriorDesign.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace InteriorDesign.Api.Endpoints;

public record ChatRequest(string Message);

public record ImageRequest(string? Note = null, RenderOptions? Options = null);

/// <summary>Editar una zona de una imagen generada: de que imagen (trabajo y variante), mascara PNG e instruccion.</summary>
public record EditImageRequest(string SourceJobId, int Index, string Mask, string? Instruction = null, string? MaterialId = null);

/// <summary>"Disenar con IA": estilo destino (opcional) y nota.</summary>
public record DesignRequest(string? Style = null, string? Note = null);

/// <summary>Render de Blender: vistas (se, so, ne, no o all) y calidad (rapida o alta).</summary>
public record BlenderRequest(string? Views = null, string? Quality = null);

/// <summary>n8n -> API: avance de un trabajo.</summary>
public record JobProgressRequest(int Progress, string? Message);

/// <summary>n8n -> API: resultado. data = JSON de la IA (propuestas) o { b64 } para imagenes.</summary>
public record JobResultRequest(bool Ok, string? Error, JsonElement? Data);

/// <param name="Mode">imagen: "render" (desde captura 3D) o null (imagen libre). Batch/View: lote de vistas del visor.</param>
public record JobDto(
    string Id, string Type, string DesignId, string? ResultDesignId, string Status, int Progress,
    string? Message, JsonElement? Result, string? Error, DateTime CreatedAt, DateTime UpdatedAt,
    string? Mode = null, string? Batch = null, int? View = null)
{
    public static JobDto From(AiJob j)
    {
        string? mode = null, batch = null;
        int? view = null;
        if (j.InputJson is not null)
        {
            var input = JsonDocument.Parse(j.InputJson).RootElement;
            if (input.TryGetProperty("mode", out var m) && m.ValueKind == JsonValueKind.String) mode = m.GetString();
            if (input.TryGetProperty("batch", out var b) && b.ValueKind == JsonValueKind.String) batch = b.GetString();
            if (input.TryGetProperty("view", out var v) && v.ValueKind == JsonValueKind.Number) view = v.GetInt32();
        }
        return new(
            j.Id, j.Type, j.DesignId, j.ResultDesignId, j.Status, j.Progress, j.Message,
            j.ResultJson is null ? null : JsonDocument.Parse(j.ResultJson).RootElement.Clone(),
            j.Error, DateTime.SpecifyKind(j.CreatedAt, DateTimeKind.Utc), DateTime.SpecifyKind(j.UpdatedAt, DateTimeKind.Utc),
            mode, batch, view);
    }
}

public static class AiEndpoints
{
    private static readonly HashSet<string> ImageTypes = ["image/jpeg", "image/png", "image/webp"];
    private const long MaxImageBytes = 8 * 1024 * 1024;

    public static void MapAi(this IEndpointRouteBuilder app)
    {
        var designs = app.MapGroup("/api/designs/{id}/ai").WithTags("IA");

        designs.MapPost("/reference", async (string id, HttpRequest request, DesignService svc, AiJobService jobs, CancellationToken ct) =>
        {
            if (!request.HasFormContentType) return Results.BadRequest("Manda la imagen como multipart/form-data (campo 'image').");
            var form = await request.ReadFormAsync(ct);
            var file = form.Files.GetFile("image");
            if (file is null || file.Length == 0) return Results.BadRequest("Falta la imagen de referencia (campo 'image').");
            if (!ImageTypes.Contains(file.ContentType)) return Results.BadRequest("La imagen debe ser JPG, PNG o WEBP.");
            if (file.Length > MaxImageBytes) return Results.BadRequest("La imagen no debe pasar de 8 MB.");
            if (await svc.LoadAsync(id, ct) is not { } x) return Results.NotFound();
            using var ms = new MemoryStream();
            await file.CopyToAsync(ms, ct);
            var job = await jobs.StartReferenceAsync(x.State, x.Engine, ms.ToArray(), file.ContentType, form["note"].ToString(), ct);
            return Results.Accepted($"/api/ai/jobs/{job.Id}", JobDto.From(job));
        }).WithSummary("Copiar un diseno de referencia (imagen de internet) en este cuarto. Crea una version nueva al terminar.")
          .DisableAntiforgery();

        designs.MapPost("/space", async (string id, HttpRequest request, DesignService svc, AiJobService jobs, CancellationToken ct) =>
        {
            if (!request.HasFormContentType) return Results.BadRequest("Manda la imagen como multipart/form-data (campo 'image').");
            var form = await request.ReadFormAsync(ct);
            var file = form.Files.GetFile("image");
            if (file is null || file.Length == 0) return Results.BadRequest("Falta la foto o el plano del cuarto (campo 'image').");
            if (!ImageTypes.Contains(file.ContentType)) return Results.BadRequest("La imagen debe ser JPG, PNG o WEBP.");
            if (file.Length > MaxImageBytes) return Results.BadRequest("La imagen no debe pasar de 8 MB.");
            if (await svc.LoadAsync(id, ct) is not { } x) return Results.NotFound();
            using var ms = new MemoryStream();
            await file.CopyToAsync(ms, ct);
            var job = await jobs.StartSpaceAsync(x.State, ms.ToArray(), file.ContentType, form["note"].ToString(), ct);
            return Results.Accepted($"/api/ai/jobs/{job.Id}", JobDto.From(job));
        }).WithSummary("Leer la forma del cuarto (planta libre con curvas, puertas, ventanas, escaleras) de una foto o un plano. No cambia nada hasta aplicarla.")
          .DisableAntiforgery();

        designs.MapPost("/chat", async (string id, ChatRequest req, DesignService svc, AiJobService jobs, CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(req.Message)) return Results.BadRequest("Escribe una instruccion.");
            if (await svc.LoadAsync(id, ct) is not { } x) return Results.NotFound();
            var job = await jobs.StartChatAsync(x.State, x.Engine, req.Message.Trim(), ct);
            return Results.Accepted($"/api/ai/jobs/{job.Id}", JobDto.From(job));
        }).WithSummary("Instruccion en texto para la IA. Responde con propuestas validadas por el motor; no aplica nada sola.");

        designs.MapPost("/image", async (string id, ImageRequest req, DesignService svc, AiJobService jobs, CancellationToken ct) =>
        {
            if (await svc.LoadAsync(id, ct) is not { } x) return Results.NotFound();
            if (x.State.Objects.Count == 0) return Results.BadRequest("Agrega muebles antes de generar la imagen.");
            if (req.Options?.Validate() is { Count: > 0 } bad) return Results.BadRequest(string.Join(" ", bad));
            var job = await jobs.StartImageAsync(x.State, x.Engine, req.Note, req.Options, ct);
            return Results.Accepted($"/api/ai/jobs/{job.Id}", JobDto.From(job));
        }).WithSummary("Imagen referencial de como quedaria la habitacion (ayuda visual, no exacta).");

        designs.MapPost("/edit-image", async (string id, EditImageRequest req, DesignService svc, AiJobService jobs, CancellationToken ct) =>
        {
            if (await svc.LoadAsync(id, ct) is not { } x) return Results.NotFound();
            const string pngPrefix = "data:image/png;base64,";
            if (!req.Mask.StartsWith(pngPrefix) || req.Mask.Length - pngPrefix.Length > MaxImageBytes * 4 / 3)
                return Results.BadRequest("La zona a editar debe ser un PNG (data URL) de maximo 8 MB.");
            var instruction = req.Instruction?.Trim() ?? "";
            if (instruction.Length > 300) return Results.BadRequest("La instruccion debe tener maximo 300 caracteres.");
            if (instruction.Length < 3 && req.MaterialId is null) return Results.BadRequest("Escribe que quieres cambiar o elige un material.");
            var material = req.MaterialId is null ? null : x.Engine.Catalog.Materials.FirstOrDefault(m => m.Id == req.MaterialId);
            if (req.MaterialId is not null && material is null) return Results.BadRequest("Ese material no esta en el catalogo.");
            var source = await jobs.GetAsync(req.SourceJobId, ct);
            if (source is not { Type: "imagen", Status: "completado" } || source.DesignId != id)
                return Results.BadRequest("La imagen a editar no existe en este diseno.");
            var job = await jobs.StartEditImageAsync(x.State, x.Engine, source, req.Index, req.Mask, instruction, material, ct);
            return job is null ? Results.BadRequest("No existe esa variante.") : Results.Accepted($"/api/ai/jobs/{job.Id}", JobDto.From(job));
        }).WithSummary("Editar solo una zona de una imagen generada (pincel + instruccion o material). Crea una imagen nueva; la anterior no se toca.");

        designs.MapPost("/render", async (string id, HttpRequest request, DesignService svc, AiJobService jobs, CancellationToken ct) =>
        {
            if (!request.HasFormContentType) return Results.BadRequest("Manda la captura como multipart/form-data (campo 'image').");
            var form = await request.ReadFormAsync(ct);
            var file = form.Files.GetFile("image");
            if (file is null || file.Length == 0) return Results.BadRequest("Falta la captura del visor 3D (campo 'image').");
            if (!ImageTypes.Contains(file.ContentType)) return Results.BadRequest("La captura debe ser JPG, PNG o WEBP.");
            if (file.Length > MaxImageBytes) return Results.BadRequest("La captura no debe pasar de 8 MB.");
            if (await svc.LoadAsync(id, ct) is not { } x) return Results.NotFound();
            if (x.State.Objects.Count == 0) return Results.BadRequest("Agrega muebles antes de generar el render.");
            using var ms = new MemoryStream();
            await file.CopyToAsync(ms, ct);
            var batch = form["batch"].ToString() is { Length: > 0 and <= 40 } b ? b : null;
            int? view = int.TryParse(form["view"], out var v) && v is >= 0 and < 8 ? v : null;
            // Muebles que el visor calculo que salen en la captura (para que la IA no invente ni acomode distinto)
            List<VisibleItem>? visible = null;
            if (form["visible"].ToString() is { Length: > 0 } rawVisible)
            {
                try { visible = JsonSerializer.Deserialize<List<VisibleItem>>(rawVisible, StateJson.Options); }
                catch (JsonException) { return Results.BadRequest("El campo 'visible' no es JSON valido."); }
            }
            // Estudio de render (opcional): hora del dia, ambiente, fidelidad, formato y variantes
            RenderOptions? renderOptions = null;
            if (form["options"].ToString() is { Length: > 0 } rawOptions)
            {
                try { renderOptions = JsonSerializer.Deserialize<RenderOptions>(rawOptions, StateJson.Options); }
                catch (JsonException) { return Results.BadRequest("El campo 'options' no es JSON valido."); }
                if (renderOptions?.Validate() is { Count: > 0 } bad) return Results.BadRequest(string.Join(" ", bad));
            }
            var job = await jobs.StartRenderAsync(x.State, x.Engine, ms.ToArray(), file.ContentType, form["note"].ToString(), batch, view, visible, ct, renderOptions);
            return Results.Accepted($"/api/ai/jobs/{job.Id}", JobDto.From(job));
        }).WithSummary("Render realista con IA a partir de una captura del visor 3D (respeta el acomodo; ayuda visual).")
          .DisableAntiforgery();

        designs.MapPost("/design", async (string id, DesignRequest req, DesignService svc, AiJobService jobs, CancellationToken ct) =>
        {
            if (req.Style is not null && !Domain.DomainValues.Styles.Contains(req.Style))
                return Results.BadRequest($"Estilo desconocido: {req.Style}.");
            if (await svc.LoadAsync(id, ct) is not { } x) return Results.NotFound();
            var job = await jobs.StartDesignAsync(x.State, x.Engine, req.Style, req.Note, ct);
            return Results.Accepted($"/api/ai/jobs/{job.Id}", JobDto.From(job));
        }).WithSummary("La IA arma un diseno propio para el cuarto (version nueva). El motor valida cada mueble.");

        app.MapPost("/api/designs/{id}/blender", async (string id, BlenderRequest req, DesignService svc, AiJobService jobs, CancellationToken ct) =>
        {
            var views = req.Views ?? "se";
            if (views != "all" && views.Split(',').Any(v => v.Trim() is not ("se" or "so" or "ne" or "no")))
                return Results.BadRequest("Vistas validas: se, so, ne, no o all.");
            if (req.Quality is not (null or "rapida" or "alta")) return Results.BadRequest("Calidad valida: rapida o alta.");
            if (await svc.LoadAsync(id, ct) is not { } x) return Results.NotFound();
            if (x.State.Objects.Count == 0) return Results.BadRequest("Agrega muebles antes de renderizar.");
            var job = await jobs.StartBlenderAsync(x.State, x.Engine, views, req.Quality ?? "rapida", ct);
            return Results.Accepted($"/api/ai/jobs/{job.Id}", JobDto.From(job));
        }).WithTags("Blender").WithSummary("Render exacto en Blender (Cycles) y archivo .blend. En CPU tarda minutos.");

        designs.MapGet("/jobs", async (string id, InteriorDesignDbContext db, CancellationToken ct) =>
            (await db.AiJobs.AsNoTracking().Where(j => j.DesignId == id).OrderByDescending(j => j.CreatedAt).Take(20).ToListAsync(ct))
                .Select(JobDto.From))
            .WithSummary("Ultimos trabajos de IA de esta version");

        var jobsGroup = app.MapGroup("/api/ai/jobs").WithTags("IA");

        jobsGroup.MapGet("/{jobId}", async (string jobId, AiJobService jobs, CancellationToken ct) =>
            await jobs.GetAsync(jobId, ct) is { } j ? Results.Ok(JobDto.From(j)) : Results.NotFound())
            .WithSummary("Estado del trabajo: pendiente, en_proceso, completado o fallido");

        // Avance en vivo con Server-Sent Events
        jobsGroup.MapGet("/{jobId}/events", async (string jobId, HttpContext http, IServiceScopeFactory scopes, CancellationToken ct) =>
        {
            http.Response.Headers.ContentType = "text/event-stream";
            http.Response.Headers.CacheControl = "no-cache";
            DateTime? last = null;
            var until = DateTime.UtcNow.AddMinutes(10);
            while (!ct.IsCancellationRequested && DateTime.UtcNow < until)
            {
                using var scope = scopes.CreateScope();
                var job = await scope.ServiceProvider.GetRequiredService<AiJobService>().GetAsync(jobId, ct);
                if (job is null)
                {
                    await http.Response.WriteAsync("event: error\ndata: {\"error\":\"no existe\"}\n\n", ct);
                    break;
                }
                if (job.UpdatedAt != last)
                {
                    last = job.UpdatedAt;
                    await http.Response.WriteAsync($"data: {JsonSerializer.Serialize(JobDto.From(job), StateJson.Options)}\n\n", ct);
                    await http.Response.Body.FlushAsync(ct);
                }
                if (AiJobService.IsTerminal(job.Status)) break;
                await Task.Delay(700, ct);
            }
        }).WithSummary("Avance en vivo del trabajo (SSE)").ExcludeFromDescription();

        // ---- llamadas de n8n (protegidas con X-Callback-Secret) ----

        jobsGroup.MapPost("/{jobId}/progress", async (string jobId, JobProgressRequest req, HttpRequest http, AiOptions options, AiJobService jobs, CancellationToken ct) =>
        {
            if (!Authorized(http, options)) return Results.Unauthorized();
            return await jobs.ProgressAsync(jobId, req.Progress, req.Message, ct) ? Results.NoContent() : Results.NotFound();
        }).ExcludeFromDescription();

        jobsGroup.MapPost("/{jobId}/result", async (string jobId, JobResultRequest req, HttpRequest http, AiOptions options, AiJobService jobs, CancellationToken ct) =>
        {
            if (!Authorized(http, options)) return Results.Unauthorized();
            if (await jobs.GetAsync(jobId, ct) is null) return Results.NotFound();
            await jobs.ResultAsync(jobId, req.Ok, req.Error, req.Data, ct);
            return Results.NoContent();
        }).ExcludeFromDescription();

        jobsGroup.MapPost("/{jobId}/upscale", async (string jobId, int? index, AiJobService jobs, CancellationToken ct) =>
        {
            var job = await jobs.GetAsync(jobId, ct);
            if (job is null) return Results.NotFound();
            if (job is not { Type: "imagen", Status: "completado" }) return Results.BadRequest("Solo se amplian imagenes generadas y completadas.");
            if (await jobs.UpscaleAsync(job, index ?? 0, ct) is not { } url) return Results.BadRequest("No existe esa variante.");
            return Results.Ok(new { url });
        }).WithSummary("Ampliar 2x una imagen generada (Lanczos + nitidez suave; no agrega detalle nuevo).");

        jobsGroup.MapPost("/{jobId}/apply", async (string jobId, HttpRequest request, AiJobService jobs, CancellationToken ct) =>
        {
            var job = await jobs.GetAsync(jobId, ct);
            if (job is null) return Results.NotFound();
            if (job is { Type: "espacio", Status: "completado" })
            {
                // Cambio estructural confirmado por el usuario: version nueva con su propio cuarto.
                // Puede mandar la forma corregida por el usuario ({ room }); si no, se usa la que leyo la IA.
                RoomState? edited = null;
                if (request.ContentLength > 0 || request.Headers.TransferEncoding.Count > 0)
                    edited = (await request.ReadFromJsonAsync<ApplySpaceRequest>(StateJson.Options, ct))?.Room;
                var (created, errors) = await jobs.ApplySpaceAsync(job, edited, ct);
                if (created is null)
                    return Results.BadRequest(errors.Count > 0 ? string.Join(" ", errors) : "La forma leida tiene errores: no se puede aplicar.");
                return Results.Ok(new { newDesignId = created.Design.Id });
            }
            if (job is not { Type: "chat", Status: "completado" }) return Results.BadRequest("Solo se aplican propuestas de chat o formas de cuarto completadas.");
            if (await jobs.ApplyChatAsync(job, ct) is not { } r) return Results.NotFound();
            r.State.Budget = r.Engine.Budget(r.State);
            return Results.Ok(new
            {
                state = r.State,
                report = ValidationReport.From(r.Engine, r.State),
                outcomes = AiJobService.Outcomes(r.Outcomes, r.Engine),
                applied = r.Outcomes.Count(o => o.Applied),
            });
        }).WithSummary("Aplica las propuestas del chat que el motor acepte (se revalidan contra el diseno actual)");
    }

    private static bool Authorized(HttpRequest http, AiOptions options) =>
        !string.IsNullOrEmpty(options.CallbackSecret)
        && http.Headers.TryGetValue("X-Callback-Secret", out var secret)
        && secret == options.CallbackSecret;
}
