"""Configuración central del motor RAG.

Todos los parámetros swappeables (modelos, top-k, chunking, rutas) viven acá,
según la sección 10 del spec: cambiar de modelo debe ser tocar una sola línea.
"""

import json
import os
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

# --- Rutas ---
BASE_DIR = Path(__file__).resolve().parent.parent
DATA_SOURCE_DIR = BASE_DIR / "data" / "source"
DATA_INDEX_DIR = BASE_DIR / "data" / "index"

PDF_FICHAS_PATH = DATA_SOURCE_DIR / "Cerco_informacion.pdf"
BOM_XLSX_PATH = DATA_SOURCE_DIR / "BOM _ CRONOS-N04.xlsx"
STOCK_JSON_PATH = DATA_SOURCE_DIR / "stock.json"
CURVA_TALLES_JSON_PATH = DATA_SOURCE_DIR / "curva_talles.json"
POLITICAS_XLSX_PATH = DATA_SOURCE_DIR / "politicas_inventario.xlsx"
CONTEXTO_NEGOCIO_PATH = DATA_SOURCE_DIR / "contexto_negocio.md"
CONTACTOS_PROVEEDORES_JSON_PATH = DATA_SOURCE_DIR / "contactos_proveedores.json"

CHUNKS_JSON_PATH = DATA_INDEX_DIR / "chunks.json"
EMBEDDINGS_NPY_PATH = DATA_INDEX_DIR / "embeddings.npy"
BOM_JSON_PATH = DATA_INDEX_DIR / "bom.json"
POLITICAS_JSON_PATH = DATA_INDEX_DIR / "politicas.json"

SHARED_CONFIG_PATH = BASE_DIR / "shared" / "app-config.json"

# Talles de calzado soportados (algunos insumos consumen distinto según el
# talle, ej. el conjunto sistema PU). Rango único: build_index.py y
# context.py lo referencian, nunca hardcodean 34/50 por separado.
TALLES: list[str] = [str(t) for t in range(34, 51)]

# --- Modelos OpenAI ---
EMBEDDING_MODEL = "text-embedding-3-small"
CHAT_MODEL = "gpt-4o-mini"

# --- Parámetros RAG ---
CHUNK_SIZE = 1500
CHUNK_OVERLAP = 300
EMBEDDING_BATCH_SIZE = 100
TOP_K = 3

# Memoria de conversación: cuántos turnos (pregunta+respuesta) previos se
# reenvían al LLM como historial. Cada turno = 2 mensajes (user+assistant).
MAX_HISTORY_TURNS = 10

# --- Parámetros de generación ---
TEMPERATURE = 0.1  # baja: respuestas fieles al dato, sin creatividad
MAX_TOKENS = 1500  # una respuesta con curva de talles (17 filas x 2 tablas) puede acercarse a 800

# Contenido compartido con el frontend (fuente única: shared/app-config.json,
# que src/lib/app-config.ts importa del lado TypeScript).
def _load_shared_config() -> dict:
    if not SHARED_CONFIG_PATH.exists():
        raise FileNotFoundError(
            "No se encontró shared/app-config.json (archivo versionado con el "
            "producto y las preguntas demo, compartido con el frontend)."
        )
    with open(SHARED_CONFIG_PATH, encoding="utf-8") as f:
        return json.load(f)


_shared = _load_shared_config()
PRODUCTO: str = _shared["producto"]
PREGUNTAS_DEMO: list[str] = _shared["preguntasDemo"]


def get_api_key() -> str:
    """Devuelve la API key de OpenAI o falla con un mensaje claro."""
    api_key = os.getenv("OPENAI_API_KEY")
    if not api_key:
        raise ValueError(
            "No se encontró OPENAI_API_KEY. Verificá que exista un archivo .env "
            "en la raíz del proyecto con la línea: OPENAI_API_KEY=tu_clave "
            "(en Vercel, configurala como Environment Variable del proyecto)."
        )
    return api_key


# Llamadas a OpenAI bajo carga: cada intento corta a los OPENAI_TIMEOUT_S y,
# ante 429/5xx/timeout, el SDK reintenta con espera exponencial (respeta el
# Retry-After de OpenAI). El total tiene que entrar en el maxDuration de la
# función en vercel.json (60 s): embedding + hasta 2 chat completions.
OPENAI_TIMEOUT_S = 15.0
OPENAI_MAX_RETRIES = 2


@lru_cache(maxsize=1)
def get_openai_client():
    """Cliente de OpenAI único por proceso (valida primero la API key).

    Reutilizarlo mantiene abierto el pool de conexiones HTTP entre consultas
    (sin handshake TLS por pregunta); el cliente es thread-safe, así que lo
    comparten los requests concurrentes que FastAPI atiende en su threadpool.
    """
    from openai import OpenAI

    return OpenAI(
        api_key=get_api_key(),
        timeout=OPENAI_TIMEOUT_S,
        max_retries=OPENAI_MAX_RETRIES,
    )
