'use client';

import { ChatCircle, PaperPlaneTilt } from '@phosphor-icons/react/dist/ssr';
import { useEffect, useRef, useState } from 'react';
import MessageBubble from '@/components/MessageBubble/MessageBubble';
import SampleQuestions from '@/components/SampleQuestions/SampleQuestions';
import { appConfig } from '@/lib/app-config';
import type { ChatMessage } from '@/lib/types';

interface ChatWindowProps {
  messages: ChatMessage[];
  loading: boolean;
  onSend: (question: string) => void;
  onRetry: (indiceError: number) => void;
  sampleQuestions: string[];
}

// Alto máximo del textarea antes de scrollear (~5 líneas).
const MAX_INPUT_HEIGHT = 140;

export default function ChatWindow({
  messages,
  loading,
  onSend,
  onRetry,
  sampleQuestions,
}: ChatWindowProps) {
  const [input, setInput] = useState('');
  const logRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Scroll solo dentro del historial: scrollIntoView desplazaba también la
  // página entera en celular.
  useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTo({ top: log.scrollHeight, behavior: 'smooth' });
  }, [messages, loading]);

  // El textarea crece con el texto hasta MAX_INPUT_HEIGHT.
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, MAX_INPUT_HEIGHT)}px`;
  }, [input]);

  const submit = () => {
    const question = input.trim();
    if (!question || loading) return;
    setInput('');
    onSend(question);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-card lg:rounded-xl lg:border lg:border-border lg:shadow-sm">
      <div
        ref={logRef}
        className="flex-1 space-y-3 overflow-y-auto overscroll-contain p-3 sm:p-4"
        role="log"
        aria-live="polite"
        aria-label="Historial de la conversación"
      >
        {messages.length === 0 && (
          <div className="mx-auto flex max-w-2xl flex-col items-center gap-5 py-6 text-center sm:py-10">
            <div className="flex flex-col items-center gap-2 text-sm text-muted-foreground">
              <ChatCircle size={28} weight="regular" aria-hidden="true" />
              <p>
                Hacé una pregunta sobre los insumos críticos del{' '}
                {appConfig.producto}, o elegí una de ejemplo.
              </p>
            </div>
            <SampleQuestions
              questions={sampleQuestions}
              onSelect={onSend}
              disabled={loading}
            />
          </div>
        )}
        {messages.map((msg, i) => (
          <MessageBubble
            key={i}
            message={msg}
            onRetry={
              msg.isError && msg.retryQuestion && !loading
                ? () => onRetry(i)
                : undefined
            }
          />
        ))}
        {loading && (
          <div className="flex justify-start">
            <div
              className="flex items-center gap-1.5 rounded-2xl rounded-bl-sm bg-muted px-4 py-3"
              role="status"
              aria-label="Consultando el cerco de información"
            >
              {[0, 150, 300].map((delay) => (
                <span
                  key={delay}
                  className="h-2 w-2 animate-bounce rounded-full bg-muted-foreground"
                  style={{ animationDelay: `${delay}ms` }}
                  aria-hidden="true"
                />
              ))}
            </div>
          </div>
        )}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="flex shrink-0 items-end gap-2 border-t border-border bg-card p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:rounded-b-xl"
      >
        <textarea
          ref={inputRef}
          rows={1}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            // Enter envía; Shift+Enter agrega una línea. Se ignora durante
            // la composición de texto (acentos, teclados predictivos).
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
          enterKeyHint="send"
          placeholder="Escribí tu pregunta…"
          // 16px en celular: con menos, iOS hace zoom al enfocar.
          className="max-h-[140px] min-h-11 flex-1 resize-none rounded-xl border border-border bg-background px-3.5 py-2.5 text-base leading-snug text-foreground outline-none transition-colors duration-200 focus:border-accent sm:text-sm"
          aria-label="Pregunta al asistente"
        />
        <button
          type="submit"
          disabled={loading || input.trim().length === 0}
          aria-label="Enviar"
          className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary text-sm font-medium text-on-primary transition-colors duration-200 hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto sm:px-4"
        >
          <PaperPlaneTilt size={18} weight="regular" aria-hidden="true" />
          <span className="hidden sm:inline">Enviar</span>
        </button>
      </form>
    </div>
  );
}
