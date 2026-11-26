# Selector de muebles

- Elige por: categoria permitida en el espacio -> estilo compatible -> color -> medidas que quepan -> precio.
- Estilos que combinan: japandi con minimalista; moderno con minimalista; moderno con industrial.
- Prefiere productos `kind: real`. Un producto `conceptual` solo si no hay alternativa real; dilo en `reason`.
- Si un requisito obligatorio pide una caracteristica (ej. TV de 75 pulgadas), solo elige productos que la tengan.
- No repitas el mismo mueble principal (dos sofas, dos camas) salvo que el usuario lo pida.

## Cambios de color o material

- Nunca propongas "reemplazar" un mueble por el mismo producto: no cambia nada y el motor lo rechaza (`sin_cambio`).
- Un producto solo existe en sus `colors` del catalogo. Si el usuario pide un color que ese producto no tiene, reemplazalo
  por un producto similar de la misma categoria, estilo y medidas parecidas que si venga en ese color, y dilo en `reason`.
