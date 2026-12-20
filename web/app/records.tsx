import { useEffect, useState } from "react";
import { Pencil, Trash2, RefreshCw } from "lucide-react";
import {
  Avatar,
  Editor,
  Modal,
  useApp,
  SearchBox,
  Pick,
  SlidingTrack,
} from "./shared";
import {
  Table,
  Row,
  IndiaHoliday,
  fetchIndiaHolidays,
  name,
  names,
  slot,
  service,
  dateFull,
  dateLabel,
  effectiveRange,
} from "./client";

const INDIA_STATES: [string, string][] = [
  ["", "All India (Central gazetted)"],
  ["MH", "Maharashtra (MH)"],
  ["KA", "Karnataka (KA)"],
  ["DL", "Delhi (DL)"],
  ["TN", "Tamil Nadu (TN)"],
  ["TS", "Telangana (TS)"],
  ["GJ", "Gujarat (GJ)"],
  ["UP", "Uttar Pradesh (UP)"],
  ["WB", "West Bengal (WB)"],
  ["RJ", "Rajasthan (RJ)"],
  ["KL", "Kerala (KL)"],
  ["AP", "Andhra Pradesh (AP)"],
  ["PB", "Punjab (PB)"],
  ["HR", "Haryana (HR)"],
  ["MP", "Madhya Pradesh (MP)"],
  ["BR", "Bihar (BR)"],
  ["OD", "Odisha (OD)"],
  ["GA", "Goa (GA)"],
  ["AS", "Assam (AS)"],
];

export const labels: Record<Table, string> = {
  people: "employee",
  pods: "pod",
  leads: "pod lead",
  brands: "brand",
  services: "service",
  processes: "process",
  rules: "day rule",
  holidays: "holiday",
  availability: "time off",
  allocations: "assignment",
  duties: "duty",
};
const titles: Record<Table, string> = {
  people: "Employees",
  pods: "Pods",
  leads: "Pod leads",
  brands: "Brands",
  services: "Services",
  processes: "Processes",
  rules: "Day rules",
  holidays: "Holidays",
  availability: "Time off",
  allocations: "Assignments",
  duties: "Duties",
};
const groups: Table[][] = [
  ["people", "pods", "allocations"],
  ["brands", "services", "processes", "rules"],
  ["availability", "holidays"],
];
const sectionNotes: Record<Exclude<Table, "duties">, string> = {
  people:
    "Staff, pods, shift hours, weekly rest, preferred offs and monthly duty load.",
  pods: "Internal operational teams and their assigned leads.",
  leads: "Each pod can have one active member as its operational lead.",
  allocations:
    "Eligible employees, their roles and the dates each assignment is valid.",
  brands:
    "Client businesses and their default operating days and holiday rules.",
  services:
    "Client processes and time blocks with minimums, targets and weekday overrides.",
  processes: "Work types offered across clients (CS, ACC, NDR, Retention).",
  rules:
    "Single-date overrides to open/close a service or change its minimum headcount.",
  availability:
    "Leave, comp-offs and unavailable hours — only approved entries block work.",
  holidays:
    "Public holiday calendar for brands and services that close on holidays.",
};
const countNouns: Record<Exclude<Table, "duties">, string> = {
  people: "employees",
  pods: "pods",
  leads: "pod leads",
  brands: "brands",
  services: "services",
  processes: "processes",
  rules: "day rules",
  holidays: "holidays",
  availability: "requests",
  allocations: "assignments",
};
const daysText = (v: number[]) => v.map((i) => names[i]).join(", ") || "None";
const calendar = (a: Row) =>
  a.inherit
    ? "Brand calendar"
    : (a.days.length === 7
        ? "Daily"
        : a.days.length === 6 && !a.days.includes(6)
          ? "Mon–Sat"
          : a.days.length === 5 && a.days.every((d) => d < 5)
            ? "Mon–Fri"
            : daysText(a.days)) +
      (a.holidays ? " · Incl. holidays" : " · Excl. holidays");
