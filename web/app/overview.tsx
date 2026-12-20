import {
  ChartPie,
  AlertTriangle,
  ArrowUpRight,
  ChevronRight,
  CalendarDays,
  CheckCircle2,
  Users,
} from "lucide-react";
import { useApp, Avatar, LinkButton } from "./shared";
import { dateLabel, dateFull, percent, name, total, wd } from "./client";

export function Overview() {
  const { d, r, go, edit, canEdit } = useApp();
  const m = d.metrics;
  const people = r.people.filter((p) => p.active);
  const pods = r.pods.filter((p) => p.active);

  const days = d.dates.map((day) => {
    const blocks = d.blocks.filter((b) => b.day === day);
    const required = total(blocks, "minimum");
    const planned = total(blocks, "covered");
    const missing = total(blocks, "missing");
    const extra = blocks.reduce((n, b) => n + b.assigned.length - b.covered, 0);
    return {
      day,
      required,
      planned,
      missing,
      extra,
      pct: required ? planned / required : 1,
      holiday: blocks[0]?.holiday,
    };
  });

  const maxDay = Math.max(
    4,
    ...days.map((x) => x.planned + x.missing + x.extra),
  );
  const absences = r.availability
    .filter(
      (a) =>
        a.since <= d.dates.at(-1)! &&
        a.until >= d.dates[0] &&
        a.status !== "cancelled",
    )
    .sort((a, b) => a.since.localeCompare(b.since));
  const pendingCount = absences.filter((a) => a.status === "pending").length;

  const dutyByPerson = new Map<string, number>();
  for (const b of d.blocks) {
    for (const a of b.assigned) {
      dutyByPerson.set(a.person, (dutyByPerson.get(a.person) || 0) + 1);
    }
  }
  const dutyCounts = people.map((p) => dutyByPerson.get(p.id) || 0);
  const totalDuties = dutyCounts.reduce((a, b) => a + b, 0);
  const scheduledPeople = dutyCounts.filter((c) => c > 0).length;
  const minLoad = dutyCounts.length ? Math.min(...dutyCounts) : 0;
  const maxLoad = dutyCounts.length ? Math.max(...dutyCounts) : 0;

  const bins = [
    { label: "0–10", test: (c: number) => c <= 10 },
    { label: "11–20", test: (c: number) => c >= 11 && c <= 20 },
    { label: "21–30", test: (c: number) => c >= 21 && c <= 30 },
    { label: "31–40", test: (c: number) => c >= 31 && c <= 40 },
    { label: "41+", test: (c: number) => c >= 41 },
  ].map((b) => ({
    label: b.label,
    count: dutyCounts.filter(b.test).length,
  }));
  const maxBin = Math.max(1, ...bins.map((b) => b.count));

  const covPct = m.required ? Math.min(1, m.covered / m.required) : 1;
  const ringR = 26;
  const ringC = 2 * Math.PI * ringR;
  const ringOffset = ringC * (1 - covPct);

  const spotlight =
    m.conflicts > 0
      ? {
          kicker: "Action required",
          title: `${m.conflicts} blocking ${m.conflicts === 1 ? "gap needs" : "gaps need"} attention.`,
          body: `${m.missing} missing positions across open services. Review causes and assign qualified backups before finalising.`,
          cta: canEdit ? "Resolve gaps" : "View gaps",
          onClick: () => go("Coverage", { status: "Conflicts" }),
        }
      : pendingCount > 0
        ? {
            kicker: "Ready · review queue",
            title: "Coverage is at 100%.",
            body: `${pendingCount} pending time-off ${pendingCount === 1 ? "request awaits" : "requests await"} manager review before finalising the month.`,
            cta: "Review time off",
            onClick: () => go("Availability", { status: "pending" }),
          }
        : {
            kicker: "Healthy schedule",
            title: "Every position is covered.",
            body: `All ${m.required} required positions in ${dateLabel(d.month, true)} have eligible, conflict-free staff scheduled.`,
            cta: "Open monthly roster",
            onClick: () => go("Monthly roster"),
          };

  return (
    <div className="overview">
      {m.warnings > 0 && (
        <button
          className="banner warnbanner"
          onClick={() => go("Coverage", { status: "Warnings" })}
        >
          <AlertTriangle />
          {m.warnings} preference or pending leave warnings · Review
          <ChevronRight />
        </button>
      )}

      {/* Row 1: Lumio 3-column hero bento */}
      <div className="bento-top">
        <button
          className="card frostdash"
          onClick={() => go("Coverage", { status: "Open" })}
        >
          <div className="bhead">
            <span className="icontile">
              <ChartPie />
            </span>
            <span>Service coverage</span>
            <ArrowUpRight className="corner" />
          </div>
          <div className="frostbody">
            <div>
              <strong>
                {m.required ? percent(m.covered, m.required) : "—"}
              </strong>
              <span className="submetric">
                {m.required
                  ? `${m.covered} of ${m.required} positions`
                  : "No coverage required"}
              </span>
            </div>
            <svg className="covring" viewBox="0 0 68 68" aria-hidden="true">
              <circle
                cx="34"
                cy="34"
                r={ringR}
                fill="none"
                stroke="#cfe2e7"
                strokeWidth="7"
              />
              <circle
                cx="34"
                cy="34"
                r={ringR}
                fill="none"
                stroke={m.conflicts > 0 ? "#c84f3d" : "#0d5c75"}
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={ringC}
                strokeDashoffset={ringOffset}
                transform="rotate(-90 34 34)"
              />
              <text
                x="34"
                y="38"
                textAnchor="middle"
                fontSize="11"
                fontWeight="700"
                fill="#0b3441"
              >
                {m.required ? percent(m.covered, m.required) : "—"}
              </text>
            </svg>
          </div>
          <div className="frostmeta">
            <span>
              <CheckCircle2 size={14} /> {m.open} open blocks
            </span>
            <span>{r.brands.filter((b) => b.active).length} active brands</span>
            <span className={m.conflicts > 0 ? "badtext" : "oktext"}>
              {m.conflicts} blocking · {m.warnings} warnings
            </span>
          </div>
        </button>

        <section className="card forecast">
          <header>
            <div>
              <span className="cardkicker">Daily staffing forecast</span>
              <h2>{totalDuties} scheduled duties</h2>
            </div>
            <div className="legend">
              <span>Covered</span>
              <span>Extra</span>
              <span>Missing</span>
            </div>
          </header>
          <div className="dotwrap">
            <div
              className="dotplot"
              role="img"
              aria-label="Daily staffing by date"
            >
              {days.map(({ day, planned, missing, extra, holiday }, i) => {
                const totalDay = planned + extra + missing;
                const dots = Math.max(
                  1,
                  Math.min(7, Math.round((totalDay / maxDay) * 7)),
                );
                const missDots = missing
                  ? Math.max(1, Math.round((missing / maxDay) * 7))
                  : 0;
                const extraDots =
                  extra && !missDots
                    ? Math.max(1, Math.round((extra / maxDay) * 7))
                    : 0;
                const label = `${dateLabel(day)} · ${planned} covered · ${extra} extra · ${missing} missing${holiday ? " · " + holiday : ""}`;
                return (
                  <button
                    key={day}
                    className={
                      "dotcol" + (wd(day) > 4 || holiday ? " weekend" : "")
                    }
                    title={label}
                    aria-label={label}
                    onClick={() => go("Coverage", { day })}
                  >
                    <span className="dotstack">
                      {Array.from({ length: dots }).map((_, j) => {
                        const isMiss = j >= dots - missDots;
                        const isExtra =
                          !isMiss && j >= dots - missDots - extraDots;
                        return (
                          <i
                            key={j}
                            className={
                              isMiss ? "miss" : isExtra ? "extra" : "ok"
                            }
                            style={{ opacity: 0.45 + (j / dots) * 0.55 }}
                          />
                        );
                      })}
                    </span>
                    <small>
                      {i + 1 === 1 ||
                      ((i + 1) % 5 === 0 && days.length - (i + 1) >= 3) ||
                      i + 1 === days.length
                        ? i + 1
                        : ""}
                    </small>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        <section className="spotlight">
          <span className="spotkicker">{spotlight.kicker}</span>
          <h2>{spotlight.title}</h2>
          <p>{spotlight.body}</p>
          <button className="herowhite" onClick={spotlight.onClick}>
            {spotlight.cta}
          </button>
        </section>
      </div>

      {/* Row 2: Lumio 3-column operational details bento */}
      <div className="bento-bottom">
        <section className="card podcard">
          <header>
            <div>
              <h2>Pod capacity</h2>
              <p>Scheduled share across {pods.length} operational pods</p>
            </div>
            <LinkButton onClick={() => go("People & pods", { tab: "pods" })}>
              All pods
            </LinkButton>
          </header>
          <div className="podlist">
            {pods.map((pod) => {
              const members = people.filter((p) => p.pod === pod.id);
              const lead = r.leads.find((l) => l.pod === pod.id);
              const podDuties = members.reduce(
                (n, p) => n + (dutyByPerson.get(p.id) || 0),
                0,
              );
              const share = totalDuties
                ? Math.round((100 * podDuties) / totalDuties)
                : 0;
              const ticks = Math.round((share / 40) * 12);
              return (
                <button
                  key={pod.id}
                  className="podrow"
                  onClick={() => go("Monthly roster", { pod: pod.id })}
                >
                  <div>
                    <strong>{pod.name}</strong>
                    <small>
                      Lead: {lead ? name(people, lead.person) : "Unassigned"} ·{" "}
                      {members.length} staff · {podDuties} duties
                    </small>
                  </div>
                  <div className="tickbar" aria-hidden="true">
                    {Array.from({ length: 12 }).map((_, j) => (
                      <i key={j} className={j < ticks ? "on" : ""} />
                    ))}
                  </div>
                  <span className="pct">{share}%</span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="card activitycard">
          <header>
            <div>
              <h2>Time off & requests</h2>
              <p>
                {
                  new Set(
                    absences
                      .filter((a) => a.status === "approved")
                      .map((a) => a.person),
                  ).size
                }{" "}
                approved · {pendingCount} pending in {dateLabel(d.month, true)}
              </p>
            </div>
            <LinkButton onClick={() => go("Availability")}>View all</LinkButton>
          </header>
          <div className="actlist">
            {absences.slice(0, 5).map((a) => (
              <button
                key={a.id}
                className="away"
                onClick={() =>
                  canEdit
                    ? edit("availability", a)
                    : go("Availability", { person: a.person })
                }
              >
                <Avatar text={name(people, a.person)} />
                <div>
                  <strong>{name(people, a.person)}</strong>
                  <small>
                    {a.kind} · {dateFull(a.since)}
                    {a.since !== a.until && " – " + dateFull(a.until)}
                  </small>
                </div>
                <span className={"badge " + a.status}>{a.status}</span>
              </button>
            ))}
            {!absences.length && (
              <p className="empty">
                <CalendarDays />
                No time off this month
              </p>
            )}
          </div>
        </section>

        <section className="card loadcard">
          <header>
            <div>
              <h2>Workload distribution</h2>
              <p>
                <Users size={13} /> {scheduledPeople}/{people.length} scheduled
                · {minLoad}–{maxLoad} duties/person
              </p>
            </div>
            <LinkButton
              onClick={() => go("People & pods", { status: "Active" })}
            >
              Team
            </LinkButton>
          </header>
          <div className="hist">
            {bins.map((b) => {
              const pctH = Math.round((100 * b.count) / maxBin);
              const isPeak = b.count === maxBin && b.count > 0;
              return (
                <div key={b.label} className="histcol">
                  <span className="histval">{b.count}</span>
                  <div className="histtrack">
                    <i
                      className={isPeak ? "peak" : ""}
                      style={{ height: Math.max(b.count ? 10 : 3, pctH) + "%" }}
                    />
                  </div>
                  <small>{b.label}</small>
                </div>
              );
            })}
          </div>
          <div className="histcap">
            <span>Employees grouped by monthly duty count</span>
          </div>
        </section>
      </div>
    </div>
  );
}
