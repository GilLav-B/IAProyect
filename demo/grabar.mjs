// Graba el video demo de Atmos siguiendo demo/guion.md.
// Requisitos: web en http://localhost:3000 (de preferencia la build de produccion), API en http://localhost:5000.
// Uso:  cd demo  ;  npm run grabar
// Resultado: demo/demo.mp4 (libx264, preset veryfast) y demo/resultado.json (escenas grabadas y fallidas).
import { chromium } from "playwright";
import ffmpegPath from "ffmpeg-static";
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, rmSync, writeFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const WEB = process.env.ATMOS_WEB ?? "http://localhost:3000";
const RAW = join(HERE, "video-crudo");
const OUT = join(HERE, "demo.mp4");
const READ_MS = 4200; // pausa para leer cada subtitulo

rmSync(RAW, { recursive: true, force: true });
mkdirSync(RAW, { recursive: true });

// Edge del sistema (la descarga de Chromium de Playwright se trabo en esta maquina)
const browser = await chromium.launch({ channel: process.env.ATMOS_BROWSER ?? "msedge", slowMo: 400 });
const context = await browser.newContext({
  viewport: { width: 1280, height: 720 },
  recordVideo: { dir: RAW, size: { width: 1280, height: 720 } },
});
const page = await context.newPage();
const videoStart = Date.now(); // el video empieza al abrir la pagina: aqui se miden los subtitulos
const results = [];

/** Subtitulo abajo de la pantalla (se vuelve a poner despues de cada navegacion). */
async function sub(text, n) {
  await page.evaluate(
    ([t, num]) => {
      let el = document.getElementById("demo-sub");
      if (!el) {
        el = document.createElement("div");
        el.id = "demo-sub";
        Object.assign(el.style, {
          position: "fixed", left: "50%", bottom: "28px", transform: "translateX(-50%)", zIndex: "2147483647",
          maxWidth: "1000px", padding: "12px 22px", borderRadius: "10px", background: "rgba(16,18,20,0.88)",
          color: "#ece8df", font: "600 22px/1.35 system-ui, sans-serif", textAlign: "center",
          border: "1px solid rgba(201,164,90,0.6)", boxShadow: "0 8px 30px rgba(0,0,0,.45)", pointerEvents: "none",
        });
        document.body.appendChild(el);
      }
      el.textContent = `${num}. ${t}`;
    },
    [text, n],
  );
}

const wait = (ms) => page.waitForTimeout(ms);
async function go(path) {
  await page.goto(WEB + path, { waitUntil: "networkidle" });
  await wait(2500); // texturas, modelos 3D y renders
}

async function scene(n, title, text, run) {
  const t0 = Date.now();
  let subMs = null;
  try {
    await run(async () => {
      await sub(text, n);
      subMs = Date.now() - videoStart; // momento del video en que aparece el subtitulo (para la voz)
      await wait(READ_MS);
    });
    results.push({ escena: n, titulo: title, ok: true, segundos: Math.round((Date.now() - t0) / 1000), texto: text, subtituloMs: subMs });
    console.log(`ok   ${n}. ${title}`);
  } catch (e) {
    results.push({ escena: n, titulo: title, ok: false, error: String(e.message ?? e).split("\n")[0] });
    console.log(`FALLO ${n}. ${title}: ${String(e.message ?? e).split("\n")[0]}`);
  }
}

await scene(1, "Inicio", "Atmos: diseña tu espacio sobre las medidas reales de tu cuarto.", async (say) => {
  await go("/");
  await say();
  await wait(1500);
});

await scene(2, "Menu lateral y Proyectos", "Tus proyectos, con su render o su plano. Búscalos y fíltralos por estilo.", async (say) => {
  await page.getByRole("button", { name: "Abrir menu" }).click();
  await wait(1200);
  await page.getByRole("navigation", { name: "Menu principal" }).getByRole("link", { name: "Proyectos" }).click();
  await page.waitForURL("**/proyectos");
  await wait(2500);
  await say();
  await page.getByLabel("Buscar").pressSequentially("loft", { delay: 120 });
  await wait(2500);
});

