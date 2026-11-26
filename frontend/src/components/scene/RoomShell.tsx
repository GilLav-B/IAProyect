"use client";

import { Suspense, useMemo } from "react";
import { DoubleSide, FrontSide, Quaternion, RepeatWrapping, SRGBColorSpace, Vector3, type Texture } from "three";
import { useTexture } from "@react-three/drei";
import { edges, type P, type WallEdge } from "@/lib/outline";
import type { Room, Stair, WallId } from "@/lib/types";
import { cmToM, colorHex } from "@/lib/units";
import { doorZone, rectPoly, stairFootZone, windowZone } from "./geometry";
import { floorShape, onWallFrame, planShape, wallCap, wallStrip } from "./wallGeometry";
import { FLOORS, MetalMaterial, TEXTURES, tile, WALL_FINISHES, WoodMaterial, type FloorKind, type WallFinish } from "./materials";

/** Acabados con textura: todos los muros, un muro de acento y el techo. */
export interface RoomFinishes {
  walls?: WallFinish;
  accent?: { wall: WallId; kind: WallFinish };
  ceiling?: WallFinish;
}

const DOOR_HEIGHT_CM = 210; // [SUPUESTO] alto de puerta para dibujarla
const WINDOW_HEIGHT_CM = 120; // [SUPUESTO] alto de ventana si no viene en el DesignState
const WALL_COLOR = "#f1ede6";
const CAP = 0.1; // grosor visual del muro visto desde arriba (m)

/** Piso con la forma real del cuarto (rectangulo, L, curvas...). */
function Floor({ room, kind }: { room: Room; kind: FloorKind }) {
  const floor = FLOORS[kind];
  const tex = useTexture(floor.textures, (t) => tile(t as unknown as Record<string, Texture>, 1));
  const geometry = useMemo(() => floorShape(room), [room]);
  // El UV de la forma esta en metros: la textura se repite cada tileM metros
  const repeat: [number, number] = [1 / floor.tileM, 1 / floor.tileM];
  // Si se eligio un color de piso, tine la textura
  const tint = room.surfaces?.floor?.color ? colorHex(room.surfaces.floor.color) : "#ffffff";
  return (
    <mesh geometry={geometry} rotation-x={-Math.PI / 2} receiveShadow>
      <meshStandardMaterial
        {...tex}
        color={tint}
        roughness={floor.roughness}
        map-repeat={repeat}
        normalMap-repeat={repeat}
        roughnessMap-repeat={repeat}
      />
    </mesh>
  );
}

/**
 * Material con textura (ladrillo, concreto) repetida segun el tamano real de la superficie (w x h en m).
 * Las texturas se clonan para que cada muro tenga su propia repeticion.
 */
export function FinishMaterial({ kind, w, h, glow = 0 }: { kind: WallFinish; w: number; h: number; glow?: number }) {
  const finish = WALL_FINISHES[kind];
  const base = useTexture(finish.textures) as unknown as Record<string, Texture>;
  const tex = useMemo(() => {
    const out: Record<string, Texture> = {};
    for (const [key, t] of Object.entries(base)) {
      const c = t.clone();
      c.wrapS = c.wrapT = RepeatWrapping;
      c.repeat.set(w / finish.tileM, h / finish.tileM);
      if (key === "map") c.colorSpace = SRGBColorSpace;
      c.needsUpdate = true;
      out[key] = c;
    }
    return out;
  }, [base, w, h, finish.tileM]);
  // glow: un poco de luz propia (el techo casi no recibe luz directa)
  return (
    <meshStandardMaterial
      {...tex}
      roughness={finish.roughness}
      side={FrontSide}
      emissive={glow > 0 ? "#ffffff" : "#000000"}
      emissiveMap={glow > 0 ? tex.map : null}
      emissiveIntensity={glow}
    />
  );
}

