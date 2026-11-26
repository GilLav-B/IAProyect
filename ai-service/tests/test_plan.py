import math

from app.exports import footprint


def obj(x, y, rot, w=200, d=100):
    return {"x": x, "y": y, "rotation": rot, "widthCm": w, "depthCm": d}


def test_huella_sin_giro_es_la_caja_desde_la_esquina_suroeste():
    pts = footprint(obj(10, 20, 0))
    xs, ys = [p[0] for p in pts], [p[1] for p in pts]
    assert (min(xs), max(xs), min(ys), max(ys)) == (10, 210, 20, 120)


def test_frente_mira_al_sur_con_0_y_al_este_con_90():
    # El frente es el lado entre las dos primeras esquinas
    front = footprint(obj(0, 0, 0))[:2]
    assert all(abs(p[1] - 0) < 1e-9 for p in front)  # lado sur
    front = footprint(obj(0, 0, 90))[:2]
    assert all(abs(p[0] - 100) < 1e-9 for p in front)  # lado este (la caja girada mide 100 x 200)


def test_angulo_libre_cabe_en_su_caja_envolvente():
    pts = footprint(obj(0, 0, 30))
    a = 200 * math.cos(math.radians(30)) + 100 * math.sin(math.radians(30))
    xs = [p[0] for p in pts]
    assert abs(min(xs)) < 1e-9 and abs(max(xs) - a) < 1e-9


def test_escalera_en_el_plano_con_peldanos_y_flecha_hacia_donde_sube():
    from app.exports import plan_shapes

    room = {"length": 600, "width": 500, "doors": [], "windows": [], "columns": [],
            "stairs": [{"id": "e1", "x": 500, "y": 100, "width": 100, "depth": 300, "ascends": "norte"}]}
    s = plan_shapes(room, [])
    assert any(t[2] == "SUBE" for t in s.texts)
    # contorno de la escalera
    assert ([(500, 100), (600, 100), (600, 400), (500, 400)], "#f1efe9", "#3d3a35", 2) in s.polygons
    # 300 cm / 25 = 12 peldanos -> 11 lineas; la flecha termina arriba (norte)
    treads = [ln for ln in s.lines if ln[2] == "#8a857c"]
    assert len(treads) == 11
    arrow = [ln for ln in s.lines if ln[2] == "#3d3a35" and ln[3] == 2]
    assert arrow[0][1] == (550, 385)


def test_plano_de_planta_libre_en_L_con_curva_y_huecos():
    from app import outline
    from app.exports import plan_shapes, plan_svg

    room = {"length": 700, "width": 550, "outline": [
        {"x": 0, "y": 0}, {"x": 700, "y": 0}, {"x": 700, "y": 300}, {"x": 420, "y": 300},
        {"x": 420, "y": 450, "bulge": 100}, {"x": 0, "y": 450}],
        "doors": [{"id": "p1", "wall": "m1", "position": 500, "width": 90}],
        "windows": [{"id": "v1", "wall": "m5", "position": 120, "width": 200, "sillHeight": 60}],
        "columns": [], "stairs": []}
    walls = outline.edges(room)
    assert [e.id for e in walls] == ["m1", "m2", "m3", "m4", "m5", "m6"]
    arc = walls[4]
    # cuerda 420, flecha 100: radio = (210^2 + 100^2) / 200 = 270.5; la cima llega a y = 550
    assert abs(arc.radius - 270.5) < 1e-9
    top = arc.point_at(arc.length / 2)
    assert abs(top[0] - 210) < 1e-6 and abs(top[1] - 550) < 1e-6
    # Area = rectangulo 700x450 - hueco 280x150 + segmento circular
    assert outline.floor_area_cm2(room) > 700 * 450 - 280 * 150
    s = plan_shapes(room, [])
    floor = s.polygons[1][0]
    assert max(p[1] for p in floor) > 549  # el piso sigue la curva
    assert "<polygon" in plan_svg(room, [], "L curva")


def test_contorno_python_igual_al_motor_en_la_zona_del_arco():
    # Misma sala curva que OutlineTests (C#): puerta sobre el arco
    from app import outline
    room = {"length": 600, "width": 500, "outline": [{"x": 0, "y": 0}, {"x": 600, "y": 0}, {"x": 600, "y": 400, "bulge": 100}, {"x": 0, "y": 400}]}
    e = outline.edge(room, "m3")
    assert abs(e.radius - 500) < 1e-9
    z = outline.wall_zone(e, 250, 100, 100)
    assert len(z) == 4 and all(p[1] < 501 for p in z)
