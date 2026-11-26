using InteriorDesign.Domain.State;

namespace InteriorDesign.Engine;

/// <summary>
/// Reglas de la habitacion que el esquema JSON no puede expresar: rangos de medidas y
/// que puertas, ventanas y columnas queden dentro del cuarto sin encimarse.
/// </summary>
public static class RoomRules
{
    /// <summary>[SUPUESTO] rangos de medidas permitidas (cm).</summary>
    public const int MinSide = 150, MaxSide = 2000, MinHeight = 200, MaxHeight = 600;

    /// <summary>[SUPUESTO] maximo de vertices del contorno de planta libre.</summary>
    public const int MaxVertices = 64;

    /// <summary>Errores en espanol (vacio = la habitacion es valida).</summary>
    public static List<string> Validate(RoomState r)
    {
        var errors = new List<string>();
        if (r.Length is < MinSide or > MaxSide) errors.Add($"El largo debe estar entre {MinSide / 100.0:0.##} y {MaxSide / 100.0:0.##} m.");
        if (r.Width is < MinSide or > MaxSide) errors.Add($"El ancho debe estar entre {MinSide / 100.0:0.##} y {MaxSide / 100.0:0.##} m.");
        if (r.Height is < MinHeight or > MaxHeight) errors.Add($"El alto debe estar entre {MinHeight / 100.0:0.##} y {MaxHeight / 100.0:0.##} m.");

        var freeform = RoomOutline.IsFreeform(r);
        if (r.Outline is { Count: > 0 and < 3 })
            errors.Add("El contorno necesita al menos 3 vertices.");
        if (freeform)
        {
            var outlineErrors = ValidateOutline(r);
            errors.AddRange(outlineErrors);
            if (outlineErrors.Count > 0) return errors; // sin contorno valido no se pueden revisar muros ni huecos
        }
        var edges = RoomOutline.Edges(r).ToDictionary(e => e.Id);
        var polygon = RoomOutline.Polygon(r);

        var openings = r.Doors.Select(d => (Id: d.Id, d.Wall, d.Position, d.Width, Kind: "puerta"))
            .Concat(r.Windows.Select(w => (Id: w.Id, w.Wall, w.Position, w.Width, Kind: "ventana")))
            .ToList();

        foreach (var dup in openings.GroupBy(o => o.Id).Where(g => g.Count() > 1))
            errors.Add($"Hay dos puertas/ventanas con el id {dup.Key}.");

        foreach (var o in openings)
        {
            if (!edges.TryGetValue(o.Wall, out var edge))
            {
                errors.Add(freeform
                    ? $"La {o.Kind} {o.Id} esta en la pared {o.Wall}, que no existe (este cuarto tiene muros m1 a m{edges.Count})."
                    : $"La {o.Kind} {o.Id} esta en la pared {o.Wall}: usa norte, sur, este u oeste.");
                continue;
            }
            if (o.Position < 0 || o.Position + o.Width > edge.Length + RoomOutline.Eps)
                errors.Add($"La {o.Kind} {o.Id} se sale de la pared {o.Wall} (mide {edge.Length / 100.0:0.##} m).");
        }

        foreach (var w in r.Windows)
            if (w.SillHeight + (w.Height ?? 0) > r.Height)
                errors.Add($"La ventana {w.Id} es mas alta que el techo.");

        foreach (var wallGroup in openings.GroupBy(o => o.Wall))
        {
            var list = wallGroup.OrderBy(o => o.Position).ToList();
            for (var i = 1; i < list.Count; i++)
                if (list[i].Position < list[i - 1].Position + list[i - 1].Width)
                    errors.Add($"La {list[i].Kind} {list[i].Id} se encima con la {list[i - 1].Kind} {list[i - 1].Id} en la pared {wallGroup.Key}.");
        }

        foreach (var c in r.Columns)
            if (!RectInside(polygon, r, c.X, c.Y, c.Width, c.Depth))
                errors.Add($"La columna {c.Id} queda fuera de la habitacion.");

        foreach (var s in r.Stairs)
        {
            if (s.Width <= 0 || s.Depth <= 0)
                errors.Add($"La escalera {s.Id} necesita ancho y fondo mayores a 0.");
            else if (!RectInside(polygon, r, s.X, s.Y, s.Width, s.Depth))
                errors.Add($"La escalera {s.Id} queda fuera de la habitacion.");
            if (s.Ascends is not ("norte" or "sur" or "este" or "oeste"))
                errors.Add($"La escalera {s.Id} debe subir hacia norte, sur, este u oeste.");
        }
        foreach (var dup in r.Stairs.GroupBy(s => s.Id).Where(g => g.Count() > 1))
            errors.Add($"Hay dos escaleras con el id {dup.Key}.");

        foreach (var a in AccentWalls(r))
            if (!edges.ContainsKey(a))
                errors.Add($"El muro de acento {a} no existe en este cuarto.");

        return errors;
    }

