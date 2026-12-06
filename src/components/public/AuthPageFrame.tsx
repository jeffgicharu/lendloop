import Link from "next/link";
import type { ReactNode } from "react";
import { Wordmark } from "@/components/ui/Logo";

export function AuthPageFrame({ children }: { children: ReactNode }) {
  return (
    <main className="pegboard flex min-h-screen flex-1 flex-col items-center justify-center gap-8 px-5 py-12">
      <Link href="/" aria-label="LendLoop home" className="rounded-lg">
        <Wordmark />
      </Link>
      {children}
    </main>
  );
}
