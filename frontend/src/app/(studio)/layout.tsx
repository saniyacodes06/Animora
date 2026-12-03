import { Allura, Anton, Inter } from "next/font/google";
import { Suspense, type ReactNode } from "react";
import { SiteHeader } from "@/components/animora/SiteHeader";

const inter = Inter({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-inter" });
const anton = Anton({ subsets: ["latin"], weight: "400", variable: "--font-anton" });
const allura = Allura({ subsets: ["latin"], weight: "400", variable: "--font-allura" });

// Shared shell for /new, /videos and /videos/[id].
export default function StudioLayout({ children }: { children: ReactNode }) {
  return (
    <div
      className={`animora-root ${inter.variable} ${anton.variable} ${allura.variable} min-h-screen bg-paper font-body text-ink`}
    >
      <Suspense>
        <SiteHeader />
      </Suspense>
      {children}
    </div>
  );
}
