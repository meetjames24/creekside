import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Creekside — Open-Source 4K Remote Video Podcast Studio",
  description:
    "The free, open-source Riverside.fm alternative. Record 4K remote video podcasts locally with OPFS crash recovery and upload directly to Google Drive, Cloudflare R2, Backblaze B2, or your own NAS.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#0e0f12] text-[#f4f5f7] antialiased selection:bg-red-500/30">
        {children}
      </body>
    </html>
  );
}
