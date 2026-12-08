"""Tests de evaluar_prioridades_compra (engine/tools.py).

Bug real que la motivó: sin herramienta, el modelo restaba ROP − stock,
rotulaba la diferencia como "cantidad necesaria" y respondía "¿alcanza? Sí"
para insumos bajo el punto de pedido, sin ordenarlos por urgencia.
Datos = los reales de politicas.json (julio 2026), para que el test documente
el resultado esperado.
"""

import json

import pytest

from engine import config, context, tools

POLITICAS = [
    {"insumo": "Conjunto Sistema PU", "politica": "Revisión continua (s,Q)",
     "lead_time_dias": 45.0, "demanda_media_mensual": 8405980.2,
     "rop": 13433330.0, "stock_maximo": 21839310.2},
    {"insumo": "Puntera de acero", "politica": "Revisión periódica (R,S)",
     "lead_time_dias": 40.0, "demanda_media_mensual": 13779.2,
     "rop": 33624.8, "stock_maximo": 47404.0},
    {"insumo": "Caja de empaque", "politica": "Revisión periódica (R,S)",
     "lead_time_dias": 30.0, "demanda_media_mensual": 13779.2,
     "rop": 28922.4, "stock_maximo": 42701.6},
]
STOCK = {"fecha_actualizacion": "2026-07-12", "items": [
    {"codigo": "INS-001", "insumo": "Conjunto Sistema PU", "unidad": "g",
     "stock_actual": 9800000, "stock_minimo": 13433330.0},
    {"codigo": "INS-002", "insumo": "Puntera de acero", "unidad": "par",
     "stock_actual": 42000, "stock_minimo": 33624.8},
    {"codigo": "INS-003", "insumo": "Caja de empaque", "unidad": "unidad",
     "stock_actual": 15000, "stock_minimo": 28922.4},
]}


@pytest.fixture(autouse=True)
def datos(tmp_path, monkeypatch):
    stock_path = tmp_path / "stock.json"
    stock_path.write_text(json.dumps(STOCK), encoding="utf-8")
    monkeypatch.setattr(config, "STOCK_JSON_PATH", stock_path)
    monkeypatch.setattr(context, "load_politicas", lambda: POLITICAS)
    context._load_stock_file.cache_clear()
    yield
    context._load_stock_file.cache_clear()


def _por_insumo(resultado):
    return {i["insumo"]: i for i in resultado["insumos"]}


def test_ordena_por_margen_de_cobertura_contra_lead_time():
    r = tools.evaluar_prioridades_compra()
    assert [i["insumo"] for i in r["insumos"]] == [
        "Conjunto Sistema PU", "Caja de empaque", "Puntera de acero"]
    pu = _por_insumo(r)["Conjunto Sistema PU"]
    assert pu["prioridad"] == 1
    assert pu["cobertura_dias"] == pytest.approx(35.0, abs=0.1)
    assert pu["margen_dias"] < 0
    assert pu["estado"] == "Riesgo de quiebre antes de la reposición"


def test_sQ_pide_un_lote_Q_igual_a_stock_maximo_menos_rop():
    pu = _por_insumo(tools.evaluar_prioridades_compra())["Conjunto Sistema PU"]
    assert pu["cantidad_sugerida"] == 8405980
    assert pu["cantidad_sugerida_txt"] == "8.405.980 g"


def test_sQ_pide_varios_lotes_si_uno_no_supera_el_punto_de_pedido(monkeypatch):
    r = tools.evaluar_prioridades_compra(stock_overrides={"INS-001": 1000000})
    pu = _por_insumo(r)["Conjunto Sistema PU"]
    # 13.433.330 − 1.000.000 = 12.433.330 → 2 lotes de 8.405.980,2
    assert pu["cantidad_sugerida"] == round(2 * 8405980.2)


def test_RS_pide_hasta_el_nivel_objetivo_redondeando_unidades_enteras():
    caja = _por_insumo(tools.evaluar_prioridades_compra())["Caja de empaque"]
    assert caja["prioridad"] == 2
    assert caja["cantidad_sugerida"] == 13923  # ceil(28.922,4 − 15.000)
    assert caja["estado"] == "Pedir ahora"
    assert caja["nombre_nivel"] == "nivel objetivo (S)"


def test_insumo_sobre_su_nivel_no_requiere_pedido():
    puntera = _por_insumo(tools.evaluar_prioridades_compra())["Puntera de acero"]
    assert puntera["requiere_pedido"] is False
    assert puntera["prioridad"] is None
    assert puntera["prioridad_txt"] == "—"
    assert puntera["cantidad_sugerida_txt"] == "—"


def test_stock_overrides_cambian_la_prioridad():
    r = tools.evaluar_prioridades_compra(
        stock_overrides={"INS-001": 30000000, "INS-002": 1000})
    assert r["insumos"][0]["insumo"] == "Puntera de acero"
    assert _por_insumo(r)["Conjunto Sistema PU"]["requiere_pedido"] is False


def test_ejecutar_despacha_prioridades_con_overrides():
    r = tools.ejecutar(tools.NOMBRE_PRIORIDADES, {}, stock_overrides={"INS-003": 50000})
    assert _por_insumo(r)["Caja de empaque"]["requiere_pedido"] is False


def test_tools_spec_expone_las_dos_herramientas():
    nombres = {t["function"]["name"] for t in tools.TOOLS_SPEC}
    assert nombres == {tools.NOMBRE_CALCULAR, tools.NOMBRE_PRIORIDADES}
