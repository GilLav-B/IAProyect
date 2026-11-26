using InteriorDesign.Domain.State;

namespace InteriorDesign.Engine;

/// <summary>Punto en planta (cm).</summary>
public readonly record struct Pt(double X, double Y)
{
    public static Pt operator +(Pt a, Pt b) => new(a.X + b.X, a.Y + b.Y);
    public static Pt operator -(Pt a, Pt b) => new(a.X - b.X, a.Y - b.Y);
    public static Pt operator *(Pt a, double k) => new(a.X * k, a.Y * k);
    public double Length => Math.Sqrt(X * X + Y * Y);
}

/// <summary>
/// Un muro del cuarto: va de A a B. Recto (Bulge = 0) o arco con flecha Bulge (cm; &gt; 0 hacia afuera).
/// InteriorLeft = el interior del cuarto queda a la izquierda al recorrerlo de A a B.
/// Points = el muro como polilinea (los arcos en tramos de maximo <see cref="RoomOutline.ArcStepCm"/> cm).
/// </summary>
public sealed class WallEdge
{
    public required string Id { get; init; }
    public Pt A { get; init; }
    public Pt B { get; init; }
    public int Bulge { get; init; }
    public bool InteriorLeft { get; init; } = true;
    /// <summary>Largo del muro medido sobre el (en un arco, el largo del arco).</summary>
    public double Length { get; init; }
    public required IReadOnlyList<Pt> Points { get; init; }
    // Solo arcos
    public Pt Center { get; init; }
    public double Radius { get; init; }

    /// <summary>Punto a la distancia d desde A, medida sobre el muro.</summary>
    public Pt PointAt(double d)
    {
        if (Bulge == 0) return A + (B - A) * (d / Length);
        var alpha = Math.Sign(Bulge) * d / Radius;
        var v = A - Center;
        return Center + new Pt(v.X * Math.Cos(alpha) - v.Y * Math.Sin(alpha), v.X * Math.Sin(alpha) + v.Y * Math.Cos(alpha));
    }

    /// <summary>
    /// Zona libre pegada al muro entre las distancias pos y pos+width, de "depth" cm hacia dentro
    /// (perpendicular a la cuerda). En un muro recto y alineado a los ejes es el mismo rectangulo de zona_pared/6.
    /// </summary>
    public Pt[] Zone(double pos, double width, double depth)
    {
        var p1 = PointAt(pos);
        var p2 = PointAt(pos + width);
        var u = (p2 - p1) * (1 / (p2 - p1).Length);
        var n = InteriorLeft ? new Pt(-u.Y, u.X) : new Pt(u.Y, -u.X);
        return [p1, p2, p2 + n * depth, p1 + n * depth];
    }
}

/// <summary>
/// Contorno del cuarto. Sin outline: el rectangulo Length x Width con muros sur, este, norte y oeste (posiciones
/// desde el oeste o el sur, como siempre). Con outline: muros m1..mN, cada uno del vertice K al siguiente.
/// Los arcos se parten en tramos iguales de maximo 10 cm, con la misma formula que contorno_puntos/2 en diseno.pl.
/// </summary>
public static class RoomOutline
{
    public const double ArcStepCm = 10;
    public const double Eps = 1e-6;

    public static bool IsFreeform(RoomState r) => r.Outline is { Count: >= 3 };

    public static IReadOnlyList<WallEdge> Edges(RoomState r)
    {
        if (!IsFreeform(r))
        {
            double L = r.Length, W = r.Width;
            return
            [
                Straight("sur", new Pt(0, 0), new Pt(L, 0), true),
                Straight("este", new Pt(L, 0), new Pt(L, W), true),
                Straight("norte", new Pt(0, W), new Pt(L, W), false),
                Straight("oeste", new Pt(0, 0), new Pt(0, W), false),
            ];
        }
        var v = r.Outline!;
        var edges = new List<WallEdge>(v.Count);
        for (var i = 0; i < v.Count; i++)
        {
            var a = new Pt(v[i].X, v[i].Y);
            var b = new Pt(v[(i + 1) % v.Count].X, v[(i + 1) % v.Count].Y);
            edges.Add(v[i].Bulge == 0 ? Straight($"m{i + 1}", a, b, true) : Arc($"m{i + 1}", a, b, v[i].Bulge));
        }
        return edges;
    }

    public static WallEdge? Edge(RoomState r, string wall) => Edges(r).FirstOrDefault(e => e.Id == wall);

    private static WallEdge Straight(string id, Pt a, Pt b, bool interiorLeft) =>
        new() { Id = id, A = a, B = b, InteriorLeft = interiorLeft, Length = (b - a).Length, Points = [a, b] };

