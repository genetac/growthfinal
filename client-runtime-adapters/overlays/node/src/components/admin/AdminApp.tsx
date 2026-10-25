"use client";

import { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { api, getToken, setToken } from "./ui";
import {ContentAreaTab} from "./ContentAreaTab";
import {DocumentList} from "./DocumentEditor";
import {VisualSiteEditor} from "./VisualSiteEditor";
import {BusinessTab} from "./BusinessTab";
import {HelpTab,MyAccountTab} from "./StaffHelpTabs";
import { StaffTab } from "./StaffTab";
import {MediaTab} from "./MediaTab";
import {LoyaltyTab,CrmTab} from "./EnterpriseTabs";
import { OrdersTab } from "./OrdersTab";
import { CustomersTab } from "./CustomersTab";
import { MenuTab } from "./MenuTab";
import { ContentTab } from "./ContentTab";
import { ThemeTab } from "./ThemeTab";
import { SettingsTab } from "./SettingsTab";
import { ArticlesTab } from "./ArticlesTab";
import { AdminLogin } from "./AdminLogin";
import { enablePush } from "./push-client";
import { PublishStatus } from "./PublishStatus";

// Kitchen display is code-split: its chunk (WebAudio ring, wake lock, timers)
// loads only when the "Skydelis" tab is opened.
const KitchenApp = dynamic(() => import("./KitchenApp"), {
  ssr: false,
  loading: () => <p style={{ padding: 24, color: "#8a7f6d" }}>Kraunamas virtuvės skydelis…</p>,
});

interface Overview {
  stats: {
    unread: number;
    activeCount: number;
    todayCount: number;
    upcomingReservations: number;
    openPickups: number;
    revenueToday: number;
  };
  latest: {
    id: string;
    number: string;
    type: string;
    status: string;
    statusLabel: string;
    customerName: string;
    total: number;
    when: string;
    isRead: boolean;
    createdAt: string;
  }[];
}

type Role = "owner" | "editor" | "kitchen";
type NavItem = { id: string; label: string; icon: string; roles: Role[]; hint: string; need?: string };
/** Left sidebar: few top-level places; each one groups its parts as tabs (like Nustatymai). */
const NAV: (NavItem | "sep")[] = [
  { id: "overview", label: "Pradžia", icon: "◉", roles: ["owner"], hint: "Šiandienos apžvalga" },
  { id: "kitchen", label: "Skydelis", icon: "🔥", roles: ["owner", "kitchen", "editor"], need: "orders", hint: "Gyvi užsakymai, rezervacijos, atsiėmimai ir istorija – vienoje vietoje" },
  { id: "content", label: "Išplėstinis turinys", icon: "▦", roles: ["owner", "editor", "kitchen"], need: "content", hint: "Visi puslapiai, straipsniai, navigacija, renginiai, nuotraukos ir išvaizda" },
  { id: "visual", label: "Vaizdinis redaktorius", icon: "✎", roles: ["owner", "editor", "kitchen"], need: "content", hint: "Redaguokite bet kurį puslapį tiesiai svetainės vaizde" },
  { id: "menu", label: "Meniu", icon: "🍽", roles: ["owner", "editor", "kitchen"], need: "menu", hint: "Patiekalai, kainos, kategorijos" },
  { id: "loyalty", label: "Klientai ir lojalumas", icon: "♡", roles: ["owner", "editor", "kitchen"], need: "customers", hint: "Klientų kortelės (CRM), lojalumo programa ir kvietimai sugrįžti" },
  "sep",
  { id: "staff", label: "Darbuotojai", icon: "♙", roles: ["owner"], hint: "Darbuotojų prisijungimai ir teisės" },
  { id: "settings", label: "Nustatymai", icon: "⚙", roles: ["owner"], hint: "Restoranas, darbo laikas, el. paštas, mokėjimai, saugumas" },
  { id: "help", label: "Pagalba", icon: "?", roles: ["owner", "editor", "kitchen"], hint: "Klausimai ir pranešimai apie klaidas" },
  { id: "account", label: "Mano paskyra", icon: "◎", roles: ["owner", "editor", "kitchen"], hint: "Slaptažodis ir prisijungimas" },
];
/** Old ?tab= links (PWA shortcuts, bookmarks) → new place + inner tab. */
const LEGACY: Record<string, [string, string?]> = {
  orders: ["kitchen", "reservation"], reservations: ["kitchen", "reservation"], pickups: ["kitchen", "pickup"], history: ["kitchen", "history"], pages: ["content", "pages"], articles: ["content", "articles"], theme: ["content", "theme"],
  media: ["content", "media"], events: ["content", "events"], navigation: ["content", "navigation"], business: ["content", "business"],
};
const CONTENT_TABS: { id: string; label: string; owner?: boolean }[] = [
  { id: "home", label: "Pagrindinio puslapio tekstai" },
  { id: "pages", label: "Puslapiai" },
  { id: "articles", label: "Straipsniai" },
  { id: "navigation", label: "Navigacija" },
  { id: "events", label: "Renginiai" },
  { id: "business", label: "Bendra informacija", owner: true },
  { id: "media", label: "Mediateka" },
  { id: "theme", label: "Išvaizda" },
];

/**
 * Client-side gate: the server renders `initialAuthed` from the cookie, but in
 * cookie-blocked contexts (preview iframes) we re-check via the localStorage
 * token before falling back to the login screen.
 */
export function AdminGate({ initialAuthed, initialMustChange=false }: { initialAuthed: boolean; initialMustChange?:boolean }) {
  const [state, setState] = useState<"checking" | "in" | "out" | "must-change">(
    initialMustChange ? "must-change" : initialAuthed ? "in" : "checking"
  );

  useEffect(() => {
    if (state !== "checking") return;
    let alive = true;
    // Deferred: avoids synchronous setState within the effect body.
    const t = setTimeout(() => {
      const tok = getToken();
      // Plain fetch on purpose: api() reloads the page on 401, which would loop here.
      fetch("/api/admin/session", { headers: tok?{ "x-admin-token": tok }:{} })
        .then((r) => (r.ok ? r.json() : { authenticated: false }))
        .then((r: { authenticated: boolean; mustChangePassword?: boolean }) => {
          if (!alive) return;
          if (r.mustChangePassword) setState("must-change");
          else setState(r.authenticated ? "in" : "out");
        })
        .catch(() => alive && setState("out"));
    }, 0);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [state]);

  if (state === "in") return <AdminApp />;
  if (state === "must-change") return <ForcedPasswordChange onDone={() => setState("checking")} />;
  if (state === "checking") {
    return (
      <div className="adm-login-wrap">
        <p className="adm-hint">Jungiamasi...</p>
      </div>
    );
  }
  return <AdminLogin />;
}

/** Shown while the factory default password is still in use — blocks the panel. */
function ForcedPasswordChange({ onDone }: { onDone: () => void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (next.length < 12) {
      setError("Naujas slaptažodis per trumpas (min. 12 simbolių).");
      return;
    }
    if (next !== confirm) {
      setError("Slaptažodžiai nesutampa.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: "password", current, next }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || "Klaida");
        return;
      }
      onDone();
    } catch {
      setError("Serverio klaida");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="adm-login-wrap">
      <form className="adm-login" onSubmit={submit}>
        <div className="adm-login-brand">
          <span>✦</span>
          <strong>Alma Chaab</strong>
          <small>Saugumas</small>
        </div>
        <p className="adm-hint">
          Naudojamas numatytasis slaptažodis. Nustatykite naują — kitos valdymo funkcijos atsidarys po pakeitimo.
        </p>
        <label>
          <span>Dabartinis slaptažodis</span>
          <input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" />
        </label>
        <label>
          <span>Naujas slaptažodis</span>
          <input type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" />
        </label>
        <label>
          <span>Pakartokite naują slaptažodį</span>
          <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
        </label>
        {error && <div className="adm-login-error">{error}</div>}
        <button type="submit" disabled={busy || !current || !next}>
          {busy ? "Išsaugoma..." : "Nustatyti naują slaptažodį"}
        </button>
      </form>
    </div>
  );
}

export function AdminApp() {
  const [tab, setTab] = useState("overview");
  const [sub, setSub] = useState("");
  const [nav, setNav] = useState(0);
  const [profile, setProfile] = useState<any>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [focus, setFocus] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [overview, setOverview] = useState<Overview | null>(null);

  const role: Role = profile?.role === "kitchen" ? "kitchen" : profile?.role === "editor" ? "editor" : "owner";
  const access: string[] = Array.isArray(profile?.access) ? profile.access : [];
  const allowed = (n: NavItem) => n.roles.includes(role) && (role === "owner" || !n.need || access.includes(n.need));
  const items = NAV.filter((n): n is NavItem => n !== "sep" && allowed(n));

  useEffect(() => {
    api<any>("/api/admin/session").then((p) => {
      setProfile(p);
      const r: Role = p.role === "kitchen" ? "kitchen" : p.role === "editor" ? "editor" : "owner";
      const acc: string[] = Array.isArray(p.access) ? p.access : [];
      const can = (n: NavItem) => n.roles.includes(r) && (r === "owner" || !n.need || acc.includes(n.need));
      const q = new URLSearchParams(window.location.search);
      let want = q.get("tab") || "";
      let inner = q.get("sub") || "";
      if (LEGACY[want]) [want, inner = ""] = [LEGACY[want][0], LEGACY[want][1] || ""];
      const ok = NAV.some((n) => n !== "sep" && n.id === want && can(n));
      const first = NAV.find((n): n is NavItem => n !== "sep" && can(n));
      setTab(ok ? want : first?.id || "account");
      setSub(ok ? inner : "");
      try {
        setCollapsed(localStorage.getItem("adm-side") === "mini");
      } catch {}
    });
  }, []);

  const loadOverview = useCallback(async () => {
    try {
      setOverview(await api<Overview>("/api/admin/overview"));
    } catch {
      // ignore
    }
  }, []);
  useEffect(() => {
    if (profile?.role !== "owner") return;
    const t0 = setTimeout(loadOverview, 0);
    const t = setInterval(loadOverview, 20000);
    return () => {
      clearTimeout(t0);
      clearInterval(t);
    };
  }, [loadOverview, profile]);

  // PWA service worker registration
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);

  const go = (id: string, inner = "") => {
    if (!window.dispatchEvent(new Event("admin-before-navigate", { cancelable: true }))) return;
    setTab(id);
    setSub(inner);
    setNav((n) => n + 1);
    setDrawer(false);
    if (id !== "visual") setFocus(false);
    try {
      const u = new URL(window.location.href);
      u.searchParams.set("tab", id);
      if (inner) u.searchParams.set("sub", inner);
      else u.searchParams.delete("sub");
      window.history.replaceState(null, "", u);
    } catch {}
  };
  // Visual editor → "open the exact settings": admin-go {tab, sub, section}
  useEffect(() => {
    const onGo = (e: Event) => {
      const d = (e as CustomEvent<{ tab: string; sub?: string; section?: string }>).detail;
      if (!d?.tab) return;
      try {
        const u = new URL(window.location.href);
        if (d.section) u.searchParams.set("section", d.section);
        else u.searchParams.delete("section");
        window.history.replaceState(null, "", u);
      } catch {}
      go(d.tab, d.sub || "");
    };
    window.addEventListener("admin-go", onGo);
    return () => window.removeEventListener("admin-go", onGo);
  });

  const toggleSide = () => {
    setCollapsed((c) => {
      try {
        localStorage.setItem("adm-side", c ? "full" : "mini");
      } catch {}
      return !c;
    });
  };

  async function logout() {
    setToken("");
    await api("/api/admin/logout", { method: "POST" });
    window.location.reload();
  }

  if (!profile) return <p className="adm-hint">Kraunamos paskyros teisės…</p>;
  const current = items.find((i) => i.id === tab);
  const unread = overview?.stats.unread || 0;

  return (
    <div className={`adm-root adm-v2${collapsed || tab === "visual" ? " side-mini" : ""}${focus ? " focus-mode" : ""}${drawer ? " drawer-open" : ""}`}>
      <aside className="adm-side" aria-label="Administravimo skiltys">
        <div className="adm-side-brand">
          <span className="adm-brand-mark">✦</span>
          <div className="adm-side-label">
            <strong>Alma Chaab</strong>
            <small>Valdymo sistema</small>
          </div>
        </div>
        <nav className="adm-side-nav">
          {NAV.map((n, i) =>
            n === "sep" ? (
              <hr key={`sep-${i}`} />
            ) : allowed(n) ? (
              <button key={n.id} className={tab === n.id ? "active" : ""} title={n.label} aria-current={tab === n.id ? "page" : undefined} onClick={() => go(n.id)}>
                <span className="adm-side-icon" aria-hidden="true">{n.icon}</span>
                <span className="adm-side-label">{n.label}</span>
                {n.id === "kitchen" && unread > 0 && <b className="adm-side-badge">{unread}</b>}
              </button>
            ) : null
          )}
        </nav>
        <div className="adm-side-foot">
          <a href="/" target="_blank" rel="noopener" title="Atidaryti svetainę">
            <span className="adm-side-icon" aria-hidden="true">↗</span>
            <span className="adm-side-label">Svetainė</span>
          </a>
          <button onClick={logout} title="Atsijungti">
            <span className="adm-side-icon" aria-hidden="true">⎋</span>
            <span className="adm-side-label">Atsijungti</span>
          </button>
          <button className="adm-side-toggle" onClick={toggleSide} title={collapsed ? "Išskleisti meniu" : "Suskleisti meniu"} aria-label={collapsed ? "Išskleisti meniu" : "Suskleisti meniu"}>
            <span className="adm-side-icon" aria-hidden="true">{collapsed ? "»" : "«"}</span>
            <span className="adm-side-label">Suskleisti</span>
          </button>
        </div>
      </aside>
      {drawer && <div className="adm-drawer-backdrop" onClick={() => setDrawer(false)} aria-hidden="true" />}

      <div className="adm-body">
        <header className="adm-topbar">
          <button className="adm-burger" onClick={() => setDrawer((d) => !d)} aria-label="Meniu" aria-expanded={drawer}>
            ☰
          </button>
          <div className="adm-topbar-title">
            <h1>{current?.label || "Valdymas"}</h1>
            {current?.hint && <small>{current.hint}</small>}
          </div>
          <div className="adm-topbar-actions">
            <PublishStatus />
            {tab === "visual" && (
              <button className="adm-focus-btn" onClick={() => setFocus((f) => !f)} aria-pressed={focus}>
                {focus ? "⤡ Išeiti iš viso ekrano" : "⤢ Visas ekranas"}
              </button>
            )}
          </div>
        </header>
        {focus && (
          <button className="adm-focus-exit" onClick={() => setFocus(false)}>
            ⤡ Išeiti iš viso ekrano
          </button>
        )}

        {(role === "owner" || access.includes("orders")) && tab !== "visual" && <PushBanner />}

        <main className={`adm-main${tab === "visual" ? " adm-main-wide" : ""}`}>
          {tab === "overview" && <OverviewTab overview={overview} onGo={go} />}
          {tab === "kitchen" && <SkydelisHub key={nav} initial={sub} owner={role === "owner"} access={access} />}
          {tab === "content" && <ContentHub key={nav} initial={sub} owner={role === "owner"} onVisual={() => go("visual")} />}
          {tab === "visual" && <VisualSiteEditor />}
          {tab === "menu" && <MenuTab />}
          {tab === "loyalty" && <LoyaltyHub owner={role === "owner"} />}
          {tab === "staff" && <StaffTab />}
          {tab === "settings" && <SettingsTab key={nav} />}
          {tab === "help" && <HelpTab />}
          {tab === "account" && <MyAccountTab owner={role === "owner"} />}
        </main>
      </div>
    </div>
  );
}

/** One row of category tabs — the same pattern as Nustatymai. */
export function SubTabs({ tabs, value, onChange }: { tabs: { id: string; label: string }[]; value: string; onChange: (id: string) => void }) {
  return (
    <div className="adm-subtabs" role="tablist">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={value === t.id} className={value === t.id ? "active" : ""} onClick={() => onChange(t.id)}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Skydelis — one place for everything about orders: the live kitchen board
 * (same mini app as /virtuve), reservations, pick-ups and the history of
 * finished orders. What staff see follows their rights in Darbuotojai.
 */
function SkydelisHub({ initial, owner, access }: { initial: string; owner: boolean; access: string[] }) {
  const history = owner || access.includes("history");
  const tabs = [
    { id: "live", label: "🔥 Gyvai" },
    { id: "reservation", label: "📋 Rezervacijos" },
    { id: "pickup", label: "🥡 Atsiėmimai" },
    ...(history ? [{ id: "history", label: "🗂 Istorija" }] : []),
  ];
  const [t, setT] = useState(tabs.some((x) => x.id === initial) ? initial : "live");
  const canCustomers = owner || access.includes("customers");
  return (
    <div className="adm-tab">
      <SubTabs tabs={tabs} value={t} onChange={setT} />
      <p><a href="/delivery-review.html" target="_blank" rel="noopener noreferrer">Delivery review ↗</a></p>
      {t === "live" && <KitchenApp embedded />}
      {(t === "reservation" || t === "pickup") && <OrdersTab key={t} type={t} canCustomers={canCustomers} />}
      {t === "history" && <OrdersTab key="history" type="all" history canCustomers={canCustomers} />}
    </div>
  );
}

/** Everything about the website's content in one place. */
function ContentHub({ initial, owner, onVisual }: { initial: string; owner: boolean; onVisual: () => void }) {
  const tabs = CONTENT_TABS.filter((t) => owner || !t.owner);
  const [t, setT] = useState(tabs.some((x) => x.id === initial) ? initial : "home");
  const change = (id: string) => {
    if (window.dispatchEvent(new Event("admin-before-navigate", { cancelable: true }))) setT(id);
  };
  return (
    <div className="adm-tab">
      <SubTabs tabs={tabs} value={t} onChange={change} />
      {t === "home" && <ContentTab />}
      {t === "pages" && <DocumentList kind="page" onHome={onVisual} />}
      {t === "articles" && <ArticlesTab />}
      {t === "navigation" && <ContentAreaTab area="navigation" />}
      {t === "events" && <ContentAreaTab area="events" />}
      {t === "business" && owner && <BusinessTab />}
      {t === "media" && <MediaTab />}
      {t === "theme" && <ThemeTab />}
    </div>
  );
}

function LoyaltyHub({ owner }: { owner: boolean }) {
  const [t, setT] = useState("customers");
  if (!owner) return <CustomersTab />;
  return (
    <div className="adm-tab">
      <SubTabs
        tabs={[
          { id: "customers", label: "Klientai (CRM)" },
          { id: "loyalty", label: "Lojalumo programa" },
          { id: "crm", label: "Kvietimai sugrįžti (CRM)" },
        ]}
        value={t}
        onChange={setT}
      />
      {t !== "customers" && <p className="adm-note">Bandomoji programa: prieš įjungdami sutarkite taisykles, atlygius ir sutikimus. Reklaminių laiškų siuntimas turi būti patikrintas atskirai.</p>}
      {t === "customers" ? <CustomersTab /> : t === "loyalty" ? <LoyaltyTab /> : <CrmTab />}
    </div>
  );
}

/**
 * One-tap banner: shown until the owner has granted (or blocked) notification
 * permission in this browser. Once granted, setup lives in Nustatymai → Pranešimai.
 */
function PushBanner() {
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    const t = setTimeout(() => {
      if ("Notification" in window && Notification.permission === "default") setVisible(true);
    }, 1200); // wait a beat so the permission prompt never fights the first paint
    return () => clearTimeout(t);
  }, []);

  if (!visible) return null;

  async function onEnable() {
    setBusy(true);
    const r = await enablePush();
    setMsg(r.ok ? "" : r.error || "Klaida");
    if (r.ok) setVisible(false);
    setBusy(false);
  }

  return (
    <div className="adm-note adm-push-banner" style={{ margin: "0 0 4px", display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
      <span>🔔 Įjunkite pranešimus — gaukite naujus užsakymus iškart kaip įspėjimą ekrane.</span>
      <button className="primary" disabled={busy} onClick={onEnable}>
        {busy ? "..." : "Įjungti"}
      </button>
      <button onClick={() => setVisible(false)}>Ne dabar</button>
      {msg && <small style={{ width: "100%" }}>{msg}</small>}
    </div>
  );
}

function OverviewTab({ overview, onGo }: { overview: Overview | null; onGo: (t: string, sub?: string) => void }) {
  const s = overview?.stats;
  return (
    <div className="adm-tab">
      <div className="adm-stats">
        <button className="adm-stat accent" onClick={() => onGo("kitchen", "live")}>
          <b>{s?.unread ?? "—"}</b>
          <span>Nauji / neperskaityti</span>
        </button>
        <button className="adm-stat" onClick={() => onGo("kitchen", "pickup")}>
          <b>{s?.openPickups ?? "—"}</b>
          <span>Atsiėmimo užsakymai</span>
        </button>
        <button className="adm-stat" onClick={() => onGo("kitchen", "reservation")}>
          <b>{s?.upcomingReservations ?? "—"}</b>
          <span>Rezervacijos</span>
        </button>
        <button className="adm-stat" onClick={() => onGo("kitchen", "today")}>
          <b>{s?.todayCount ?? "—"}</b>
          <span>Šiandien iš viso</span>
        </button>
      </div>

      <div className="adm-card">
        <div className="adm-card-head">
          <h3>Paskutiniai įrašai</h3>
        </div>
        {!overview ? (
          <p className="adm-hint">Kraunama...</p>
        ) : overview.latest.length === 0 ? (
          <p className="adm-hint">Kol kas nėra užsakymų ar rezervacijų.</p>
        ) : (
          <div className="adm-list">
            {overview.latest.map((o) => (
              <div key={o.id} className={`adm-row static ${o.isRead ? "" : "unread"}`}>
                <div className="adm-row-top">
                  <strong>#{o.number}</strong>
                  <span className={`badge st-${o.status}`}>{o.statusLabel}</span>
                </div>
                <div className="adm-row-mid">
                  <span>{o.customerName}</span>
                  <b>{o.total > 0 ? o.total.toFixed(2).replace(".", ",") + " €" : ""}</b>
                </div>
                <div className="adm-row-sub">
                  {o.type === "pickup" ? "Atsiėmimas" : "Rezervacija"} · {o.when}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="adm-card">
        <div className="adm-card-head">
          <h3>Telefonu naudojimasis</h3>
        </div>
        <p className="adm-hint">
          Šį puslapį galite įsidėti kaip programėlę: <b>iPhone</b> — Safari → Pasidalinti → „Į pradžios ekraną“; <b>Android</b> — Chrome → meniu → „Įdiegti
          programėlę“. Sistema atsidarys be naršyklės juostų, kaip programa, ir rodys naujų užsakymų skaičių prie ikonos puslapyje.
        </p>
      </div>
    </div>
  );
}
