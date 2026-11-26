# Guion del video demo de Atmos

**Que es:** Atmos es una aplicacion web (Next.js 16 + React 19 + Three.js) para disenar interiores sobre medidas
reales. Detras hay una API en .NET 10 con PostgreSQL (el motor que valida cada cambio con las reglas de `diseno.pl`),
un servicio de IA en Python (FastAPI + OpenAI), n8n como orquestador y Blender para renders exactos.

**Como se graba:** Playwright con Chromium a 1280x720, `slowMo: 400`, recorriendo la web en `http://localhost:3000`
(con la API en `:5000`). Cada escena lleva un subtitulo abajo y una pausa para que se alcance a leer. Al final ffmpeg
lo convierte a `demo/demo.mp4` (libx264, `-preset veryfast`).

**Datos que usa:** los proyectos que ya existen en tu BD (Loft Atmos `d_loft`, Sala curva `d_curvo`). La escena 3 crea
un proyecto de prueba llamado "Demo Atmos" en tu BD. No se llama a la IA de OpenAI (ver escena 8).

| # | Pantalla | Accion | Subtitulo |
|---|---|---|---|
| 1 | Inicio | Se abre la pagina y se queda 4 s sobre el render del loft con su plano encima. | Atmos: disena tu espacio sobre las medidas reales de tu cuarto. |
| 2 | Menu lateral y Proyectos | Abre el menu, entra a Proyectos, escribe "loft" en el buscador. | Tus proyectos con su render o su plano; busca y filtra por estilo. |
| 3 | Nuevo proyecto | Escribe "Demo Atmos", elige "En L" y luego "Muro curvo"; la vista previa 3D cambia. | Crea el cuarto con su forma real: rectangular, en L, en U o con muros curvos. |
| 4 | Editor del loft (3D) | Abre el loft, gira la camara alrededor del cuarto. | El editor 3D muestra el cuarto con escalera, muro de ladrillo y techo de concreto. |
| 5 | Editor: seleccionar y mover | Selecciona el sofa y lo arrastra; al soltar aparece si es valido o el conflicto. | Al mover un mueble, el motor revisa choques, puertas, ventanas y escaleras. |
| 6 | Vistas Foto y Planta | Cambia a "Foto" (altura de los ojos) y despues a "Planta". | Mira el diseno como foto a la altura de los ojos o como plano. |
| 7 | Presupuesto | Abre la pestana Costo. | El presupuesto se actualiza con cada cambio, por rubro y con rangos en pesos. |
| 8 | IA | Abre la pestana IA y recorre las secciones (Disenar con IA, Leer la forma del cuarto, Blender). Sin ejecutarlas. | La IA propone disenos, lee la forma de un plano y genera renders; tu decides que se aplica. |
| 9 | Sala curva | Abre el diseno con muro curvo en 3D y en planta. | Tambien funciona con cuartos de planta libre y muros curvos. |
| 10 | Exportar | Abre la pestana Exportar. | Exporta lista de compras, materiales, PDF, Excel, plano 2D y modelo 3D. |

**Duracion estimada:** 2 a 3 minutos.

**Necesito que confirmes:**
1. Que la escena 3 cree el proyecto de prueba "Demo Atmos" en tu BD (si no, solo muestro el formulario sin crearlo).
2. Que en la escena 8 NO se ejecute la IA (para no gastar en OpenAI ni esperar minutos). Si quieres que se vea una
   lectura real, se puede, pero tarda 1 a 2 minutos y cuesta una llamada al modelo grande.
