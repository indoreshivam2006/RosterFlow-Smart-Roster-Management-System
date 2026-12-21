"use client";
import { useState, useEffect, useCallback, useRef } from "react";
import {
  LayoutDashboard,
  CalendarDays,
  ShieldCheck,
  Users,
  Building2,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  Menu,
  CheckCircle2,
  RefreshCw,
  Plus,
  X,
  CalendarCheck2,
  LogIn,
  LogOut,
  History,
  Eye,
} from "lucide-react";
import {
  Data,
  AuthState,
  HttpError,
  request,
  fetchClock,
  fetchAuth,
  authAction,
  formatStamp,
  Command,
  Change,
  dateLabel,
  Row,
  Table,
  service,
  name,
} from "./client";
import { AuthModal, AuditModal } from "./auth";
import {
  Workspace,
  Page,
  pages,
  Filters,
  Editor,
  Modal,
  Details,
  SlidingTrack,
} from "./shared";
import { Export } from "./export";
import { useNavigation } from "./navigation";
import { Day } from "./schedule";
import { Form, labels } from "./records";

const icons = [
  LayoutDashboard,
  CalendarDays,
  ShieldCheck,
  Users,
  Building2,
  CalendarClock,
];
type Review = { cmd: Command; title: string; preview?: Data };
export default function WorkspaceShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const {
    page,
    month: selectedMonth,
    f,
    filter,
    navigate,
    navigating,
    changeMonth,
    table: tab,
  } = useNavigation();
  const [data, set] = useState<Data>();
  const loadVersion = useRef(0);
  const [menu, toggle] = useState(false),
    [profileOpen, setProfileOpen] = useState(false),
    [authOpen, setAuthOpen] = useState(false),
    [auditOpen, setAuditOpen] = useState(false),
    [auth, setAuth] = useState<AuthState>({
      signedIn: false,
      user: null,
      lastUpdate: null,
    }),
    [busy, loading] = useState(false),
    [error, fail] = useState(""),
    [notice, tell] = useState(""),
    [liveNow, setLiveNow] = useState<{ label: string; month: string }>({
      label: "",
      month: "",
    });
  const canEdit = auth.signedIn;
  const authVersion = useRef(0);
  const identity = useRef<string | undefined>(undefined);
  const sessionChannel = useRef<BroadcastChannel | null>(null);
  useEffect(() => {
    const channel = new BroadcastChannel("rosterflow-session");
    sessionChannel.current = channel;
    channel.onmessage = () => window.location.reload();
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener("pageshow", restore);
    return () => {
      channel.close();
      window.removeEventListener("pageshow", restore);
    };
  }, []);
  const sessionChanged = () => {
    sessionChannel.current?.postMessage("changed");
    window.location.reload();
  };
  const clockOffsetRef = useRef(0);
  useEffect(() => {
    const format = () => {
      const now = new Date(Date.now() + clockOffsetRef.current);
      const dateStr = now.toLocaleDateString("en-GB", {
        timeZone: "Asia/Kolkata",
        day: "numeric",
        month: "short",
        year: "numeric",
      });
      const timeStr = now.toLocaleTimeString("en-GB", {
        timeZone: "Asia/Kolkata",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      });
      const ym = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
      }).format(now);
      setLiveNow({ label: `${dateStr} · ${timeStr} IST`, month: ym });
    };
    void fetchClock()
      .then((c) => {
        clockOffsetRef.current = new Date(c.now).getTime() - Date.now();
        format();
      })
      .catch(() => format());
    format();
    const id = setInterval(format, 1000);
    return () => clearInterval(id);
  }, []);
  const profileRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!profileOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!profileRef.current?.contains(e.target as Node))
        setProfileOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setProfileOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [profileOpen]);
  const [editor, open] = useState<Editor>(),
    [review, show] = useState<Review>(),
    [focus, detail] = useState<{
      day: string;
      person?: string;
      service?: string;
    }>();
  const close = () => {
    open(undefined);
    show(undefined);
    detail(undefined);
    fail("");
  };
  useEffect(() => {
    const dismiss = () => {
      close();
      toggle(false);
      setProfileOpen(false);
      setAuthOpen(false);
      setAuditOpen(false);
    };
    window.addEventListener("popstate", dismiss);
    return () => window.removeEventListener("popstate", dismiss);
  }, []);
  const applyAuth = useCallback((state: AuthState) => {
    identity.current = state.user?.id;
    authVersion.current++;
    setAuth(state);
    if (!state.signedIn) {
      open(undefined);
      show(undefined);
      setAuditOpen(false);
      if (state.requireLogin) {
        detail(undefined);
        set(undefined);
        setAuthOpen(true);
      }
    }
  }, []);
  const refreshAuth = useCallback(async () => {
    const version = ++authVersion.current;
    try {
      const state = await fetchAuth();
      if (version !== authVersion.current) return;
      if (identity.current && state.user?.id !== identity.current) {
        set(undefined);
        window.location.reload();
        return;
      }
      applyAuth(state);
    } catch {
      // The API checks the session again for every change.
    }
  }, [applyAuth]);
  const handleError = (e: unknown) => {
    if (e instanceof HttpError && e.status === 401) {
      set(undefined);
      window.location.reload();
    } else fail((e as Error).message);
  };
  const signOut = async () => {
    try {
      await authAction("logout");
      close();
      toggle(false);
      setProfileOpen(false);
      set(undefined);
      sessionChanged();
    } catch (e) {
      fail((e as Error).message);
    }
  };
  const go = (p: Page, filters?: Filters) => {
    close();
    toggle(false);
    navigate(p, filters);
    window.scrollTo(0, 0);
  };
  const load = useCallback(
    async (month: string, silent = false) => {
      const version = ++loadVersion.current;
      if (!silent) loading(true);
      fail("");
      try {
        const result = await request(month);
        if (version !== loadVersion.current) return;
        await refreshAuth();
        if (version === loadVersion.current) set(result);
      } catch (e) {
        if (version !== loadVersion.current) return;
        if (e instanceof HttpError && e.status === 401) {
          try {
            const s = await fetchAuth();
            applyAuth(s);
            if (s.requireLogin && !s.signedIn) {
              setAuthOpen(true);
              return;
            }
          } catch {
            // fall through to show original error
          }
        }
        if (!silent) fail((e as Error).message);
      } finally {
        if (version === loadVersion.current && !silent) loading(false);
      }
    },
    [applyAuth, refreshAuth],
  );
  useEffect(() => {
    const timer = setTimeout(() => void load(selectedMonth), 0);
    return () => clearTimeout(timer);
  }, [load, selectedMonth]);
  // Silently refresh when the manager returns to this tab so roster state stays current.
  useEffect(() => {
    const month = data?.month;
    if (!month || month !== selectedMonth || busy) return;
    const onSync = () => {
      if (document.visibilityState !== "visible") return;
      if (editor || review || focus || auditOpen) void refreshAuth();
      else void load(month, true);
    };
    window.addEventListener("focus", onSync);
    document.addEventListener("visibilitychange", onSync);
    return () => {
      window.removeEventListener("focus", onSync);
      document.removeEventListener("visibilitychange", onSync);
    };
  }, [
    selectedMonth,
    data?.month,
    editor,
    review,
    focus,
    auditOpen,
    busy,
    load,
    refreshAuth,
  ]);
  useEffect(() => {
    if (notice) {
      const t = setTimeout(() => tell(""), 4000);
      return () => clearTimeout(t);
    }
  }, [notice]);
  const warning = error && (
    <div role="alert" className="error">
      {error}{" "}
      <button
        onClick={() => {
          close();
          void load(selectedMonth);
        }}
      >
        Retry / reload
      </button>
    </div>
  );
  if (!data || data.month !== selectedMonth)
    return (
      <main className="splash">
        {auth.requireLogin && !auth.signedIn ? (
          <>
            <p>Sign in required to access RosterFlow.</p>
            <button className="primary" onClick={() => setAuthOpen(true)}>
              Sign in
            </button>
          </>
        ) : (
          warning || "Preparing your roster…"
        )}
        {authOpen && (
          <AuthModal
            requireLogin={auth.requireLogin}
            allowPublicRegister={auth.allowPublicRegister ?? false}
            close={() => setAuthOpen(false)}
            onSuccess={sessionChanged}
          />
        )}
      </main>
    );
  const d = data,
    r = d.records;
  const edit = (table: Table, row?: Row, defaults?: Partial<Row>) => {
    if (!canEdit) return setAuthOpen(true);
    fail("");
    open({ table, row, defaults });
  };
  async function act(cmd: Command, title: string) {
    if (!canEdit && cmd.op !== "validate") return setAuthOpen(true);
    fail("");
    loading(true);
    try {
      if (cmd.op === "finalise") {
        show({ cmd, title });
        return;
      }
      const result = await request(
        d.month,
        cmd,
        d.revision,
        cmd.op !== "validate",
      );
      if (cmd.op === "validate") {
        set(result);
        tell(
          "Checked · " +
            result.metrics.conflicts +
            " blocking · " +
            result.metrics.warnings +
            " warnings",
        );
      } else show({ cmd, title, preview: result });
    } catch (e) {
      handleError(e);
    } finally {
      loading(false);
    }
  }
  async function save() {
    if (!review || !canEdit) return;
    loading(true);
    fail("");
    try {
      const result = await request(
        d.month,
        { ...review.cmd, confirm: true },
        d.revision,
      );
      set(result);
      refreshAuth();
      close();
      if (review.cmd.op === "reset") go("Overview");
      tell(
        "Saved · " +
          result.metrics.conflicts +
          " blocking · " +
          result.metrics.missing +
          " missing · " +
          result.metrics.warnings +
          " warnings",
      );
    } catch (e) {
      handleError(e);
    } finally {
      loading(false);
    }
  }
  const status = d.roster?.status || "Not generated";
  const move = (n: number) => {
    const date = new Date(d.month + "-01T00:00:00Z");
    date.setUTCMonth(date.getUTCMonth() + n);
    changeMonth(date.toISOString().slice(0, 7));
  };
  const block =
    focus &&
    d.blocks.find((b) => b.day === focus.day && b.service === focus.service);
  const headings = [
    "Monthly overview",
    "Monthly roster",
    "Coverage & conflicts",
    "People & pods",
    "Brands & rules",
    "Availability",
  ];
  const subtitles = [
    "Track staffing, service coverage and time off across your teams.",
    canEdit
      ? "Review duties and make changes to the saved schedule."
      : "Review daily duties, time off and service coverage.",
    "Check each service against its staffing requirement.",
    "Team membership, pod leads and service eligibility.",
    "Client calendars, time blocks and staffing requirements.",
    "Leave, comp-offs, unavailable hours and holidays.",
  ];
  const index = pages.indexOf(page);
  const initials = auth.user
    ? auth.user.name
        .split(/\s+/)
        .map((w) => w[0])
        .slice(0, 2)
        .join("")
        .toUpperCase()
    : "OM";
  const displayName = auth.user?.name || "Guest";
  const displaySub = auth.user ? auth.user.role : "View mode";
  const lastUpd = auth.lastUpdate;
  return (
    <Workspace.Provider
      value={{
        d,
        canEdit,
        r,
        f,
        table: tab,
        filter,
        go,
        edit,
        act,
        detail: (person, day) => detail({ person, day }),
        inspect: (b) => detail({ day: b.day, service: b.service }),
      }}
    >
      <div className={"shell " + (menu ? "toggled" : "")}>
        <div className="hero">
          <header className="topnav">
            <div className="navleft">
              <button
                className="menubtn mobile"
                aria-label="Toggle navigation"
                onClick={() => toggle(!menu)}
              >
                <Menu />
              </button>
              <button className="logo" onClick={() => go("Overview")}>
                <span>
                  <CalendarCheck2 />
                </span>
                RosterFlow
              </button>
            </div>
            <SlidingTrack
              as="nav"
              activeKey={`${page}:${d.metrics.conflicts}`}
              className="pillnav"
              sliderClass="pillslider"
              ariaLabel="Primary navigation"
              durationMs={460}
            >
              {pages.map((p, i) => {
                const Icon = icons[i];
                return (
                  <button
                    key={p}
                    aria-current={p === page ? "page" : undefined}
                    onClick={() => go(p)}
                  >
                    <Icon />
                    {p}
                    {p === "Coverage" && d.metrics.conflicts > 0 && (
                      <b>{d.metrics.conflicts}</b>
                    )}
                  </button>
                );
              })}
            </SlidingTrack>
            <div className="navright">
              <div className="month">
                <button
                  disabled={busy || d.month === "2000-01"}
                  aria-label="Previous month"
                  onClick={() => move(-1)}
                >
                  <ChevronLeft />
                </button>
                <label>
                  <CalendarDays />
                  {dateLabel(d.month, true)}
                  <input
                    aria-label="Select month"
                    type="month"
                    value={d.month}
                    min="2000-01"
                    max="2099-12"
                    onChange={(e) => {
                      if (e.target.validity.valid && e.target.value)
                        changeMonth(e.target.value);
                    }}
                  />
                </label>
                <button
                  disabled={busy || d.month === "2099-12"}
                  aria-label="Next month"
                  onClick={() => move(1)}
                >
                  <ChevronRight />
                </button>
              </div>
              <span
                className={
                  "badge state " +
                  (status === "Finalised" ? "approved" : "pending")
                }
              >
                {status}
              </span>
              <div ref={profileRef} className="profilewrap">
                <button
                  type="button"
                  className="userchip"
                  aria-label="Operations Manager profile"
                  aria-expanded={profileOpen}
                  aria-haspopup="menu"
                  onClick={() => setProfileOpen((v) => !v)}
                >
                  <span>{initials}</span>
                </button>
                {profileOpen && (
                  <div className="profilemenu" role="menu">
                    <div className="profilehead">
                      <span className="avatar">{initials}</span>
                      <div>
                        <strong>{displayName}</strong>
                        <small>
                          {displaySub}
                          {auth.user && ` · ${auth.user.email}`}
                        </small>
                      </div>
                    </div>
                    <div className="profilemeta">
                      <div>
                        <span>Live IST</span>
                        <strong>{liveNow.label || "Asia/Kolkata"}</strong>
                      </div>
                      <div>
                        <span>
                          {canEdit ? "Last update" : "Last update · View mode"}
                        </span>
                        <strong>
                          {lastUpd
                            ? [
                                lastUpd.actor_name,
                                formatStamp(lastUpd.created_at),
                              ]
                                .filter(Boolean)
                                .join(" · ")
                            : "No updates yet"}
                        </strong>
                      </div>
                      <div>
                        <span>Month</span>
                        <strong>
                          {dateLabel(d.month, true)} · {status}
                        </strong>
                      </div>
                      <div>
                        <span>Team</span>
                        <strong>
                          {r.people.filter((p) => p.active).length} staff ·{" "}
                          {r.pods.filter((p) => p.active).length} pods ·{" "}
                          {r.brands.filter((b) => b.active).length} brands
                        </strong>
                      </div>
                      <div>
                        <span>Revision</span>
                        <strong>Rev {d.revision}</strong>
                      </div>
                    </div>
                    <div className="profileacts">
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => {
                            setProfileOpen(false);
                            setAuditOpen(true);
                          }}
                        >
                          <History />
                          Activity & login log
                        </button>
                      )}
                      {liveNow.month && liveNow.month !== d.month && (
                        <button
                          type="button"
                          onClick={() => {
                            setProfileOpen(false);
                            changeMonth(liveNow.month);
                          }}
                        >
                          <CalendarDays />
                          Current month ({dateLabel(liveNow.month, true)})
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setProfileOpen(false);
                          go("People & pods");
                        }}
                      >
                        <Users />
                        {canEdit ? "Manage team & pods" : "View team & pods"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setProfileOpen(false);
                          go("Coverage");
                        }}
                      >
                        <ShieldCheck />
                        Coverage & conflicts
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setProfileOpen(false);
                          setAuthOpen(true);
                        }}
                      >
                        <LogIn />
                        {canEdit
                          ? "Switch manager"
                          : auth.allowPublicRegister
                            ? "Sign in / Register"
                            : "Sign in"}
                      </button>
                      {auth.signedIn && (
                        <button type="button" className="red" onClick={signOut}>
                          <LogOut />
                          Sign out
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </header>
          <div className="heroinner" inert={navigating}>
            <div>
              <h1>{headings[index]}</h1>
              <p>{subtitles[index]}</p>
            </div>
            <div className="actions">
              {index === 0 && (
                <>
                  <button
                    className="heroghost"
                    onClick={() => go("Coverage", { status: "Conflicts" })}
                  >
                    <ShieldCheck />
                    Check coverage
                  </button>
                  <button
                    className="herowhite"
                    onClick={() => go("Monthly roster")}
                  >
                    View roster
                    <ArrowRight />
                  </button>
                </>
              )}
              {index === 1 && d.roster && <Export />}
              {canEdit && index === 1 && d.roster && (
                <>
                  <button
                    className="heroghost"
                    onClick={() => act({ op: "generate" }, "Regenerate draft")}
                  >
                    <RefreshCw />
                    Regenerate
                  </button>
                  <button
                    className="herowhite"
                    disabled={status === "Finalised"}
                    onClick={() => act({ op: "finalise" }, "Finalise roster")}
                  >
                    <CheckCircle2 />
                    Finalise
                  </button>
                </>
              )}
              {index === 2 && (
                <button
                  className="herowhite"
                  onClick={() => act({ op: "validate" }, "Validate")}
                >
                  <ShieldCheck />
                  Recheck
                </button>
              )}
              {canEdit && index > 2 && (
                <button className="herowhite" onClick={() => edit(tab)}>
                  <Plus />
                  Add {labels[tab]}
                </button>
              )}
              {!canEdit && (
                <button className="herowhite" onClick={() => setAuthOpen(true)}>
                  <LogIn /> Sign in to edit
                </button>
              )}
            </div>
          </div>
        </div>
        {menu && (
          <button
            aria-label="Dismiss navigation"
            className="backdrop"
            onClick={() => toggle(false)}
          />
        )}
        <aside aria-label="Mobile navigation">
          <div className="drawerhead">
            <button className="logo" onClick={() => go("Overview")}>
              <span>
                <CalendarCheck2 />
              </span>
              RosterFlow
            </button>
            <button
              className="drawerclose"
              aria-label="Close navigation"
              onClick={() => toggle(false)}
            >
              <X />
            </button>
          </div>
          <nav>
            {pages.map((p, i) => {
              const Icon = icons[i];
              return (
                <div key={p}>
                  {(i === 0 || i === 3) && (
                    <h4>{i === 0 ? "Planning" : "Management"}</h4>
                  )}
                  <button
                    aria-current={p === page ? "page" : undefined}
                    onClick={() => go(p)}
                  >
                    <Icon />
                    {p}
                    {p === "Coverage" && d.metrics.conflicts > 0 && (
                      <b>{d.metrics.conflicts}</b>
                    )}
                  </button>
                </div>
              );
            })}
          </nav>
          <div className="sidefoot">
            {canEdit && (
              <button
                className="restore"
                onClick={() => {
                  toggle(false);
                  setAuditOpen(true);
                }}
              >
                <History />
                Activity log
              </button>
            )}
            {canEdit && (
              <button className="restore" onClick={signOut}>
                <LogOut /> Sign out
              </button>
            )}
            <button
              className="restore"
              onClick={() => {
                toggle(false);
                setAuthOpen(true);
              }}
            >
              <LogIn />
              {auth.signedIn ? "Switch manager" : "Sign in"}
            </button>
            <div className="user">
              <span>{initials}</span>
              <div>
                {displayName}
                <small>{displaySub}</small>
              </div>
            </div>
          </div>
        </aside>
        <div className="content" inert={navigating} aria-busy={navigating}>
          <main className={index === 0 ? "overmain" : ""}>
            {!editor && !review && !focus && warning}
            {!d.roster && (
              <div className="banner">
                <span>
                  Demand preview only.{" "}
                  {canEdit
                    ? "Generate this month to schedule duties."
                    : "Sign in to generate a roster."}
                </span>
                {canEdit && (
                  <button
                    className="primary"
                    onClick={() => act({ op: "generate" }, "Generate draft")}
                  >
                    Generate roster
                  </button>
                )}
              </div>
            )}
            <div key={page} className="pagepane">
              {children}
            </div>
            <div className="auditbar">
              {canEdit ? (
                <button
                  type="button"
                  className="text"
                  onClick={() => setAuditOpen(true)}
                >
                  <History size={14} />
                  {lastUpd
                    ? `Last updated by ${lastUpd.actor_name} · ${formatStamp(lastUpd.created_at)} · ${lastUpd.detail}`
                    : "No updates yet · View activity log"}
                </button>
              ) : (
                <>
                  <span className="viewmode">
                    <Eye size={14} /> View mode · Sample data
                  </span>
                  <span>
                    Last update ·{" "}
                    {lastUpd
                      ? formatStamp(lastUpd.created_at)
                      : "No updates yet"}
                  </span>
                  <button className="text" onClick={() => setAuthOpen(true)}>
                    Sign in
                  </button>
                </>
              )}
            </div>
          </main>
        </div>
      </div>
      {authOpen && (
        <AuthModal
          requireLogin={auth.requireLogin}
          allowPublicRegister={auth.allowPublicRegister ?? false}
          close={() => setAuthOpen(false)}
          onSuccess={sessionChanged}
        />
      )}
      {canEdit && auditOpen && <AuditModal close={() => setAuditOpen(false)} />}
      {focus && (
        <Modal
          title={
            focus.person
              ? name(r.people, focus.person) + " · " + dateLabel(focus.day)
              : "Service details"
          }
          close={close}
        >
          {!editor && !review && warning}
          {focus.person ? (
            <Day person={focus.person} day={focus.day} />
          ) : (
            block && <Details b={block} />
          )}
        </Modal>
      )}
      {canEdit && editor && (
        <Modal
          title={(editor.row ? "Edit " : "Add ") + labels[editor.table]}
          close={() => {
            open(undefined);
            fail("");
          }}
        >
          {!review && warning}
          <Form editor={editor} />
        </Modal>
      )}
      {canEdit && review && (
        <Modal
          title={review.title}
          close={() => {
            show(undefined);
            fail("");
          }}
        >
          {warning}
          {review.cmd.op === "finalise" ? (
            <p>
              Save a snapshot of {dateLabel(d.month, true)}? Future scheduling
              changes will open a revised draft.
            </p>
          ) : (
            review.preview && (
              <Preview preview={review.preview} cmd={review.cmd} />
            )
          )}
          <footer>
            <button
              onClick={() => {
                show(undefined);
                fail("");
              }}
            >
              Back
            </button>
            <button className="primary" disabled={busy} onClick={save}>
              {busy ? "Saving…" : "Confirm"}
            </button>
          </footer>
        </Modal>
      )}
      {busy && (
        <div className="busy" role="status">
          Updating…
        </div>
      )}
      {notice && (
        <button className="toast" onClick={() => tell("")}>
          <CheckCircle2 />
          {notice}
          <X />
        </button>
      )}
    </Workspace.Provider>
  );
}
function Preview({ preview: p, cmd }: { preview: Data; cmd: Command }) {
  const r = p.records;
  const renderChange = (c: Change) => {
    const timeChanged =
      c.before.start !== c.after.start || c.before.finish !== c.after.finish;
    const fmt = (x: Change["before"]) => {
      const base = x.open
        ? (x.assigned.map((id) => name(r.people, id)).join(", ") || "Nobody") +
          " (" +
          x.assigned.length +
          "/" +
          x.minimum +
          ")"
        : "Closed";
      const time = x.start && x.finish ? ` [${x.start}–${x.finish}]` : "";
      const warn = x.warnings?.length ? ` · ${x.warnings.length} warn` : "";
      const inv = x.invalid?.length ? ` · ${x.invalid.length} excluded` : "";
      return base + (timeChanged ? time : "") + warn + inv;
    };
    const worse = !c.before.blocking && !!c.after.blocking;
    const better = !!c.before.blocking && !c.after.blocking;
    return (
      <div
        key={c.day + c.service}
        className={"change" + (worse ? " badcard" : better ? " goodcard" : "")}
      >
        <div className="changetop">
          <strong>
            {dateLabel(c.day)} · {service(r, c.service)}
          </strong>
          {worse && <span className="badge blocking">Gap created</span>}
          {better && <span className="badge approved">Resolved</span>}
        </div>
        <div className="changediff">
          <span>{fmt(c.before)}</span>
          <ArrowRight size={13} />
          <strong>{fmt(c.after)}</strong>
        </div>
      </div>
    );
  };
  const previewSvcId =
    cmd.table === "services"
      ? cmd.id ||
        r.services.find(
          (s) =>
            s.brand === cmd.data?.brand &&
            s.process === cmd.data.process &&
            s.start === cmd.data.start &&
            s.finish === cmd.data.finish,
        )?.id
      : cmd.table === "rules"
        ? cmd.data?.service
        : cmd.table === "brands"
          ? r.services.find((s) => s.brand === cmd.id && s.inherit)?.id
          : undefined;
  const previewBlocks = previewSvcId
    ? p.blocks
        .filter((b) => b.service === previewSvcId)
        .filter((b) => (cmd.table === "rules" ? b.day === cmd.data?.day : true))
        .slice(0, 7)
    : cmd.table === "holidays" && cmd.data?.day
      ? p.blocks.filter((b) => b.day === cmd.data?.day).slice(0, 7)
      : [];
  return (
    <div className="preview">
      <p>
        {cmd.op === "generate"
          ? "Solver " + p.roster?.solver + " · Manual changes stay in place."
          : "Review the impact across your roster before saving."}
      </p>
      <div className="impactstrip">
        <div>
          <small>Covered</small>
          <strong>
            {p.metrics.covered}/{p.metrics.required}
          </strong>
        </div>
        <div className={p.metrics.missing > 0 ? "isbad" : ""}>
          <small>Missing</small>
          <strong>{p.metrics.missing}</strong>
        </div>
        <div className={p.metrics.conflicts > 0 ? "isbad" : ""}>
          <small>Blocking</small>
          <strong>{p.metrics.conflicts}</strong>
        </div>
        <div className={p.metrics.warnings > 0 ? "iswarn" : ""}>
          <small>Warnings</small>
          <strong>{p.metrics.warnings}</strong>
        </div>
      </div>
      {p.effects?.map((e) => (
        <div key={e.month} className="sectionbox">
          <div className="sectioncap">
            {dateLabel(e.month, true)} · {e.count} changed{" "}
            {e.count === 1 ? "block" : "blocks"} · {e.metrics.conflicts}{" "}
            conflicts
          </div>
          {e.changes.slice(0, 12).map(renderChange)}
          {e.count > 12 && (
            <details>
              <summary>View {e.count - 12} more changes</summary>
              {e.changes.slice(12).map(renderChange)}
            </details>
          )}
        </div>
      ))}
      {!p.effects?.length && (
        <div className="sectionbox">
          <p className="mutednote">No generated shifts change.</p>
        </div>
      )}
      {previewBlocks.length > 0 && (
        <div className="sectionbox">
          <div className="sectioncap">Calendar preview</div>
          <div className="pillrow">
            {previewBlocks.map((b) => (
              <span
                key={b.day + b.service}
                className={"badge " + (b.open ? "approved" : "rest")}
              >
                {dateLabel(b.day)}
                {cmd.table === "holidays"
                  ? " " + name(r.brands, b.brand)
                  : ""}{" "}
                · {b.open ? b.minimum + " req" : "closed"}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