/** Un muro (recto o curvo): cara interior, zoclo y canto superior. */
function WallMesh({ room, wall, kind, wallColor, plaster }: { room: Room; wall: WallEdge; kind?: WallFinish; wallColor: string; plaster: Record<string, Texture> }) {
  const H = cmToM(room.height);
  const face = useMemo(() => wallStrip(wall, 0, H), [wall, H]);
  const base = useMemo(() => wallStrip(wall, 0, 0.08, 0.008), [wall]);
  const cap = useMemo(() => wallCap(wall, H, CAP), [wall, H]);
  const len = cmToM(wall.length);
  // La pintura repite el aplanado cada 2 m (el UV del muro va de 0 a 1): copia de las texturas por muro
  const plasterTex = useMemo(() => {
    const out: Record<string, Texture> = {};
    for (const [key, tx] of Object.entries(plaster)) {
      const c = tx.clone();
      c.wrapS = c.wrapT = RepeatWrapping;
      c.repeat.set(len / 2, H / 2);
      c.needsUpdate = true;
      out[key] = c;
    }
    return out;
  }, [plaster, len, H]);
  return (
    <group>
      {/* Cara interior del muro: pintura o acabado con textura (ladrillo, concreto) */}
      <mesh geometry={face} receiveShadow>
        {kind ? (
          <FinishMaterial kind={kind} w={len} h={H} />
        ) : (
          <meshStandardMaterial
            {...plasterTex}
            color={wallColor}
            roughness={0.95}
            side={FrontSide}
          />
        )}
      </mesh>
      {/* Zoclo */}
      <mesh geometry={base}>
        <meshStandardMaterial color="#fbfaf7" roughness={0.6} side={FrontSide} />
      </mesh>
      {/* Canto superior del muro: marca la planta vista desde arriba */}
      <mesh geometry={cap}>
        <meshStandardMaterial color="#5f5a52" roughness={0.9} side={DoubleSide} />
      </mesh>
    </group>
  );
}

/** Muros del cuarto: los 4 de un rectangulo o los mK de planta libre (rectos o curvos). */
function Walls({ room, finishes }: { room: Room; finishes?: RoomFinishes }) {
  const wallColor = room.surfaces?.walls?.color ? colorHex(room.surfaces.walls.color) : WALL_COLOR;
  const plaster = useTexture(TEXTURES.plaster, (t) => tile(t as unknown as Record<string, Texture>, 1)) as unknown as Record<string, Texture>;
  const list = useMemo(() => edges(room), [room]);
  return (
    <>
      {list.map((wall) => (
        <WallMesh
          key={wall.id}
          room={room}
          wall={wall}
          kind={finishes?.accent?.wall === wall.id ? finishes.accent.kind : finishes?.walls}
          wallColor={wallColor}
          plaster={plaster}
        />
      ))}
    </>
  );
}

/** Cilindro entre dos puntos de la escena (barandal y zanca de la escalera). */
function Segment({ a, b, r, children }: { a: [number, number, number]; b: [number, number, number]; r: number; children: React.ReactNode }) {
  const va = new Vector3(...a);
  const vb = new Vector3(...b);
  const dir = vb.clone().sub(va);
  const quat = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), dir.clone().normalize());
  return (
    <mesh position={va.add(vb).multiplyScalar(0.5).toArray()} quaternion={quat} castShadow>
      <cylinderGeometry args={[r, r, dir.length(), 10]} />
      {children}
    </mesh>
  );
}

/** [SUPUESTO] altura de cada peldano para dibujar (~18 cm). */
const STEP_RISE_M = 0.18;

/**
 * Escalera flotante: peldanos de madera, zanca de acero y barandal del lado abierto.
 * Sube del pie hasta el techo (acceso al nivel de arriba). Es estructural: no se selecciona ni se mueve.
 */
