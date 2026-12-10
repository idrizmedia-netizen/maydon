// Yuklanayotgan sahifa uchun skelet bloklari (loading.tsx fayllarida ishlatiladi).
export const Sk = ({ className = "" }: { className?: string }) => (
  <div aria-hidden="true" className={`animate-pulse rounded-lg bg-line/70 ${className}`} />
);

export function PageSkeleton({ rows = 6, title = true }: { rows?: number; title?: boolean }) {
  return (
    <div role="status" aria-label="Yuklanmoqda">
      {title && <Sk className="mb-3 h-10 w-64" />}
      {title && <Sk className="mb-8 h-4 w-96 max-w-full" />}
      <div className="space-y-3">
        {Array.from({ length: rows }, (_, i) => (
          <Sk key={i} className="h-14 w-full" />
        ))}
      </div>
      <span className="sr-only">Yuklanmoqda...</span>
    </div>
  );
}
