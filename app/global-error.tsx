"use client";

// The last resort: replaces the whole page when even the root layout fails,
// so it has its own <html> and plain styles (no Tailwind classes, no
// components that could fail the same way).
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body
        style={{
          fontFamily: "system-ui, sans-serif",
          color: "#1b1f27",
          margin: 0,
          padding: "2rem 1rem",
        }}
      >
        <main style={{ maxWidth: "36rem", margin: "0 auto" }}>
          <h1>Something went wrong</h1>
          <p>
            Please try again.
            {error.digest
              ? ` If it keeps happening, quote reference ${error.digest}.`
              : ""}
          </p>
          <button
            type="button"
            onClick={reset}
            style={{
              minHeight: "2.75rem",
              padding: "0.5rem 1rem",
              background: "#1f3a5f",
              color: "#ffffff",
              border: 0,
              borderRadius: "0.5rem",
              fontSize: "1rem",
            }}
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
