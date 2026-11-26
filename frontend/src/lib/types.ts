// Tipos del contrato JSON (schemas/design-state.schema.json y catalog.schema.json).
// Medidas en cm enteros; precios en MXN.

export interface PriceRange {
  min: number;
  max: number;
}

export interface Door {
  id: string;
  wall: WallId;
  position: number;
  width: number;
}

export interface Window {
  id: string;
  wall: WallId;
  position: number;
  width: number;
  sillHeight: number;
  height?: number;
}

export type Wall = "norte" | "sur" | "este" | "oeste";
/** Pared: norte/sur/este/oeste en un rectangulo; m1..mN en planta libre (muro que sale del vertice K). */
export type WallId = Wall | `m${number}`;

export interface Room {
  id: string;
  name?: string;
  spaceType: string;
  length: number;
  width: number;
  height: number;
  doors: Door[];
  windows: Window[];
  columns: { id: string; x: number; y: number; width: number; depth: number }[];
  /** Escaleras (estructurales): huella en cm y hacia donde suben. */
  stairs?: Stair[];
  /** Planta libre (opcional): vertices antihorarios; el muro mK va del vertice K al siguiente. Sin outline = rectangulo. */
  outline?: OutlineVertex[];
  measurementSource?: string;
  /** Acabados actuales: piso (material del catalogo y/o color) y color de muros. */
  surfaces?: {
    floor?: { materialId?: string; color?: string };
    walls?: { materialId?: string; color?: string };
    ceiling?: { materialId?: string; color?: string };
    /** Muro con acabado distinto (ej. ladrillo aparente). */
    accentWall?: { wall: WallId; materialId?: string; color?: string };
  };
}

/** Vertice del contorno (cm). bulge = flecha del arco del muro que sale de aqui (0 recto, > 0 hacia afuera). */
export interface OutlineVertex {
  x: number;
  y: number;
  bulge?: number;
}

/** Escalera: esquina suroeste (x,y), width en x, depth en y, y hacia donde sube (el pie queda del lado contrario). */
export interface Stair {
  id: string;
  x: number;
  y: number;
  width: number;
  depth: number;
  ascends: Wall;
}

/** Material del catalogo (pisos, pintura...). */
export interface CatalogMaterial {
  id: string;
  type: string;
  name: string;
  pricePerM2: PriceRange;
}

export interface Requirement {
  id: string;
  priority: "obligatorio" | "importante" | "preferencia" | "opcional";
  type: "presupuesto_max" | "tiene" | "conservar" | "estilo" | "color" | "categoria";
  amount?: number;
  category?: string;
  attribute?: string;
  value?: string | number;
  element?: string;
  style?: string;
  color?: string;
  description?: string;
}

export interface PlacedObject {
  instanceId: string;
  catalogId: string;
  type: string;
  position: { x: number; y: number; z: number };
  rotation: number;
  config?: { color?: string; material?: string };
  locked: boolean;
}

export interface DesignState {
  project: { id: string; name: string; type: string };
  design: {
    id: string;
    name: string;
    parentId?: string | null;
    style: string;
    budgetMode: string;
    revision: number;
  };
  room: Room;
  requirements?: Requirement[];
  objects: PlacedObject[];
  budget?: { total: PriceRange; effectiveCap?: number };
}

export interface Product {
  id: string;
  name: string;
  category: string;
  kind: "real" | "conceptual";
  dimensions: { width: number; depth: number; height: number };
  materials: string[];
  colors: string[];
  styles: string[];
  price: PriceRange;
  attributes: Record<string, string | number>;
  /** Ruta del modelo 3D (GLB). Sin modelo, el mueble se arma en codigo. */
  asset3D?: string;
}

export interface Reason {
  code: string;
  args: string[];
  term: string;
}

export interface ValidationReport {
  designId: string;
  valid: boolean;
  conflicts: Reason[];
  warnings: Reason[];
  budget: { total: PriceRange; effectiveCap?: number };
}

export interface Verdict {
  accepted: boolean;
  verdict: string;
  reasons: Reason[];
}

export interface ApplyResult {
  verdict: Verdict;
  state: DesignState;
  report: ValidationReport;
}

export interface DesignSummary {
  id: string;
  name: string;
  parentId?: string | null;
  roomId: string;
  style: string;
  budgetMode: string;
  revision: number;
  valid: boolean;
  total: PriceRange;
}

export interface ProjectDetail {
  id: string;
  name: string;
  type: string;
  roomIds: string[];
  designs: DesignSummary[];
}

/** Movimiento del borrador del editor (cm, grados). */
export interface Move {
  instanceId: string;
  x: number;
  y: number;
  rotation: number;
}

export interface MoveBatchResult {
  accepted: boolean;
  results: { instanceId: string; verdict: Verdict }[];
  report: ValidationReport;
  state?: DesignState;
}

export type Proposal =
  | { action: "mover"; instanceId: string; x: number; y: number; rotation: number }
  | { action: "reemplazar"; instanceId: string; catalogId: string }
  | { action: "quitar"; instanceId: string };

