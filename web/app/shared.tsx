import {
  createContext,
  useContext,
  useRef,
  useEffect,
  useLayoutEffect,
  ReactNode,
} from "react";
import { X, ArrowRight, Search } from "lucide-react";
import {
  Data,
  Row,
  Table,
  Command,
  Block,
  Records,
  service,
  name,
  dateLabel,
  percent,
  total,
} from "./client";
export const pages = [
  "Overview",
  "Monthly roster",
  "Coverage",
  "People & pods",
  "Brands & rules",
  "Availability",
] as const;
export type Page = (typeof pages)[number];
export const directoryTabs: Partial<Record<Page, Table[]>> = {
  "People & pods": ["people", "pods", "allocations"],
  "Brands & rules": ["brands", "services", "processes", "rules"],
  Availability: ["availability", "holidays"],
};
export const rosterTabs = ["Company", "Pod", "Brand", "Process", "Employee"];
export type Filters = {
  pod?: string;
  person?: string;
  brand?: string;
  process?: string;
  day?: string;
  status?: string;
  kind?: string;
  monthOnly?: boolean;
  search?: string;
  tab?: string;
  layout?: "Table";
};
export type Editor = { table: Table; row?: Row; defaults?: Partial<Row> };
export type Context = {
  table: Table;
  canEdit: boolean;
  d: Data;
  r: Records;
  f: Filters;
  filter: (change: Filters, clear?: boolean) => void;
  go: (page: Page, filters?: Filters) => void;
  edit: (table: Table, row?: Row, defaults?: Partial<Row>) => void;
  act: (cmd: Command, label: string) => void;
  detail: (person: string, day: string) => void;
  inspect: (block: Block) => void;
};
export const Workspace = createContext<Context | null>(null);
export function useApp() {
  return useContext(Workspace)!;
}
export function Modal({
  children,
  title,
  close,
}: {
  children: ReactNode;
  title: string;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <section>
        <header>
          <h2>{title}</h2>
          <button aria-label="Close" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </section>
    </dialog>
  );
}
export function Avatar({ text }: { text: string }) {
  return (
    <span className={"avatar a" + (text.charCodeAt(0) % 5)}>
      {text
        .split(" ")
        .map((t) => t[0])
        .slice(0, 2)
        .join("")}
    </span>
  );
}
export function Pick({
  label,
  rows,
  value,
  onChange,
}: {
  label: string;
  rows: Row[];
  value?: string;
  onChange: (v: string) => void;
}) {
  return (
    <select
      aria-label={label}
      value={value || ""}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">{label}</option>
      {rows.map((r) => (
        <option key={r.id} value={r.id}>
          {r.name}
        </option>
      ))}
    </select>
  );
}
export function SlidingTrack({
  as = "div",
  activeKey,
  className,
  sliderClass,
  ariaLabel,
  durationMs = 460,
  children,
}: {
  as?: "div" | "nav";
  activeKey: string;
  className: string;
  sliderClass: string;
  ariaLabel?: string;
  durationMs?: number;
  children: ReactNode;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sliderRef = useRef<HTMLSpanElement | null>(null);
  const placedRef = useRef(false);
  const activeKeyRef = useRef(activeKey);

  useLayoutEffect(() => {
    activeKeyRef.current = activeKey;
    const host = containerRef.current;
    const slider = sliderRef.current;
    if (!host || !slider) return;
    const el = host.querySelector<HTMLElement>(
      '[aria-current="page"], button.selected',
    );
    if (!el || el.offsetWidth === 0) return;
    const ease = "cubic-bezier(0.22, 1, 0.36, 1)";
    if (!placedRef.current) {
      slider.style.transition = "opacity 0.18s ease";
      slider.style.width = `${el.offsetWidth}px`;
      slider.style.transform = `translate3d(${el.offsetLeft}px, 0, 0)`;
      slider.style.opacity = "1";
      // Commit initial placement before enabling future slide transitions.
      void slider.offsetWidth;
      placedRef.current = true;
      return;
    }
    slider.style.transition = `transform ${durationMs}ms ${ease}, width ${durationMs}ms ${ease}, opacity 0.2s ease`;
    slider.style.width = `${el.offsetWidth}px`;
    slider.style.transform = `translate3d(${el.offsetLeft}px, 0, 0)`;
    slider.style.opacity = "1";
  }, [activeKey, durationMs]);

  useEffect(() => {
    const host = containerRef.current;
    const slider = sliderRef.current;
    if (!host || !slider) return;
    const snap = () => {
      const el = host.querySelector<HTMLElement>(
        '[aria-current="page"], button.selected',
      );
      if (!el || el.offsetWidth === 0) return;
      slider.style.transition = "opacity 0.18s ease";
      slider.style.width = `${el.offsetWidth}px`;
      slider.style.transform = `translate3d(${el.offsetLeft}px, 0, 0)`;
      slider.style.opacity = "1";
      placedRef.current = true;
    };
    const onResize = () => snap();
    window.addEventListener("resize", onResize);
    if (typeof document !== "undefined" && document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (activeKeyRef.current === activeKey) snap();
      });
    }
    return () => window.removeEventListener("resize", onResize);
    // Run resize and initial font-ready snap only once on mount so clicks always glide.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (as === "nav") {
    return (
      <nav ref={containerRef} className={className} aria-label={ariaLabel}>
        <span ref={sliderRef} className={sliderClass} aria-hidden="true" />
        {children}
      </nav>
    );
  }
  return (
    <div ref={containerRef} className={className} aria-label={ariaLabel}>
      <span ref={sliderRef} className={sliderClass} aria-hidden="true" />
      {children}
    </div>
  );
}

