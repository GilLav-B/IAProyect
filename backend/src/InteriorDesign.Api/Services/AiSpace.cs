using System.Text.Json;
using System.Text.Json.Nodes;
using InteriorDesign.Domain;
using InteriorDesign.Domain.State;
using InteriorDesign.Engine;

namespace InteriorDesign.Api.Services;

/// <summary>
/// Lectura de la forma del cuarto desde una foto o un plano (trabajo de IA "espacio").
/// La IA solo PROPONE la geometria: aqui se convierte a RoomState, se normaliza y RoomRules la revisa.
/// Nada se aplica hasta que el usuario lo confirma (elemento estructural), y se aplica en una version nueva.
/// </summary>
public static class AiSpace
{
    public record Vertex(double X, double Y, double? Bulge);
    public record Opening(string Wall, double Position, double Width, double? SillHeight, double? Height);
    public record Stair(double X, double Y, double Width, double Depth, string Ascends);
    public record Response(string? Summary, string? Confidence, string? SpaceType, double? HeightCm,
        List<Vertex>? Vertices, List<Opening>? Doors, List<Opening>? Windows, List<Stair>? Stairs, string? Notes);

    private static int R(double v) => (int)Math.Round(v);

    /// <summary>Cuarto propuesto: conserva id, nombre y acabados del actual; forma, huecos y escaleras de la IA.</summary>
    public static RoomState BuildRoom(RoomState current, Response r)
    {
        var height = r.HeightCm is { } h && h >= RoomRules.MinHeight && h <= RoomRules.MaxHeight ? R(h) : current.Height;
        var room = new RoomState
        {
            Id = current.Id,
            Name = current.Name,
            SpaceType = r.SpaceType is { } st && DomainValues.SpaceTypes.Contains(st) ? st : current.SpaceType,
            Length = current.Length,
            Width = current.Width,
            Height = height,
            MeasurementSource = current.MeasurementSource,
            Outline = (r.Vertices ?? []).Select(v => new OutlineVertex { X = R(v.X), Y = R(v.Y), Bulge = R(v.Bulge ?? 0) }).ToList(),
            Doors = (r.Doors ?? []).Select((d, i) => new DoorState { Id = $"p{i + 1}", Wall = d.Wall, Position = R(d.Position), Width = R(d.Width) }).ToList(),
            Windows = (r.Windows ?? []).Select((w, i) => new WindowState
            {
                Id = $"v{i + 1}", Wall = w.Wall, Position = R(w.Position), Width = R(w.Width),
                SillHeight = R(w.SillHeight ?? 90), Height = w.Height is { } wh ? R(wh) : null,
            }).ToList(),
            Stairs = (r.Stairs ?? []).Select((s, i) => new StairState
            {
                Id = $"e{i + 1}", X = R(s.X), Y = R(s.Y), Width = R(s.Width), Depth = R(s.Depth), Ascends = s.Ascends,
            }).ToList(),
            Columns = [],
            Surfaces = current.Surfaces,
            Commercial = current.Commercial,
        };
        if (room.Outline.Count < 3) room.Outline = null; // sin contorno: se queda el rectangulo actual
        var normalized = RoomOutline.Normalize(room);
        normalized.Surfaces = DropMissingAccentWall(normalized);
        return normalized;
    }

    /// <summary>Si el muro de acento ya no existe en la forma nueva (ej. "sur" en una planta libre), se quita.</summary>
    private static JsonElement? DropMissingAccentWall(RoomState r)
    {
        if (r.Surfaces is not { ValueKind: JsonValueKind.Object } s) return r.Surfaces;
        var node = JsonNode.Parse(s.GetRawText())!.AsObject();
        if (node["accentWall"]?["wall"]?.GetValue<string>() is { } wall && RoomOutline.Edge(r, wall) is null)
            node.Remove("accentWall");
        return JsonSerializer.Deserialize<JsonElement>(node.ToJsonString());
    }
}
