import "@fontsource-variable/inter";
import "./style.css";
export const metadata = {
  title: "RosterFlow | Operations",
  description: "Monthly team scheduling and service coverage",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
