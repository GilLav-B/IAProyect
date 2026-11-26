"""Endpoints del servicio. OpenAI y Blender se simulan: estas pruebas no gastan credito ni tardan minutos."""

import io

import pytest
from fastapi.testclient import TestClient
from openpyxl import load_workbook

from app import main
from app.openai_client import AiError

client = TestClient(main.app)


def test_health():
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["rules"] is True


def test_propuestas_regresa_lo_que_dice_la_ia(monkeypatch):
    seen = {}

    def fake_chat(settings, system, user, schema, image_data_url=None):
        seen.update(system=system, user=user, image=image_data_url)
        return {"summary": "ok", "style": "moderno", "proposals": []}

    monkeypatch.setattr(main, "chat_json", fake_chat)
    r = client.post("/ai/proposals", json={"kind": "chat", "context": {"objects": []}, "message": "agrega una planta"})
    assert r.json() == {"ok": True, "data": {"summary": "ok", "style": "moderno", "proposals": []}, "error": None}
    assert "agrega una planta" in seen["user"]
    assert seen["image"] is None


def test_referencia_sin_imagen_falla():
    r = client.post("/ai/proposals", json={"kind": "referencia", "context": {}})
    assert r.json()["ok"] is False


def test_leer_forma_del_cuarto_usa_la_imagen_y_su_esquema(monkeypatch):
    seen = {}

    def fake_chat(settings, system, user, schema, image_data_url=None):
        seen.update(system=system, user=user, schema=schema, image=image_data_url)
        return {"summary": "L con muro curvo", "confidence": "media", "spaceType": "sala", "heightCm": 270,
                "vertices": [{"x": 0, "y": 0, "bulge": 0}, {"x": 600, "y": 0, "bulge": 0}, {"x": 600, "y": 400, "bulge": 80},
                             {"x": 0, "y": 400, "bulge": 0}],
                "doors": [], "windows": [], "stairs": [], "notes": ""}

    monkeypatch.setattr(main, "chat_json", fake_chat)
    r = client.post("/ai/proposals", json={"kind": "espacio", "context": {"current": {"lengthCm": 600}},
                                           "imageDataUrl": "data:image/png;base64,AAAA", "note": "el muro de atras es curvo"})
    assert r.json()["ok"] is True and r.json()["data"]["vertices"][2]["bulge"] == 80
    assert seen["image"] == "data:image/png;base64,AAAA"
    assert "vertices" in seen["schema"]["required"]
    assert "Leer la forma del cuarto" in seen["system"]  # reglas de spatial-analysis.md
    assert "el muro de atras es curvo" in seen["user"]


def test_leer_forma_usa_el_modelo_grande_y_el_chat_el_normal(monkeypatch):
    used = []

    def fake_chat(settings, system, user, schema, image_data_url=None):
        used.append(settings.openai_model)
        return {"summary": "", "style": None, "proposals": []}

    monkeypatch.setattr(main, "chat_json", fake_chat)
    client.post("/ai/proposals", json={"kind": "espacio", "context": {}, "imageDataUrl": "data:image/png;base64,AAAA"})
    client.post("/ai/proposals", json={"kind": "chat", "context": {}, "message": "x"})
    assert used == [main.settings.openai_space_model, main.settings.openai_model]


def test_leer_forma_sin_imagen_falla():
    r = client.post("/ai/proposals", json={"kind": "espacio", "context": {}})
    assert r.json() == {"ok": False, "data": None, "error": "Falta la foto o el plano del cuarto."}


def test_error_de_openai_se_regresa_como_fallo(monkeypatch):
    def boom(*a, **k):
        raise AiError("OpenAI respondio 429: limite")

    monkeypatch.setattr(main, "chat_json", boom)
    r = client.post("/ai/proposals", json={"kind": "chat", "context": {}, "message": "x"})
    assert r.json() == {"ok": False, "data": None, "error": "OpenAI respondio 429: limite"}


