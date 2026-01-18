import "./globals.css";

export const metadata = {
  title: "Golden Path Builder",
  description: "Happy-path builder with JSON persistence",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className="h-full bg-white text-slate-950">{children}</body>
    </html>
  );
}
