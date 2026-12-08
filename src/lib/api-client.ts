import type { ApiResponse, AskResult, HistoryTurn, Stock } from './types';

// Cuando la plataforma corta el request (timeout de la función, sobrecarga)
// la respuesta no es el JSON de la API: se traduce el status a un mensaje útil.
function mensajePorStatus(status: number): string {
  if (status === 504 || status === 408) {
    return 'La consulta tardó demasiado. Reintentá en unos segundos.';
  }
  if (status === 429 || status === 503) {
    return 'Hay muchas consultas en este momento. Esperá unos segundos y reintentá.';
  }
  return 'El servidor devolvió una respuesta inválida.';
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, init);
  } catch {
    throw new Error('No hay conexión con el servidor. Revisá tu conexión y reintentá.');
  }
  let body: ApiResponse<T>;
  try {
    body = (await res.json()) as ApiResponse<T>;
  } catch {
    throw new Error(mensajePorStatus(res.status));
  }
  if ('error' in body) {
    throw new Error(body.error);
  }
  if (!res.ok) {
    throw new Error('Error inesperado del servidor.');
  }
  return body.data;
}

export function fetchStock(): Promise<Stock> {
  return request<Stock>('/api/py/stock');
}

export function askQuestion(
  question: string,
  stockOverrides?: Record<string, number>,
  history?: HistoryTurn[],
): Promise<AskResult> {
  return request<AskResult>('/api/py/ask', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question, stockOverrides, history }),
  });
}
