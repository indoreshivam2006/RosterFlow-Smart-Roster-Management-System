export type Row = {
  id: string;
  name: string;
  active: boolean;
  person: string;
  pod: string;
  off: number[];
  preferred: number[];
  days: number[];
  holidays: boolean;
  inherit: boolean;
  weekday: Record<string, number>;
  brand: string;
  process: string;
  service: string;
  start: string;
  finish: string;
  minimum: number;
  target: number;
  role: string;
  since: string;
  until: string;
  kind: string;
  day: string;
  status: string;
  description: string;
  open: boolean;
  source: string;
  reason: string;
  blocking: boolean;
  notes: string[];
  load: number;
};
export type Block = Pick<
  Row,
  | "day"
  | "service"
  | "brand"
  | "process"
  | "start"
  | "finish"
  | "minimum"
  | "open"
  | "blocking"
  | "target"
> & {
  roles: Record<string, string>;
  assigned: Row[];
  invalid: Row[];
  removed?: Row[];
  excluded: Row[];
  suggestions: Row[];
  warnings: Row[];
  holiday: string;
  covered: number;
  missing: number;
};
export type Table =
  | "people"
  | "pods"
  | "leads"
  | "allocations"
  | "availability"
  | "holidays"
  | "rules"
  | "processes"
  | "services"
  | "brands"
  | "duties";
export type Records = Record<Exclude<Table, "duties"> | "rosters", Row[]>;
export type Change = {
  day: string;
  service: string;
  before: {
    assigned: string[];
    minimum: number;
    open: boolean;
    warnings?: [string, string][];
    invalid?: [string, string, boolean][];
    blocking?: boolean;
    start?: string | null;
    finish?: string | null;
  };
  after: {
    assigned: string[];
    minimum: number;
    open: boolean;
    warnings?: [string, string][];
    invalid?: [string, string, boolean][];
    blocking?: boolean;
    start?: string | null;
    finish?: string | null;
  };
};
export type Data = {
  records: Records;
  revision: number;
  month: string;
  dates: string[];
  roster: { status: string; solver: string } | null;
  blocks: Block[];
  metrics: {
    open: number;
    required: number;
    covered: number;
    missing: number;
    conflicts: number;
    warnings: number;
  };
  effects?: {
    month: string;
    count: number;
    changes: Change[];
    metrics: Data["metrics"];
  }[];
};
export type Command = {
  op:
    | "save"
    | "remove"
    | "validate"
    | "generate"
    | "finalise"
    | "reset"
    | "sync_holidays";
  table?: Table;
  id?: string;
  data?: Partial<Row>;
  confirm?: boolean;
  year?: number;
  state?: string;
};
export type IndiaHoliday = { day: string; name: string };
export async function fetchClock(): Promise<{
  timezone: string;
  today: string;
  now: string;
}> {
  const res = await fetch("/api/clock", { cache: "no-store" });
  if (!res.ok) throw Error("Could not read server clock.");
  return res.json();
}
export type Manager = {
  id: string;
  name: string;
  email: string;
  role: string;
};
export type AuditItem = {
  id: string;
  kind: string;
  actor_name: string;
  actor_email: string;
  action: string;
  month: string;
  revision: number;
  detail: string;
  created_at: string;
};
export class HttpError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}
export type AuthState = {
  signedIn: boolean;
  requireLogin?: boolean;
  allowPublicRegister?: boolean;
  user: Manager | null;
  lastUpdate: (Pick<AuditItem, "created_at"> & Partial<AuditItem>) | null;
};
export async function fetchAuth(): Promise<AuthState> {
  const res = await fetch("/api/auth/me", { cache: "no-store" });
  if (!res.ok) throw Error("Could not load manager profile.");
  return res.json();
}
export async function authAction(
  path: "login" | "register" | "logout",
  body?: Record<string, string>,
): Promise<AuthState> {
  const res = await fetch("/api/auth/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw Error(
      typeof err.detail === "string"
        ? err.detail
        : "Check your details and try again.",
    );
  }
  return res.json();
}
export async function fetchAudit(): Promise<{
  lastUpdate: AuditItem | null;
  updates: AuditItem[];
  logins: AuditItem[];
}> {
  const res = await fetch("/api/audit", { cache: "no-store" });
  if (!res.ok) throw Error("Could not load activity log.");
  return res.json();
}
export const formatStamp = (iso: string) => {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return (
    dt.toLocaleDateString("en-GB", {
      timeZone: "Asia/Kolkata",
      day: "numeric",
      month: "short",
    }) +
    ", " +
    dt.toLocaleTimeString("en-GB", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }) +
    " IST"
  );
};
export async function fetchIndiaHolidays(
  year: number,
  state = "",
): Promise<{ count: number; source: string; holidays: IndiaHoliday[] }> {
  const q = new URLSearchParams({ year: String(year), state });
  const res = await fetch("/api/holidays/india?" + q.toString(), {
    cache: "no-store",
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw Error(
      typeof err.detail === "string" ? err.detail : "Could not load holidays.",
    );
  }
  return res.json();
}
export async function request(
  month: string,
  cmd?: Command,
  revision?: number,
  preview = false,
): Promise<Data> {
  const res = await fetch(
    "/api/rosters/" + month,
    cmd
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...cmd, revision, preview }),
        }
      : { cache: "no-store" },
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const list = Array.isArray(err.detail) ? err.detail : [];
    const formatted = list
      .map((e: { type?: string; loc?: (string | number)[]; msg?: string }) => {
        const msg = (e.msg || "").replace(/^Value error,\s*/i, "");
        const field = e.loc?.filter((x) => x !== "body" && x !== "data").join(".");
        return field && e.type !== "value_error" ? `${field}: ${msg}` : msg;
      })
      .filter(Boolean)
      .join(" · ");
    throw new HttpError(
      typeof err.detail === "string"
        ? err.detail
        : formatted ||
            "Check all fields and try again. Server response " + res.status,
      res.status,
    );
  }
  return res.json();
}
export const names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const wd = (day: string) => (new Date(day + "T12:00").getDay() + 6) % 7;
export const dateLabel = (day: string, month = false) =>
  new Date(day + (month ? "-01" : "") + "T12:00").toLocaleDateString(
    "en-GB",
    month
      ? { year: "numeric", month: "long" }
      : { day: "numeric", month: "short" },
  );
export const dateFull = (day: string) =>
  new Date(day + "T12:00").toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
export const effectiveRange = (since: string, until: string) => {
  if (since <= "2000-01-01" && until >= "2099-12-31") return "Ongoing";
  if (until >= "2099-12-31") return `From ${dateFull(since)}`;
  if (since <= "2000-01-01") return `Until ${dateFull(until)}`;
  return `${dateFull(since)} – ${dateFull(until)}`;
};
export const find = (rows: Row[], id: string) => rows.find((r) => r.id === id);
export const name = (rows: Row[], id: string) => find(rows, id)?.name || id;
export const slot = (r: Pick<Row, "start" | "finish">) =>
  r.start + "–" + r.finish;
export const service = (records: Records, sid: string) => {
  const s = find(records.services, sid);
  return s
    ? name(records.brands, s.brand) +
        " · " +
        name(records.processes, s.process) +
        " · " +
        slot(s)
    : sid;
};
export const percent = (a: number, b: number) =>
  b ? +((100 * a) / b).toFixed(1) + "%" : "No coverage required";
export const total = (blocks: Block[], k: "covered" | "minimum" | "missing") =>
  blocks.reduce((v, b) => v + b[k], 0);
