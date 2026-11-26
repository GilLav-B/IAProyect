// Musica de fondo ORIGINAL para el video (sin derechos de terceros): se compone aqui con codigo.
// Acordes suaves (La menor, Fa, Do, Sol) y un arpegio ligero a 120 bpm para dar ritmo sin distraer.
// Uso: node musica.mjs <segundos> [salida.wav]
import { writeFileSync } from "node:fs";

const seconds = Number(process.argv[2] ?? 180);
const out = process.argv[3] ?? "musica.wav";
const RATE = 44100;
const N = Math.ceil(seconds * RATE);

// Acordes (Hz): cada uno dura 8 s (4 compases de 4 tiempos a 120 bpm = 2 s por compas)
const CHORDS = [
  [110.0, 130.81, 164.81], // La menor
  [87.31, 110.0, 130.81], // Fa
  [130.81, 164.81, 196.0], // Do
  [98.0, 123.47, 146.83], // Sol
];
const CHORD_S = 8;
const BEAT_S = 0.5;
const ARP = [0, 1, 2, 1]; // patron del arpegio

const data = new Float32Array(N);
for (let i = 0; i < N; i++) {
  const t = i / RATE;
  const c = Math.floor(t / CHORD_S) % CHORDS.length;
  const next = (c + 1) % CHORDS.length;
  const inChord = (t % CHORD_S) / CHORD_S;
  // Paso suave al siguiente acorde en el ultimo segundo
  const blend = inChord > 1 - 1 / CHORD_S ? 0.5 - 0.5 * Math.cos(Math.PI * (inChord - (1 - 1 / CHORD_S)) * CHORD_S) : 0;
  let pad = 0;
  for (const [chord, w] of [[CHORDS[c], 1 - blend], [CHORDS[next], blend]]) {
    for (const f of chord) pad += w * (Math.sin(2 * Math.PI * f * t) + 0.6 * Math.sin(2 * Math.PI * (f * 1.003) * t)) / 3;
  }
  pad *= 0.35 * (0.9 + 0.1 * Math.sin(2 * Math.PI * 0.125 * t)); // respiracion lenta

  // Arpegio: una nota por tiempo, dos octavas arriba, con ataque corto y caida suave
  const beat = Math.floor(t / BEAT_S);
  const tb = t - beat * BEAT_S;
  const f = CHORDS[c][ARP[beat % ARP.length]] * 4;
  const env = Math.min(1, tb / 0.008) * Math.exp(-tb * 5);
  const arp = 0.22 * env * (Math.sin(2 * Math.PI * f * t) + 0.25 * Math.sin(2 * Math.PI * 2 * f * t));

  // Pulso grave muy suave cada dos tiempos
  const tp = t % (BEAT_S * 2);
  const pulse = 0.18 * Math.exp(-tp * 9) * Math.sin(2 * Math.PI * 55 * t);

  data[i] = pad + arp + pulse;
}

// Entrada y salida suaves, y normalizado a -3 dB
const fadeIn = 2 * RATE;
const fadeOut = 4 * RATE;
let peak = 0;
for (let i = 0; i < N; i++) {
  if (i < fadeIn) data[i] *= i / fadeIn;
  if (i > N - fadeOut) data[i] *= (N - i) / fadeOut;
  peak = Math.max(peak, Math.abs(data[i]));
}
const gain = peak > 0 ? 0.707 / peak : 1;

const buf = Buffer.alloc(44 + N * 2);
buf.write("RIFF", 0);
buf.writeUInt32LE(36 + N * 2, 4);
buf.write("WAVEfmt ", 8);
buf.writeUInt32LE(16, 16);
buf.writeUInt16LE(1, 20); // PCM
buf.writeUInt16LE(1, 22); // mono
buf.writeUInt32LE(RATE, 24);
buf.writeUInt32LE(RATE * 2, 28);
buf.writeUInt16LE(2, 32);
buf.writeUInt16LE(16, 34);
buf.write("data", 36);
buf.writeUInt32LE(N * 2, 40);
for (let i = 0; i < N; i++) buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, data[i] * gain)) * 32767), 44 + i * 2);
writeFileSync(out, buf);
console.log(`Musica original: ${out} (${seconds.toFixed(1)} s)`);
