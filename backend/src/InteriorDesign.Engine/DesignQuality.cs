using InteriorDesign.Domain.State;

namespace InteriorDesign.Engine;

/// <summary>Una regla de calidad evaluada: bien, mejorable o mal, con el porque en numeros y los muebles que toca.</summary>
public record QualityItem(string Id, string Title, string Status, string Detail, IReadOnlyList<string> InstanceIds);

/// <summary>Calificacion de 0 a 100 y las reglas que la explican.</summary>
public record QualityReport(int Score, string Verdict, IReadOnlyList<QualityItem> Items);

/// <summary>
/// Calidad del diseno (no solo validez): circulacion, distancias ergonomicas, punto focal, iluminacion y balance.
/// Es una AYUDA: no bloquea nada (los conflictos siguen siendo los de diseno.pl). Medidas [SUPUESTO] de practica comun
/// de diseno de interiores, documentadas en docs/decisiones.md. Medidas en cm.
/// </summary>
public class DesignQuality(DesignEngine engine)
{
    /// <summary>[SUPUESTO] paso minimo comodo entre muebles y paso ideal.</summary>
    public const int PassMin = 60, PassGood = 90;
    /// <summary>[SUPUESTO] sofa - mesa de centro: ideal 35-50, aceptable 30-60.</summary>
    public const int CoffeeMin = 35, CoffeeMax = 50, CoffeeOkMin = 30, CoffeeOkMax = 60;
    /// <summary>[SUPUESTO] distancia sofa - TV en multiplos de la diagonal: ideal 1.2-2.5.</summary>
    public const double TvMin = 1.2, TvMax = 2.5;
    /// <summary>[SUPUESTO] espacio libre detras de una silla para levantarse, a un lado y al pie de la cama, detras de la silla de escritorio.</summary>
    public const int ChairBack = 40, BedSide = 60, DeskBack = 60;
    /// <summary>[SUPUESTO] m2 de piso por cada lampara de apoyo.</summary>
    public const double M2PerLamp = 12;

    private static readonly HashSet<string> Seats = ["sofa", "sillon"];
    // Pares que van juntos a proposito (no cuentan como paso estrecho)
    private static readonly HashSet<(string, string)> Companions =
    [
        ("sofa", "mesa_centro"), ("sillon", "mesa_centro"), ("mesa_comedor", "silla_comedor"), ("silla_comedor", "silla_comedor"),
        ("escritorio", "silla_oficina"), ("isla", "silla_comedor"), ("cama", "lampara"), ("mueble_tv", "televisor"),
        ("sofa", "lampara"), ("sillon", "lampara"), ("sofa", "sillon"), ("librero", "planta"),
    ];

    private sealed record Piece(PlacedObject Obj, ProductState P, Pt[] Shape, Pt Center, Pt Front, bool Floor)
    {
        public string Cat => P.Category;
        public string Id => Obj.InstanceId;
    }

