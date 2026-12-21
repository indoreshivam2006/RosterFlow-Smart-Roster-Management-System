import { useState } from "react";
import { Download } from "lucide-react";
import { Data, name, dateLabel } from "./client";
import { useApp, Modal } from "./shared";

function saveFile(d: Data) {
  const r = d.records;
  const quote = (value: string | number) => {
    const text = String(value);
    const safe = /^\s*[=+@\-|]/.test(text) ? "'" + text : text;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  const rows = [
    [
      "Date",
      "Brand",
      "Process",
      "Start",
      "End",
      "Status",
      "Minimum",
      "Valid",
      "Missing",
      "Employees",
      "Excluded",
      "Warnings",
    ],
    ...d.blocks.map((b) => [
      b.day,
      name(r.brands, b.brand),
      name(r.processes, b.process),
      b.start,
      b.finish,
      b.blocking ? "Blocking" : b.open ? "Open" : "Closed",
      b.minimum,
      b.assigned.length,
      b.missing,
      b.assigned.map((a) => name(r.people, a.person)).join(", "),
      b.invalid
        .map((a) => name(r.people, a.person) + " - " + a.reason)
        .join(", "),
      b.warnings
        .map((w) => name(r.people, w.person) + " - " + w.reason)
        .join(", "),
    ]),
  ];
  const csv = rows.map((row) => row.map(quote).join(",")).join("\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }),
  );
  link.download = "RosterFlow-" + d.month + "-r" + d.revision + ".csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
export function Export() {
  const { d, canEdit } = useApp();
  const [snapshots, read] = useState<Data[]>(),
    [error, fail] = useState("");
  async function open() {
    fail("");
    read([]);
    if (!canEdit) return;
    try {
      const response = await fetch("/api/rosters/" + d.month + "/history", {
        cache: "no-store",
      });
      if (!response.ok) throw Error();
      const rows: { action: string; payload: Data }[] = await response.json();
      read(rows.filter((e) => e.action === "finalise").map((e) => e.payload));
    } catch {
      fail("Could not load finalised versions. Close and try again.");
    }
  }
  return (
    <>
      <button className="heroghost" onClick={open}>
        <Download />
        Export
      </button>
      {snapshots && (
        <Modal
          title={"Export · " + dateLabel(d.month, true)}
          close={() => read(undefined)}
        >
          <p>
            CSV includes all service blocks, valid staff and conflicts for the
            whole month.
          </p>
          <button className="primary" onClick={() => saveFile(d)}>
            Download current revision {d.revision}
          </button>
          {error && <p className="red">{error}</p>}
          {snapshots.map((s) => (
            <button key={s.revision} onClick={() => saveFile(s)}>
              Finalised revision {s.revision} · {s.metrics.covered}/
              {s.metrics.required} covered
            </button>
          ))}
        </Modal>
      )}
    </>
  );
}
