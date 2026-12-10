import { Sk } from "@/components/Skeleton";

export default function Loading() {
  return (
    <div role="status" aria-label="Yuklanmoqda">
      <Sk className="h-[300px] w-full rounded-2xl sm:h-[400px]" />
      <div className="mt-10 max-w-[68ch] space-y-3">
        <Sk className="h-6 w-full" />
        <Sk className="h-6 w-5/6" />
        <Sk className="mt-6 h-4 w-full" />
        <Sk className="h-4 w-full" />
        <Sk className="h-4 w-11/12" />
        <Sk className="h-4 w-full" />
        <Sk className="h-4 w-3/4" />
      </div>
      <span className="sr-only">Yuklanmoqda...</span>
    </div>
  );
}
