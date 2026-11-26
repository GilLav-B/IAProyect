"""Opciones del "Estudio de render": hora del dia, ambiente, fidelidad, formato y variantes.

Cada opcion se traduce a lenguaje de fotografia de interiores para el prompt de la IA de imagen.
Valores fuera de lista se ignoran (se usa el de por defecto): la API ya valida, esto es una segunda red.
"""
from __future__ import annotations

from dataclasses import dataclass

TIME_OF_DAY = {
    "manana": "Luz de manana: sol bajo y suave que entra de lado por las ventanas, sombras largas y frescas, "
              "tono ligeramente frio (unos 5500 K), aire limpio. Lamparas apagadas.",
    "mediodia": "Mediodia: luz natural abundante y pareja que entra por las ventanas, sombras cortas y definidas, "
                "blancos neutros (unos 6000 K). Lamparas apagadas.",
    "atardecer": "Atardecer (hora dorada): luz calida anaranjada y rasante por las ventanas (unos 3200 K), sombras largas, "
                 "contraste suave; las lamparas del diseno pueden estar encendidas muy tenues.",
    "noche": "Noche: afuera esta oscuro (azul profundo detras de las ventanas). El interior se ilumina SOLO con las lamparas del "
             "diseno y una luz calida de techo (unos 2700 K): pozos de luz, sombras suaves, nada de luz de dia.",
}

MOOD = {
    "natural": "Ambiente natural y fiel: exposicion balanceada, colores reales del material, sin filtros ni efectos.",
    "calido": "Ambiente calido y acogedor: tonos ambar suaves, contraste bajo, sensacion de hogar habitado.",
    "editorial": "Fotografia editorial de revista de arquitectura: composicion limpia, contraste medio-alto, blancos puros, "
                 "sombras definidas y colores ligeramente desaturados y elegantes.",
    "nordico": "Luz nordica: muy luminosa, difusa y fria, blancos limpios, tonos suaves y mucho aire.",
}

FIDELITY = {
    "estricta": "- La misma cantidad de muebles: PROHIBIDO agregar cosas que no esten (plantas, cuadros, cojines, mantas, cortinas,\n"
                "  jarrones, libros, lamparas o muebles extra) y prohibido quitar, mover o girar alguno. Lo vacio queda vacio.",
    "equilibrada": "- La misma cantidad de muebles, en el mismo lugar; no agregues ni quites muebles ni decoracion. Puedes refinar con\n"
                   "  mas libertad texturas, telas, vetas, reflejos y la calidad de la luz.",
    "creativa": "- Los mismos muebles en el mismo lugar y orientacion (no muevas, quites ni agregues muebles). Puedes agregar\n"
                "  decoracion PEQUENA del estilo para que se vea habitado: cojines, una manta, libros, un jarron, una planta chica\n"
                "  sobre una mesa. Nada que tape puertas o ventanas.",
}

FORMAT = {"horizontal": "1536x1024", "cuadrado": "1024x1024", "vertical": "1024x1536"}

MAX_VARIANTS = 4


@dataclass(frozen=True)
class RenderOptions:
    time_of_day: str | None = None
    mood: str = "natural"
    fidelity: str = "estricta"
    format: str = "horizontal"
    variants: int = 1

    @staticmethod
    def parse(raw: dict | None) -> "RenderOptions":
        raw = raw or {}
        tod = raw.get("timeOfDay")
        try:
            n = int(raw.get("variants") or 1)
        except (TypeError, ValueError):
            n = 1
        return RenderOptions(
            time_of_day=tod if tod in TIME_OF_DAY else None,
            mood=raw.get("mood") if raw.get("mood") in MOOD else "natural",
            fidelity=raw.get("fidelity") if raw.get("fidelity") in FIDELITY else "estricta",
            format=raw.get("format") if raw.get("format") in FORMAT else "horizontal",
            variants=max(1, min(MAX_VARIANTS, n)),
        )

    @property
    def size(self) -> str:
        return FORMAT[self.format]

    def describe(self) -> str:
        """Bloque del prompt con la iluminacion y el ambiente elegidos."""
        lines = ["ESTUDIO DE RENDER (eleccion del usuario):"]
        if self.time_of_day:
            lines.append(f"- Hora e iluminacion: {TIME_OF_DAY[self.time_of_day]}")
        lines.append(f"- Ambiente: {MOOD[self.mood]}")
        if self.format != "horizontal":
            lines.append(f"- Formato {self.format}: reencuadra con la misma camara, conservando el centro de la escena.")
        return "\n".join(lines)
