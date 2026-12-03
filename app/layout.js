import "./globals.css";
import { Shell } from "./_components/dashboard.js";

export const metadata = {
  title: "Project Dashboard",
  description: "Projects, tasks, Drive folders, Trello cards and team workload for the Web Marketing team.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body><Shell>{children}</Shell></body>
    </html>
  );
}
