"use client";

import { api } from "@convex/_generated/api";
import { categoryLabel } from "@convex/lib/catalog";
import { useQuery } from "convex/react";

const TILTS = ["-rotate-2", "rotate-1", "-rotate-1", "rotate-2", "rotate-0", "-rotate-1"];
const MAX_SHOWN = 18;

/**
 * Live list of tools available right now. The public query returns a name and
 * a category and nothing else, so there is nothing here about who owns what.
 */
export function PublicToolBoard() {
  const tools = useQuery(api.tools.listPublic);

  return (
    <section
      aria-labelledby="board-heading"
      id="board"
      className="pegboard relative overflow-hidden rounded-[1.75rem] border border-line bg-paper-deep/60 p-5 sm:p-7"
    >
      <div className="mb-5 flex items-baseline justify-between gap-4">
        <h2 id="board-heading" className="text-lg font-semibold">
          On the board right now
        </h2>
        {tools && tools.length > 0 && (
          <p className="label-mono text-muted">
            {tools.length} {tools.length === 1 ? "tool" : "tools"} free to borrow
          </p>
        )}
      </div>

      {tools === undefined ? (
        <ul aria-hidden="true" className="flex flex-wrap gap-3">
          {Array.from({ length: 8 }, (_, i) => (
            <li key={i} className="h-[4.5rem] w-40 animate-pulse rounded-xl bg-card/70" />
          ))}
        </ul>
      ) : tools.length === 0 ? (
        <p className="rounded-xl bg-card/80 px-4 py-6 text-center text-muted">
          Nothing&rsquo;s listed yet. Sign in and be the first to lend something.
        </p>
      ) : (
        <>
          <ul className="flex flex-wrap gap-3">
            {tools.slice(0, MAX_SHOWN).map((tool, i) => (
              <li
                key={tool.id}
                style={{ animationDelay: `${Math.min(i, 10) * 40}ms` }}
                className={`relative min-w-36 animate-rise rounded-xl border border-line bg-card py-3 pr-4 pl-9 shadow-[var(--shadow-tag)] transition-transform duration-200 hover:rotate-0 motion-reduce:transform-none ${TILTS[i % TILTS.length]}`}
              >
                <span aria-hidden="true" className="tag-hole !top-1/2 !left-3 !size-2.5 -translate-y-1/2" />
                <span className="label-mono block text-tag-ink">{categoryLabel(tool.category)}</span>
                <span className="block font-medium leading-snug text-ink">{tool.name}</span>
              </li>
            ))}
          </ul>
          {tools.length > MAX_SHOWN && (
            <p className="mt-4 text-sm text-muted">And {tools.length - MAX_SHOWN} more once you sign in.</p>
          )}
        </>
      )}
    </section>
  );
}
