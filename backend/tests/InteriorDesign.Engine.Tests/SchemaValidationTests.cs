using System.Text.Json;
using System.Text.Json.Nodes;
using Json.Schema;

namespace InteriorDesign.Engine.Tests;

/// <summary>
/// Fase 1: los esquemas de /schemas deben aceptar los datos de ejemplo
/// d1-d4 y el catalogo de diseno.pl, y rechazar datos mal formados.
/// </summary>
public class SchemaValidationTests
{
    private static readonly string SchemasDir = ExampleImporter.SchemasDir;
    private static readonly BuildOptions Options = CreateOptions();
    private static readonly JsonSchema DesignState = Load("design-state.schema.json");
    private static readonly JsonSchema Catalog = Load("catalog.schema.json");

    private static BuildOptions CreateOptions()
    {
        var options = new BuildOptions { SchemaRegistry = new SchemaRegistry() };
        // Los esquemas referenciados se registran antes de construir los que los usan.
        options.SchemaRegistry.Register(JsonSchema.FromFile(Path.Combine(SchemasDir, "common.schema.json"), options));
        options.SchemaRegistry.Register(JsonSchema.FromFile(Path.Combine(SchemasDir, "room.schema.json"), options));
        return options;
    }

    private static JsonSchema Load(string file) =>
        JsonSchema.FromFile(Path.Combine(SchemasDir, file), Options);

    private static JsonNode Example(string file) => ExampleImporter.Load(file);

    private static EvaluationResults Evaluate(JsonSchema schema, JsonNode instance)
    {
        var options = new EvaluationOptions
        {
            OutputFormat = OutputFormat.List,
            RequireFormatValidation = true
        };
        using var doc = JsonDocument.Parse(instance.ToJsonString());
        return schema.Evaluate(doc.RootElement, options);
    }

    private static string Errors(EvaluationResults results) =>
        string.Join(Environment.NewLine,
            (results.Details ?? [])
                .Where(d => d.Errors is { Count: > 0 })
                .SelectMany(d => d.Errors!.Select(e => $"{d.InstanceLocation} [{e.Key}] {e.Value}")));

    // ---------- Datos validos de diseno.pl ----------

    [Theory]
    [InlineData("d1.json")]
    [InlineData("d2.json")]
    [InlineData("d3.json")]
    [InlineData("d4.json")]
    public void Ejemplos_de_diseno_pl_son_DesignState_validos(string file)
    {
        var results = Evaluate(DesignState, Example(file));
        Assert.True(results.IsValid, $"{file} no valida:{Environment.NewLine}{Errors(results)}");
    }

    [Theory]
    [InlineData("catalog.json")]
    [InlineData("catalog-extra.json")]
    public void Catalogos_de_ejemplo_son_validos(string file)
    {
        var results = Evaluate(Catalog, Example(file));
        Assert.True(results.IsValid, Errors(results));
    }

    [Fact]
    public void Catalogo_ampliado_no_repite_ids_del_original()
    {
        var ids = Example("catalog.json")["products"]!.AsArray().Select(p => p!["id"]!.GetValue<string>()).ToHashSet();
        var extra = Example("catalog-extra.json")["products"]!.AsArray().Select(p => p!["id"]!.GetValue<string>()).ToList();
        Assert.Equal(extra.Count, extra.Distinct().Count());
        Assert.DoesNotContain(extra, ids.Contains);
    }

    // ---------- Datos invalidos: el esquema debe rechazarlos ----------

    private static JsonNode D1With(Action<JsonNode> change)
    {
        var node = Example("d1.json");
        change(node);
        return node;
    }

