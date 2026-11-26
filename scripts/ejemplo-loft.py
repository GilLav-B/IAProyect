"""
Crea por la API el proyecto de ejemplo "Loft Atmos" (proyecto_loft / h_loft / d_loft): sala + cocina abierta con
escalera flotante, muro de ladrillo y techo de concreto aparente. Datos [EJEMPLO] (catalogo y presupuesto inventados).

Uso (con la API corriendo en http://localhost:5000):
  python scripts/ejemplo-loft.py          # crea el proyecto
  python scripts/ejemplo-loft.py update   # vuelve a guardar el diseno con estos datos
"""
import json
import sys
import urllib.request

API = "http://localhost:5000"
MODE = sys.argv[1] if len(sys.argv) > 1 else "create"


def call(method, path, body=None):
    req = urllib.request.Request(API + path, method=method, data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req) as r:
            return r.status, json.loads(r.read() or b"null")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()


room = {
    "id": "h_loft", "name": "Loft", "spaceType": "loft",
    "length": 800, "width": 600, "height": 320, "measurementSource": "medidas_usuario",
    "doors": [{"id": "p1", "wall": "oeste", "position": 60, "width": 100}],
    "windows": [{"id": "v1", "wall": "norte", "position": 100, "width": 300, "sillHeight": 30, "height": 230}],
    "columns": [],
    "stairs": [{"id": "e1", "x": 700, "y": 110, "width": 100, "depth": 450, "ascends": "norte"}],
    "surfaces": {
        "floor": {"materialId": "piso_madera_001"},
        "walls": {"color": "blanco"},
        "ceiling": {"materialId": "concreto_aparente_001"},
        "accentWall": {"wall": "sur", "materialId": "ladrillo_001"},
    },
}
requirements = [
    {"id": "r1", "priority": "obligatorio", "type": "presupuesto_max", "amount": 240000},
    {"id": "r2", "priority": "preferencia", "type": "estilo", "style": "industrial"},
]


def o(iid, cat_id, typ, x, y, rot=0, color=None, locked=False):
    d = {"instanceId": iid, "catalogId": cat_id, "type": typ, "position": {"x": x, "y": y}, "rotation": rot}
    if color:
        d["config"] = {"color": color}
    if locked:
        d["locked"] = True
    return d


objects = [
    # Sala frente al muro de ladrillo (sur)
    o("mueble_tv_loft", "mueble_tv_003", "mueble_tv", 250, 5, 180, "madera_clara"),
    o("tv_loft", "tv_65", "televisor", 257, 15, 180, "negro"),
    o("alfombra_loft", "alfombra_002", "alfombra", 215, 95, 90, "gris"),
    o("mesa_loft", "mesa_centro_002", "mesa_centro", 295, 160, 0, "negro"),
    o("sofa_loft", "sofa_006", "sofa", 225, 270, 0, "cafe"),
    o("sillon_o_loft", "sillon_001", "sillon", 110, 150, 90, "cafe"),
    o("sillon_e_loft", "sillon_001", "sillon", 470, 150, 270, "cafe"),
    o("lampara_loft", "lampara_003", "lampara", 160, 290, 0, "negro"),
    o("planta_loft", "planta_002", "planta", 20, 5, 0, "verde"),
    o("cuadro_loft", "cuadro_002", "cuadro", 0, 280, 90, "terracota"),
    # Cocina abierta: barra con bancos hacia la sala
    o("isla_loft", "isla_002", "isla", 420, 440, 0, "negro"),
    o("banco1_loft", "silla_comedor_002", "silla_comedor", 435, 385, 180, "gris"),
    o("banco2_loft", "silla_comedor_002", "silla_comedor", 487, 385, 180, "gris"),
    o("banco3_loft", "silla_comedor_002", "silla_comedor", 539, 385, 180, "gris"),
    o("planta2_loft", "planta_001", "planta", 640, 20, 0, "verde"),
    o("librero_loft", "librero_002", "librero", 20, 400, 270, "negro"),
]

state = {
    "schemaVersion": "1.0",
    "project": {"id": "proyecto_loft", "name": "Loft Atmos", "type": "domestico"},
    "design": {"id": "d_loft", "name": "Diseno 1", "style": "industrial", "budgetMode": "ajustar", "revision": 0},
    "room": room,
    "requirements": requirements,
    "objects": objects,
    "materials": [
        {"materialId": "piso_madera_001", "areaM2": 48},
        {"materialId": "concreto_aparente_001", "areaM2": 48},
        {"materialId": "ladrillo_001", "areaM2": 25.6},
        {"materialId": "pintura_001", "areaM2": 64},
    ],
    "structuralConfirmations": [],
}

if MODE == "create":
    print(call("POST", "/api/projects", {"id": "proyecto_loft", "name": "Loft Atmos", "type": "domestico"})[0])
    print(call("POST", "/api/projects/proyecto_loft/rooms", {"room": room, "requirements": requirements})[0])
    st, res = call("POST", "/api/designs", state)
else:  # update
    st, cur = call("GET", "/api/designs/d_loft")
    state["design"]["revision"] = cur["state"]["design"]["revision"] if "state" in cur else cur["design"]["revision"]
    st, res = call("PUT", "/api/designs/d_loft", state)
print(st)
if isinstance(res, dict):
    rep = res.get("report") or {}
    print(json.dumps({k: rep.get(k) for k in ("valid", "conflicts", "warnings")}, ensure_ascii=False, indent=1)[:3000])
else:
    print(res[:2000])
