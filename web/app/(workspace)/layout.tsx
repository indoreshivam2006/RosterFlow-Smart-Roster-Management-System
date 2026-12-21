import { Suspense } from "react";
import WorkspaceShell from "../workspace-shell";

export default function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense fallback={<main className="splash">Preparing your roster…</main>}>
      <WorkspaceShell>{children}</WorkspaceShell>
    </Suspense>
  );
}