    private static IEnumerable<string> AccentWalls(RoomState r)
    {
        if (r.Surfaces is { ValueKind: System.Text.Json.JsonValueKind.Object } s
            && s.TryGetProperty("accentWall", out var a) && a.ValueKind == System.Text.Json.JsonValueKind.Object
            && a.TryGetProperty("wall", out var w) && w.ValueKind == System.Text.Json.JsonValueKind.String)
            yield return w.GetString()!;
    }

    private static bool RectInside(List<Pt> polygon, RoomState r, int x, int y, int w, int d) =>
        RoomOutline.IsFreeform(r)
            ? RoomOutline.ConvexInside(polygon, [new(x, y), new(x + w, y), new(x + w, y + d), new(x, y + d)])
            : x >= 0 && y >= 0 && x + w <= r.Length && y + d <= r.Width;

    /// <summary>Reglas del contorno de planta libre.</summary>
    private static List<string> ValidateOutline(RoomState r)
    {
        var errors = new List<string>();
        var v = r.Outline!;
        if (v.Count > MaxVertices) errors.Add($"El contorno puede tener maximo {MaxVertices} vertices.");
        for (var i = 0; i < v.Count; i++)
        {
            var a = v[i];
            var b = v[(i + 1) % v.Count];
            var chord = Math.Sqrt((double)(b.X - a.X) * (b.X - a.X) + (double)(b.Y - a.Y) * (b.Y - a.Y));
            if (chord < 1) { errors.Add($"El muro m{i + 1} no tiene largo (dos vertices iguales)."); continue; }
            if (Math.Abs(a.Bulge) * 2 > chord)
                errors.Add($"La curva del muro m{i + 1} es demasiado grande: la flecha maxima es la mitad del muro ({chord / 200.0:0.##} m).");
        }
        if (errors.Count > 0) return errors;

        var polygon = RoomOutline.Polygon(r);
        if (!RoomOutline.IsSimple(polygon))
            errors.Add("El contorno se cruza o se toca a si mismo.");
        else if (RoomOutline.SignedArea(polygon) <= 0)
            errors.Add("Los vertices del contorno deben ir en sentido antihorario (visto desde arriba).");
        // Caja envolvente (con las curvas) = (0,0) a (largo, ancho), redondeada al cm
        else if (Math.Round(polygon.Min(p => p.X)) != 0 || Math.Round(polygon.Min(p => p.Y)) != 0)
            errors.Add("El contorno (con sus curvas) debe empezar en x = 0 y y = 0: la esquina suroeste de su caja envolvente.");
        else if (Math.Round(polygon.Max(p => p.X)) != r.Length || Math.Round(polygon.Max(p => p.Y)) != r.Width)
            errors.Add($"El contorno (con sus curvas) debe medir lo mismo que el cuarto: {r.Length / 100.0:0.##} x {r.Width / 100.0:0.##} m (largo x ancho); "
                       + $"mide {(polygon.Max(p => p.X) - polygon.Min(p => p.X)) / 100:0.##} x {(polygon.Max(p => p.Y) - polygon.Min(p => p.Y)) / 100:0.##} m.");
        return errors;
    }
}
