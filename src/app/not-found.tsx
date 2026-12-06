import Link from "next/link";
import { buttonClasses } from "@/components/ui/Button";
import { AuthPageFrame } from "@/components/public/AuthPageFrame";

export default function NotFound() {
  return (
    <AuthPageFrame>
      <div className="max-w-md rounded-2xl border border-line bg-card p-8 text-center shadow-[var(--shadow-tag)]">
        <p className="label-mono text-tag-ink">404</p>
        <h1 className="mt-2 text-2xl font-semibold">That page isn&rsquo;t on the board</h1>
        <p className="mt-2 text-ink-soft">It may have been moved, or the link is wrong.</p>
        <Link href="/" className={buttonClasses("primary", "md", "mt-6")}>
          Back to LendLoop
        </Link>
      </div>
    </AuthPageFrame>
  );
}
