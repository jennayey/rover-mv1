import "./globals.css";

export const metadata = {
  title: "Project Dashboard",
  description: "Web Dev, SEO and GHL projects, Trello progress, Drive links and team workload.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
