using InteriorDesign.Domain.State;

namespace InteriorDesign.Engine.Tests;

/// <summary>Calidad del diseno: reglas de ergonomia y circulacion con sus numeros.</summary>
public class DesignQualityTests
{
    private static readonly DesignEngine Engine = new(States.Catalog());
    private static readonly DesignQuality Quality = new(Engine);

    private static PlacedObject Obj(string id, string cat, int x, int y, int rot = 0) => new()
    {
        InstanceId = id, CatalogId = cat, Type = Engine.Product(cat)!.Category, Position = new Position { X = x, Y = y }, Rotation = rot,
    };

    /// <summary>Sala de 600 x 500 con puerta al sur (oeste) y ventana al norte.</summary>
    private static DesignState Room(params PlacedObject[] objects)
    {
        var s = States.D4;
        s.Room.SpaceType = "sala";
        s.Room.Length = 600; s.Room.Width = 500; s.Room.Height = 270;
        s.Room.Outline = null;
        s.Room.Doors = [new DoorState { Id = "p1", Wall = "sur", Position = 20, Width = 90 }];
        s.Room.Windows = [new WindowState { Id = "v1", Wall = "norte", Position = 200, Width = 150, SillHeight = 90 }];
        s.Room.Stairs = [];
        s.Objects = objects.ToList();
        return s;
    }

    private static QualityItem Item(QualityReport r, string id) => r.Items.First(i => i.Id == id);

    [Fact]
    public void Sala_bien_acomodada_saca_buena_calificacion()
    {
        // TV de 65" (165 cm de diagonal) a ~3 m del sofa que la mira; mesa a 40 cm; alfombra bajo la mesa
        var s = Room(
            Obj("sofa", "sofa_003", 220, 40, 180),       // 160x85, frente al norte (mira a la TV)
            Obj("mesa", "mesa_centro_001", 245, 165),    // 110x60: 40 cm del sofa (sofa termina en y=125)
            Obj("mueble", "mueble_tv_001", 210, 455, 0),
            Obj("tv", "tv_65", 228, 460, 0),
            Obj("alf", "alfombra_001", 150, 100, 90),    // 300x200: cubre la mesa y pisa el sofa
            Obj("lamp", "lampara_001", 120, 40),
            Obj("lamp2", "lampara_001", 520, 400));
        var r = Quality.Evaluate(s);
        Assert.Equal("bien", Item(r, "mesa_centro").Status);
        Assert.Equal("bien", Item(r, "sofa_tv").Status);
        Assert.Equal("bien", Item(r, "punto_focal").Status);
        Assert.Equal("bien", Item(r, "alfombra").Status);
        Assert.Equal("bien", Item(r, "acceso").Status);
        Assert.True(r.Score >= 80, $"Calificacion {r.Score}: {string.Join(" | ", r.Items.Select(i => $"{i.Id}={i.Status} {i.Detail}"))}");
    }

    [Fact]
    public void Mesa_pegada_y_sofa_de_espaldas_a_la_TV_se_explican()
    {
        var s = Room(
            Obj("sofa", "sofa_003", 220, 40, 0),         // frente al sur: de espaldas a la TV del norte
            Obj("mesa", "mesa_centro_001", 245, 135),    // 10 cm del sofa
            Obj("tv", "tv_65", 228, 480, 0));
        var r = Quality.Evaluate(s);
        var mesa = Item(r, "mesa_centro");
        Assert.Equal("mal", mesa.Status);
        Assert.Contains("10 cm", mesa.Detail);
        Assert.Equal("mal", Item(r, "sofa_tv").Status);
        Assert.Contains("sofa", Item(r, "punto_focal").InstanceIds);
    }

    [Fact]
    public void Paso_estrecho_entre_muebles_y_asiento_sin_acceso()
    {
        // Libreros que encierran al sillon: paso de 30 cm y sin acceso de 60 cm desde la puerta
        var s = Room(
            Obj("lib1", "librero_001", 300, 200, 90),    // 30x80 girado
            Obj("lib2", "librero_001", 360, 200, 90),
            Obj("sillon", "concepto_001", 400, 400));
        var r = Quality.Evaluate(s);
        var circ = Item(r, "circulacion");
        Assert.NotEqual("bien", circ.Status);
        Assert.Contains("lib1", circ.InstanceIds);
        Assert.Contains("lib2", circ.InstanceIds);
    }

    [Fact]
    public void Sin_muebles_no_califica_y_cuarto_vacio_de_lamparas_lo_dice()
    {
        Assert.Equal(0, Quality.Evaluate(Room()).Score);
        var r = Quality.Evaluate(Room(Obj("sofa", "sofa_003", 220, 40, 180)));
        Assert.Equal("mal", Item(r, "iluminacion").Status);
        Assert.Contains("0 lampara", Item(r, "iluminacion").Detail);
    }
}
