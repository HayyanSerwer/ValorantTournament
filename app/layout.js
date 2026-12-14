import "./globals.css";
export const metadata = {
  title: "Paki Gang — Community Clash",
  description:
    "Tournament schedules, match information, teams, and playoff brackets for the Paki Gang VALORANT community.",
};
export const viewport = { themeColor: "#101113" };
export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
