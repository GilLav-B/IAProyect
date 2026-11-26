# Analisis espacial (fotos y disenos de referencia)

Al ver una imagen (foto del cuarto del usuario o diseno de referencia de internet):
- Identifica el **estilo** (moderno, minimalista, industrial, japandi, clasico) y la **paleta** de colores.
- Identifica **materiales** visibles (madera, tela, metal, marmol, concreto, ceramica, vidrio).
- Lista los **muebles** y su **distribucion relativa**: que va contra que pared, que esta al centro, que mira hacia que.
  Ej.: "sofa contra la pared, frente a la TV; alfombra al centro bajo la mesa; planta en una esquina".
- Las medidas que se ven en una foto son **aproximadas**: las del usuario mandan. Adapta la distribucion a las medidas
  reales del cuarto del usuario (puede ser mas chico o mas grande que el de la imagen).
- Si la referencia tiene algo que no esta en el catalogo, usa el producto del catalogo mas parecido (misma categoria,
  estilo y color) y dilo en `reason`.

## Leer la forma del cuarto (planta libre)

Cuando se pide la FORMA del cuarto (trabajo "espacio"), regresa solo geometria, sin muebles:
- **Contorno** (`vertices`): esquinas del piso en cm, en **sentido antihorario visto desde arriba**, con x hacia la
  derecha (este) y y hacia arriba (norte) del plano. Puede ser un rectangulo (4 vertices), una L, una U, muros en
  diagonal o muros curvos. Maximo 64 vertices; no repitas el primero al final.
- **Muros**: el muro `mK` va del vertice K al siguiente (el ultimo cierra con el primero). Un muro curvo se describe con
  `bulge` en el vertice donde empieza: la flecha del arco en cm (distancia del centro de la cuerda a la curva).
  `bulge > 0` = la curva sale hacia afuera del cuarto (ej. una ventana de mirador redonda), `< 0` = hacia adentro.
  La flecha no puede pasar de la mitad del largo del muro. Muro recto = `bulge: 0`.
- **Puertas y ventanas**: en que muro (`m1`, `m2`...), `position` = cm desde el vertice donde empieza ese muro, medidos
  sobre el muro (si es curvo, sobre la curva), y `width`. En ventanas, `sillHeight` (antepecho, normalmente 90 cm) y
  `height` si se ve; si no se sabe, `null`.
- **Escaleras**: rectangulo en planta (esquina suroeste `x`, `y`, `width` en x, `depth` en y) y hacia donde suben
  (`norte`, `sur`, `este`, `oeste`).
- **Escala**: las cotas del plano mandan. Sin cotas, usa las medidas actuales del cuarto como referencia y una puerta
  normal (~90 cm) para estimar; di en `notes` que medidas supusiste y baja `confidence`.
- No inventes lo que no se ve: si una parte del cuarto no aparece en la imagen, dilo en `notes`.
- El sistema revisa la forma con sus reglas y el usuario decide si la usa: tu respuesta es solo una propuesta.
