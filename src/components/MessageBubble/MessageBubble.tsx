import { ArrowClockwise, WarningCircle } from '@phosphor-icons/react/dist/ssr';
import { isValidElement, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { Element, ElementContent, Root } from 'hast';
import type { ChatMessage } from '@/lib/types';

interface MessageBubbleProps {
  message: ChatMessage;
  /** Solo en mensajes de error reintentables. */
  onRetry?: () => void;
}

function nodeToText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(nodeToText).join('');
  if (isValidElement(node)) return nodeToText((node.props as { children?: ReactNode }).children);
  return '';
}

// Celdas de veredicto ("Sí", "No", "Alcanza", "Falta") → badge de color.
function estadoDeCelda(texto: string): 'ok' | 'mal' | null {
  const t = texto.toLowerCase().replace(/[*_.]/g, '');
  if (/^(sí|si|alcanza|suficiente|ok)$/.test(t)) return 'ok';
  if (/^(no|no alcanza|falta|insuficiente)$/.test(t)) return 'mal';
  return null;
}

function hastText(node: ElementContent): string {
  if (node.type === 'text') return node.value;
  if (node.type === 'element') return node.children.map(hastText).join('');
  return '';
}

function hijos(node: Element, tag: string): Element[] {
  return node.children.filter(
    (c): c is Element => c.type === 'element' && c.tagName === tag,
  );
}

// Plugin rehype: copia el encabezado de cada columna a sus celdas
// (data-label). En celular la tabla se muestra como tarjetas, una por fila, y
// cada celda se rotula con ::before { content: attr(data-label) }.
function rehypeRotularCeldas() {
  const recorrer = (node: Root | Element) => {
    for (const hijo of node.children) {
      if (hijo.type !== 'element') continue;
      if (hijo.tagName === 'table') {
        const thead = hijos(hijo, 'thead')[0];
        const encabezados = thead
          ? hijos(hijos(thead, 'tr')[0] ?? thead, 'th').map((th) => hastText(th).trim())
          : [];
        for (const tbody of hijos(hijo, 'tbody')) {
          for (const tr of hijos(tbody, 'tr')) {
            hijos(tr, 'td').forEach((td, i) => {
              if (encabezados[i]) td.properties = { ...td.properties, dataLabel: encabezados[i] };
            });
          }
        }
      } else {
        recorrer(hijo);
      }
    }
  };
  return (tree: Root) => recorrer(tree);
}

// Mapeo de elementos markdown a los tokens de color/espaciado del proyecto,
// para no depender del plugin de Tailwind typography.
const markdownComponents = {
  p: ({ children }: { children?: ReactNode }) => (
    <p className="mb-2 last:mb-0">{children}</p>
  ),
  ul: ({ children }: { children?: ReactNode }) => (
    <ul className="mb-2 ml-4 list-disc space-y-0.5 last:mb-0">{children}</ul>
  ),
  ol: ({ children }: { children?: ReactNode }) => (
    <ol className="mb-2 ml-4 list-decimal space-y-0.5 last:mb-0">{children}</ol>
  ),
  strong: ({ children }: { children?: ReactNode }) => (
    <strong className="font-semibold">{children}</strong>
  ),
  h1: ({ children }: { children?: ReactNode }) => (
    <h3 className="mb-2 text-base font-semibold">{children}</h3>
  ),
  h2: ({ children }: { children?: ReactNode }) => (
    <h3 className="mb-2 text-base font-semibold">{children}</h3>
  ),
  h3: ({ children }: { children?: ReactNode }) => (
    <h4 className="mb-1.5 text-sm font-semibold">{children}</h4>
  ),
  hr: () => <hr className="my-3 border-border" />,
  blockquote: ({ children }: { children?: ReactNode }) => (
    <blockquote className="mb-2 border-l-2 border-accent pl-3 text-muted-foreground last:mb-0">
      {children}
    </blockquote>
  ),
  code: ({ children }: { children?: ReactNode }) => (
    <code className="rounded bg-border/60 px-1 py-0.5 font-mono text-[0.85em]">{children}</code>
  ),
  table: ({ children }: { children?: ReactNode }) => (
    <div className="table-scroll md-table -mx-1 mb-2 overflow-x-auto overscroll-x-contain rounded-lg border border-border last:mb-0 sm:mx-0">
      {/* El texto de las celdas se parte en líneas para que la tabla entre en
          la burbuja; los números y badges no se parten. Si aun así no entra,
          scrollea con sombra en el borde (.table-scroll). */}
      <table className="w-full border-collapse text-[0.8125rem] sm:text-sm">{children}</table>
    </div>
  ),
  thead: ({ children }: { children?: ReactNode }) => (
    <thead className="bg-border/40 text-xs text-muted-foreground sm:uppercase sm:tracking-wide">
      {children}
    </thead>
  ),
  tr: ({ children }: { children?: ReactNode }) => (
    <tr className="border-t border-border first:border-t-0 sm:even:bg-muted/40">{children}</tr>
  ),
  th: ({ children }: { children?: ReactNode }) => (
    <th className="px-2 py-2 text-left align-bottom font-semibold sm:px-3">{children}</th>
  ),
  td: ({ children, ...props }: { children?: ReactNode; 'data-label'?: string }) => {
    const label = props['data-label'];
    const texto = nodeToText(children).trim();
    const estado = estadoDeCelda(texto);
    if (estado) {
      const clases =
        estado === 'ok'
          ? 'bg-success/15 text-success'
          : 'bg-destructive/15 text-destructive';
      return (
        <td data-label={label} className="px-2 py-2 sm:px-3">
          <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${clases}`}>
            {texto}
          </span>
        </td>
      );
    }
    const esNumero = /^[\d.,]+(\s\S+)?$/.test(texto);
    return (
      <td
        data-label={label}
        className={`px-2 py-2 sm:px-3 ${esNumero ? 'whitespace-nowrap text-right tabular-nums' : ''}`}>
        {children}
      </td>
    );
  },
};

export default function MessageBubble({ message, onRetry }: MessageBubbleProps) {
  const isUser = message.role === 'user';

  if (isUser) {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-sm bg-primary px-4 py-2 text-[0.9375rem] leading-relaxed text-on-primary sm:text-sm">
          {message.content}
        </div>
      </div>
    );
  }

  if (message.isError) {
    return (
      <div className="flex justify-start">
        <div className="flex max-w-full items-start gap-2 rounded-2xl sm:max-w-[85%] rounded-bl-sm border border-destructive/30 bg-destructive/10 px-4 py-2 text-sm text-destructive">
          <WarningCircle size={18} weight="regular" className="mt-0.5 shrink-0" aria-hidden="true" />
          <div className="flex flex-col items-start gap-2">
            <span>{message.content}</span>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg border border-destructive/40 px-3 text-sm font-medium transition-colors duration-200 hover:bg-destructive/10 sm:min-h-9"
              >
                <ArrowClockwise size={16} weight="bold" aria-hidden="true" />
                Reintentar
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex justify-start">
      {/* En celular la respuesta usa todo el ancho: las tablas no entran al 85%. */}
      <div className="min-w-0 max-w-full break-words rounded-2xl rounded-bl-sm bg-muted px-3.5 py-2.5 text-[0.9375rem] leading-relaxed text-foreground sm:max-w-[85%] sm:px-4 sm:text-sm">
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          rehypePlugins={[rehypeRotularCeldas]}
          components={markdownComponents}
        >
          {message.content}
        </ReactMarkdown>
      </div>
    </div>
  );
}
