import type { Metadata, Viewport } from "next";
import { AppProvider } from "@/lib/store";
import { NavTracker } from "@/lib/sticky";
import "./globals.css";

export const metadata: Metadata = {
  title: "Pickture",
  description: "Films you'll actually like, picked from your Letterboxd ratings.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Pickture", statusBarStyle: "default" },
  icons: { icon: "/icon-192.png", apple: "/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#f5f3ee",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet" />
        <link rel="preconnect" href="https://image.tmdb.org" />
      </head>
      <body>
        <AppProvider>
          <NavTracker />
          {children}
        </AppProvider>
      </body>
    </html>
  );
}
