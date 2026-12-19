import { Barlow, Chakra_Petch } from "next/font/google";
import "./globals.css";

// Self-hosted by next/font: no render-blocking request to Google, no layout
// shift while the fonts load.
const body = Barlow({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-body",
  display: "swap",
});
const display = Chakra_Petch({
  subsets: ["latin"],
  weight: ["600", "700"],
  variable: "--font-display",
  display: "swap",
});

export const metadata = {
  title: "Paki Gang | Community Clash",
  description:
    "Tournament schedules, match information, teams, and playoff brackets for the Paki Gang VALORANT community.",
};
export const viewport = { themeColor: "#1b2025" };
export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${body.variable} ${display.variable}`}>
      <body>{children}</body>
    </html>
  );
}
