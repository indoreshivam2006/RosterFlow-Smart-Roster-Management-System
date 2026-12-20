import { useEffect, useState } from "react";
import { AuditItem, AuthState, authAction, fetchAudit, formatStamp } from "./client";
import { Modal, SlidingTrack } from "./shared";

export function AuthModal({
  close,
  onSuccess,
  allowPublicRegister = true,
}: {
  close: () => void;
  onSuccess: (state: AuthState) => void;
  requireLogin?: boolean;
  allowPublicRegister?: boolean;
}) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      const state = await authAction(
        mode,
        mode === "login" ? { email, password } : { name, email, password },
      );
      onSuccess(state);
      close();
    } catch (ex) {
      setErr((ex as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={mode === "login" ? "Manager sign in" : "Create manager account"}
      close={close}
    >
      {allowPublicRegister && (
        <SlidingTrack
          activeKey={mode}
          className="tabs"
          sliderClass="tabslider"
          durationMs={320}
        >
          <button
            type="button"
            className={mode === "login" ? "selected" : ""}
            onClick={() => {
              setMode("login");
              setErr("");
            }}
          >
            Sign in
          </button>
          <button
            type="button"
            className={mode === "register" ? "selected" : ""}
            onClick={() => {
              setMode("register");
              setErr("");
            }}
          >
            Create account
          </button>
        </SlidingTrack>
      )}
      <form onSubmit={submit}>
        {mode === "register" && allowPublicRegister && (
          <label>
            Full name
            <input
              required
              minLength={2}
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Priya Nair"
            />
          </label>
        )}
        <label>
          Work email
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="manager@example.com"
          />
        </label>
        <label>
          Password
          <input
            type="password"
            required
            minLength={mode === "register" ? 12 : 1}
            maxLength={128}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={
              mode === "register" ? "At least 12 characters" : "Enter password"
            }
          />
        </label>
        {err && (
          <p className="red" role="alert">
            {err}
          </p>
        )}
        <footer>
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button className="primary" type="submit" disabled={busy}>
            {busy
              ? "Please wait…"
              : mode === "login"
                ? "Sign in"
                : "Create & sign in"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}

export function AuditModal({ close }: { close: () => void }) {
  const [tab, setTab] = useState<"updates" | "logins">("updates");
  const [updates, setUpdates] = useState<AuditItem[]>([]);
  const [logins, setLogins] = useState<AuditItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  useEffect(() => {
    let active = true;
    fetchAudit()
      .then((res) => {
        if (!active) return;
        setUpdates(res.updates);
        setLogins(res.logins);
      })
      .catch((e) => {
        if (active) setErr((e as Error).message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const rows = tab === "updates" ? updates : logins;

  return (
    <Modal title="Manager activity & login log" close={close}>
      <SlidingTrack
        activeKey={tab}
        className="tabs"
        sliderClass="tabslider"
        durationMs={320}
      >
        <button
          type="button"
          className={tab === "updates" ? "selected" : ""}
          onClick={() => setTab("updates")}
        >
          Updates ({updates.length})
        </button>
        <button
          type="button"
          className={tab === "logins" ? "selected" : ""}
          onClick={() => setTab("logins")}
        >
          Logins ({logins.length})
        </button>
      </SlidingTrack>
      {loading ? (
        <p className="mutednote">Loading activity…</p>
      ) : err ? (
        <p className="red">{err}</p>
      ) : rows.length === 0 ? (
        <p className="mutednote">
          {tab === "updates"
            ? "No saved changes recorded yet."
            : "No manager sign-ins recorded yet."}
        </p>
      ) : (
        <div className="hollist">
          {rows.map((item) => (
            <div key={item.id} className="holrow">
              <div>
                <strong>{item.actor_name}</strong>
                <small>
                  {item.detail}
                  {item.month ? ` · ${item.month}` : ""}
                  {item.revision ? ` · Rev ${item.revision}` : ""}
                </small>
              </div>
              <div className="auditright">
                <span
                  className={
                    "badge " +
                    (item.kind === "login" || item.kind === "register"
                      ? "approved"
                      : item.kind === "logout"
                        ? "rest"
                        : "extra")
                  }
                >
                  {item.kind === "update" ? item.action : item.kind}
                </span>
                <small>{formatStamp(item.created_at)}</small>
              </div>
            </div>
          ))}
        </div>
      )}
      <footer>
        <button type="button" onClick={close}>
          Close
        </button>
      </footer>
    </Modal>
  );
}