export function SearchBox() {
  const { f, filter } = useApp();
  const input = useRef<HTMLInputElement>(null);
  // Keep keystrokes synchronous while the router catches up to the address bar.
  useLayoutEffect(() => {
    const value = f.search ?? "";
    if (
      input.current &&
      (new URLSearchParams(window.location.search).get("search") ?? "") ===
        value &&
      input.current.value !== value
    ) {
      input.current.value = value;
    }
  }, [f.search]);
  return (
    <label className="search">
      <Search />
      <input
        aria-label="Search"
        placeholder="Search…"
        ref={input}
        defaultValue={f.search || ""}
        onChange={(e) => filter({ search: e.target.value })}
      />
    </label>
  );
}
export function LinkButton({
  children,
  onClick,
}: {
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <button className="link" onClick={onClick}>
      {children}
      <ArrowRight size={15} />
    </button>
  );
}
export function Summary({ blocks }: { blocks: Block[] }) {
  const required = total(blocks, "minimum"),
    covered = total(blocks, "covered");
  return (
    <div className="summary">
      <b>{percent(covered, required)}</b> {covered}/{required} positions covered{" "}
      <span>·</span> {required - covered} missing <span>·</span>{" "}
      {blocks.filter((b) => b.blocking).length} blocking <span>·</span>{" "}
      {blocks.flatMap((b) => b.warnings).length} warnings
    </div>
  );
}
export function Details({ b }: { b: Block }) {
  const { r, act, edit, go, d, canEdit } = useApp();
  const who = (id: string) => name(r.people, id);
  const invalidIds = new Set(b.invalid.map((i) => i.person));
  const otherExcluded = b.excluded.filter((e) => !invalidIds.has(e.person));
  return (
    <div className="details">
      <div className="detailhead">
        <h3>
          {dateLabel(b.day)} · {service(r, b.service)}
        </h3>
        <div className="pillrow">
          {b.open ? (
            <>
              <span className="badge approved">
                {b.assigned.length} assigned
              </span>
              <span className="badge rest">{b.minimum} required</span>
              {b.missing > 0 ? (
                <span className="badge blocking">{b.missing} missing</span>
              ) : b.assigned.length > b.minimum ? (
                <span className="badge extra">
                  +{b.assigned.length - b.minimum} above min
                </span>
              ) : (
                <span className="badge approved">Fully staffed</span>
              )}
            </>
          ) : (
            <span className="badge rest">Closed</span>
          )}
          {b.holiday && <span className="badge pending">{b.holiday}</span>}
        </div>
      </div>

      {(b.assigned.length > 0 || b.invalid.length > 0) && (
        <div className="sectionbox">
          <div className="sectioncap">
            {b.invalid.length > 0
              ? "Scheduled & excluded duties"
              : "Scheduled staff"}
          </div>
          {b.assigned.concat(b.invalid).map((a) => (
            <div key={a.id} className={"line" + (a.reason ? " badline" : "")}>
              <div className="who">
                <Avatar text={who(a.person)} />
                <div>
                  <strong>{who(a.person)}</strong>
                  <small className={a.reason ? "red" : ""}>
                    {a.source === "manual" ? "Manual lock" : "Generated"}
                    {a.reason && " · Excluded · " + a.reason}
                  </small>
                </div>
              </div>
              {canEdit && (
                <div className="actions">
                  {b.open && (
                    <button onClick={() => edit("duties", a)}>Edit</button>
                  )}
                  <button
                    onClick={() =>
                      act(
                        { op: "remove", table: "duties", id: a.id },
                        "Remove duty",
                      )
                    }
                  >
                    Remove
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {b.warnings.length > 0 && (
        <div className="sectionbox warnbox">
          <div className="sectioncap">Warnings</div>
          {b.warnings.map((w, i) => (
            <p className="amber" key={i}>
              {who(w.person)} · {w.reason}
            </p>
          ))}
        </div>
      )}

      {!!b.removed?.length && (
        <div className="sectionbox">
          <div className="sectioncap">
            Manually excluded from auto-scheduling
          </div>
          {b.removed.map((x) => (
            <div key={x.id} className="line">
              <div>
                <strong>{who(x.person)}</strong>
                <small>Excluded until restored or reassigned</small>
              </div>
              {canEdit && (
                <button
                  onClick={() =>
                    act(
                      { op: "remove", table: "duties", id: x.id },
                      "Restore " + who(x.person) + " to auto-scheduling",
                    )
                  }
                >
                  Restore
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {b.open && d.roster && (
        <div className="sectionbox">
          <div className="sectioncap">Available replacements</div>
          {b.suggestions.map((s) => (
            <div key={s.person} className="line">
              <div className="who">
                <Avatar text={who(s.person)} />
                <div>
                  <strong>{who(s.person)}</strong>
                  <small>
                    {s.role} · Eligible and free · {s.load} duties
                    {s.notes.length > 0 && " · " + s.notes.join(", ")}
                  </small>
                </div>
              </div>
              {canEdit && (
                <button
                  className="primary"
                  onClick={() =>
                    act(
                      {
                        op: "save",
                        table: "duties",
                        data: {
                          person: s.person,
                          day: b.day,
                          service: b.service,
                        },
                      },
                      "Assign " + who(s.person),
                    )
                  }
                >
                  Assign {who(s.person).split(" ")[0]}
                </button>
              )}
            </div>
          ))}
          {!b.suggestions.length && (
            <p className="mutednote">
              No additional qualified person is free for this entire block.
            </p>
          )}
          {otherExcluded.length > 0 && (
            <div className="unavail">
              <div className="sectioncap">Unavailable eligible staff</div>
              {otherExcluded.map((e) => (
                <small key={e.person}>
                  {who(e.person)} · {e.reason}
                </small>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="detailfoot actions">
        <button
          onClick={() =>
            go("People & pods", {
              tab: "allocations",
              search: name(r.brands, b.brand),
            })
          }
        >
          Review eligibility
        </button>
        {canEdit && (
          <button
            onClick={() =>
              edit(
                "rules",
                r.rules.find((x) => x.day === b.day && x.service === b.service),
                {
                  day: b.day,
                  service: b.service,
                  minimum: b.minimum,
                  open: b.open,
                },
              )
            }
          >
            Edit day rule
          </button>
        )}
      </div>
    </div>
  );
}
