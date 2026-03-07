import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Toaster } from "sonner";
import { AuthProvider } from "@/components/AuthProvider";
import { TenantProvider } from "@/components/TenantProvider";
import "./globals.css";

export const dynamic = "force-dynamic";


const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
  preload: false,
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  preload: false,
});

export const metadata: Metadata = {
  title: "ElytronWays — Business Operating System",
  description:
    "Multi-tenant Business OS for MSMEs. Manage inventory, handle billing, real-time KOT, QR ordering, and more.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "ElytronWays",
  },
};

export const viewport: Viewport = {
  themeColor: "#0F172A",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="apple-touch-icon" href="/icons/icon-192x192.svg" />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              if ('serviceWorker' in navigator) {
                window.addEventListener('load', function() {
                  navigator.serviceWorker.register('/sw.js');
                });
              }
            `,
          }}
        />
      </head>
      <body
        suppressHydrationWarning // Modified body tag
      >
        <AuthProvider>
          <TenantProvider> {/* Added TenantProvider */}
            {children}
          </TenantProvider>
          <Toaster
            position="bottom-right" // Modified Toaster position
            theme="dark" // Added Toaster theme
            toastOptions={{
              className: "glass-card", // Modified Toaster styling
              style: {
                background: "var(--bg-card)",
                border: "1px solid var(--border-glass)",
                color: "var(--text-primary)",
                backdropFilter: "blur(12px)",
              },
            }}
          />
        </AuthProvider>
      </body>
    </html>
  );
}
