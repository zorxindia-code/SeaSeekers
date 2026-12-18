import type { Metadata, Viewport } from "next";
import { siteUrl } from "@/lib/server/site";
import { Bodoni_Moda, Inter, Jost, Playfair_Display } from "next/font/google";
import "./globals.css";


// the website: Playfair Display for headings, Jost for the rest
const playfair = Playfair_Display({ subsets: ["latin"], weight: ["600", "700"], variable: "--font-playfair", display: "swap" });
const jost = Jost({ subsets: ["latin"], variable: "--font-jost", display: "swap" });
// the admin and the studio (not fetched on the website, which does not use them)
const bodoni = Bodoni_Moda({
  preload: false,
  subsets: ["latin"],
  style: ["normal", "italic"],
  variable: "--font-bodoni",
  display: "swap",
});
const inter = Inter({ preload: false, subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: "Sea Seakers",
};

export const viewport: Viewport = {
  themeColor: "#0a2347",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${bodoni.variable} ${inter.variable} ${playfair.variable} ${jost.variable}`}>
      <head>
        {/* On the home page: runs before the browser restores the old scroll position, so reloads open at the hero;
            a reload also drops the section from the address (/#tours), which a link from another page left there */}
        <script dangerouslySetInnerHTML={{ __html: "if(location.pathname==='/'){history.scrollRestoration='manual';if(location.hash&&performance.getEntriesByType('navigation')[0]?.type==='reload')history.replaceState(history.state,'',location.pathname+location.search)}" }} />
      </head>
      <body suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
