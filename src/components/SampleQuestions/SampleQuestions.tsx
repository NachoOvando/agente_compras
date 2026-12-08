interface SampleQuestionsProps {
  questions: string[];
  disabled: boolean;
  onSelect: (question: string) => void;
}

export default function SampleQuestions({
  questions,
  disabled,
  onSelect,
}: SampleQuestionsProps) {
  return (
    <div className="w-full">
      <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        Preguntas de ejemplo
      </h2>
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {questions.map((q) => (
          <button
            key={q}
            type="button"
            disabled={disabled}
            onClick={() => onSelect(q)}
            className="min-h-11 cursor-pointer rounded-xl border border-border bg-card px-3.5 py-2.5 text-left text-sm text-secondary transition-colors duration-200 hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-0 sm:rounded-full sm:py-1.5 sm:text-xs"
          >
            {q}
          </button>
        ))}
      </div>
    </div>
  );
}