    public static TheoryData<string, Action<JsonNode>> DesignStateInvalido => new()
    {
        { "rotacion fuera de 0-359", n => n["objects"]![0]!["rotation"] = 360 },
        { "rotacion con decimales", n => n["objects"]![0]!["rotation"] = 12.5 },
        { "posicion en decimales (no cm enteros)", n => n["objects"]![0]!["position"]!["x"] = 180.5 },
        { "objeto sin instanceId", n => n["objects"]![0]!.AsObject().Remove("instanceId") },
        { "categoria inexistente", n => n["objects"]![0]!["type"] = "tele" },
        { "estilo inexistente", n => n["design"]!["style"] = "barroco" },
        { "prioridad inexistente", n => n["requirements"]![0]!["priority"] = "urgente" },
        { "presupuesto_max sin amount", n => n["requirements"]![0]!.AsObject().Remove("amount") },
        { "requisito con campo de otro tipo", n => n["requirements"]![3]!["amount"] = 100 },
        { "habitacion con largo cero", n => n["room"]!["length"] = 0 },
        { "ventana sin antepecho", n => n["room"]!["windows"]![0]!.AsObject().Remove("sillHeight") },
        { "pared inexistente", n => n["room"]!["doors"]![0]!["wall"] = "arriba" },
        { "muro de planta libre mal escrito", n => n["room"]!["doors"]![0]!["wall"] = "m0" },
        { "contorno con 2 vertices", n => n["room"]!["outline"] = JsonNode.Parse("""[{"x":0,"y":0},{"x":520,"y":380}]""") },
        { "vertice con decimales", n => n["room"]!["outline"] = JsonNode.Parse("""[{"x":0,"y":0},{"x":520.5,"y":0},{"x":0,"y":380}]""") },
        { "modo de presupuesto inexistente", n => n["design"]!["budgetMode"] = "gratis" },
        { "propiedad desconocida", n => n["objects"]![0]!["inventado"] = true },
        { "estructural no permitido", n => n["structuralConfirmations"] = new JsonArray("sofa") },
        { "fecha de historial invalida", n => n["history"] = new JsonArray(new JsonObject { ["date"] = "ayer", ["description"] = "x" }) },
    };

    [Fact]
    public void Cuarto_de_planta_libre_con_curva_es_valido()
    {
        var node = D1With(n =>
        {
            n["room"]!["outline"] = JsonNode.Parse("""[{"x":0,"y":0},{"x":520,"y":0,"bulge":0},{"x":520,"y":380,"bulge":-40},{"x":0,"y":380}]""");
            n["room"]!["doors"]![0]!["wall"] = "m1";
            n["room"]!["windows"]![0]!["wall"] = "m3";
        });
        var results = Evaluate(DesignState, node);
        Assert.True(results.IsValid, Errors(results));
    }

    [Theory]
    [MemberData(nameof(DesignStateInvalido))]
    public void DesignState_invalido_es_rechazado(string caso, Action<JsonNode> change)
    {
        var results = Evaluate(DesignState, D1With(change));
        Assert.False(results.IsValid, $"Debio rechazarse: {caso}");
    }

    public static TheoryData<string, Action<JsonNode>> CatalogoInvalido => new()
    {
        { "producto conceptual con sku", n => n["products"]![19]!["sku"] = "ABC-1" },
        { "producto sin kind", n => n["products"]![0]!.AsObject().Remove("kind") },
        { "dimension negativa", n => n["products"]![0]!["dimensions"]!["width"] = -10 },
        { "precio negativo", n => n["products"]![0]!["price"]!["min"] = -1 },
        { "material inexistente", n => n["products"]![0]!["materials"] = new JsonArray("plastico") },
        { "producto sin colores", n => n["products"]![0]!["colors"] = new JsonArray() },
        { "adaptador inexistente", n => n["providers"]![0]!["adapter"] = "xml" },
    };

    [Theory]
    [MemberData(nameof(CatalogoInvalido))]
    public void Catalogo_invalido_es_rechazado(string caso, Action<JsonNode> change)
    {
        var node = Example("catalog.json");
        change(node);
        var results = Evaluate(Catalog, node);
        Assert.False(results.IsValid, $"Debio rechazarse: {caso}");
    }
}
