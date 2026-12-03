import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "MJA Studio Pro",
    template: "%s | MJA Studio Pro",
  },
  description:
    "MJA Studio Pro — an AI creative studio for video, music, images, animation, stories, editing, and automated publishing.",
  applicationName: "MJA Studio Pro",
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0b0c0f",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen bg-bg text-text antialiased">{children}</body>
    </html>
  );
}
