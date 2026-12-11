import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Taskora — Tasks. Effort. Rewards.",
  description: "Discover legitimate digital tasks, share your skills and earn rewards with Taskora.",
  applicationName: "Taskora"
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