    /// <summary>arco_muro/7 en diseno.pl: centro, radio, barrido y puntos del arco.</summary>
    private static WallEdge Arc(string id, Pt a, Pt b, int s)
    {
        var c = (b - a).Length;
        var u = (b - a) * (1 / c);
        var outward = new Pt(u.Y, -u.X);
        var m = (a + b) * 0.5;
        double abs = Math.Abs(s);
        var r = (c * c / 4 + abs * abs) / (2 * abs);
        var center = m + outward * (s - Math.Sign(s) * r);
        var sweep = 4 * Math.Atan(2 * abs / c);
        var length = r * sweep;
        var k = Math.Max(1, (int)Math.Ceiling(length / ArcStepCm - 1e-9));
        var edge = new WallEdge { Id = id, A = a, B = b, Bulge = s, Length = length, Center = center, Radius = r, Points = [] };
        var pts = new List<Pt> { a };
        for (var i = 1; i < k; i++) pts.Add(edge.PointAt(i * length / k));
        pts.Add(b);
        return new WallEdge { Id = id, A = a, B = b, Bulge = s, Length = length, Center = center, Radius = r, Points = pts };
    }

    /// <summary>Contorno como poligono (sentido antihorario; sin repetir el primer punto).</summary>
    public static List<Pt> Polygon(RoomState r)
    {
        if (!IsFreeform(r)) return [new(0, 0), new(r.Length, 0), new(r.Length, r.Width), new(0, r.Width)];
        var pts = new List<Pt>();
        foreach (var e in Edges(r)) pts.AddRange(e.Points.Take(e.Points.Count - 1));
        return pts;
    }

    /// <summary>Area con signo (formula del zapato): &gt; 0 si va en sentido antihorario. cm2.</summary>
    public static double SignedArea(IReadOnlyList<Pt> p)
    {
        double s = 0;
        for (var i = 0; i < p.Count; i++)
        {
            var a = p[i];
            var b = p[(i + 1) % p.Count];
            s += a.X * b.Y - b.X * a.Y;
        }
        return s / 2;
    }

    /// <summary>Area del piso en cm2 (area_piso_cm2/2).</summary>
    public static double FloorArea(RoomState r) => IsFreeform(r) ? SignedArea(Polygon(r)) : (double)r.Length * r.Width;

    /// <summary>Punto dentro del poligono o sobre su borde.</summary>
    public static bool Contains(IReadOnlyList<Pt> poly, Pt q)
    {
        for (var i = 0; i < poly.Count; i++)
            if (DistToSegment(q, poly[i], poly[(i + 1) % poly.Count]) <= Eps) return true;
        var inside = false;
        for (int i = 0, j = poly.Count - 1; i < poly.Count; j = i++)
        {
            var (a, b) = (poly[i], poly[j]);
            if ((a.Y > q.Y) != (b.Y > q.Y) && q.X < (b.X - a.X) * (q.Y - a.Y) / (b.Y - a.Y) + a.X)
                inside = !inside;
        }
        return inside;
    }

    /// <summary>
    /// Figura convexa (huella de mueble, escalera, columna) completamente dentro del poligono:
    /// todas sus esquinas dentro y ningun tramo del contorno le cruza por dentro.
    /// </summary>
    public static bool ConvexInside(IReadOnlyList<Pt> poly, IReadOnlyList<Pt> convex)
    {
        if (!convex.All(c => Contains(poly, c))) return false;
        for (var i = 0; i < poly.Count; i++)
            if (ConvexOverlap(convex, [poly[i], poly[(i + 1) % poly.Count]])) return false;
        return true;
    }

    /// <summary>Solape estricto entre dos figuras convexas (eje separador); tocarse en el borde no cuenta.</summary>
    public static bool ConvexOverlap(IReadOnlyList<Pt> a, IReadOnlyList<Pt> b)
    {
        foreach (var axis in Normals(a).Concat(Normals(b)))
        {
            var (minA, maxA) = Project(a, axis);
            var (minB, maxB) = Project(b, axis);
            if (Math.Min(maxA, maxB) - Math.Max(minA, minB) <= Eps) return false;
        }
        return true;
    }

    private static IEnumerable<Pt> Normals(IReadOnlyList<Pt> p)
    {
        var n = p.Count == 2 ? 1 : p.Count;
        for (var i = 0; i < n; i++)
        {
            var d = p[(i + 1) % p.Count] - p[i];
            var len = d.Length;
            if (len > Eps) yield return new Pt(-d.Y / len, d.X / len);
        }
    }

    private static (double, double) Project(IReadOnlyList<Pt> p, Pt axis)
    {
        double min = double.MaxValue, max = double.MinValue;
        foreach (var q in p)
        {
            var v = q.X * axis.X + q.Y * axis.Y;
            min = Math.Min(min, v);
            max = Math.Max(max, v);
        }
        return (min, max);
    }

    public static double DistToSegment(Pt q, Pt a, Pt b)
    {
        var ab = b - a;
        var len2 = ab.X * ab.X + ab.Y * ab.Y;
        var t = len2 < Eps ? 0 : Math.Clamp(((q.X - a.X) * ab.X + (q.Y - a.Y) * ab.Y) / len2, 0, 1);
        return (q - (a + ab * t)).Length;
    }

    /// <summary>Dos tramos se tocan o se cruzan (incluye tocarse en un punto).</summary>
    public static bool SegmentsTouch(Pt a, Pt b, Pt c, Pt d) =>
        DistSegSeg(a, b, c, d) <= Eps;