export function Directory({ table }: { table: Table }) {
  const { d, r, f, filter, edit, go, canEdit } = useApp();
  const hasActions = canEdit || table === "people" || table === "brands";
  const [syncOpen, setSyncOpen] = useState(false);
  const group = groups.find((g) => g.includes(table)) || groups[0];
  if (table === "duties") return null;
  const person = (a: Row) => name(r.people, a.person);
  const svc = (a: Row) => service(r, a.service);
  const leadSet = new Set(r.leads.map((l) => l.person));
  const dutyCounts = new Map<string, number>();
  for (const b of d.blocks) {
    for (const a of b.assigned) {
      dutyCounts.set(a.person, (dutyCounts.get(a.person) || 0) + 1);
    }
  }
  const columns: Record<
    Exclude<Table, "duties">,
    [string, (a: Row) => string][]
  > = {
    people: [
      ["Employee", (a) => a.name],
      ["Pod", (a) => name(r.pods, a.pod)],
      ["Working hours", slot],
      ["Weekly off", (a) => daysText(a.off)],
      ["Preferred off", (a) => daysText(a.preferred)],
      [
        "Month load",
        (a) => (d.roster ? `${dutyCounts.get(a.id) || 0} duties` : "—"),
      ],
    ],
    pods: [
      ["Pod", (a) => a.name],
      [
        "Lead",
        (a) =>
          name(
            r.people,
            r.leads.find((l) => l.pod === a.id)?.person || "Unassigned",
          ),
      ],
      [
        "Members",
        (a) =>
          r.people.filter((p) => p.active && p.pod === a.id).length + " active",
      ],
    ],
    leads: [
      ["Lead", person],
      ["Pod", (a) => name(r.pods, a.pod)],
    ],
    allocations: [
      ["Employee", person],
      ["Brand · process · hours", svc],
      ["Role", (a) => a.role],
      ["Effective", (a) => effectiveRange(a.since, a.until)],
    ],
    brands: [
      ["Brand", (a) => a.name],
      ["Operating days", calendar],
      [
        "Services",
        (a) =>
          r.services.filter((s) => s.active && s.brand === a.id).length +
          " active",
      ],
    ],
    processes: [
      ["Process", (a) => a.name],
      ["Description", (a) => a.description],
    ],
    services: [
      ["Brand · process · hours", (a) => service(r, a.id)],
      ["Calendar", calendar],
      ["Minimum / target", (a) => a.minimum + " / " + a.target],
      [
        "Weekday minimums",
        (a) =>
          Object.entries(a.weekday)
            .map(([i, v]) => names[+i] + " " + v)
            .join(", ") || "Default",
      ],
    ],
    rules: [
      ["Date", (a) => a.day],
      ["Service", svc],
      ["Requirement", (a) => (a.open ? a.minimum + " required" : "Closed")],
    ],
    availability: [
      ["Employee", person],
      ["Type", (a) => a.kind],
      [
        "Dates",
        (a) =>
          dateFull(a.since) +
          (a.until === a.since ? "" : " – " + dateFull(a.until)),
      ],
      [
        "Hours",
        (a) =>
          a.start === "00:00" && a.finish === "23:59" ? "All day" : slot(a),
      ],
      ["Status", (a) => a.status],
    ],
    holidays: [
      ["Holiday", (a) => a.name],
      ["Date", (a) => dateFull(a.day)],
    ],
  };
  const cols = columns[table];
  const monthStart = d.dates[0];
  const monthEnd = d.dates.at(-1)!;
  const rows = r[table]
    .filter(
      (a) =>
        (!f.person || a.person === f.person) &&
        (!f.pod || f.pod === a.pod) &&
        (table !== "services" || !f.brand || a.brand === f.brand) &&
        (table !== "services" || !f.process || a.process === f.process) &&
        (table !== "availability" || !f.kind || a.kind === f.kind) &&
        (table !== "availability" ||
          !f.monthOnly ||
          (a.since <= monthEnd && a.until >= monthStart)) &&
        (!f.status ||
          (table === "availability"
            ? a.status === f.status
            : a.active === (f.status === "Active"))) &&
        cols
          .map((c) => c[1](a))
          .join(" ")
          .toLowerCase()
          .includes(f.search?.toLowerCase() || ""),
    )
    .sort((a, b) =>
      (a.since || a.day || cols[0][1](a)).localeCompare(
        b.since || b.day || cols[0][1](b),
      ),
    );
  return (
    <>
      <div className="viewbar">
        <SlidingTrack
          activeKey={table}
          className="tabs"
          sliderClass="tabslider"
          durationMs={360}
        >
          {group.map((t) => (
            <button
              key={t}
              className={t === table ? "selected" : ""}
              onClick={() => filter({ tab: t }, true)}
            >
              {titles[t]}
            </button>
          ))}
        </SlidingTrack>
        <p className="viewnote">
          {table === "availability" ? (
            <>
              {f.monthOnly
                ? `Overlapping ${dateLabel(d.month, true)}.`
                : "All dates."}{" "}
              {sectionNotes[table]} {canEdit ? "Edit" : "View"} weekly offs in{" "}
              <button className="text" onClick={() => go("People & pods")}>
                People & pods
              </button>
              .
            </>
          ) : (
            sectionNotes[table]
          )}
        </p>
      </div>
      <div key={table} className="tabpane">
        <section className="card">
          <div className="tools">
            <SearchBox />
            {table === "people" && (
              <Pick
                rows={r.pods}
                label="All pods"
                value={f.pod}
                onChange={(pod) => filter({ pod })}
              />
            )}
            {["availability", "allocations"].includes(table) && (
              <Pick
                rows={r.people}
                label="All employees"
                value={f.person}
                onChange={(person) => filter({ person })}
              />
            )}
            {table === "services" && (
              <>
                <Pick
                  rows={r.brands}
                  label="All brands"
                  value={f.brand}
                  onChange={(brand) => filter({ brand })}
                />
                <Pick
                  rows={r.processes}
                  label="All processes"
                  value={f.process}
                  onChange={(process) => filter({ process })}
                />
              </>
            )}
            {table === "availability" && (
              <>
                <select
                  aria-label="Request type"
                  value={f.kind || ""}
                  onChange={(e) => filter({ kind: e.target.value })}
                >
                  <option value="">All types</option>
                  <option>Leave</option>
                  <option>Comp-off</option>
                  <option>Unavailable</option>
                </select>
                <select
                  aria-label="Request status"
                  value={f.status || ""}
                  onChange={(e) => filter({ status: e.target.value })}
                >
                  <option value="">All statuses</option>
                  <option value="approved">Approved</option>
                  <option value="pending">Pending</option>
                  <option value="cancelled">Cancelled</option>
                </select>
                <button
                  type="button"
                  aria-pressed={!!f.monthOnly}
                  className={f.monthOnly ? "pillon" : ""}
                  onClick={() => filter({ monthOnly: !f.monthOnly })}
                >
                  This month only
                </button>
              </>
            )}
            {["people", "brands", "services", "processes", "pods"].includes(
              table,
            ) && (
              <select
                aria-label="Status"
                value={f.status || ""}
                onChange={(e) => filter({ status: e.target.value })}
              >
                <option value="">All statuses</option>
                <option>Active</option>
                <option>Archived</option>
              </select>
            )}
            <button onClick={() => filter({ tab: table }, true)}>
              Clear filters
            </button>
            {canEdit && table === "holidays" && (
              <button
                type="button"
                className="syncbtn"
                onClick={() => setSyncOpen(true)}
              >
                <RefreshCw />
                Sync India holidays
              </button>
            )}
            <span>
              {rows.length}{" "}
              {rows.length === 1 ? labels[table] : countNouns[table]}
            </span>
          </div>
          <div className="tablewrap">
            <table>
              <thead>
                <tr>
                  {cols.map(([c]) => (
                    <th key={c}>{c}</th>
                  ))}
                  {hasActions && <th>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {rows.map((a) => (
                  <tr key={a.id}>
                    {cols.map(([c, get], i) => (
                      <td key={c}>
                        {i === 0 ? (
                          <div className="first">
                            {[
                              "people",
                              "leads",
                              "availability",
                              "allocations",
                            ].includes(table) && <Avatar text={get(a)} />}
                            <strong>{get(a)}</strong>
                            {table === "people" && leadSet.has(a.id) && (
                              <span className="leadtag">Lead</span>
                            )}
                            {a.active === false && <small>Archived</small>}
                          </div>
                        ) : c === "Status" ? (
                          <span className={"badge " + a.status}>
                            {a.status}
                          </span>
                        ) : c === "Date" && table === "rules" ? (
                          dateFull(a.day)
                        ) : c === "Calendar" || c === "Operating days" ? (
                          <span className="tagcell">{get(a)}</span>
                        ) : c === "Weekday minimums" && get(a) !== "Default" ? (
                          <span className="badge extra">{get(a)}</span>
                        ) : c === "Role" ? (
                          <span
                            className={
                              "badge " +
                              (a.role === "Regular" ? "approved" : "extra")
                            }
                          >
                            {a.role}
                          </span>
                        ) : (
                          get(a)
                        )}
                      </td>
                    ))}
                    {hasActions && (
                      <td>
                        <div className="actions">
                          {table === "people" && (
                            <button
                              onClick={() =>
                                filter(
                                  { tab: "allocations", person: a.id },
                                  true,
                                )
                              }
                            >
                              Assignments
                            </button>
                          )}
                          {canEdit && table === "pods" && (
                            <button
                              onClick={() =>
                                edit(
                                  "leads",
                                  r.leads.find((l) => l.pod === a.id),
                                  { pod: a.id },
                                )
                              }
                            >
                              Set lead
                            </button>
                          )}
                          {table === "brands" && (
                            <button
                              onClick={() =>
                                filter(
                                  { tab: "services", search: a.name },
                                  true,
                                )
                              }
                            >
                              Services
                            </button>
                          )}
                          {canEdit && table === "services" && (
                            <button
                              onClick={() =>
                                edit("rules", undefined, {
                                  service: a.id,
                                  minimum: a.minimum,
                                })
                              }
                            >
                              Day rule
                            </button>
                          )}
                          {canEdit && (
                            <button
                              onClick={() => edit(table, a)}
                              aria-label={"Edit " + cols[0][1](a)}
                            >
                              <Pencil />
                              Edit
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!rows.length && (
            <div className="empty">
              No records here. Clear filters
              {canEdit && " or add " + labels[table]}.
            </div>
          )}
        </section>
        {canEdit && syncOpen && table === "holidays" && (
          <HolidaySyncModal
            defaultYear={Number(d.month.slice(0, 4))}
            close={() => setSyncOpen(false)}
          />
        )}
      </div>
    </>
  );
}

function HolidaySyncModal({
  defaultYear,
  close,
}: {
  defaultYear: number;
  close: () => void;
}) {
  const { r, act } = useApp();
  const [year, setYear] = useState(defaultYear);
  const [state, setState] = useState("");
  const [list, setList] = useState<IndiaHoliday[]>([]);
  const [source, setSource] = useState("");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const existingDays = new Set(r.holidays.map((h) => h.day));

  useEffect(() => {
    let active = true;
    const run = async () => {
      setLoading(true);
      setErr("");
      try {
        const res = await fetchIndiaHolidays(year, state);
        if (!active) return;
        setList(res.holidays);
        setSource(res.source);
      } catch (e) {
        if (active) setErr((e as Error).message);
      } finally {
        if (active) setLoading(false);
      }
    };
    void run();
    return () => {
      active = false;
    };
  }, [year, state]);

  const newCount = list.filter((h) => !existingDays.has(h.day)).length;

  return (
    <Modal title="Sync India government holidays" close={close}>
      <div className="pair syncpair">
        <label>
          Year
          <select
            aria-label="Year"
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
          >
            {[2025, 2026, 2027, 2028, 2029, 2030].map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
        <label>
          Region
          <select
            aria-label="Region"
            value={state}
            onChange={(e) => setState(e.target.value)}
          >
            {INDIA_STATES.map(([code, lbl]) => (
              <option key={code || "IN"} value={code}>
                {lbl}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="mutednote">
        {loading
          ? "Loading official calendar…"
          : err
            ? err
            : `${list.length} holidays found · ${newCount} new to add (existing dates are kept). Source: ${source}.`}
      </p>
      {!loading && !err && (
        <div className="hollist">
          {list.map((h) => {
            const exists = existingDays.has(h.day);
            return (
              <div key={h.day} className="holrow">
                <div>
                  <strong>{h.name}</strong>
                  <small>{dateFull(h.day)}</small>
                </div>
                <span className={"badge " + (exists ? "rest" : "approved")}>
                  {exists ? "Added" : "New"}
                </span>
              </div>
            );
          })}
        </div>
      )}
      <footer>
        <button type="button" onClick={close}>
          Cancel
        </button>
        <button
          type="button"
          className="primary"
          disabled={loading || !!err || newCount === 0}
          onClick={() => {
            close();
            act(
              { op: "sync_holidays", year, state },
              `Sync ${newCount} India holidays (${year})`,
            );
          }}
        >
          Preview impact ({newCount} new)
        </button>
      </footer>
    </Modal>
  );
}

export function Form({ editor }: { editor: Editor }) {
  const { table: t, row, defaults } = editor;
  const { d, r, act, f } = useApp();
  const current = f.day || d.dates[0];
  const base = { ...defaults, ...row };
  const [v, update] = useState<Partial<Row>>({
    ...base,
    person: base.person || f.person || "",
    pod: base.pod || f.pod || "",
    day: base.day || current,
    since: base.since || current,
    until: base.until || (t === "allocations" ? "2099-12-31" : current),
    start: base.start || (t === "availability" ? "00:00" : "09:00"),
    finish: base.finish || (t === "availability" ? "23:59" : "18:00"),
    days: base.days || [0, 1, 2, 3, 4, 5],
    off: base.off || [6],
    preferred: base.preferred || [],
    active: base.active ?? true,
    holidays: base.holidays ?? false,
    inherit: base.inherit ?? true,
    minimum: base.minimum ?? 1,
    target: base.target ?? 1,
    weekday: base.weekday || {},
    open: base.open ?? true,
    description: base.description || "",
    status: base.status || "approved",
    role: base.role || "Regular",
    kind: base.kind || "Leave",
  });
  const [issue, explain] = useState("");
  const change = (k: keyof Row, value: unknown) =>
    update({
      ...v,
      [k]: value,
      ...(k === "since" && t === "availability" && String(value) > v.until!
        ? { until: String(value) }
        : {}),
      ...(k === "pod" && t === "leads" ? { person: "" } : {}),
      ...(k === "minimum" && Number(value) > v.target!
        ? { target: Number(value) }
        : {}),
    });
  const keyList: (keyof Row)[] = [];
  function input(k: keyof Row, label: string, type = "text", disabled = false) {
    keyList.push(k);
    return (
      <label>
        {label}
        <input
          type={type}
          required={k !== "description"}
          disabled={disabled}
          min={
            type === "number"
              ? 0
              : type === "date" && t === "duties"
                ? d.dates[0]
                : undefined
          }
          max={
            type === "number"
              ? 100
              : type === "date" && t === "duties"
                ? d.dates.at(-1)
                : undefined
          }
          maxLength={k === "description" ? 160 : 80}
          value={String(v[k] ?? "")}
          onChange={(e) =>
            change(
              k,
              type === "number" && e.target.value !== ""
                ? +e.target.value
                : e.target.value,
            )
          }
        />
      </label>
    );
  }
  function pick(
    k: keyof Row,
    label: string,
    items: ([string, string] | string)[],
    disabled = false,
  ) {
    keyList.push(k);
    return (
      <label>
        {label}
        <select
          required
          disabled={disabled}
          value={String(v[k] || "")}
          onChange={(e) => change(k, e.target.value)}
        >
          <option value="">Select {label.toLowerCase()}</option>
          {items.map((a) =>
            typeof a === "string" ? (
              <option key={a}>{a}</option>
            ) : (
              <option key={a[0]} value={a[0]}>
                {a[1]}
              </option>
            ),
          )}
        </select>
      </label>
    );
  }
  function check(k: keyof Row, label: string) {
    keyList.push(k);
    return (
      <label className="check">
        <input
          type="checkbox"
          checked={!!v[k]}
          onChange={(e) => change(k, e.target.checked)}
        />
        {label}
      </label>
    );
  }
  function days(k: "days" | "off" | "preferred", label: string) {
    keyList.push(k);
    return (
      <fieldset>
        <legend>{label}</legend>
        <div className="week">
          {names.map((n, i) => (
            <button
              type="button"
              aria-pressed={v[k]?.includes(i)}
              key={n}
              onClick={() =>
                change(
                  k,
                  v[k]?.includes(i)
                    ? v[k]!.filter((x) => x !== i)
                    : [...v[k]!, i].sort(),
                )
              }
            >
              {n}
            </button>
          ))}
        </div>
      </fieldset>
    );
  }
  const options = (rows: Row[]) =>
    rows.map((a) => [a.id, a.name] as [string, string]);
  const named = ["people", "pods", "brands", "processes"].includes(t);
  const serviceRows = r.services.filter(
    (s) =>
      t !== "duties" ||
      !v.person ||
      d.blocks.some(
        (b) =>
          b.day === v.day && b.service === s.id && b.roles[v.person!] && b.open,
      ) ||
      s.id === row?.service,
  );
  const candidates = r.people.filter(
    (p) => t !== "leads" || (p.active && p.pod === v.pod),
  );
  if (t === "services") keyList.push("weekday");
  if (t === "availability" && v.start === "00:00" && v.finish === "23:59") {
    keyList.push("start", "finish");
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (keyList.includes("start") && v.start! >= v.finish!)
          return explain(
            "End must follow start. Overnight shifts are unsupported.",
          );
        if (keyList.includes("since") && v.since! > v.until!)
          return explain("End date must follow or equal start date.");
        if (t === "people" && !v.off?.length)
          return explain("Select a fixed weekly off.");
        if (t === "services" && v.target! < v.minimum!)
          return explain("Target must be at least the minimum.");
        const data = Object.fromEntries(keyList.map((k) => [k, v[k]]));
        act({ op: "save", table: t, id: row?.id, data }, "Review " + labels[t]);
      }}
    >
      {named && input("name", "Name")}
      {t === "processes" && input("description", "Description")}
      {["people", "leads"].includes(t) &&
        pick(
          "pod",
          "Pod",
          options(r.pods.filter((p) => p.active || p.id === v.pod)),
          t === "leads" && !!row,
        )}
      {["allocations", "availability", "duties", "leads"].includes(t) &&
        pick(
          "person",
          "Employee",
          options(candidates),
          t === "allocations" && !!row,
        )}
      {["rules", "holidays", "duties"].includes(t) &&
        input("day", "Date", "date")}
      {t === "holidays" && input("name", "Holiday name")}
      {["rules", "duties", "allocations"].includes(t) &&
        pick(
          "service",
          "Service",
          serviceRows.map((s) => [s.id, service(r, s.id)]),
          t === "allocations" && !!row,
        )}
      {t === "duties" && !serviceRows.length && (
        <small>
          No open services with current eligibility. Check assignments or select
          a different date.
        </small>
      )}
      {t === "allocations" && pick("role", "Role", ["Regular", "Backup"])}
      {t === "availability" && (
        <div className="pair syncpair">
          {pick("kind", "Type", ["Leave", "Comp-off", "Unavailable"])}
          {pick("status", "Status", [
            ["approved", "Approved"],
            ["pending", "Pending"],
            ["cancelled", "Cancelled"],
          ])}
        </div>
      )}
      {["availability", "allocations"].includes(t) && (
        <div className="pair syncpair">
          {input("since", "Start date", "date")}
          {input("until", "End date", "date")}
        </div>
      )}
      {t === "availability" && (
        <label className="check">
          <input
            type="checkbox"
            checked={v.start === "00:00" && v.finish === "23:59"}
            onChange={(e) =>
              update({
                ...v,
                start: e.target.checked ? "00:00" : "09:00",
                finish: e.target.checked ? "23:59" : "18:00",
              })
            }
          />
          All day (00:00–23:59)
        </label>
      )}
      {t === "services" && (
        <div className="pair syncpair">
          {pick("brand", "Brand", options(r.brands), !!row)}
          {pick("process", "Process", options(r.processes), !!row)}
        </div>
      )}
      {(["services", "people"].includes(t) ||
        (t === "availability" &&
          !(v.start === "00:00" && v.finish === "23:59"))) && (
        <div className="pair syncpair">
          {input("start", "Start time", "time")}
          {input("finish", "End time", "time")}
        </div>
      )}
      {t === "availability" && (
        <small>
          Times apply to every selected date. Choose Cancelled to withdraw a
          request without deleting history.
        </small>
      )}
      {t === "people" && (
        <>
          {days("off", "Fixed weekly off")}
          {days("preferred", "Preferred off · soft request")}
        </>
      )}
      {t === "rules" && (
        <>
          {check("open", "Open on this date")}
          {input("minimum", "Minimum staff", "number")}
        </>
      )}
      {t === "services" && (
        <>
          <div className="pair syncpair">
            {input("minimum", "Minimum staff", "number")}
            {input("target", "Desired staff", "number")}
          </div>
          <fieldset>
            <legend>Weekday minimums · blank inherits default</legend>
            <div className="week">
              {names.map((n, i) => (
                <label key={n}>
                  {n}
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={v.weekday![i] ?? ""}
                    onChange={(e) => {
                      const copy = { ...v.weekday };
                      if (e.target.value === "") delete copy[i];
                      else copy[i] = +e.target.value;
                      change("weekday", copy);
                    }}
                  />
                </label>
              ))}
            </div>
          </fieldset>
          {check("inherit", "Use the brand calendar")}
        </>
      )}
      {["services", "brands"].includes(t) && (
        <div hidden={t === "services" && v.inherit}>
          {days("days", "Operating days")}
          {check("holidays", "Open on holidays that fall on working days")}
        </div>
      )}
      {(named || t === "services") && check("active", "Active")}
      {issue && (
        <small className="red" role="alert">
          {issue}
        </small>
      )}
      <footer>
        {row &&
          ["rules", "holidays", "leads", "allocations", "duties"].includes(
            t,
          ) && (
            <button
              type="button"
              className="red"
              onClick={() =>
                act(
                  { op: "remove", table: t, id: row.id },
                  "Remove " + labels[t],
                )
              }
            >
              <Trash2 />
              Remove
            </button>
          )}
        <button className="primary" type="submit">
          Preview changes
        </button>
      </footer>
    </form>
  );
}
