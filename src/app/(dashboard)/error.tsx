"use client";

import { Button } from "@/components/ui/button";
export default function DashboardError({ reset }: { reset: () => void }) {
  return (
    <div role="alert">
      <p>We couldn’t load this page.</p>
      <Button variant="link" size="auto" className="mt-4" onClick={reset}>Try again</Button>
    </div>
  );
}