def test_render_usa_la_captura_y_solo_lo_visible(monkeypatch, d1, products):
    seen = {}

    def fake_image(settings, prompt, image_data_url=None):
        seen.update(prompt=prompt, image=image_data_url)
        return "QUJD"

    monkeypatch.setattr(main, "images", lambda s, p, i=None, size=None, n=1: [fake_image(s, p, i)])
    r = client.post("/ai/image", json={
        "mode": "render", "state": d1, "products": list(products.values()), "imageDataUrl": "data:image/jpeg;base64,AAA",
        "visible": [{"instanceId": "sofa_d1", "where": "a la izquierda, cerca de la camara"}],
    })
    assert r.json()["data"] == {"b64": "QUJD", "images": ["QUJD"]}
    assert seen["image"] == "data:image/jpeg;base64,AAA"
    assert "EXACTAMENTE 1 muebles" in seen["prompt"]


def test_imagen_libre_no_manda_captura(monkeypatch, d1, products):
    seen = {}
    monkeypatch.setattr(main, "images", lambda s, prompt, image_data_url=None, size=None, n=1: seen.update(image=image_data_url) or ["QUJD"])
    r = client.post("/ai/image", json={"mode": "libre", "state": d1, "products": list(products.values())})
    assert r.json()["ok"] is True
    assert seen["image"] is None


def test_blender_vista_invalida(d1, products):
    r = client.post("/blender/render", json={"jobId": "job_x", "state": d1, "products": list(products.values()), "views": "arriba"})
    assert r.json()["ok"] is False
    assert "Vista invalida" in r.json()["error"]


@pytest.mark.parametrize("fmt,start", [("pdf", b"%PDF"), ("plan.pdf", b"%PDF"), ("plan.svg", b"<svg"), ("xlsx", b"PK")])
def test_exportaciones(export_data, fmt, start):
    r = client.post(f"/export/{fmt}", json=export_data)
    assert r.status_code == 200
    assert r.content.startswith(start)


def test_excel_tiene_las_hojas_y_el_desperdicio(export_data):
    wb = load_workbook(io.BytesIO(client.post("/export/xlsx", json=export_data).content))
    assert wb.sheetnames == ["Compras", "Materiales", "Presupuesto", "Muebles"]
    assert wb["Materiales"]["E1"].value == "m2 con 10% desperdicio"
    assert wb["Materiales"]["E2"].value == 44


def test_csv_con_bom_y_filas(export_data):
    text = client.post("/export/csv", json=export_data).content.decode("utf-8")
    assert text.startswith("﻿tipo,rubro")
    assert "material,materiales,Pintura vinilica blanca,pintura_001,44,m2" in text


def test_plano_svg_dibuja_cada_mueble(export_data):
    svg = client.post("/export/plan.svg", json=export_data).text
    for o in export_data["objects"]:
        if o["category"] not in ("televisor", "cuadro"):  # van encima de otro mueble o en el muro: sin etiqueta
            assert o["name"] in svg
    assert svg.count("<polygon") >= len(export_data["objects"]) + 2  # muros (contorno) + piso + cada mueble


def test_formato_desconocido(export_data):
    assert client.post("/export/docx", json=export_data).status_code == 404


def test_estudio_de_render_pide_variantes_formato_y_luz(monkeypatch, d1, products):
    seen = {}

    def fake_images(settings, prompt, image_data_url=None, size=None, n=1):
        seen.update(prompt=prompt, size=size, n=n)
        return ["QQ==", "Qg==", "Qw=="][:n]

    monkeypatch.setattr(main, "images", fake_images)
    r = client.post("/ai/image", json={
        "mode": "render", "state": d1, "products": list(products.values()), "imageDataUrl": "data:image/jpeg;base64,AAA",
        "options": {"timeOfDay": "noche", "mood": "editorial", "fidelity": "creativa", "format": "vertical", "variants": 3},
    })
    assert r.json()["data"]["images"] == ["QQ==", "Qg==", "Qw=="]
    assert seen["size"] == "1024x1536" and seen["n"] == 3
    assert "Noche" in seen["prompt"] and "revista de arquitectura" in seen["prompt"]
    assert "decoracion PEQUENA" in seen["prompt"] and "PROHIBIDO agregar" not in seen["prompt"]