/** GET /api/designs/{id}/budget */
export interface BudgetInfo {
  designId: string;
  budgetMode: "minimizar" | "ajustar" | "flexible";
  budgetMax?: number;
  effectiveCap?: number;
  byCategory: Record<string, PriceRange>;
  total: PriceRange;
  status: "sin_tope" | "dentro" | "puede_excederse" | "excedido";
}

/** Reemplazo valido que ahorra dinero (sustitucion_ahorro/4). */
export interface Saving {
  instanceId: string;
  currentCatalogId: string;
  suggestedCatalogId: string;
  suggestedName: string;
  saving: number;
}

export interface HistoryEntry {
  id: number;
  date: string;
  author?: string;
  description: string;
  changedInstanceIds: string[];
  revision?: number;
}

export interface CompareResult {
  a: string;
  b: string;
  differences: Reason[];
  totalA: PriceRange;
  totalB: PriceRange;
}

/** Habitacion + requisitos, como la manda y recibe /api/rooms. */
export interface RoomWithRequirements {
  room: Room;
  requirements: Requirement[];
}

// ---------- IA (Fase 5) ----------

export type AiJobType = "referencia" | "chat" | "imagen" | "diseno" | "blender" | "espacio";
export type AiJobStatus = "pendiente" | "en_proceso" | "completado" | "fallido";

/** Resultado de una propuesta de la IA despues de pasar por el motor. */
export interface AiOutcome {
  action: string;
  instanceId?: string | null;
  catalogId?: string | null;
  productName?: string | null;
  reason?: string | null;
  applied: boolean;
  verdict: string;
  reasons: Reason[];
  validated?: string | null;
}

/** Calidad del diseno (ayuda, no bloquea): calificacion 0-100 y cada regla con su porque. */
export interface QualityItem {
  id: string;
  title: string;
  status: "bien" | "mejorable" | "mal";
  detail: string;
  instanceIds: string[];
}

export interface QualityReport {
  score: number;
  verdict: string;
  items: QualityItem[];
}

/** Estudio de render: opciones de las imagenes con IA (la API las valida). */
export interface RenderOptions {
  timeOfDay?: "manana" | "mediodia" | "atardecer" | "noche" | null;
  mood?: "natural" | "calido" | "editorial" | "nordico";
  fidelity?: "estricta" | "equilibrada" | "creativa";
  format?: "horizontal" | "cuadrado" | "vertical";
  variants?: number;
}

export interface AiJobResult {
  summary?: string | null;
  style?: string | null;
  outcomes?: AiOutcome[];
  /** chat: cuantas propuestas aceptaria el motor */
  applicable?: number;
  /** referencia: cuantas se aplicaron en la version nueva */
  applied?: number;
  newDesignId?: string;
  /** imagen: la principal, todas las variantes, la captura del visor (antes/despues) y las opciones usadas */
  imageUrl?: string;
  variants?: string[];
  captureUrl?: string | null;
  options?: RenderOptions | null;
  /** edicion de una zona: de que imagen salio y que se pidio */
  edit?: { instruction?: string | null; sourceJobId: string; materialId?: string | null } | null;
  /** la IA reviso si la edicion tambien es un cambio del diseno real (lo aplica el chat, que el motor valida) */
  designHint?: { affectsDesign: boolean; chatMessage?: string | null; reason: string } | null;
  caption?: string;
  /** blender: render por vista y archivo .blend (rutas /files/...) */
  images?: { view: string; url: string; seconds: number }[];
  blendUrl?: string;
  seconds?: number;
  /** espacio: forma del cuarto leida de una foto o plano (no se aplica hasta que el usuario lo confirma) */
  confidence?: "alta" | "media" | "baja" | null;
  notes?: string | null;
  room?: Room;
  valid?: boolean;
  errors?: string[];
  walls?: { id: string; lengthCm: number; curved: boolean }[];
  floorAreaM2?: number;
}

export interface AiJob {
  id: string;
  type: AiJobType;
  designId: string;
  resultDesignId?: string | null;
  status: AiJobStatus;
  progress: number;
  message?: string | null;
  result?: AiJobResult | null;
  error?: string | null;
  createdAt: string;
  updatedAt: string;
  /** imagen: "render" = desde captura del visor; sin valor = imagen libre. */
  mode?: string | null;
  /** Lote de vistas del visor (las 4 burbujas) y numero de vista. */
  batch?: string | null;
  view?: number | null;
}

/** Renglon de lista_compras/2 (con precio para el reporte). */
export interface ShoppingItem {
  rubro: string;
  catalogId: string;
  name: string;
  kind: string;
  quantity: number;
  unitMin: number;
  unitMax: number;
  totalMin: number;
  totalMax: number;
}

/** Renglon de lista_materiales/2: m2 del diseno y m2 a comprar con desperdicio. */
export interface MaterialItem {
  materialId: string;
  name: string;
  type: string;
  m2: number;
  m2WithWaste: number;
  priceM2Min: number;
  priceM2Max: number;
  totalMin: number;
  totalMax: number;
}

export interface DesignLists {
  shopping: ShoppingItem[];
  materials: MaterialItem[];
  wasteFactor: number;
}

export interface AiApplyResult {
  state: DesignState;
  report: ValidationReport;
  outcomes: AiOutcome[];
  applied: number;
}