    public QualityReport Evaluate(DesignState s)
    {
        var poly = RoomOutline.Polygon(s.Room);
        var pieces = s.Objects
            .Select(o => (o, p: engine.Product(o.CatalogId)))
            .Where(x => x.p is not null)
            .Select(x =>
            {
                var f = Geometry.Footprint(x.p!.Dimensions, x.o.Position.X, x.o.Position.Y, x.o.Rotation);
                var shape = f.Corners.Select(c => new Pt(c.X, c.Y)).ToArray();
                var center = new Pt(shape.Average(c => c.X), shape.Average(c => c.Y));
                var t = x.o.Rotation * Math.PI / 180;
                // 0 = el frente mira al sur; 90 = al este (antihorario)
                var front = new Pt(Math.Sin(t), -Math.Cos(t));
                return new Piece(x.o, x.p!, shape, center, front, !engine.Rules.NoFloorArea.Contains(x.p!.Category));
            })
            .ToList();

        var items = new List<QualityItem>();
        if (pieces.Count == 0)
            return new QualityReport(0, "Agrega muebles para calificar el diseno.", items);

        bool Free(Pt q, Piece? ignore) =>
            RoomOutline.Contains(poly, q) && !pieces.Any(o => o.Floor && o != ignore && RoomOutline.Contains(o.Shape, q) && Inside(o.Shape, q));

        // Distancia libre desde el borde de una pieza en una direccion (hasta muro u otro mueble), maximo 200
        int Clear(Piece p, Pt dir)
        {
            var half = HalfExtent(p, dir);
            for (var d = 0; d <= 200; d += 5)
            {
                var q = p.Center + dir * (half + d + 1);
                if (!Free(q, p)) return d;
            }
            return 200;
        }

        var sofas = pieces.Where(p => p.Cat == "sofa").ToList();
        var seats = pieces.Where(p => Seats.Contains(p.Cat)).ToList();
        var tvs = pieces.Where(p => p.Cat == "televisor").ToList();

        // 1. Sofa - TV: distancia segun la diagonal y que el sofa mire a la TV
        foreach (var sofa in sofas)
            foreach (var tv in tvs)
            {
                var inches = tv.P.Attributes.TryGetValue("pulgadas", out var pv) && pv.TryGetInt32(out var pi) ? pi : 55;
                var diag = inches * 2.54;
                var dist = (tv.Center - sofa.Center).Length;
                var ratio = dist / diag;
                var facing = Angle(sofa.Front, tv.Center - sofa.Center);
                var okDist = ratio is >= TvMin and <= TvMax;
                var status = okDist && facing <= 30 ? "bien" : (ratio is >= 1 and <= 3 && facing <= 50) ? "mejorable" : "mal";
                items.Add(new("sofa_tv", "Sofa y televisor", status,
                    $"{dist / 100:0.00} m a una TV de {inches}\" ({ratio:0.0} veces la diagonal; ideal {TvMin}-{TvMax}); el sofa la mira con {facing:0} grados de giro (ideal 30 o menos).",
                    [sofa.Id, tv.Id]));
            }

        // 2. Sofa / sillon - mesa de centro
        foreach (var table in pieces.Where(p => p.Cat == "mesa_centro"))
        {
            var near = seats.Select(sv => (seat: sv, gap: Gap(sv.Shape, table.Shape))).OrderBy(x => x.gap).FirstOrDefault();
            if (near.seat is null) continue;
            var g = near.gap;
            var status = g is >= CoffeeMin and <= CoffeeMax ? "bien" : g is >= CoffeeOkMin and <= CoffeeOkMax ? "mejorable" : "mal";
            items.Add(new("mesa_centro", "Mesa de centro al alcance", status,
                $"{g:0} cm entre {near.seat.P.Name} y la mesa (ideal {CoffeeMin}-{CoffeeMax} cm: se alcanza sin estorbar el paso).",
                [near.seat.Id, table.Id]));
        }

        // 3. Circulacion: pasos estrechos entre muebles que no van juntos
        var tight = new List<(Piece A, Piece B, double G)>();
        var floor = pieces.Where(p => p.Floor).ToList();
        for (var i = 0; i < floor.Count; i++)
            for (var j = i + 1; j < floor.Count; j++)
            {
                var (a, b) = (floor[i], floor[j]);
                if (Companions.Contains((a.Cat, b.Cat)) || Companions.Contains((b.Cat, a.Cat))) continue;
                var g = Gap(a.Shape, b.Shape);
                if (g > 0.5 && g < PassMin) tight.Add((a, b, g));
            }
        items.Add(new("circulacion", "Circulacion entre muebles", tight.Count == 0 ? "bien" : tight.Count <= 1 ? "mejorable" : "mal",
            tight.Count == 0
                ? $"No hay pasos de menos de {PassMin} cm entre muebles (comodo desde {PassGood} cm)."
                : string.Join(" ", tight.Take(3).Select(t => $"{t.A.P.Name} y {t.B.P.Name}: {t.G:0} cm.")) + $" Un paso necesita al menos {PassMin} cm.",
            tight.SelectMany(t => new[] { t.A.Id, t.B.Id }).Distinct().ToList()));

        // 4. Acceso desde la puerta: cada asiento se alcanza por un paso de 60 cm
        if (s.Room.Doors.Count > 0 && seats.Count > 0)
        {
            var reach = Reachable(s, poly, pieces);
            // Se llega a un asiento por su frente o por uno de sus lados (frente a la sala suele estar la mesa de centro)
            bool Reaches(Piece p)
            {
                var side = new Pt(-p.Front.Y, p.Front.X);
                return new[] { p.Front, side, side * -1 }.Any(dir => reach(p.Center + dir * (HalfExtent(p, dir) + 45)));
            }
            var blocked = seats.Where(p => !Reaches(p)).ToList();
            items.Add(new("acceso", "Acceso desde la puerta", blocked.Count == 0 ? "bien" : "mal",
                blocked.Count == 0
                    ? "Desde la puerta se llega a cada asiento (por su frente o un lado) por un paso de al menos 60 cm."
                    : $"No se llega con un paso de 60 cm a: {string.Join(", ", blocked.Select(b => b.P.Name))}.",
                blocked.Select(b => b.Id).ToList()));
        }

        // 5. Punto focal: los asientos miran a la TV (o a la ventana si no hay TV)
        if (seats.Count > 0)
        {
            Pt? focus = tvs.Count > 0 ? tvs[0].Center : WindowCenter(s);
            if (focus is { } fc)
            {
                var facingSeats = seats.Where(p => Angle(p.Front, fc - p.Center) <= 60).ToList();
                var share = (double)facingSeats.Count / seats.Count;
                items.Add(new("punto_focal", "Punto focal", share >= 0.99 ? "bien" : share >= 0.5 ? "mejorable" : "mal",
                    $"{facingSeats.Count} de {seats.Count} asientos miran hacia {(tvs.Count > 0 ? "la TV" : "la ventana")} (giro de 60 grados o menos).",
                    seats.Except(facingSeats).Select(p => p.Id).ToList()));
            }
        }

        // 6. Comedor e isla: espacio detras de cada silla para levantarse
        var chairs = pieces.Where(p => p.Cat == "silla_comedor").ToList();
        if (chairs.Count > 0)
        {
            var cramped = chairs.Select(c => (c, free: Clear(c, c.Front * -1))).Where(x => x.free < ChairBack).ToList();
            items.Add(new("sillas", "Espacio detras de las sillas", cramped.Count == 0 ? "bien" : cramped.Count < chairs.Count ? "mejorable" : "mal",
                cramped.Count == 0
                    ? $"Todas las sillas tienen al menos {ChairBack} cm libres detras para levantarse."
                    : $"{cramped.Count} de {chairs.Count} sillas tienen menos de {ChairBack} cm detras (minimo {cramped.Min(x => x.free)} cm).",
                cramped.Select(x => x.c.Id).ToList()));
        }

        // 7. Cama: paso a un lado y al pie
        foreach (var bed in pieces.Where(p => p.Cat == "cama"))
        {
            var side = new Pt(-bed.Front.Y, bed.Front.X);
            var left = Clear(bed, side);
            var right = Clear(bed, side * -1);
            var foot = Clear(bed, bed.Front);
            var okSide = Math.Max(left, right) >= BedSide;
            var okFoot = foot >= BedSide;
            items.Add(new("cama", "Paso alrededor de la cama", okSide && okFoot ? "bien" : okSide || okFoot ? "mejorable" : "mal",
                $"Lados: {left} y {right} cm; al pie: {foot} cm (al menos {BedSide} cm en un lado y al pie).", [bed.Id]));
        }

        // 8. Escritorio: espacio para la silla
        foreach (var chair in pieces.Where(p => p.Cat == "silla_oficina"))
        {
            var back = Clear(chair, chair.Front * -1);
            items.Add(new("escritorio", "Espacio para la silla del escritorio", back >= DeskBack ? "bien" : back >= DeskBack / 2 ? "mejorable" : "mal",
                $"{back} cm libres detras de la silla (al menos {DeskBack} cm para moverse).", [chair.Id]));
        }

        // 9. Iluminacion de apoyo
        var area = RoomOutline.FloorArea(s.Room) / 10000;
        var lamps = pieces.Count(p => p.Cat == "lampara");
        var needed = Math.Max(1, (int)Math.Ceiling(area / M2PerLamp));
        items.Add(new("iluminacion", "Iluminacion de apoyo", lamps >= needed ? "bien" : lamps > 0 ? "mejorable" : "mal",
            $"{lamps} lampara(s) para {area:0.0} m2 (recomendado {needed}: una por cada {M2PerLamp:0} m2, ademas de la luz de techo).",
            pieces.Where(p => p.Cat == "lampara").Select(p => p.Id).ToList()));

        // 10. Balance: cuanto piso ocupan los muebles
        var occupied = floor.Sum(p => (double)p.P.Dimensions.Width * p.P.Dimensions.Depth) / 10000;
        var share2 = area > 0 ? occupied / area : 0;
        items.Add(new("balance", "Balance de espacio libre", share2 is >= 0.2 and <= 0.45 ? "bien" : share2 is >= 0.12 and <= 0.55 ? "mejorable" : "mal",
            $"Los muebles ocupan {share2:P0} del piso (comodo entre 20% y 45%; mas de 60% es conflicto).", []));

        // 11. Alfombra que une la zona de estar
        foreach (var rug in pieces.Where(p => p.Cat == "alfombra"))
        {
            var table = pieces.FirstOrDefault(p => p.Cat == "mesa_centro");
            var underTable = table is not null && table.Shape.All(c => RoomOutline.Contains(rug.Shape, c));
            var touchesSeat = seats.Any(sv => RoomOutline.ConvexOverlap(rug.Shape, sv.Shape));
            if (table is null && seats.Count == 0) continue;
            items.Add(new("alfombra", "Alfombra que une la sala", underTable && touchesSeat ? "bien" : underTable || touchesSeat ? "mejorable" : "mal",
                $"{(underTable ? "La mesa queda completa sobre la alfombra" : "La mesa no queda completa sobre la alfombra")}; " +
                $"{(touchesSeat ? "las patas delanteras de los asientos la pisan" : "ningun asiento la pisa")} (asi la zona de estar se lee como una sola).",
                [rug.Id]));
        }

        var points = items.Sum(i => i.Status switch { "bien" => 1.0, "mejorable" => 0.5, _ => 0.0 });
        var score = items.Count == 0 ? 0 : (int)Math.Round(100 * points / items.Count);
        var verdict = score >= 85 ? "Muy buen diseno" : score >= 65 ? "Buen diseno con detalles por mejorar" : score >= 45 ? "Funciona, pero hay que mejorarlo" : "Necesita cambios";
        return new QualityReport(score, verdict, items);
    }