await scene(3, "Nuevo proyecto", "Crea el cuarto con su forma real: rectangular, en L, en U o con muros curvos.", async (say) => {
  await go("/nuevo");
  await say();
  const name = page.getByText("Nombre", { exact: true }).locator("..").locator("input");
  await name.fill("");
  await name.pressSequentially("Demo Atmos", { delay: 80 });
  await page.getByRole("button", { name: "En L" }).click();
  await wait(2500);
  await page.getByRole("button", { name: "Muro curvo" }).click();
  await wait(2500);
  await page.getByRole("button", { name: "Crear y abrir en el editor 3D" }).click();
  await page.waitForURL("**/designs/**");
  await wait(3500);
});

await scene(4, "Editor 3D del loft", "El editor 3D muestra el cuarto con su escalera, el muro de ladrillo y el techo de concreto.", async (say) => {
  await go("/designs/d_loft");
  await wait(2000);
  await say();
  // Girar la camara arrastrando sobre el fondo
  await page.mouse.move(80, 300);
  await page.mouse.down();
  await page.mouse.move(260, 290, { steps: 25 });
  await page.mouse.up();
  await wait(2000);
});

await scene(5, "Mover un mueble con validacion", "Al mover un mueble, el motor revisa choques, puertas, ventanas y escaleras.", async (say) => {
  await go("/designs/d_curvo");
  await wait(1500);
  await say();
  // Sillon (sobre la alfombra) arrastrado encima de la mesa de centro: el motor lo marca
  await page.mouse.move(425, 405);
  await page.mouse.down();
  await page.mouse.move(350, 385, { steps: 20 });
  await wait(1200);
  await page.mouse.up();
  await wait(6500);
});

await scene(6, "Vistas Foto y Planta", "Mira el diseño como una foto a la altura de los ojos, o como plano.", async (say) => {
  await go("/designs/d_loft");
  await say();
  await page.getByRole("button", { name: "Foto", exact: true }).click();
  await wait(3000);
  await page.getByRole("button", { name: "Planta", exact: true }).click();
  await wait(3000);
  await page.getByRole("button", { name: "3D", exact: true }).click();
  await wait(1000);
});

await scene(7, "Presupuesto", "El presupuesto se actualiza con cada cambio, por rubro y con rangos en pesos.", async (say) => {
  await page.getByRole("tab", { name: "Costo" }).click();
  await wait(1500);
  await say();
  await wait(1000);
});

await scene(8, "IA", "La IA propone diseños, lee la forma de un plano y genera renders. Tú decides qué se aplica.", async (say) => {
  await page.getByRole("tab", { name: "IA", exact: true }).click();
  await wait(1500);
  await say();
  await page.getByText("Leer la forma del cuarto").first().scrollIntoViewIfNeeded();
  await wait(2500);
  await page.getByText("Render", { exact: false }).last().scrollIntoViewIfNeeded().catch(() => {});
  await wait(2000);
});

await scene(9, "Sala con muro curvo", "También funciona con cuartos de planta libre y muros curvos.", async (say) => {
  await go("/designs/d_curvo");
  await say();
  await page.getByRole("button", { name: "Planta", exact: true }).click();
  await wait(2500);
  await page.getByRole("button", { name: "3D", exact: true }).click();
  await wait(1500);
});

await scene(10, "Exportar", "Exporta la lista de compras, los materiales, PDF, Excel, el plano 2D y el modelo 3D.", async (say) => {
  await page.getByRole("tab", { name: "Exportar" }).click();
  await wait(1500);
  await say();
  await wait(1500);
});

const video = page.video();
await context.close();
await browser.close();
const raw = await video.path();

// WebM de Playwright -> MP4 H.264
execFileSync(ffmpegPath, ["-y", "-i", raw, "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-movflags", "+faststart", OUT], { stdio: "ignore" });
const probe = (() => {
  try {
    execFileSync(ffmpegPath, ["-i", OUT], { stdio: "pipe" });
  } catch (e) {
    return String(e.stderr);
  }
  return "";
})();
const duration = probe.match(/Duration: (\d+:\d+:\d+\.\d+)/)?.[1] ?? "desconocida";
writeFileSync(join(HERE, "resultado.json"), JSON.stringify({ video: OUT, duracion: duration, mb: +(statSync(OUT).size / 1e6).toFixed(1), escenas: results }, null, 2));
for (const f of readdirSync(RAW)) rmSync(join(RAW, f));
console.log(`Video sin voz: ${OUT} (${duration})`);

// Narracion con la voz de OpenAI (se puede saltar con ATMOS_SIN_VOZ=1)
if (process.env.ATMOS_SIN_VOZ !== "1") execFileSync(process.execPath, [join(HERE, "narrar.mjs")], { stdio: "inherit" });
