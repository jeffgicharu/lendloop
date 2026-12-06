import type { Metadata } from "next";
import { IncomingRequests } from "@/components/loans/IncomingRequests";

export const metadata: Metadata = { title: "Incoming requests" };

export default function IncomingPage() {
  return <IncomingRequests />;
}
