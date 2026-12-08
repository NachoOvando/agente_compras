import { ArrowCounterClockwise, CheckCircle, Warning } from '@phosphor-icons/react/dist/ssr';
import type { Stock } from '@/lib/types';

// Pares y cajas se compran enteros: el nivel de la política (33.624,8) se
// muestra redondeado hacia arriba, igual que lo usa evaluar_prioridades_compra.
const UNIDADES_DISCRETAS = new Set(['par', 'unidad', 'u', 'un']);
const formatoNivel = (valor: number, unidad: string) =>
  (UNIDADES_DISCRETAS.has(unidad.toLowerCase()) ? Math.ceil(valor) : Math.round(valor))
    .toLocaleString('es-AR');

interface StockPanelProps {
  stock: Stock | null;
  error: string | null;
  overrides: Record<string, number>;
  onChangeOverride: (codigo: string, valor: number | null) => void;
  onReset: () => void;
  /** Sin borde ni sombra, para usarlo dentro del bottom sheet. */
  bare?: boolean;
}

export default function StockPanel({
  stock,
  error,
  overrides,
  onChangeOverride,
  onReset,
  bare = false,
}: StockPanelProps) {
  const hasOverrides = Object.keys(overrides).length > 0;

  return (
    <div className={bare ? 'px-4 pb-2' : 'rounded-xl border border-border bg-card p-4 shadow-sm'}>
      <div className="mb-3 flex min-h-11 items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-foreground lg:text-sm">
          Stock actual (insumos críticos)
        </h2>
        {hasOverrides && (
          <button
            type="button"
            onClick={onReset}
            className="flex min-h-11 cursor-pointer items-center gap-1 px-1 text-sm text-accent hover:underline lg:min-h-0 lg:text-xs"
          >
            <ArrowCounterClockwise size={14} weight="regular" aria-hidden="true" />
            Restaurar
          </button>
        )}
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}
      {!stock && !error && (
        <p className="text-sm text-muted-foreground">Cargando stock…</p>
      )}

      {stock && (
        <>
          <ul className="space-y-4 lg:space-y-3">
            {stock.items.map((item) => {
              const valorActual = overrides[item.codigo] ?? item.stock_actual;
              const bajoMinimo = valorActual < item.stock_minimo;
              return (
                <li key={item.codigo}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm text-foreground">{item.insumo}</span>
                    <span
                      className={
                        bajoMinimo
                          ? 'flex items-center gap-1 rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-semibold text-destructive'
                          : 'flex items-center gap-1 rounded-full bg-success/10 px-2 py-0.5 text-xs font-semibold text-success'
                      }
                    >
                      {bajoMinimo ? (
                        <Warning size={12} weight="bold" aria-hidden="true" />
                      ) : (
                        <CheckCircle size={12} weight="bold" aria-hidden="true" />
                      )}
                      {bajoMinimo ? 'Bajo mínimo' : 'OK'}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center gap-2">
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      value={valorActual}
                      onChange={(e) => {
                        const num = e.target.valueAsNumber;
                        onChangeOverride(
                          item.codigo,
                          Number.isNaN(num) || num === item.stock_actual
                            ? null
                            : num,
                        );
                      }}
                      className="h-11 w-32 rounded-lg border border-border bg-background px-3 text-base tabular-nums lg:h-auto lg:w-28 lg:px-2 lg:py-1 lg:text-sm text-foreground outline-none transition-colors duration-200 focus:border-accent"
                      aria-label={`Stock actual de ${item.insumo}`}
                    />
                    <span className="text-sm tabular-nums text-muted-foreground lg:text-xs">
                      {item.unidad} · mín. {formatoNivel(item.stock_minimo, item.unidad)}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="mt-4 text-xs leading-snug lg:text-[11px] text-muted-foreground">
            Actualizado: {stock.fecha_actualizacion}. Editá los valores para
            simular otro escenario de stock: el cambio aplica solo a esta
            sesión y se envía con cada consulta.
          </p>
        </>
      )}
    </div>
  );
}
