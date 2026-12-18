import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Gallery } from "./gallery";

export const metadata: Metadata = {
  title: "Style guide",
  robots: { index: false },
};

// Every base component on one page, for developers and the accessibility
// tests (docs/ui.md). It exists only outside production.
export default function StyleGuidePage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <Gallery />;
}
