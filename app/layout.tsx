import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: { default: "RSVP", template: "%s · RSVP" },
  description: "Invite families to your event and collect their replies.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
