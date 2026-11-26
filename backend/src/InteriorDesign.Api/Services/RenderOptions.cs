namespace InteriorDesign.Api.Services;

/// <summary>
/// Opciones del "Estudio de render" (imagenes con IA). La API las valida; ai-service las traduce a lenguaje de
/// fotografia (render_options.py). Variantes = cuantas imagenes se generan en el mismo pedido (cada una cuesta).
/// </summary>
public record RenderOptions(string? TimeOfDay = null, string? Mood = null, string? Fidelity = null, string? Format = null, int? Variants = null)
{
    public static readonly string[] TimesOfDay = ["manana", "mediodia", "atardecer", "noche"];
    public static readonly string[] Moods = ["natural", "calido", "editorial", "nordico"];
    public static readonly string[] Fidelities = ["estricta", "equilibrada", "creativa"];
    public static readonly string[] Formats = ["horizontal", "cuadrado", "vertical"];
    public const int MaxVariants = 4;

    /// <summary>Errores en espanol (vacio = valido). Null = sin opciones (como antes).</summary>
    public List<string> Validate()
    {
        var errors = new List<string>();
        if (TimeOfDay is not null && !TimesOfDay.Contains(TimeOfDay)) errors.Add($"Hora del dia invalida: usa {string.Join(", ", TimesOfDay)}.");
        if (Mood is not null && !Moods.Contains(Mood)) errors.Add($"Ambiente invalido: usa {string.Join(", ", Moods)}.");
        if (Fidelity is not null && !Fidelities.Contains(Fidelity)) errors.Add($"Fidelidad invalida: usa {string.Join(", ", Fidelities)}.");
        if (Format is not null && !Formats.Contains(Format)) errors.Add($"Formato invalido: usa {string.Join(", ", Formats)}.");
        if (Variants is < 1 or > MaxVariants) errors.Add($"Variantes: de 1 a {MaxVariants}.");
        return errors;
    }

    /// <summary>Leyenda extra cuando la IA puede agregar decoracion que no esta en el diseno.</summary>
    public string Caption(string baseCaption) => Fidelity == "creativa"
        ? $"{baseCaption} Incluye decoracion agregada por la IA que no esta en el diseno."
        : baseCaption;
}
