using System.Text.Json;
using InteriorDesign.Domain.State;
using InteriorDesign.Infrastructure.Mapping;

namespace InteriorDesign.Engine.Tests;

/// <summary>Planta libre: contorno con muros rectos y curvos (geometria y validacion del cuarto).</summary>
public class OutlineTests
{
    private static OutlineVertex V(int x, int y, int bulge = 0) => new() { X = x, Y = y, Bulge = bulge };

    /// <summary>Cuarto en L de 600 x 500: le falta la esquina noreste (300 x 200).</summary>
    private static RoomState LRoom() => new()
    {
        Id = "hl", SpaceType = "sala", Length = 600, Width = 500, Height = 270,
        Outline = [V(0, 0), V(600, 0), V(600, 300), V(300, 300), V(300, 500), V(0, 500)],
        Doors = [new DoorState { Id = "p1", Wall = "m1", Position = 50, Width = 90 }],
        Windows = [new WindowState { Id = "v1", Wall = "m5", Position = 100, Width = 120, SillHeight = 90 }],
    };

    /// <summary>Cuarto de 600 x 500 con el muro norte curvo hacia afuera (flecha 100): el arco llega a y = 500.</summary>
    private static RoomState CurvedRoom() => new()
    {
        Id = "hc", SpaceType = "sala", Length = 600, Width = 500, Height = 270,
        Outline = [V(0, 0), V(600, 0), V(600, 400, 100), V(0, 400)],
    };

    [Fact]
    public void Rectangulo_sin_contorno_sigue_con_paredes_cardinales()
    {
        var r = new RoomState { Id = "h", SpaceType = "sala", Length = 520, Width = 380, Height = 270 };
        var edges = RoomOutline.Edges(r);
        Assert.Equal(["sur", "este", "norte", "oeste"], edges.Select(e => e.Id));
        Assert.Equal(520 * 380, RoomOutline.FloorArea(r));
        // La zona de un muro recto es el mismo rectangulo de zona_pared/6
        var zone = RoomOutline.Edge(r, "norte")!.Zone(100, 150, 40);
        Assert.Equal([new Pt(100, 380), new Pt(250, 380), new Pt(250, 340), new Pt(100, 340)], zone);
    }

    [Fact]
    public void Cuarto_en_L_tiene_6_muros_y_su_area_real()
    {
        var r = LRoom();
        Assert.Empty(RoomRules.Validate(r));
        Assert.Equal(["m1", "m2", "m3", "m4", "m5", "m6"], RoomOutline.Edges(r).Select(e => e.Id));
        Assert.Equal(600 * 500 - 300 * 200, RoomOutline.FloorArea(r), 6);
        Assert.Equal(300, RoomOutline.Edge(r, "m3")!.Length, 6);
        Assert.Equal(200, RoomOutline.Edge(r, "m4")!.Length, 6);
    }

    [Fact]
    public void En_el_L_un_mueble_en_la_esquina_que_falta_queda_fuera()
    {
        var poly = RoomOutline.Polygon(LRoom());
        Assert.True(RoomOutline.ConvexInside(poly, Box(50, 50, 200, 100)));
        Assert.False(RoomOutline.ConvexInside(poly, Box(400, 350, 100, 80)));   // en la esquina que falta
        Assert.False(RoomOutline.ConvexInside(poly, Box(250, 250, 100, 100)));  // la esquina interior le cruza
        Assert.True(RoomOutline.ConvexInside(poly, Box(200, 300, 100, 200)));  // pegado a los muros: si cabe
    }

    [Fact]
    public void Muro_curvo_se_parte_en_tramos_de_10_cm_y_su_largo_es_el_del_arco()
    {
        var r = CurvedRoom();
        Assert.Empty(RoomRules.Validate(r));
        var arc = RoomOutline.Edge(r, "m3")!;
        // cuerda 600, flecha 100: radio = (300^2 + 100^2) / 200 = 500; barrido = 4 atan(200/600)
        Assert.Equal(500, arc.Radius, 6);
        var expected = 500 * 4 * Math.Atan(200.0 / 600);
        Assert.Equal(expected, arc.Length, 6);
        Assert.Equal((int)Math.Ceiling(expected / 10) + 1, arc.Points.Count);
        Assert.All(arc.Points.Zip(arc.Points.Skip(1)), p => Assert.True((p.Second - p.First).Length <= 10));
        // A la mitad del arco esta la cima: (300, 500)
        var mid = arc.PointAt(arc.Length / 2);
        Assert.Equal(300, mid.X, 6);
        Assert.Equal(500, mid.Y, 6);
        Assert.True(RoomOutline.FloorArea(r) > 600 * 400);
    }