    // ---------------------------------------------------------------- geometria

    /// <summary>Distancia del centro al borde de la pieza en esa direccion (proyeccion de la huella).</summary>
    private static double HalfExtent(Piece p, Pt dir) => p.Shape.Max(c => (c - p.Center).X * dir.X + (c - p.Center).Y * dir.Y);

    private static bool Inside(Pt[] shape, Pt q) => RoomOutline.Contains(shape, q);

    private static double Angle(Pt a, Pt b)
    {
        var la = a.Length;
        var lb = b.Length;
        if (la < 1e-9 || lb < 1e-9) return 0;
        var cos = Math.Clamp((a.X * b.X + a.Y * b.Y) / (la * lb), -1, 1);
        return Math.Acos(cos) * 180 / Math.PI;
    }

    /// <summary>Hueco minimo entre dos figuras convexas (0 si se tocan o se enciman).</summary>
    private static double Gap(Pt[] a, Pt[] b)
    {
        if (RoomOutline.ConvexOverlap(a, b)) return 0;
        var best = double.MaxValue;
        for (var i = 0; i < a.Length; i++)
            for (var j = 0; j < b.Length; j++)
            {
                best = Math.Min(best, RoomOutline.DistToSegment(a[i], b[j], b[(j + 1) % b.Length]));
                best = Math.Min(best, RoomOutline.DistToSegment(b[j], a[i], a[(i + 1) % a.Length]));
            }
        return best;
    }

