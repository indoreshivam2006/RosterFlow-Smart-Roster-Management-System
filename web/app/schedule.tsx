import { useEffect, useState } from "react";
import {
  ChevronRight,
  Plus,
  LockKeyhole,
  AlertTriangle,
  CheckCircle2,
  CalendarOff,
  Maximize2,
  Minimize2,
} from "lucide-react";
import {
  useApp,
  rosterTabs,
  Pick,
  SearchBox,
  Summary,
  Details,
  SlidingTrack,
} from "./shared";
import {
  Block,
  Row,
  Records,
  name,
  names,
  wd,
  dateLabel,
  slot,
  service,
  find,
} from "./client";

export function Coverage({
  embedded = false,
  toggle,
}: {
  embedded?: boolean;
  toggle?: React.ReactNode;
}) {
  const { d, r, f, filter, inspect, go, canEdit } = useApp();
  const [limit, more] = useState(60);
  const status = f.status || "All blocks";
  const scope = d.blocks.filter(
    (b) =>
      (!f.day || b.day === f.day) &&
      (!f.brand || b.brand === f.brand) &&
      (!f.process || b.process === f.process) &&
      (!f.search ||
        [
          name(r.brands, b.brand),
          name(r.processes, b.process),
          ...b.assigned.map((a) => name(r.people, a.person)),
        ]
          .join(" ")
          .toLowerCase()
          .includes(f.search.toLowerCase())),
  );
  const shown = scope
    .sort(
      (a, b) =>
        a.day.localeCompare(b.day) ||
        name(r.brands, a.brand).localeCompare(name(r.brands, b.brand)) ||
        a.start.localeCompare(b.start),
    )
    .filter(
      (b) =>
        status === "All blocks" ||
        (status === "Open" && b.open) ||
        (status === "Closed" && !b.open) ||
        (status === "Conflicts" && b.blocking) ||
        (status === "Warnings" && b.warnings.length) ||
        (status === "Shortages" && b.missing),
    );
  return (
    <>
      <section className="card">
        <div className="tools">
          <SearchBox />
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
          <select
            aria-label="Day"
            value={f.day || ""}
            onChange={(e) => filter({ day: e.target.value })}
          >
            <option value="">All days</option>
            {d.dates.map((day) => (
              <option key={day} value={day}>
                {dateLabel(day)}
              </option>
            ))}
          </select>
          {toggle}
          <button
            onClick={() =>
              filter(embedded ? { tab: f.tab, layout: f.layout } : {}, true)
            }
          >
            Clear filters
          </button>
          <span className="tztag">Asia/Kolkata</span>
        </div>
        <div className="chipbar" role="group" aria-label="Quick status filters">
          {(
            [
              ["All blocks", scope.length, ""],
              ["Conflicts", scope.filter((b) => b.blocking).length, "bad"],
              ["Shortages", scope.filter((b) => b.missing > 0).length, "bad"],
              [
                "Warnings",
                scope.filter((b) => b.warnings.length > 0).length,
                "warn",
              ],
              ["Open", scope.filter((b) => b.open).length, ""],
              ["Closed", scope.filter((b) => !b.open).length, ""],
            ] as [string, number, string][]
          ).map(([lbl, cnt, tone]) => (
            <button
              key={lbl}
              type="button"
              aria-pressed={status === lbl}
              className={
                "filterchip " +
                (status === lbl ? "active " : "") +
                (cnt > 0 && tone ? tone : "")
              }
              onClick={() => filter({ status: lbl })}
            >
              {lbl}
              <span>{cnt}</span>
            </button>
          ))}
        </div>
        <Summary blocks={shown} />
        <div className="tablewrap">
          <table className="coverage">
            <thead>
              <tr>
                {[
                  "Day",
                  "Brand",
                  "Process",
                  "Time",
                  "Assigned / min",
                  "Staff",
                  "Status",
                  "Action",
                ].map((t) => (
                  <th key={t}>{t}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.slice(0, limit).map((b) => {
                const hits = b.invalid.concat(
                  b.excluded.filter(
                    (e) =>
                      b.missing &&
                      !b.invalid.some((a) => a.person === e.person),
                  ),
                );
                const flag = b.blocking
                  ? "blocking"
                  : b.warnings.length
                    ? "pending"
                    : !b.open
                      ? ""
                      : b.assigned.length > b.minimum
                        ? "extra"
                        : "approved";
                return (
                  <tr
                    key={b.day + b.service}
                    className={
                      b.blocking
                        ? "conflictrow"
                        : b.warnings.length
                          ? "warnrow"
                          : undefined
                    }
                  >
                    <td>
                      <span className="dayline">
                        {dateLabel(b.day)} · {names[wd(b.day)]}
                      </span>
                      {b.holiday && (
                        <small className="holnote">{b.holiday}</small>
                      )}
                    </td>
                    <td>
                      <strong className="brandname">
                        {name(r.brands, b.brand)}
                      </strong>
                    </td>
                    <td>{name(r.processes, b.process)}</td>
                    <td>{slot(b)}</td>
                    <td>
                      {b.open ? b.assigned.length + " / " + b.minimum : "—"}
                      <span className="mobile"> staffed</span>
                    </td>
                    <td className="staff">
                      {b.assigned.map((a) => (
                        <button
                          className="text"
                          key={a.id}
                          onClick={() =>
                            go("Monthly roster", {
                              person: a.person,
                              day: b.day,
                            })
                          }
                        >
                          {name(r.people, a.person)}
                          {a.source === "manual" && <LockKeyhole />}
                        </button>
                      ))}
                      {b.open && !b.assigned.length && "No one assigned"}
                      {hits.concat(b.warnings).map((a, i) => (
                        <small className={b.blocking ? "red" : ""} key={i}>
                          {name(r.people, a.person)} · {a.reason}
                        </small>
                      ))}
                      {b.missing > 0 && (
                        <small>
                          {b.suggestions.length
                            ? name(r.people, b.suggestions[0].person) +
                              " eligible and free"
                            : "No qualified replacement available"}
                        </small>
                      )}
                    </td>
                    <td>
                      <span
                        className={"badge " + flag}
                        title={b.blocking ? "Blocking conflict" : undefined}
                      >
                        {b.missing
                          ? b.missing + " missing"
                          : b.blocking
                            ? "Invalid lock or overlap"
                            : !b.open
                              ? "Closed"
                              : b.warnings.length
                                ? "Warning"
                                : b.assigned.length > b.minimum
                                  ? "Extra staff"
                                  : b.minimum
                                    ? "Covered"
                                    : "No minimum"}
                      </span>
                    </td>
                    <td>
                      <button
                        className={b.blocking ? "primary" : ""}
                        onClick={() => inspect(b)}
                      >
                        {b.blocking && canEdit ? "Resolve" : "Details"}
                        <ChevronRight />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!shown.length && (
          <div className="empty">
            No matching blocks. Clear filters to see the entire month.
          </div>
        )}
        <footer>
          {Math.min(shown.length, limit)} of {shown.length} blocks{" "}
          {shown.length > limit && (
            <button onClick={() => more(limit + 60)}>Show more</button>
          )}
        </footer>
      </section>
    </>
  );
}

function daily(r: Records, p: Row, day: string, blocks: Block[]) {
  const work = blocks
    .slice()
    .sort((a, b) => a.start.localeCompare(b.start))
    .filter((b) => b.assigned.some((a) => a.person === p.id));
  const invalid = blocks.filter((b) =>
    b.invalid.some((a) => a.person === p.id),
  );
  const away = r.availability.filter(
    (a) =>
      a.person === p.id &&
      a.since <= day &&
      day <= a.until &&
      a.status !== "cancelled",
  );
  const abs = away.filter((a) => a.status === "approved");
  const off = p.off.includes(wd(day));
  const pref = p.preferred.includes(wd(day));
  const warn = work.some((b) => b.warnings.some((w) => w.person === p.id));
  const mixed =
    !off &&
    abs.length > 0 &&
    (work.length > 0 ||
      abs.some((a) => a.start > p.start || a.finish < p.finish));
  const bad = invalid.some((b) =>
    b.invalid.some((i) => i.person === p.id && i.blocking),
  );
  const label = bad
    ? "Conflict"
    : off
      ? "Weekly off"
      : mixed
        ? "Partial"
        : abs.length
          ? abs[0].kind
          : work.length
            ? work.length + " " + (work.length === 1 ? "duty" : "duties")
            : pref
              ? "Preferred off"
              : "Available";
  const tone = bad
    ? "blocking"
    : off
      ? "rest"
      : mixed
        ? "pending"
        : abs.length
          ? abs[0].kind === "Comp-off"
            ? "extra"
            : "leave"
          : work.length
            ? warn
              ? "pending"
              : "approved"
            : pref
              ? "prefoff"
              : "free";
  return { work, invalid, away, label, tone, bad, warn };
}

function ServiceMatrix({
  mode,
  expanded,
  onToggleExpand,
}: {
  mode: "Brand" | "Process";
  expanded: boolean;
  onToggleExpand: () => void;
}) {
  const { d, r, f, filter, inspect } = useApp();
  const layout = f.layout || "Matrix";
  const days = d.dates.filter((day) => !f.day || f.day === day);
  const scoped = d.blocks.filter(
    (b) =>
      (!f.brand || b.brand === f.brand) &&
      (!f.process || b.process === f.process) &&
      (!f.day || b.day === f.day) &&
      (!f.search ||
        [
          name(r.brands, b.brand),
          name(r.processes, b.process),
          ...b.assigned.map((a) => name(r.people, a.person)),
        ]
          .join(" ")
          .toLowerCase()
          .includes(f.search.toLowerCase())),
  );
  const serviceIds = Array.from(new Set(scoped.map((b) => b.service))).sort(
    (a, b) => service(r, a).localeCompare(service(r, b)),
  );
  const cellMap = new Map(scoped.map((b) => [b.service + "|" + b.day, b]));
  if (layout === "Table") {
    return (
      <Coverage
        embedded
        toggle={
          <div className="seg" role="group" aria-label="View layout">
            <button
              type="button"
              aria-pressed={false}
              onClick={() => filter({ layout: undefined, status: undefined })}
            >
              Matrix
            </button>
            <button type="button" aria-pressed={true}>
              Table
            </button>
          </div>
        }
      />
    );
  }
  return (
    <section className={"card" + (expanded ? " expandedcard" : "")}>
      <div className="tools">
        <SearchBox />
        {mode === "Brand" && (
          <Pick
            rows={r.brands}
            label="All brands"
            value={f.brand}
            onChange={(brand) => filter({ brand })}
          />
        )}
        {mode === "Process" && (
          <Pick
            rows={r.processes}
            label="All processes"
            value={f.process}
            onChange={(process) => filter({ process })}
          />
        )}
        <select
          aria-label="Day"
          value={f.day || ""}
          onChange={(e) => filter({ day: e.target.value })}
        >
          <option value="">All days</option>
          {d.dates.map((day) => (
            <option key={day} value={day}>
              {dateLabel(day)}
            </option>
          ))}
        </select>
        <div className="seg" role="group" aria-label="View layout">
          <button type="button" aria-pressed={true}>
            Matrix
          </button>
          <button
            type="button"
            aria-pressed={false}
            onClick={() => {
              filter({ layout: "Table" });
              if (expanded) onToggleExpand();
            }}
          >
            Table
          </button>
        </div>
        <button onClick={() => filter({ tab: mode }, true)}>
          Clear filters
        </button>
        {expanded && (
          <span className="expbadge">
            {dateLabel(d.month, true)} · {mode}
          </span>
        )}
        <button
          type="button"
          className={"expbtn" + (expanded ? " primary" : "")}
          aria-expanded={expanded}
          onClick={onToggleExpand}
        >
          {expanded ? <Minimize2 /> : <Maximize2 />}
          {expanded ? "Collapse" : "Expand"}
        </button>
      </div>
      <Summary blocks={scoped} />
      <div className="tablewrap gridwrap">
        <table className="gridtable matrixtable">
          <thead>
            <tr>
              <th>Service · {serviceIds.length}</th>
              {days.map((day) => (
                <th key={day} className={wd(day) > 4 ? "weekend" : ""}>
                  {names[wd(day)]} {day.slice(-2)}
                  <small>{r.holidays.find((h) => h.day === day)?.name}</small>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {serviceIds.map((sid) => (
              <tr key={sid}>
                <td>
                  <strong>{service(r, sid)}</strong>
                </td>
                {days.map((day) => {
                  const b = cellMap.get(sid + "|" + day);
                  if (!b) return <td key={day}>—</td>;
                  const tone = b.blocking
                    ? "blocking"
                    : !b.open
                      ? "rest"
                      : b.warnings.length
                        ? "pending"
                        : b.assigned.length > b.minimum
                          ? "extra"
                          : "approved";
                  const staff = b.assigned.map((a) => name(r.people, a.person));
                  return (
                    <td key={day}>
                      <button
                        className={"cell matrixcell " + tone}
                        onClick={() => inspect(b)}
                        aria-label={
                          service(r, sid) +
                          " " +
                          dateLabel(day) +
                          " " +
                          (b.open
                            ? b.assigned.length + "/" + b.minimum
                            : "Closed")
                        }
                      >
                        {b.open ? (
                          <>
                            <span className="mcount">
                              {b.missing
                                ? `${b.missing} gap`
                                : `${b.assigned.length}/${b.minimum}`}
                            </span>
                            <small className="mstaff">
                              {staff.length ? staff.join(", ") : "Unassigned"}
                            </small>
                          </>
                        ) : (
                          <span>Closed</span>
                        )}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {!serviceIds.length && (
          <p className="empty">No matching services for this filter.</p>
        )}
      </div>
    </section>
  );
}

export function Roster() {
  const { d, r, f, filter, detail, act } = useApp();
  const [expanded, setExpanded] = useState(false);
  const tab = f.tab || (f.person ? "Employee" : f.pod ? "Pod" : "Company");
  useEffect(() => {
    if (!expanded) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("dialog[open]")) {
        setExpanded(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [expanded]);
  const people = r.people
    .filter(
      (p) =>
        (p.active ||
          d.blocks.some((b) => b.invalid.some((i) => i.person === p.id))) &&
        (!f.person || p.id === f.person) &&
        (!f.pod || p.pod === f.pod) &&
        p.name.toLowerCase().includes(f.search?.toLowerCase() || ""),
    )
    .sort((a, b) => a.pod.localeCompare(b.pod) || a.name.localeCompare(b.name));
  const days = d.dates.filter((day) => !f.day || f.day === day);
  const blocksByDay = Object.fromEntries(
    days.map((day) => [day, d.blocks.filter((b) => b.day === day)]),
  );
  const lead = r.leads.find((l) => l.pod === f.pod);
  const select = (t: string) =>
    filter(
      {
        tab: t,
        pod: t === "Pod" ? r.pods.find((p) => p.active)?.id : undefined,
        person:
          t === "Employee" ? r.people.find((p) => p.active)?.id : undefined,
        brand: t === "Brand" ? r.brands.find((b) => b.active)?.id : undefined,
        process:
          t === "Process" ? r.processes.find((p) => p.active)?.id : undefined,
      },
      true,
    );
  const viewNotes: Record<string, string> = {
    Company: "Complete monthly schedule across all pods and active employees.",
    Pod: "Operational team view grouped under each pod lead.",
    Brand: "Services, assigned staff and daily coverage per client brand.",
    Process:
      "Staffing coverage for a process (CS, ACC, NDR, Retention) across all brands.",
    Employee:
      "Individual daily agenda with duties, weekly offs, public holidays and leave.",
  };
  const podRow = f.pod ? r.pods.find((x) => x.id === f.pod) : undefined;
  const podDuties = podRow
    ? people.reduce(
        (n, p) =>
          n +
          d.blocks.reduce(
            (m, b) => m + b.assigned.filter((a) => a.person === p.id).length,
            0,
          ),
        0,
      )
    : 0;
  return (
    <>
      <div className="viewbar">
        <SlidingTrack
          activeKey={tab}
          className="tabs"
          sliderClass="tabslider"
          durationMs={360}
        >
          {rosterTabs.map((t) => (
            <button
              key={t}
              className={tab === t ? "selected" : ""}
              onClick={() => select(t)}
            >
              {t}
            </button>
          ))}
        </SlidingTrack>
        <p className="viewnote">{viewNotes[tab]}</p>
      </div>
      <div key={tab} className="tabpane">
        {expanded && (
          <button
            type="button"
            className="expbackdrop"
            aria-label="Exit expanded view"
            onClick={() => setExpanded(false)}
          />
        )}
        {tab === "Brand" || tab === "Process" ? (
          <ServiceMatrix
            mode={tab}
            expanded={expanded}
            onToggleExpand={() => setExpanded((v) => !v)}
          />
        ) : (
          <section className={"card" + (expanded ? " expandedcard" : "")}>
            {tab === "Pod" && podRow && (
              <div className="empsummary">
                <div>
                  <strong>{podRow.name} pod</strong>
                  <small>
                    Lead: {lead ? name(r.people, lead.person) : "Unassigned"} ·{" "}
                    {people.length} active{" "}
                    {people.length === 1 ? "member" : "members"}
                  </small>
                </div>
                <div className="pillrow">
                  <span className="badge approved">
                    {podDuties} duties this month
                  </span>
                </div>
              </div>
            )}
            <div className="tools">
              {tab !== "Employee" && <SearchBox />}
              {tab === "Pod" && (
                <>
                  <Pick
                    rows={r.pods}
                    value={f.pod}
                    label="All pods"
                    onChange={(pod) => filter({ pod })}
                  />
                  {lead && <span>Lead · {name(r.people, lead.person)}</span>}
                </>
              )}
              {tab === "Employee" && (
                <Pick
                  rows={r.people}
                  value={f.person}
                  label="Select employee"
                  onChange={(person) => filter({ person })}
                />
              )}
              <select
                aria-label="Day"
                value={f.day || ""}
                onChange={(e) => filter({ day: e.target.value })}
              >
                <option value="">All days</option>
                {d.dates.map((day) => (
                  <option key={day} value={day}>
                    {dateLabel(day)}
                  </option>
                ))}
              </select>
              <button onClick={() => select(tab)}>Clear filters</button>
              <button onClick={() => act({ op: "validate" }, "Validate")}>
                <CheckCircle2 />
                Recheck
              </button>
              {expanded && (
                <span className="expbadge">
                  {dateLabel(d.month, true)} · {tab}
                </span>
              )}
              <button
                type="button"
                className={"expbtn" + (expanded ? " primary" : "")}
                aria-expanded={expanded}
                onClick={() => setExpanded((v) => !v)}
              >
                {expanded ? <Minimize2 /> : <Maximize2 />}
                {expanded ? "Collapse" : "Expand"}
              </button>
            </div>
            {tab === "Employee" && f.person ? (
              (() => {
                const p = find(r.people, f.person!)!;
                const isLead = r.leads.some((l) => l.person === p.id);
                const monthDuties = d.blocks.reduce(
                  (n, b) =>
                    n + b.assigned.filter((a) => a.person === p.id).length,
                  0,
                );
                const monthLeave = r.availability.filter(
                  (a) =>
                    a.person === p.id &&
                    a.status === "approved" &&
                    a.since <= d.dates.at(-1)! &&
                    a.until >= d.dates[0],
                ).length;
                const monthPending = r.availability.filter(
                  (a) =>
                    a.person === p.id &&
                    a.status === "pending" &&
                    a.since <= d.dates.at(-1)! &&
                    a.until >= d.dates[0],
                ).length;
                const monthHolidays = r.holidays.filter(
                  (h) => h.day >= d.dates[0] && h.day <= d.dates.at(-1)!,
                ).length;
                return (
                  <>
                    <div className="empsummary">
                      <div>
                        <strong>
                          {p.name}
                          {isLead && <span className="leadtag">Lead</span>}
                        </strong>
                        <small>
                          {name(r.pods, p.pod)} pod · {slot(p)} · Fixed off:{" "}
                          {p.off.map((i) => names[i]).join(", ")}
                          {p.preferred.length > 0 &&
                            ` · Prefers off: ${p.preferred.map((i) => names[i]).join(", ")}`}
                        </small>
                      </div>
                      <div className="pillrow">
                        <span className="badge approved">
                          {monthDuties} {monthDuties === 1 ? "duty" : "duties"}
                        </span>
                        {monthLeave > 0 && (
                          <span className="badge leave">
                            {monthLeave} approved time off
                          </span>
                        )}
                        {monthPending > 0 && (
                          <span className="badge pending">
                            {monthPending} pending
                          </span>
                        )}
                        {monthHolidays > 0 && (
                          <span className="badge extra">
                            {monthHolidays}{" "}
                            {monthHolidays === 1 ? "holiday" : "holidays"}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="agenda">
                      {days.map((day) => {
                        const x = daily(r, p, day, blocksByDay[day]);
                        const hol = r.holidays.find((h) => h.day === day)?.name;
                        return (
                          <button
                            key={day}
                            className={
                              x.tone === "rest" || x.tone === "leave"
                                ? "offrow"
                                : undefined
                            }
                            onClick={() => detail(p.id, day)}
                          >
                            <strong>
                              {names[wd(day)]} {dateLabel(day)}
                              {hol && <small>{hol}</small>}
                            </strong>
                            <span className={"badge " + x.tone}>{x.label}</span>
                            <div>
                              {x.work.map((b) => (
                                <div key={b.service}>
                                  {service(r, b.service)}
                                </div>
                              ))}
                              {x.away.map((a) => (
                                <small key={a.id}>
                                  {a.kind} · {a.status} ·{" "}
                                  {a.start === "00:00" && a.finish === "23:59"
                                    ? "All day"
                                    : slot(a)}
                                </small>
                              ))}
                              {!x.work.length && !x.away.length && (
                                <small>
                                  {x.tone === "rest"
                                    ? "Regular rest day"
                                    : x.tone === "prefoff"
                                      ? "Preferred off honoured"
                                      : "No duties scheduled"}
                                </small>
                              )}
                            </div>
                            <ChevronRight />
                          </button>
                        );
                      })}
                    </div>
                  </>
                );
              })()
            ) : (
              <>
                <div className="legend cells">
                  <strong>
                    {
                      people.filter((p) =>
                        days.some((day) =>
                          blocksByDay[day].some((b) =>
                            b.assigned.some((a) => a.person === p.id),
                          ),
                        ),
                      ).length
                    }{" "}
                    scheduled
                  </strong>
                  {[
                    "Working",
                    "Weekly off",
                    "Leave",
                    "Comp-off",
                    "Partial / warn",
                    "Preferred off",
                    "Available",
                    "Conflict",
                  ].map((t, i) => (
                    <span
                      key={t}
                      className={
                        [
                          "approved",
                          "rest",
                          "leave",
                          "extra",
                          "pending",
                          "prefoff",
                          "free",
                          "blocking",
                        ][i]
                      }
                    >
                      {t}
                    </span>
                  ))}
                </div>
                <div className="tablewrap gridwrap">
                  <table className="gridtable">
                    <thead>
                      <tr>
                        <th>Employee · {people.length}</th>
                        {days.map((day) => (
                          <th
                            key={day}
                            className={wd(day) > 4 ? "weekend" : ""}
                          >
                            {names[wd(day)]} {day.slice(-2)}
                            <small>
                              {r.holidays.find((h) => h.day === day)?.name}
                            </small>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {people.map((p) => {
                        const isLead = r.leads.some((l) => l.person === p.id);
                        return (
                          <tr key={p.id}>
                            <td>
                              <div className="empcell">
                                <button
                                  className="text"
                                  onClick={() =>
                                    filter(
                                      { person: p.id, tab: "Employee" },
                                      true,
                                    )
                                  }
                                >
                                  {p.name}
                                </button>
                                {isLead && (
                                  <span className="leadtag">Lead</span>
                                )}
                              </div>
                              <small>{name(r.pods, p.pod)}</small>
                            </td>
                            {days.map((day) => {
                              const x = daily(r, p, day, blocksByDay[day]);
                              const chips = x.work.map(
                                (b) =>
                                  name(r.brands, b.brand).split(" ")[0] +
                                  " " +
                                  name(r.processes, b.process),
                              );
                              return (
                                <td key={day}>
                                  <button
                                    className={
                                      "cell " +
                                      (chips.length ? "rich " : "") +
                                      x.tone
                                    }
                                    aria-label={
                                      p.name +
                                      " " +
                                      dateLabel(day) +
                                      " " +
                                      x.label
                                    }
                                    onClick={() => detail(p.id, day)}
                                    title={x.work
                                      .map((b) => service(r, b.service))
                                      .join(", ")}
                                  >
                                    {x.bad || x.warn ? (
                                      <AlertTriangle />
                                    ) : x.tone === "rest" ? (
                                      <CalendarOff />
                                    ) : null}
                                    {chips.length ? (
                                      <span className="chips">
                                        {chips.map((c, idx) => (
                                          <small key={idx}>{c}</small>
                                        ))}
                                        {x.label === "Partial" && (
                                          <small className="partnote">
                                            Partial
                                          </small>
                                        )}
                                      </span>
                                    ) : (
                                      x.label
                                    )}
                                  </button>
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
            {!people.length && <p className="empty">No matching employees</p>}
          </section>
        )}
      </div>
      <p className="footnote">
        {d.roster ? "Last generation · " + d.roster.solver + " · " : ""}Revision{" "}
        {d.revision} · Changes save on confirmation · Asia/Kolkata
      </p>
    </>
  );
}

export function Day({ person, day }: { person: string; day: string }) {
  const { r, d, edit, canEdit } = useApp();
  const p = find(r.people, person)!;
  const x = daily(
    r,
    p,
    day,
    d.blocks.filter((b) => b.day === day),
  );
  return (
    <>
      <p>
        {x.label} · {slot(p)} ·{" "}
        {r.holidays.find((h) => h.day === day)?.name || names[wd(day)]}
      </p>
      {canEdit && (
        <div className="actions">
          {d.roster && (
            <button
              className="primary"
              onClick={() => edit("duties", undefined, { person, day })}
            >
              <Plus />
              Add duty
            </button>
          )}
          <button
            onClick={() =>
              edit("availability", undefined, {
                person,
                since: day,
                until: day,
              })
            }
          >
            Add time off
          </button>
        </div>
      )}
      {x.away.map((a) =>
        !canEdit ? (
          <p key={a.id}>
            {a.kind} · {a.status} · {slot(a)}
          </p>
        ) : (
          <button
            key={a.id}
            className="line"
            onClick={() => edit("availability", a)}
          >
            {a.kind} · {a.status} · {slot(a)}
            <ChevronRight />
          </button>
        ),
      )}
      {x.work.concat(x.invalid).map((b) => (
        <Details key={b.service} b={b} />
      ))}
    </>
  );
}