def test_opciones_invalidas_usan_las_de_por_defecto():
    from app.render_options import RenderOptions
    o = RenderOptions.parse({"timeOfDay": "madrugada", "mood": "x", "fidelity": "loca", "format": "panoramico", "variants": 99})
    assert (o.time_of_day, o.mood, o.fidelity, o.format, o.variants) == (None, "natural", "estricta", "horizontal", 4)


def test_ampliar_2x_dentro_de_storage(tmp_path, monkeypatch):
    from dataclasses import replace
    from PIL import Image
    (tmp_path / "renders").mkdir()
    Image.new("RGB", (30, 20), "white").save(tmp_path / "renders" / "x.png")
    monkeypatch.setattr(main, "settings", replace(main.settings, storage_dir=tmp_path))
    r = client.post("/image/upscale", json={"file": "renders/x.png"})
    assert r.json() == {"file": "renders/x_2x.png"}
    with Image.open(tmp_path / "renders" / "x_2x.png") as im:
        assert im.size == (60, 40)
    assert client.post("/image/upscale", json={"file": "../.env"}).status_code == 400


def _png(img) -> str:
    import base64
    import io
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return base64.b64encode(buf.getvalue()).decode()


def _img(b64: str):
    import base64
    import io
    from PIL import Image
    return Image.open(io.BytesIO(base64.b64decode(b64))).convert("RGB")


def _fixtures():
    from PIL import Image, ImageDraw
    original = "data:image/png;base64," + _png(Image.new("RGB", (120, 80), (255, 0, 0)))
    edited = _png(Image.new("RGB", (120, 80), (0, 0, 255)))
    mask = Image.new("RGBA", (120, 80), (0, 0, 0, 255))
    ImageDraw.Draw(mask).rectangle([40, 20, 80, 60], fill=(0, 0, 0, 0))  # zona pintada: transparente
    return original, edited, "data:image/png;base64," + _png(mask)


ORIGINAL, EDITED, MASK = _fixtures()


def test_editar_zona_manda_mascara_y_sugiere_cambio_de_diseno(monkeypatch, d1, products):
    seen = {}

    def fake_images(settings, prompt, image_data_url=None, size=None, n=1, mask_data_url=None, high_fidelity=False):
        seen.update(prompt=prompt, image=image_data_url, mask=mask_data_url, size=size, hf=high_fidelity)
        return [EDITED]

    def fake_chat(settings, system, user, schema, image_data_url=None):
        seen.update(hint_user=user)
        return {"affectsDesign": True, "chatMessage": "Cambia el sofa sofa_d1 a color gris", "reason": "es un mueble"}

    monkeypatch.setattr(main, "images", fake_images)
    monkeypatch.setattr(main, "chat_json", fake_chat)
    r = client.post("/ai/image", json={
        "mode": "editar", "state": d1, "products": list(products.values()), "note": "el sofa en gris",
        "imageDataUrl": ORIGINAL, "maskDataUrl": MASK,
    })
    data = r.json()["data"]
    assert data["designHint"]["affectsDesign"] is True
    assert seen["mask"] == MASK and seen["size"] == "auto" and seen["hf"] is True
    # Composicion: fuera de la zona pintada quedan los pixeles originales; dentro, lo que hizo la IA
    out = _img(data["images"][0])
    assert out.getpixel((5, 5)) == (255, 0, 0)        # lejos de la zona: original (rojo)
    r, g, b = out.getpixel((60, 40))                  # centro de la zona: editado (azul; el borde es suave)
    assert b > 220 and r < 40
    assert "SOLO en esa zona" in seen["prompt"] and "el sofa en gris" in seen["prompt"]
    assert "sofa_d1" in seen["hint_user"]


def test_editar_sin_mascara_o_sin_instruccion_falla(d1, products):
    base = {"mode": "editar", "state": d1, "products": list(products.values()), "imageDataUrl": "data:image/png;base64,AAA"}
    assert client.post("/ai/image", json=base).json()["error"] == "Falta la imagen o la zona a editar."
    r = client.post("/ai/image", json={**base, "maskDataUrl": "data:image/png;base64,M", "note": ""})
    assert r.json()["error"] == "Escribe que quieres cambiar en la zona marcada."
