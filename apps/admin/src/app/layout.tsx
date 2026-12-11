import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "Taskora Control Room", description: "Taskora operations and campaign management." };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
