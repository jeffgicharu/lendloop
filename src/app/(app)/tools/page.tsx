import type { Metadata } from "next";
import { Suspense } from "react";
import { ToolBoard } from "@/components/tools/ToolBoard";

export const metadata: Metadata = { title: "All tools" };

export default function ToolsPage() {
  return (
    <Suspense>
      <ToolBoard />
    </Suspense>
  );
}