function StairMesh({ room, s }: { room: Room; s: Stair }) {
  const X = cmToM(s.x);
  const Y = cmToM(s.y);
  const W = cmToM(s.width);
  const D = cmToM(s.depth);
  const H = cmToM(room.height);
  const L = cmToM(room.length);
  const Wr = cmToM(room.width);
  const alongX = s.ascends === "este" || s.ascends === "oeste";
  const run = alongX ? W : D;
  const across = alongX ? D : W;
  const n = Math.max(3, Math.round(H / STEP_RISE_M));
  const rise = H / n;
  const tread = run / n;
  // u = distancia desde el pie a lo largo de la subida; v = posicion a lo ancho. Regresa (x, y) de planta en m
  const point = (u: number, v: number): [number, number] => {
    switch (s.ascends) {
      case "norte":
        return [X + v, Y + u];
      case "sur":
        return [X + v, Y + D - u];
      case "este":
        return [X + u, Y + v];
      case "oeste":
        return [X + W - u, Y + v];
    }
  };
  const scene = (u: number, v: number, h: number): [number, number, number] => {
    const [px, py] = point(u, v);
    return [px, h, -py];
  };
  // El barandal va del lado mas lejos de los muros (el lado abierto)
  const gapLow = alongX ? Y : X;
  const gapHigh = alongX ? Wr - (Y + D) : L - (X + W);
  const railV = gapHigh > gapLow ? across - 0.04 : 0.04;
  const treadSize: [number, number, number] = alongX ? [tread * 0.94, 0.05, across] : [across, 0.05, tread * 0.94];
  const posts = Array.from({ length: n }, (_, i) => i).filter((i) => i % 3 === 0 || i === n - 1);

  return (
    <group>
      {Array.from({ length: n }, (_, i) => (
        <mesh key={i} position={scene((i + 0.5) * tread, across / 2, (i + 1) * rise - 0.025)} castShadow receiveShadow raycast={() => null}>
          <boxGeometry args={treadSize} />
          <WoodMaterial color="madera_clara" />
        </mesh>
      ))}
      {/* Zanca de acero bajo los peldanos, del lado abierto */}
      <Segment a={scene(0, railV, 0)} b={scene(run, railV, H - 0.05)} r={0.035}>
        <MetalMaterial color="negro" />
      </Segment>
      {/* Barandal: postes y pasamanos a 90 cm sobre los peldanos */}
      {posts.map((i) => (
        <Segment key={i} a={scene((i + 0.5) * tread, railV, (i + 1) * rise)} b={scene((i + 0.5) * tread, railV, (i + 1) * rise + 0.9)} r={0.012}>
          <MetalMaterial color="negro" />
        </Segment>
      ))}
      <Segment a={scene(0.5 * tread, railV, rise + 0.9)} b={scene((n - 0.5) * tread, railV, n * rise + 0.9)} r={0.02}>
        <MetalMaterial color="negro" />
      </Segment>
    </group>
  );
}

/** Pieza pegada a la pared (puerta o ventana), tambien en muros curvos o en diagonal. */
function OnWall({ room, wall, position, width, children }: { room: Room; wall: WallId; position: number; width: number; children: React.ReactNode }) {
  const f = onWallFrame(room, wall, position, width);
  if (!f) return null;
  return (
    <group position={f.position} rotation-y={f.rotY}>
      {children}
    </group>
  );
}

/** Zona libre (puerta, ventana, escalera) como poligono de planta. */
function Zone({ poly, color }: { poly: P[]; color: string }) {
  const geometry = useMemo(() => (poly.length >= 3 ? planShape(poly) : null), [poly]);
  if (!geometry) return null;
  return (
    <mesh geometry={geometry} position={[0, 0.004, 0]} rotation-x={-Math.PI / 2} raycast={() => null}>
      <meshBasicMaterial color={color} transparent opacity={0.16} depthWrite={false} />
    </mesh>
  );
}

