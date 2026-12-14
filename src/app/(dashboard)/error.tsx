"use client";

export default function DashboardError({ reset }: { reset: () => void }) {
  return (
    <div role="alert">
      <p>We couldn’t load this page.</p>
      <button className="mt-4 underline" onClick={reset}>Try again</button>
    </div>
  );
}
