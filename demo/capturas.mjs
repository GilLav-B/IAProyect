// Capturas de revision (1280x720) de las pantallas principales de Atmos.
// Uso: node capturas.mjs   (con la web en http://localhost:3000 y la API en http://localhost:5000)
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const WEB = process.env.ATMOS_WEB ?? "http://localhost:3000";
const OUT = new URL("./capturas/", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
mkdirSync(OUT, { recursive: true });

const pages = [
  ["inicio", "/"],
  ["proyectos", "/proyectos"],
  ["nuevo", "/nuevo"],
  ["editor-loft", "/designs/d_loft"],
  ["editor-curvo", "/designs/d_curvo"],
];

const browser = await chromium.launch({ channel: "msedge" });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
for (const [name, path] of pages) {
  await page.goto(WEB + path, { waitUntil: "networkidle" });
  await page.waitForTimeout(4000); // texturas y modelos 3D
  await page.screenshot({ path: `${OUT}${name}.png` });
  console.log("ok", name);
}
await browser.close();