    [Theory]
    [InlineData("caja envolvente", 700)]
    [InlineData("flecha mayor que medio muro", 0)]
    public void Contorno_invalido_se_explica(string caso, int length)
    {
        var r = CurvedRoom();
        if (length > 0) r.Length = length;
        else r.Outline![2].Bulge = 400;
        Assert.NotEmpty(RoomRules.Validate(r));
        _ = caso;
    }

    [Fact]
    public void Contorno_en_sentido_horario_o_cruzado_se_rechaza()
    {
        var r = LRoom();
        r.Outline!.Reverse();
        r.Doors = []; r.Windows = [];
        Assert.Contains(RoomRules.Validate(r), e => e.Contains("antihorario"));

        var bow = new RoomState
        {
            Id = "hx", SpaceType = "sala", Length = 400, Width = 400, Height = 270,
            Outline = [V(0, 0), V(400, 400), V(400, 0), V(0, 400)],
        };
        Assert.Contains(RoomRules.Validate(bow), e => e.Contains("cruza"));
    }

    [Fact]
    public void Puerta_en_muro_inexistente_o_mas_larga_que_el_muro()
    {
        var r = LRoom();
        r.Doors[0].Wall = "m9";
        r.Windows[0].Position = 250; // m5 mide 300: 250 + 120 se sale
        var errors = RoomRules.Validate(r);
        Assert.Contains(errors, e => e.Contains("m9"));
        Assert.Contains(errors, e => e.Contains("v1") && e.Contains("se sale"));
    }

    [Fact]
    public void Escalera_en_la_esquina_que_falta_queda_fuera()
    {
        var r = LRoom();
        r.Stairs = [new StairState { Id = "e1", X = 450, Y = 320, Width = 100, Depth = 150, Ascends = "norte" }];
        Assert.Contains(RoomRules.Validate(r), e => e.Contains("e1"));
    }

    [Fact]
    public void Contorno_se_guarda_y_regresa_igual_en_la_BD()
    {
        var r = CurvedRoom();
        var back = StateMapper.ToState(StateMapper.ToEntity(r, "proy", []));
        Assert.Equal(JsonSerializer.Serialize(r.Outline, StateJson.Options), JsonSerializer.Serialize(back.Outline, StateJson.Options));
        var rect = new RoomState { Id = "h", SpaceType = "sala", Length = 520, Width = 380, Height = 270 };
        Assert.Null(StateMapper.ToState(StateMapper.ToEntity(rect, "proy", [])).Outline);
    }

    [Fact]
    public void Motor_detecta_fuera_puerta_en_arco_y_ventana_en_planta_libre()
    {
        var engine = new DesignEngine(States.Catalog());
        var s = States.D4;
        s.Room = CurvedRoom();
        s.Room.Doors = [new DoorState { Id = "p1", Wall = "m3", Position = 250, Width = 100 }];
        s.Room.Windows = [new WindowState { Id = "v1", Wall = "m2", Position = 100, Width = 150, SillHeight = 40 }];
        s.Requirements = [];
        PlacedObject O(string id, string cat, int x, int y) => new()
        {
            InstanceId = id, CatalogId = cat, Type = engine.Product(cat)!.Category, Position = new Position { X = x, Y = y },
        };
        s.Objects = [O("a", "mesa_centro_001", 260, 400), O("b", "librero_001", 0, 440), O("c", "sofa_003", 200, 150),
                     O("d", "lampara_001", 570, 150), O("e", "planta_001", 520, 450)];
        var c = engine.Conflicts(s).Select(x => x.ToString()).ToList();
        Assert.Contains("bloquea_puerta(a,p1)", c);
        Assert.Contains("fuera_de_habitacion(b)", c);
        Assert.Contains("fuera_de_habitacion(e)", c);
        Assert.Contains("bloquea_ventana(d,v1)", c);
        Assert.DoesNotContain(c, x => x.Contains("(c"));
        Assert.DoesNotContain("fuera_de_habitacion(a)", c); // bajo el arco si cabe
    }

    private static Pt[] Box(int x, int y, int w, int d) => [new(x, y), new(x + w, y), new(x + w, y + d), new(x, y + d)];
}
