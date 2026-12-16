import { Suspense } from "react";
import type { Metadata } from "next";
import AskClient from "./AskClient";
import ProtectedRoute from "@/components/ProtectedRoute";

export const metadata: Metadata = { title: "Ask" };

export default function AskPage() {
  return (
    <ProtectedRoute>
      <Suspense fallback={<div className="mx-auto max-w-4xl px-5 py-16 text-muted">Loading…</div>}>
        <AskClient />
      </Suspense>
    </ProtectedRoute>
  );
}