    private static Pt? WindowCenter(DesignState s)
    {
        var w = s.Room.Windows.FirstOrDefault();
        var e = w is null ? null : RoomOutline.Edge(s.Room, w.Wall);
        return e is null ? null : e.PointAt(w!.Position + w.Width / 2.0);
    }

    /// <summary>
    /// Celdas de 10 cm alcanzables desde la puerta con un "cuerpo" de 60 cm (30 cm de radio): se libra un mueble
    /// si su huella crecida 30 cm no cubre la celda. Regresa una funcion que dice si un punto es alcanzable.
    /// </summary>
    private static Func<Pt, bool> Reachable(DesignState s, List<Pt> poly, List<Piece> pieces)
    {
        const int cell = 10, radius = 30;
        int nx = s.Room.Length / cell + 1, ny = s.Room.Width / cell + 1;
        var blocked = new bool[nx, ny];
        var solids = pieces.Where(p => p.Floor).ToList();
        for (var i = 0; i < nx; i++)
            for (var j = 0; j < ny; j++)
            {
                var q = new Pt(i * cell + cell / 2.0, j * cell + cell / 2.0);
                blocked[i, j] = !RoomOutline.Contains(poly, q)
                    || poly.Select((a, k) => RoomOutline.DistToSegment(q, a, poly[(k + 1) % poly.Count])).Min() < radius
                    || solids.Any(o => RoomOutline.Contains(o.Shape, q) || o.Shape.Select((a, k) => RoomOutline.DistToSegment(q, a, o.Shape[(k + 1) % o.Shape.Length])).Min() < radius);
            }
        var seen = new bool[nx, ny];
        var queue = new Queue<(int, int)>();
        foreach (var d in s.Room.Doors)
        {
            var e = RoomOutline.Edge(s.Room, d.Wall);
            if (e is null) continue;
            var a = e.PointAt(d.Position);
            var b = e.PointAt(d.Position + d.Width);
            var len = (b - a).Length;
            var u = (b - a) * (1 / len);
            var inward = e.InteriorLeft ? new Pt(-u.Y, u.X) : new Pt(u.Y, -u.X);
            var start = (a + b) * 0.5 + inward * (radius + 15);
            var (si, sj) = ((int)(start.X / cell), (int)(start.Y / cell));
            if (si >= 0 && sj >= 0 && si < nx && sj < ny && !blocked[si, sj] && !seen[si, sj]) { seen[si, sj] = true; queue.Enqueue((si, sj)); }
        }
        while (queue.Count > 0)
        {
            var (i, j) = queue.Dequeue();
            foreach (var (di, dj) in new[] { (1, 0), (-1, 0), (0, 1), (0, -1) })
            {
                int a = i + di, b = j + dj;
                if (a < 0 || b < 0 || a >= nx || b >= ny || blocked[a, b] || seen[a, b]) continue;
                seen[a, b] = true;
                queue.Enqueue((a, b));
            }
        }
        return q =>
        {
            // El punto (frente del asiento) se alcanza si alguna celda vista esta a 35 cm o menos
            int ci = (int)(q.X / cell), cj = (int)(q.Y / cell);
            for (var i = Math.Max(0, ci - 4); i <= Math.Min(nx - 1, ci + 4); i++)
                for (var j = Math.Max(0, cj - 4); j <= Math.Min(ny - 1, cj + 4); j++)
                    if (seen[i, j] && (new Pt(i * cell + cell / 2.0, j * cell + cell / 2.0) - q).Length <= 35) return true;
            return false;
        };
    }
}
