"use client";

import { api } from "@convex/_generated/api";
import { CATEGORIES, type Category } from "@convex/lib/catalog";
import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { useProfile } from "@/components/app/AppShell";
import { TrustedBadge } from "@/components/ui/Badge";
import { Button, buttonClasses } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Input } from "@/components/ui/Field";
import { EmptyState, PageHeader } from "@/components/ui/PageHeader";
import { useToast } from "@/components/ui/Toast";
import { useAction } from "@/lib/useAction";
import { AvailabilityBadge } from "./AvailabilityBadge";
import { RequestDialog } from "./RequestDialog";
import { ToolFormDialog } from "./ToolFormDialog";
import { ToolTag } from "./ToolTag";
import type { BoardTool } from "./types";

const isCategory = (value: string | null): value is Category => CATEGORIES.some((c) => c.value === value);

export function ToolBoard() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const categoryParam = params.get("category");
  const category = isCategory(categoryParam) ? categoryParam : undefined;

  const { me, ready } = useProfile();
  const tools = useQuery(api.tools.list, ready ? { category } : "skip");
  const [search, setSearch] = useState("");
  const [availableOnly, setAvailableOnly] = useState(false);
  const [listing, setListing] = useState(false);
  const [borrowing, setBorrowing] = useState<BoardTool | null>(null);
  const [removing, setRemoving] = useState<BoardTool | null>(null);

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return (tools ?? []).filter(
      (tool) =>
        (!availableOnly || tool.availability.state === "available") &&
        (!needle || tool.name.toLowerCase().includes(needle) || tool.description.toLowerCase().includes(needle)),
    );
  }, [tools, search, availableOnly]);

  function chooseCategory(value: Category | undefined) {
    const next = new URLSearchParams(params);
    if (value) next.set("category", value);
    else next.delete("category");
    const query = next.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }

  return (
    <>
      <PageHeader
        title="All tools"
        intro="Everything your neighbours are lending. Ask for the dates you need and the owner will get an email."
        action={<Button onClick={() => setListing(true)}>+ List a tool</Button>}
      />

      <div className="mb-8 space-y-4">
        <fieldset>
          <legend className="sr-only">Filter by category</legend>
          <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
            <CategoryChip label="All" checked={!category} onSelect={() => chooseCategory(undefined)} />
            {CATEGORIES.map((c) => (
              <CategoryChip key={c.value} label={c.label} checked={category === c.value} onSelect={() => chooseCategory(c.value)} />
            ))}
          </div>
        </fieldset>
        <div className="flex flex-wrap items-center gap-4">
          <div className="w-full max-w-xs">
            <label htmlFor="tool-search" className="sr-only">
              Search tools
            </label>
            <Input
              id="tool-search"
              type="search"
              placeholder="Search by name or description"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-2.5 text-sm font-medium text-ink-soft">
            <input
              type="checkbox"
              checked={availableOnly}
              onChange={(e) => setAvailableOnly(e.target.checked)}
              className="size-5 cursor-pointer accent-forest"
            />
            Available now only
          </label>
        </div>
      </div>

      {tools === undefined ? (
        <BoardSkeleton />
      ) : visible.length === 0 ? (
        <EmptyState
          title={tools.length === 0 ? "Nothing here yet" : "No tools match"}
          action={
            tools.length === 0 ? (
              <Button onClick={() => setListing(true)}>List the first one</Button>
            ) : (
              <Button
                variant="secondary"
                onClick={() => {
                  setSearch("");
                  setAvailableOnly(false);
                  chooseCategory(undefined);
                }}
              >
                Clear filters
              </Button>
            )
          }
        >
          {tools.length === 0
            ? category
              ? "Nobody has listed anything in this category. Got something to lend?"
              : "Be the first to put something on the board."
            : "Try another category or clear the search."}
        </EmptyState>
      ) : (
        <>
          <p className="sr-only" aria-live="polite">
            {visible.length} {visible.length === 1 ? "tool" : "tools"} shown
          </p>
          <ul className="grid gap-x-5 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
            {visible.map((tool, i) => (
              <ToolTag
                key={tool.id}
                index={i}
                name={tool.name}
                category={tool.category}
                condition={tool.condition}
                description={tool.description}
                meta={
                  <>
                    <span>
                      Lent by <span className="font-medium text-ink">{tool.isMine ? "you" : tool.owner.firstName}</span>
                    </span>
                    {tool.owner.trustedLender && <TrustedBadge />}
                  </>
                }
                status={<AvailabilityBadge availability={tool.availability} />}
                actions={
                  <>
                    {me?.role === "admin" && !tool.isMine && (
                      <Button variant="danger" size="sm" onClick={() => setRemoving(tool)} aria-label={`Remove ${tool.name}`}>
                        Remove
                      </Button>
                    )}
                    {tool.isMine ? (
                      <Link href="/listings" className={buttonClasses("secondary", "sm")}>
                        Manage
                      </Link>
                    ) : tool.hasPendingRequest ? (
                      <Link href="/requests" className={buttonClasses("secondary", "sm")}>
                        Requested
                      </Link>
                    ) : (
                      <Button size="sm" onClick={() => setBorrowing(tool)} aria-label={`Ask to borrow ${tool.name}`}>
                        Ask to borrow
                      </Button>
                    )}
                  </>
                }
              />
            ))}
          </ul>
        </>
      )}

      <ToolFormDialog open={listing} onClose={() => setListing(false)} />
      <RequestDialog tool={borrowing} onClose={() => setBorrowing(null)} />
      <RemoveListingDialog tool={removing} onClose={() => setRemoving(null)} />
    </>
  );
}

function CategoryChip({ label, checked, onSelect }: { label: string; checked: boolean; onSelect: () => void }) {
  return (
    <label className="cursor-pointer">
      <input type="radio" name="category" checked={checked} onChange={onSelect} className="peer sr-only" />
      <span className="inline-flex min-h-10 items-center rounded-full border border-line-strong bg-card px-4 text-sm font-medium text-ink-soft transition-colors peer-checked:border-ink peer-checked:bg-ink peer-checked:text-paper peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-tag hover:border-ink hover:text-ink peer-checked:hover:text-paper">
        {label}
      </span>
    </label>
  );
}

/** Admin moderation. The server checks the role again; this button is only a shortcut. */
function RemoveListingDialog({ tool, onClose }: { tool: BoardTool | null; onClose: () => void }) {
  const remove = useMutation(api.tools.remove);
  const action = useAction(remove);
  const toast = useToast();
  return (
    <ConfirmDialog
      open={tool !== null}
      title={tool ? `Remove “${tool.name}”?` : "Remove listing?"}
      body={
        <p>
          It disappears from the board for everyone. Open requests are declined and the borrowers are emailed. A loan
          that&rsquo;s already out stays open until {tool?.owner.firstName ?? "the owner"} marks it returned.
        </p>
      }
      confirmLabel="Remove listing"
      pending={action.pending}
      error={action.error}
      onClose={() => {
        action.setError(null);
        onClose();
      }}
      onConfirm={async () => {
        if (tool && (await action.run({ toolId: tool.id }))) {
          toast(`${tool.name} was removed.`);
          onClose();
        }
      }}
    />
  );
}

function BoardSkeleton() {
  return (
    <ul aria-hidden="true" className="grid gap-x-5 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: 6 }, (_, i) => (
        <li key={i} className="tag-shape h-60 animate-pulse bg-paper-deep" />
      ))}
    </ul>
  );
}
