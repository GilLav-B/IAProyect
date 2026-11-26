using InteriorDesign.Domain.State;

namespace InteriorDesign.Engine.Tests;

/// <summary>Escaleras (elemento estructural) y espacio loft: nada encima de la escalera ni en la franja libre al pie.</summary>
public class StairsTests
{
    private static readonly DesignEngine Engine = new(States.Catalog());

    private static DesignState Loft()
    {
        var s = States.D4;
        s.Room.SpaceType = "loft";
        s.Room.Length = 600; s.Room.Width = 450; s.Room.Height = 300;
        s.Room.Doors = [];
        s.Room.Windows = [];
        s.Room.Stairs = [new StairState { Id = "e1", X = 0, Y = 170, Width = 100, Depth = 280, Ascends = "norte" }];
        s.Objects = [];
        s.Requirements = [];
        return s;
    }

    private static PlacedObject Obj(string id, string catalogId, int x, int y, int rot = 0) => new()
    {
        InstanceId = id, CatalogId = catalogId, Type = Engine.Product(catalogId)!.Category, Position = new Position { X = x, Y = y }, Rotation = rot,
    };

    [Fact]
    public void Mueble_encima_de_la_escalera_es_conflicto()
    {
        var s = Loft();
        s.Objects.Add(Obj("so", "sofa_003", 0, 250, 90));
        Assert.Contains("sobre_escalera(so,e1)", Engine.Conflicts(s).Select(t => t.ToString()));
    }

    [Fact]
    public void Mueble_al_pie_de_la_escalera_es_conflicto_y_la_alfombra_no()
    {
        var s = Loft();
        s.Objects.Add(Obj("me", "mesa_centro_001", 10, 100)); // franja libre: y de 80 a 170
        s.Objects.Add(Obj("al", "alfombra_001", 120, 60));
        var conflicts = Engine.Conflicts(s).Select(t => t.ToString()).ToList();
        Assert.Contains("bloquea_escalera(me,e1)", conflicts);
        Assert.DoesNotContain(conflicts, c => c.Contains("(al,"));
    }

    [Fact]
    public void Proponer_agregar_al_pie_se_rechaza_y_el_motor_busca_otro_lugar()
    {
        var s = Loft();
        var reasons = Engine.ValidateProposal(s, new AddProposal("me", "mesa_centro_001", 10, 100, 0))!.Select(t => t.ToString());
        Assert.Contains("bloquea_escalera(e1)", reasons);
        var (final, outcomes) = AiPlan.Run(s, [new AiProposal("agregar", CatalogId: "mesa_centro_001", X: 10, Y: 100, Rotation: 0)], Engine);
        Assert.True(outcomes[0].Applied);
        Assert.Empty(Engine.Conflicts(final));
    }

    [Fact]
    public void Loft_permite_isla_y_comedor_y_la_sala_no()
    {
        Assert.True(Engine.Rules.CategoryAllowed("loft", "isla"));
        Assert.True(Engine.Rules.CategoryAllowed("loft", "silla_comedor"));
        Assert.False(Engine.Rules.CategoryAllowed("sala", "isla"));
        Assert.False(Engine.Rules.CategoryAllowed("loft", "cama"));
    }

    [Fact]
    public void Escalera_fuera_del_cuarto_o_sin_direccion_valida_es_error_de_habitacion()
    {
        var s = Loft();
        s.Room.Stairs.Add(new StairState { Id = "e2", X = 550, Y = 0, Width = 100, Depth = 100, Ascends = "arriba" });
        var errors = RoomRules.Validate(s.Room);
        Assert.Contains(errors, e => e.Contains("e2") && e.Contains("fuera"));
        Assert.Contains(errors, e => e.Contains("e2") && e.Contains("subir"));
    }
}