    private static double DistSegSeg(Pt a, Pt b, Pt c, Pt d)
    {
        double Cross(Pt o, Pt p, Pt q) => (p.X - o.X) * (q.Y - o.Y) - (p.Y - o.Y) * (q.X - o.X);
        var d1 = Cross(c, d, a);
        var d2 = Cross(c, d, b);
        var d3 = Cross(a, b, c);
        var d4 = Cross(a, b, d);
        if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return 0;
        return Math.Min(Math.Min(DistToSegment(a, c, d), DistToSegment(b, c, d)), Math.Min(DistToSegment(c, a, b), DistToSegment(d, a, b)));
    }

    /// <summary>
    /// Deja un contorno (por ejemplo, el que propone la IA) en la forma que espera el motor:
    /// sentido antihorario (si viene al reves se invierte y se reacomodan muros, puertas y ventanas),
    /// esquina suroeste de la caja envolvente (con curvas) en (0,0) y Length/Width = esa caja.
    /// Escaleras y columnas se mueven junto con el contorno. No valida: eso lo hace RoomRules.
    /// </summary>
    public static RoomState Normalize(RoomState r)
    {
        if (!IsFreeform(r)) return r;
        var outline = r.Outline!.Select(v => new OutlineVertex { X = v.X, Y = v.Y, Bulge = v.Bulge }).ToList();
        var doors = r.Doors.Select(d => new DoorState { Id = d.Id, Wall = d.Wall, Position = d.Position, Width = d.Width }).ToList();
        var windows = r.Windows.Select(w => new WindowState { Id = w.Id, Wall = w.Wall, Position = w.Position, Width = w.Width, SillHeight = w.SillHeight, Height = w.Height }).ToList();
        var copy = Clone(r, outline, doors, windows);

        if (SignedArea(Polygon(copy)) < 0)
        {
            // Sentido horario: se invierte. El muro viejo i (v_i -> v_i+1) queda como el nuevo j = n-2-i, recorrido al reves;
            // la flecha conserva su signo (> 0 = hacia afuera del cuarto) y la posicion se mide desde el otro extremo.
            var n = outline.Count;
            var oldEdges = Edges(copy);
            var reversed = Enumerable.Range(0, n).Select(j => new OutlineVertex
            {
                X = outline[n - 1 - j].X, Y = outline[n - 1 - j].Y, Bulge = outline[((n - 2 - j) % n + n) % n].Bulge,
            }).ToList();
            string NewWall(string wall, int pos, int width, out int newPos)
            {
                newPos = pos;
                if (!wall.StartsWith('m') || !int.TryParse(wall[1..], out var k) || k < 1 || k > n) return wall;
                var i = k - 1;
                newPos = (int)Math.Round(oldEdges[i].Length - pos - width);
                return $"m{((n - 2 - i) % n + n) % n + 1}";
            }
            foreach (var d in doors) { d.Wall = NewWall(d.Wall, d.Position, d.Width, out var p); d.Position = p; }
            foreach (var w in windows) { w.Wall = NewWall(w.Wall, w.Position, w.Width, out var p); w.Position = p; }
            outline = reversed;
            copy = Clone(r, outline, doors, windows);
        }

        var poly = Polygon(copy);
        var dx = (int)Math.Round(poly.Min(p => p.X));
        var dy = (int)Math.Round(poly.Min(p => p.Y));
        foreach (var v in outline) { v.X -= dx; v.Y -= dy; }
        copy = Clone(r, outline, doors, windows);
        copy.Stairs = r.Stairs.Select(s => new StairState { Id = s.Id, X = s.X - dx, Y = s.Y - dy, Width = s.Width, Depth = s.Depth, Ascends = s.Ascends }).ToList();
        copy.Columns = r.Columns.Select(c => new ColumnState { Id = c.Id, X = c.X - dx, Y = c.Y - dy, Width = c.Width, Depth = c.Depth }).ToList();
        var moved = Polygon(copy);
        copy.Length = (int)Math.Round(moved.Max(p => p.X));
        copy.Width = (int)Math.Round(moved.Max(p => p.Y));
        return copy;
    }

    private static RoomState Clone(RoomState r, List<OutlineVertex> outline, List<DoorState> doors, List<WindowState> windows) => new()
    {
        Id = r.Id, Name = r.Name, SpaceType = r.SpaceType, Length = r.Length, Width = r.Width, Height = r.Height,
        MeasurementSource = r.MeasurementSource, Doors = doors, Windows = windows, Columns = r.Columns, Stairs = r.Stairs,
        Outline = outline, Surfaces = r.Surfaces, Commercial = r.Commercial,
    };

    /// <summary>El contorno no se cruza ni se toca a si mismo (fuera de los tramos vecinos).</summary>
    public static bool IsSimple(IReadOnlyList<Pt> p)
    {
        var n = p.Count;
        for (var i = 0; i < n; i++)
            for (var j = i + 2; j < n; j++)
            {
                if (i == 0 && j == n - 1) continue; // vecinos por el cierre
                if (SegmentsTouch(p[i], p[(i + 1) % n], p[j], p[(j + 1) % n])) return false;
            }
        return true;
    }
}
