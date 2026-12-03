'use client';

import { X } from '@phosphor-icons/react/dist/ssr';
import { useEffect, useRef, type ReactNode } from 'react';

interface StockSheetProps {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}

// Bottom sheet para celular sobre <dialog> nativo: trae foco atrapado, cierre
// con Escape y fondo inerte sin librerías. En desktop el stock va en la barra
// lateral, así que esto nunca se abre ahí.
export default function StockSheet({ open, onClose, children }: StockSheetProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      // Click en el fondo (fuera del contenido) cierra el panel.
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      aria-label="Stock actual"
      className="sheet m-0 mt-auto max-h-[85dvh] w-full max-w-full overflow-hidden rounded-t-2xl bg-card p-0 text-foreground shadow-xl backdrop:bg-black/50 lg:hidden"
    >
      <div className="flex max-h-[85dvh] flex-col">
        <div className="relative flex h-11 shrink-0 items-start justify-center pt-2">
          <span className="h-1 w-10 rounded-full bg-border" aria-hidden="true" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="absolute right-2 top-0 flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg text-secondary hover:bg-muted"
          >
            <X size={20} weight="regular" aria-hidden="true" />
          </button>
        </div>
        <div className="overflow-y-auto overscroll-contain pb-[max(1rem,env(safe-area-inset-bottom))]">
          {children}
        </div>
      </div>
    </dialog>
  );
}
