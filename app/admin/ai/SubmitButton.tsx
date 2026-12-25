"use client";

import type { ButtonHTMLAttributes } from "react";
import { useFormStatus } from "react-dom";

// Bosilgach "Kutilmoqda…" ko'rsatadi va qayta bosishni to'sadi
export default function SubmitButton({ children, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  const { pending } = useFormStatus();
  return (
    <button {...props} disabled={pending}>
      {pending ? "Kutilmoqda…" : children}
    </button>
  );
}
