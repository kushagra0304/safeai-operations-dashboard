import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SafeAI · Service overview",
  description: "A daily view of service reliability, traffic, and spend.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