/** Piso, muros, puertas y ventanas. Son estructurales: no se seleccionan ni se mueven. */
export function RoomShell({ room, showZones, floorKind = "madera", finishes }: { room: Room; showZones: boolean; floorKind?: FloorKind; finishes?: RoomFinishes }) {
  return (
    <group>
      <Suspense
        fallback={
          <mesh geometry={floorShape(room)} rotation-x={-Math.PI / 2} receiveShadow>
            <meshStandardMaterial color="#cdb79a" />
          </mesh>
        }
      >
        <Floor room={room} kind={floorKind} />
        <Walls room={room} finishes={finishes} />
        {(room.stairs ?? []).map((s) => (
          <StairMesh key={s.id} room={room} s={s} />
        ))}
      </Suspense>

      {/* Franja libre al pie de cada escalera (mismo color que la zona de puerta: zona de paso) */}
      {showZones && (room.stairs ?? []).map((s) => <Zone key={`zona_${s.id}`} poly={rectPoly(stairFootZone(s))} color="#e8590c" />)}

      {room.doors.map((d) => {
        const w = cmToM(d.width);
        const h = cmToM(Math.min(DOOR_HEIGHT_CM, room.height));
        return (
          <group key={d.id}>
            <OnWall room={room} wall={d.wall} position={d.position} width={d.width}>
              {/* Planos que miran hacia dentro: si el muro se oculta, la puerta tambien */}
              <mesh position={[0, h / 2 + 0.025, 0.004]}>
                <planeGeometry args={[w + 0.1, h + 0.05]} />
                <meshStandardMaterial color="#efece6" roughness={0.5} side={FrontSide} />
              </mesh>
              <mesh position={[0, h / 2, 0.008]}>
                <planeGeometry args={[w - 0.03, h - 0.03]} />
                <meshStandardMaterial color="#9a6b45" roughness={0.6} side={FrontSide} />
              </mesh>
              <mesh position={[w / 2 - 0.12, h * 0.48, 0.012]}>
                <circleGeometry args={[0.03, 20]} />
                <meshStandardMaterial color="#c9ccd1" metalness={0.9} roughness={0.25} side={FrontSide} />
              </mesh>
            </OnWall>
            {showZones && <Zone poly={doorZone(room, d)} color="#e8590c" />}
          </group>
        );
      })}

      {room.windows.map((win) => {
        const w = cmToM(win.width);
        const sill = cmToM(win.sillHeight);
        const h = cmToM(Math.min(win.height ?? WINDOW_HEIGHT_CM, room.height - win.sillHeight - 10));
        return (
          <group key={win.id}>
            <OnWall room={room} wall={win.wall} position={win.position} width={win.width}>
              <mesh position={[0, sill + h / 2, 0.004]}>
                <planeGeometry args={[w + 0.08, h + 0.08]} />
                <meshStandardMaterial color="#f7f6f2" roughness={0.4} side={FrontSide} />
              </mesh>
              <mesh position={[0, sill + h / 2, 0.008]}>
                <planeGeometry args={[w - 0.04, h - 0.04]} />
                <meshStandardMaterial color="#d6ebfa" emissive="#c4e3ff" emissiveIntensity={0.9} roughness={0.05} side={FrontSide} />
              </mesh>
              <mesh position={[0, sill + h / 2, 0.012]}>
                <planeGeometry args={[0.03, h - 0.04]} />
                <meshStandardMaterial color="#f7f6f2" side={FrontSide} />
              </mesh>
            </OnWall>
            {showZones && <Zone poly={windowZone(room, win)} color="#1c7ed6" />}
          </group>
        );
      })}

      {room.columns.map((c) => (
        <mesh key={c.id} position={[cmToM(c.x + c.width / 2), cmToM(room.height) / 2, -cmToM(c.y + c.depth / 2)]} castShadow receiveShadow>
          <boxGeometry args={[cmToM(c.width), cmToM(room.height), cmToM(c.depth)]} />
          <meshStandardMaterial color={WALL_COLOR} roughness={0.9} />
        </mesh>
      ))}
    </group>
  );
}
