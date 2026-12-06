"use client";

import { api } from "@convex/_generated/api";
import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { useState } from "react";
import { useProfile } from "@/components/app/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState, PageHeader } from "@/components/ui/PageHeader";
import { useToast } from "@/components/ui/Toast";
import { useAction } from "@/lib/useAction";
import { AvailabilityBadge } from "./AvailabilityBadge";
import { ToolFormDialog } from "./ToolFormDialog";
import { ToolTag } from "./ToolTag";
import type { MyListing } from "./types";

export function MyListings() {
  const { me, ready } = useProfile();
  const listings = useQuery(api.tools.mine, ready ? {} : "skip");
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<MyListing | null>(null);
  const [removing, setRemoving] = useState<MyListing | null>(null);

  return (
    <>
      <PageHeader
        title="My listings"
        intro={
          me?.trustedLender ? (
            <>
              The tools you lend. Neighbours see your <span className="font-medium text-tag-ink">Trusted Lender</span>{" "}
              badge next to each one.
            </>
          ) : (
            "The tools you lend. Edit the details or take something off the board."
          )
        }
        action={<Button onClick={() => setCreating(true)}>+ List a tool</Button>}
      />

      {listings === undefined ? (
        <ul aria-hidden="true" className="grid gap-x-5 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }, (_, i) => (
            <li key={i} className="tag-shape h-60 animate-pulse bg-paper-deep" />
          ))}
        </ul>
      ) : listings.length === 0 ? (
        <EmptyState
          title="You're not lending anything yet"
          action={<Button onClick={() => setCreating(true)}>List your first tool</Button>}
        >
          A drill, a ladder, a cake tin: if it sits idle most of the year, someone nearby could use it.
        </EmptyState>
      ) : (
        <ul className="grid gap-x-5 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
          {listings.map((tool, i) => (
            <ToolTag
              key={tool.id}
              index={i}
              name={tool.name}
              category={tool.category}
              condition={tool.condition}
              description={tool.description}
              meta={
                tool.pendingRequests > 0 ? (
                  <Link href="/incoming" className="rounded-full underline-offset-4 hover:underline">
                    <Badge tone="tag">
                      {tool.pendingRequests} {tool.pendingRequests === 1 ? "request" : "requests"} waiting
                    </Badge>
                  </Link>
                ) : undefined
              }
              status={<AvailabilityBadge availability={tool.availability} />}
              actions={
                <>
                  <Button variant="secondary" size="sm" onClick={() => setEditing(tool)} aria-label={`Edit ${tool.name}`}>
                    Edit
                  </Button>
                  <Button variant="danger" size="sm" onClick={() => setRemoving(tool)} aria-label={`Remove ${tool.name}`}>
                    Remove
                  </Button>
                </>
              }
            />
          ))}
        </ul>
      )}

      <ToolFormDialog open={creating} onClose={() => setCreating(false)} />
      <ToolFormDialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        editing={
          editing
            ? {
                id: editing.id,
                name: editing.name,
                category: editing.category,
                condition: editing.condition,
                description: editing.description,
              }
            : undefined
        }
      />
      <RemoveOwnListing tool={removing} onClose={() => setRemoving(null)} />
    </>
  );
}

function RemoveOwnListing({ tool, onClose }: { tool: MyListing | null; onClose: () => void }) {
  const remove = useMutation(api.tools.remove);
  const action = useAction(remove);
  const toast = useToast();
  return (
    <ConfirmDialog
      open={tool !== null}
      title={tool ? `Take “${tool.name}” off the board?` : "Remove listing?"}
      body={
        tool && tool.pendingRequests > 0 ? (
          <p>
            {tool.pendingRequests === 1 ? "The open request" : `The ${tool.pendingRequests} open requests`} will be
            declined and the borrowers emailed.
          </p>
        ) : (
          <p>Neighbours won&rsquo;t be able to ask for it any more. Past loans stay in your history.</p>
        )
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
          toast(`${tool.name} is off the board.`);
          onClose();
        }
      }}
    />
  );
}
