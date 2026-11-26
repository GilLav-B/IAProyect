// Agrega la narracion al video: lee demo/resultado.json (texto de cada subtitulo y el momento en que aparece),
// genera la voz de cada escena con OpenAI (gpt-4o-mini-tts) y la mezcla con ffmpeg en demo/demo.mp4.
// La clave se lee de OPENAI_API_KEY en el .env del proyecto (no se imprime ni se guarda en demo/).
// Uso: node narrar.mjs   (grabar.mjs lo llama solo al terminar)
import ffmpegPath from "ffmpeg-static";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const VIDEO = join(HERE, "demo.mp4");
const VOZ = join(HERE, "voz");
const MODEL = process.env.ATMOS_TTS_MODEL ?? "gpt-4o-mini-tts";
const VOICE = process.env.ATMOS_TTS_VOICE ?? "coral";
const STYLE = "Habla en espanol de Mexico, con tono calido y claro, como quien presenta un producto de arquitectura. Ritmo natural, sin prisa.";

function apiKey() {
  const env = join(HERE, "..", ".env");
  if (existsSync(env)) {
    for (const line of readFileSync(env, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*OPENAI_API_KEY\s*=\s*(.+?)\s*$/);
      if (m) return m[1].replace(/^["']|["']$/g, "");
    }
  }
  if (process.env.OPENAI_API_KEY) return process.env.OPENAI_API_KEY;
  throw new Error("Falta OPENAI_API_KEY en el .env del proyecto.");
}

function durationSec(file) {
  try {
    execFileSync(ffmpegPath, ["-i", file], { stdio: "pipe" });
  } catch (e) {
    const m = String(e.stderr).match(/Duration: (\d+):(\d+):(\d+\.\d+)/);
    if (m) return +m[1] * 3600 + +m[2] * 60 + +m[3];
  }
  return 0;
}

const result = JSON.parse(readFileSync(join(HERE, "resultado.json"), "utf8"));
const scenes = result.escenas.filter((s) => s.ok && s.texto && s.subtituloMs != null);
if (scenes.length === 0) throw new Error("resultado.json no trae tiempos de subtitulos: vuelve a grabar con grabar.mjs.");
mkdirSync(VOZ, { recursive: true });
const key = apiKey();

// 1. Voz de cada escena (se reutiliza si el texto no cambio)
for (const s of scenes) {
  const hash = createHash("sha1").update(`${MODEL}|${VOICE}|${STYLE}|${s.texto}`).digest("hex").slice(0, 10);
  s.audio = join(VOZ, `escena_${String(s.escena).padStart(2, "0")}_${hash}.mp3`);
  if (existsSync(s.audio)) continue;
  const res = await fetch("https://api.openai.com/v1/audio/speech", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: MODEL, voice: VOICE, input: s.texto, instructions: STYLE, response_format: "mp3" }),
  });
  if (!res.ok) throw new Error(`OpenAI respondio ${res.status}: ${(await res.text()).slice(0, 300)}`);
  writeFileSync(s.audio, Buffer.from(await res.arrayBuffer()));
  console.log(`voz escena ${s.escena}`);
}

// 2. Revisar que cada frase quepa antes del siguiente subtitulo
const avisos = [];
scenes.forEach((s, i) => {
  s.vozSeg = +durationSec(s.audio).toFixed(1);
  const next = scenes[i + 1]?.subtituloMs;
  if (next != null && s.subtituloMs + s.vozSeg * 1000 > next) avisos.push(`La voz de la escena ${s.escena} se encima con la ${scenes[i + 1].escena}.`);
});

// 3. Mezcla: cada voz empieza cuando aparece su subtitulo; el video se copia sin recodificar
const inputs = ["-y", "-i", VIDEO];
const chains = [];
scenes.forEach((s, i) => {
  inputs.push("-i", s.audio);
  chains.push(`[${i + 1}:a]adelay=${s.subtituloMs}|${s.subtituloMs},aresample=48000[a${i}]`);
});
const filter = `${chains.join(";")};${scenes.map((_, i) => `[a${i}]`).join("")}amix=inputs=${scenes.length}:normalize=0:dropout_transition=0[voz]`;
const tmp = join(HERE, "demo-con-voz.tmp.mp4");
execFileSync(ffmpegPath, [...inputs, "-filter_complex", filter, "-map", "0:v", "-map", "[voz]", "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", tmp], { stdio: "ignore" });
renameSync(tmp, VIDEO);

result.narracion = { modelo: MODEL, voz: VOICE, avisos, escenas: scenes.map((s) => ({ escena: s.escena, empiezaSeg: +(s.subtituloMs / 1000).toFixed(1), vozSeg: s.vozSeg })) };
writeFileSync(join(HERE, "resultado.json"), JSON.stringify(result, null, 2));
console.log(`Video con voz: ${VIDEO}`);
for (const a of avisos) console.log(`aviso: ${a}`);
