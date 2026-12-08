"""Herramientas que el LLM puede invocar (function calling de OpenAI).

Todo cálculo numérico vive acá, en Python. El modelo se limita a extraer los
parámetros de la pregunta (cantidad de pares, talle, si se aplica la curva),
que es lo que hace bien; la aritmética la hace el código, que no se equivoca
ni arrastra números de turnos anteriores.

Sin esto el modelo tomaba un total ya calculado del historial y lo volvía a
multiplicar (1000 pares → 497.337 g → "× 1000" → 497.337.000 g), concluyendo
que faltaba stock cuando en realidad sobraba 20 veces.
"""

import math

from engine import config, context

NOMBRE_CALCULAR = "calcular_necesidad_insumos"
NOMBRE_PRIORIDADES = "evaluar_prioridades_compra"

# Misma convención que el repo de planificación (planificacion/insumos/politicas.py).
DIAS_POR_MES = 30
# Unidades que se compran enteras: la cantidad sugerida se redondea hacia arriba.
UNIDADES_DISCRETAS = {"par", "unidad", "u", "un"}

TOOLS_SPEC = [
    {
        "type": "function",
        "function": {
            "name": NOMBRE_CALCULAR,
            "description": (
                "Calcula la necesidad exacta de cada insumo crítico para una orden "
                "de N pares del producto y la compara contra el stock actual. Usala "
                "SIEMPRE que la pregunta (o el historial de la conversación) "
                "mencione una cantidad de pares a producir: nunca hagas vos mismo "
                "la multiplicación ni reutilices un total de un turno anterior. Los "
                "campos terminados en _txt ya vienen formateados (separador de miles, "
                "coma decimal, unidad): copialos tal cual, sin reformatear."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "cantidad_pares": {
                        "type": "integer",
                        "description": (
                            "Cantidad total de pares a producir, tal como la indica "
                            "el usuario. Es la cantidad de la orden completa, no una "
                            "cantidad por talle."
                        ),
                    },
                    "talle": {
                        "type": "string",
                        "description": (
                            "Talle puntual (del 34 al 50) si el usuario lo "
                            "especificó. Omitir si la orden no indica un talle."
                        ),
                    },
                    "aplicar_curva_normal": {
                        "type": "boolean",
                        "description": (
                            "true SOLO si el usuario confirmó explícitamente que se "
                            "aplique la curva normal de talles. Nunca lo asumas por "
                            "tu cuenta."
                        ),
                    },
                },
                "required": ["cantidad_pares"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": NOMBRE_PRIORIDADES,
            "description": (
                "Evalúa los insumos críticos con su política de inventario y "
                "devuelve el orden de prioridad de compra, la cobertura en días "
                "contra el lead time, el riesgo de quiebre y la cantidad sugerida "
                "a pedir según la política (s,Q) o (R,S). Usala SIEMPRE que "
                "pregunten qué insumo priorizar, qué o cuánto comprar o reponer, "
                "o si hay riesgo de quedarse sin stock (sin una orden de N pares). "
                "No hagas ninguna de estas cuentas vos mismo. Los campos "
                "terminados en _txt ya vienen formateados: copialos tal cual."
            ),
            "parameters": {"type": "object", "properties": {}},
        },
    },
]


def _fmt(valor, unidad: str = "") -> str:
    """Formato es-AR (1.234,5) con hasta 2 decimales y la unidad al lado. El
    modelo copia este texto tal cual en vez de reformatear el número crudo."""
    texto = f"{valor:,.2f}".replace(",", "_").replace(".", ",").replace("_", ".")
    if "," in texto:
        texto = texto.rstrip("0").rstrip(",")
    return f"{texto} {unidad}".strip()


def _unidad_por_par(fila: dict) -> str:
    return f"{fila['unidad']}/par"


def _normalizar_talle(talle) -> str:
    """'T40', 't 40', 40 → '40'. El modelo manda el talle en formatos variados."""
    return str(talle).strip().upper().lstrip("T").strip()


def calcular_necesidad_insumos(
    cantidad_pares, talle=None, aplicar_curva_normal: bool = False,
    stock_overrides: dict[str, float] | None = None,
) -> dict:
    """Necesidad de cada insumo crítico para una orden de N pares vs. stock.

    Devuelve siempre un dict serializable a JSON. Si la orden no trae talle ni
    confirmación de la curva y hay insumos de consumo variable por talle,
    devuelve `necesita_aclaracion` SIN ningún número: el "preguntá antes de
    asumir" queda garantizado por código, no por una regla del prompt.
    """
    try:
        cantidad_pares = int(cantidad_pares)
    except (TypeError, ValueError):
        return {"error": "La cantidad de pares tiene que ser un número entero."}
    if cantidad_pares <= 0:
        return {"error": "La cantidad de pares tiene que ser mayor a cero."}

    bom = context.load_bom()
    criticos = [fila for fila in bom if fila["critico"]]
    variables = [fila for fila in criticos if fila.get("consumo_por_talle")]

    if talle is not None:
        talle = _normalizar_talle(talle)
        if talle not in config.TALLES:
            return {
                "error": (
                    f"El talle '{talle}' está fuera del rango disponible "
                    f"(T{config.TALLES[0]} a T{config.TALLES[-1]})."
                )
            }

    if variables and talle is None and not aplicar_curva_normal:
        return {
            "necesita_aclaracion": True,
            "motivo": (
                "La orden no indica talle y hay insumos críticos cuyo consumo por "
                "par cambia según el talle, así que todavía no se puede calcular "
                "la necesidad."
            ),
            "insumos_con_consumo_variable": [fila["insumo"] for fila in variables],
            "opciones": [
                "aplicar la curva normal de talles a la cantidad total",
                "indicar un talle puntual para toda la orden",
            ],
        }

    ponderado = {
        fila["codigo"]: fila["consumo_ponderado_por_par"]
        for fila in context.compute_consumo_ponderado_curva(
            bom, context.load_curva_talles()
        )
    }
    stock_por_codigo = {
        item["codigo"]: item for item in context.load_stock(stock_overrides)["items"]
    }

    insumos = []
    for fila in criticos:
        if fila.get("consumo_por_talle"):
            if talle is not None:
                consumo = fila["consumo_por_talle"][talle]
                base = f"consumo del talle {talle}"
            else:
                consumo = ponderado[fila["codigo"]]
                base = "consumo ponderado por la curva normal de talles"
        else:
            consumo = fila["consumo_por_unidad"]
            base = "consumo fijo por par (no varía según el talle)"

        necesidad = round(cantidad_pares * consumo, 2)
        detalle = {
            "insumo": fila["insumo"],
            "unidad": fila["unidad"],
            "consumo_por_par": consumo,
            "base_del_consumo": base,
            "necesidad": necesidad,
            "consumo_por_par_txt": _fmt(consumo, _unidad_por_par(fila)),
            "necesidad_txt": _fmt(necesidad, fila["unidad"]),
        }

        item = stock_por_codigo.get(fila["codigo"])
        if item is None:
            detalle["stock_actual"] = None
            detalle["alcanza"] = None
            detalle["nota"] = "No hay stock registrado para este insumo."
        else:
            actual = item["stock_actual"]
            alcanza = actual >= necesidad
            detalle["stock_actual"] = actual
            detalle["alcanza"] = alcanza
            detalle["faltante"] = 0 if alcanza else round(necesidad - actual, 2)
            detalle["stock_actual_txt"] = _fmt(actual, fila["unidad"])
            detalle["alcanza_txt"] = "Sí" if alcanza else "No"
            detalle["faltante_txt"] = _fmt(detalle["faltante"], fila["unidad"])
        insumos.append(detalle)

    if talle is not None:
        base_general = f"talle {talle} para toda la orden"
    elif variables:
        base_general = "curva normal de talles"
    else:
        base_general = "consumo fijo por par"

    return {
        "cantidad_pares": cantidad_pares,
        "base_del_calculo": base_general,
        "insumos": insumos,
    }


def _redondear_pedido(cantidad: float, unidad: str) -> float:
    """Cantidad a pedir: entera hacia arriba en unidades discretas (no se
    compran 0,4 cajas) y entera en el resto (gramos, metros)."""
    if cantidad <= 0:
        return 0
    if unidad.lower() in UNIDADES_DISCRETAS:
        return math.ceil(cantidad - 1e-9)
    return round(cantidad)


def _evaluar_insumo(item: dict, politica: dict) -> dict:
    """Situación de un insumo crítico frente a su política de inventario.

    Definiciones de planificacion/insumos/politicas.py (repo de planificación):
    - (s,Q) revisión continua: `rop` es el punto de pedido s y el lote es
      Q = stock_maximo − rop (un mes de demanda). Se pide cuando stock < s; si
      un solo lote no alcanza a superar s, se piden los lotes necesarios.
    - (R,S) revisión periódica: `rop` es el nivel objetivo S y se pide
      S − stock en cada revisión.
    """
    unidad = item["unidad"]
    stock = float(item["stock_actual"])
    nivel = float(politica["rop"])
    demanda_diaria = float(politica["demanda_media_mensual"]) / DIAS_POR_MES
    lead_time = float(politica["lead_time_dias"])
    continua = "(s,Q)" in politica["politica"]

    if continua:
        lote = float(politica["stock_maximo"]) - nivel
        lotes = math.ceil((nivel - stock) / lote) if stock < nivel and lote > 0 else 0
        pedido = lotes * lote
        criterio = (
            f"política (s,Q): stock por debajo del punto de pedido → {lotes} lote(s) "
            f"Q de {_fmt(lote, unidad)}" if lotes else
            "política (s,Q): stock por encima del punto de pedido, no corresponde pedir"
        )
    else:
        pedido = max(nivel - stock, 0)
        criterio = (
            "política (R,S): se pide hasta el nivel objetivo S (S − stock actual)"
            if pedido > 0 else
            "política (R,S): stock por encima del nivel objetivo, no corresponde pedir"
        )
    pedido = _redondear_pedido(pedido, unidad)

    cobertura = stock / demanda_diaria if demanda_diaria > 0 else math.inf
    margen = cobertura - lead_time
    if pedido > 0 and margen < 0:
        estado = "Riesgo de quiebre antes de la reposición"
    elif pedido > 0:
        estado = "Pedir ahora"
    else:
        estado = "Sin acción"

    return {
        "insumo": item["insumo"],
        "unidad": unidad,
        "politica": politica["politica"],
        "nombre_nivel": "punto de pedido (ROP)" if continua else "nivel objetivo (S)",
        "stock_actual": stock,
        "nivel_politica": nivel,
        "pct_del_nivel": round(stock / nivel * 100) if nivel else None,
        "lead_time_dias": lead_time,
        "cobertura_dias": round(cobertura, 1),
        "margen_dias": round(margen, 1),
        "requiere_pedido": pedido > 0,
        "cantidad_sugerida": pedido,
        "criterio_cantidad": criterio,
        "estado": estado,
        "stock_actual_txt": _fmt(stock, unidad),
        "nivel_politica_txt": _fmt(_redondear_pedido(nivel, unidad), unidad),
        "stock_vs_nivel_txt": (
            f"{_fmt(stock)} / {_fmt(_redondear_pedido(nivel, unidad), unidad)} "
            f"({round(stock / nivel * 100) if nivel else '—'}\u00a0%)"
        ),
        # Espacios no separables: "35 días" y "(LT 45)" no se parten en la tabla.
        "cobertura_txt": f"{_fmt(round(cobertura))}\u00a0días (LT\u00a0{_fmt(lead_time)})",
        "cantidad_sugerida_txt": _fmt(pedido, unidad) if pedido > 0 else "—",
    }


def evaluar_prioridades_compra(
    stock_overrides: dict[str, float] | None = None,
) -> dict:
    """Orden de prioridad de compra de los insumos críticos, calculado en
    Python para que el modelo solo lo redacte (antes el modelo restaba stock y
    ROP por su cuenta, rotulaba la diferencia como "cantidad necesaria" y
    concluía "¿alcanza? Sí" para insumos bajo el punto de pedido).

    Orden: primero los que requieren pedido, de menor a mayor margen de
    cobertura (días de stock − lead time); un margen negativo significa que el
    stock se termina antes de que llegue un pedido hecho hoy. A igual margen,
    primero el de mayor lead time.
    """
    stock = context.load_stock(stock_overrides)
    politicas = {p["insumo"]: p for p in context.load_politicas()}

    evaluados, sin_politica = [], []
    for item in stock["items"]:
        politica = politicas.get(item["insumo"])
        if politica is None:
            sin_politica.append(item["insumo"])
            continue
        evaluados.append(_evaluar_insumo(item, politica))

    evaluados.sort(key=lambda e: (not e["requiere_pedido"], e["margen_dias"],
                                  -e["lead_time_dias"]))
    orden = 0
    for e in evaluados:
        if e["requiere_pedido"]:
            orden += 1
            e["prioridad"] = orden
            e["prioridad_txt"] = str(orden)
        else:
            e["prioridad"] = None
            e["prioridad_txt"] = "—"

    resultado = {
        "fecha_stock": stock["fecha_actualizacion"],
        "criterio_orden": (
            "primero los insumos que requieren pedido, ordenados por margen de "
            "cobertura (días de stock − lead time), de menor a mayor"
        ),
        "supuestos": [
            f"demanda diaria = demanda media mensual / {DIAS_POR_MES}",
            "no se consideran pedidos en tránsito (no hay ese dato en el sistema)",
        ],
        "insumos": evaluados,
    }
    if sin_politica:
        resultado["sin_politica"] = sin_politica
    return resultado


def ejecutar(nombre: str, argumentos: dict,
             stock_overrides: dict[str, float] | None = None) -> dict:
    """Despacha una tool call del LLM. Nunca lanza: los errores viajan como
    dato para que el modelo los pueda explicar en la respuesta."""
    if nombre == NOMBRE_PRIORIDADES:
        return evaluar_prioridades_compra(stock_overrides=stock_overrides)
    if nombre != NOMBRE_CALCULAR:
        return {"error": f"Herramienta desconocida: '{nombre}'."}
    return calcular_necesidad_insumos(
        cantidad_pares=argumentos.get("cantidad_pares"),
        talle=argumentos.get("talle"),
        aplicar_curva_normal=bool(argumentos.get("aplicar_curva_normal", False)),
        stock_overrides=stock_overrides,
    )
