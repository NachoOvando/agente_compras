'use client';

import { ArrowCounterClockwise, Package } from '@phosphor-icons/react/dist/ssr';
import { useCallback, useEffect, useMemo, useState } from 'react';
import ChatWindow from '@/components/ChatWindow/ChatWindow';
import StockPanel from '@/components/StockPanel/StockPanel';
import StockSheet from '@/components/StockSheet/StockSheet';
import { askQuestion, fetchStock } from '@/lib/api-client';
import { appConfig } from '@/lib/app-config';
import type { ChatMessage, HistoryTurn, Stock } from '@/lib/types';

// Mismo tope que el server (engine.config.MAX_HISTORY_TURNS * 2), para no
// mandar un historial que el backend igual va a rechazar con 422.
const MAX_HISTORY_MESSAGES = 20;

export default function AsistenteCompras() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [stock, setStock] = useState<Stock | null>(null);
  const [stockError, setStockError] = useState<string | null>(null);
  const [overrides, setOverrides] = useState<Record<string, number>>({});
  const [stockAbierto, setStockAbierto] = useState(false);

  useEffect(() => {
    fetchStock()
      .then(setStock)
      .catch((err: Error) => setStockError(err.message));
  }, []);

  // Cantidad de insumos bajo mínimo (con los valores simulados), para el
  // badge del botón de stock en celular.
  const bajoMinimo = useMemo(
    () =>
      stock?.items.filter(
        (i) => (overrides[i.codigo] ?? i.stock_actual) < i.stock_minimo,
      ).length ?? 0,
    [stock, overrides],
  );

  const send = useCallback(
    async (question: string, base: ChatMessage[]) => {
      if (loading) return;
      // Historial ANTES de agregar la pregunta nueva (que va aparte, como
      // `question`) — solo turnos válidos, sin errores, con tope al igual
      // que el server.
      const history: HistoryTurn[] = base
        .filter((m) => !m.isError)
        .slice(-MAX_HISTORY_MESSAGES)
        .map((m) => ({ role: m.role, content: m.content }));

      setMessages([...base, { role: 'user', content: question }]);
      setLoading(true);
      try {
        const hasOverrides = Object.keys(overrides).length > 0;
        const result = await askQuestion(
          question,
          hasOverrides ? overrides : undefined,
          history.length > 0 ? history : undefined,
        );
        setMessages((prev) => [
          ...prev,
          { role: 'assistant', content: result.answer },
        ]);
      } catch (err) {
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content:
              err instanceof Error ? err.message : 'Error inesperado.',
            isError: true,
            retryQuestion: question,
          },
        ]);
      } finally {
        setLoading(false);
      }
    },
    [loading, overrides],
  );

  const handleSend = useCallback(
    (question: string) => send(question, messages),
    [send, messages],
  );

  // Reintento: saca el error y la pregunta que lo causó, y la vuelve a enviar
  // con el mismo historial que tenía.
  const handleRetry = useCallback(
    (indiceError: number) => {
      const error = messages[indiceError];
      if (!error?.retryQuestion) return;
      send(error.retryQuestion, messages.slice(0, indiceError - 1));
    },
    [send, messages],
  );

  const stockPanelProps = {
    stock,
    error: stockError,
    overrides,
    onChangeOverride: (codigo: string, valor: number | null) =>
      setOverrides((prev) => {
        if (valor === null) {
          const { [codigo]: _omitido, ...resto } = prev;
          return resto;
        }
        return { ...prev, [codigo]: valor };
      }),
    onReset: () => setOverrides({}),
  };

  return (
    <div className="mx-auto flex h-full max-w-6xl flex-col lg:px-6 lg:py-6">
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] lg:mb-5 lg:border-0 lg:bg-transparent lg:p-0">
        <div className="min-w-0">
          <h1 className="truncate text-base font-bold tracking-tight sm:text-lg lg:text-2xl">
            Asistente de Compras
          </h1>
          <p className="truncate text-xs text-muted-foreground lg:hidden">
            Insumos críticos · {appConfig.producto}
          </p>
          <p className="mt-1 hidden text-sm text-muted-foreground lg:block">
            Recomendaciones de compra de insumos críticos del{' '}
            {appConfig.producto}, respondiendo únicamente con datos de la
            empresa (fichas de proveedores, BOM y stock actual).
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => setMessages([])}
              disabled={loading}
              aria-label="Nueva conversación"
              title="Nueva conversación"
              className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg text-secondary transition-colors duration-200 hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ArrowCounterClockwise size={20} weight="regular" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            data-testid="abrir-stock"
            onClick={() => setStockAbierto(true)}
            aria-haspopup="dialog"
            className="relative flex h-11 cursor-pointer items-center gap-1.5 rounded-lg border border-border px-2.5 text-sm font-medium text-foreground transition-colors duration-200 hover:bg-muted lg:hidden"
          >
            <Package size={18} weight="regular" aria-hidden="true" />
            {/* En pantallas muy angostas queda solo el ícono (el texto sigue
                para lectores de pantalla) y el título no se corta. */}
            <span className="max-[379px]:sr-only">Stock</span>
            {bajoMinimo > 0 && (
              <span
                className="ml-0.5 rounded-full bg-destructive px-1.5 text-xs font-semibold leading-5 text-white"
                aria-label={`${bajoMinimo} bajo mínimo`}
              >
                {bajoMinimo}
              </span>
            )}
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 gap-6">
        <section className="flex min-h-0 min-w-0 flex-1 flex-col">
          <ChatWindow
            messages={messages}
            onSend={handleSend}
            onRetry={handleRetry}
            loading={loading}
            sampleQuestions={appConfig.preguntasDemo}
          />
        </section>
        <aside className="hidden w-80 shrink-0 overflow-y-auto lg:block">
          <StockPanel {...stockPanelProps} />
        </aside>
      </div>

      <StockSheet open={stockAbierto} onClose={() => setStockAbierto(false)}>
        <StockPanel {...stockPanelProps} bare />
      </StockSheet>
    </div>
  );
}
