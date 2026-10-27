"use client";

import { useCallback, useEffect, useState } from "react";
import { api, Field, Card, Switch } from "./ui";
import { useLoadEffect, useClientValue } from "@/hooks/use-load-effect";
import "./engagement.css";

/* ------------------------------------------------------------------ */
/* Filialai — multi-branch locations                                   */
/* ------------------------------------------------------------------ */

interface LocationRow {
  id: string;
  name: string;
  address: string;
  phone: string;
  isActive: boolean;
  isDefault: boolean;
  taxRate: number | null;
  deliveryFee: number | null;
  sortOrder: number;
  _count?: { orders: number };
}

export function LocationsTab() {
  const [locations, setLocations] = useState<LocationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Partial<LocationRow> | null>(null);
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api<{ locations: LocationRow[] }>("/api/admin/locations");
      setLocations(r.locations);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Klaida");
    } finally {
      setLoading(false);
    }
  }, []);

  useLoadEffect(load);

  async function toggleActive(loc: LocationRow) {
    await api("/api/admin/locations", { method: "PUT", body: JSON.stringify({ ...loc, isActive: !loc.isActive }) });
    load();
  }

  async function makeDefault(loc: LocationRow) {
    await api("/api/admin/locations", { method: "PUT", body: JSON.stringify({ ...loc, isDefault: true }) });
    load();
  }

  async function remove(loc: LocationRow) {
    if (!confirm(`Ištrinti filialą „${loc.name}“? Užsakymų istorija liks išsaugota.`)) return;
    await api(`/api/admin/locations?id=${loc.id}`, { method: "DELETE" });
    load();
  }

  return (
    <>
      <Card title="Filialai (adresai)">
        <p className="adm-hint">
          Kiekvienas filialas gali turėti savo PVM tarifą ir pristatymo mokestį (tuščia — naudojami bendri „Mokėjimai ir parduotuvė“ nustatymai).
          Pažymėtas <b>Pagrindinis</b> filialas aptarnauja naujus užsakymus ir rodomas svečiams.
        </p>
        <div className="adm-toolbar">
          <button className="primary" onClick={() => setEditing({ name: "", isActive: true })}>
            ＋ Naujas filialas
          </button>
        </div>
        {loading ? (
          <p className="adm-hint">Kraunama...</p>
        ) : locations.length === 0 ? (
          <p className="adm-hint">Kol kas nėra filialų.</p>
        ) : (
          <div className="adm-list">
            {locations.map((loc) => (
              <div key={loc.id} className={`adm-menuitem ${loc.isActive ? "" : "inactive"}`}>
                <div className="adm-menuitem-info">
                  <strong>
                    {loc.name} {loc.isDefault && <em className="adm-stockcount">· pagrindinis</em>}{" "}
                    {!loc.isActive && <em className="adm-soldout-badge">neaktyvus</em>}
                  </strong>
                  <span>
                    {loc.address || "be adreso"}
                    {loc.taxRate !== null ? ` · PVM ${loc.taxRate}%` : " · PVM pagal bendrus"}
                    {loc.deliveryFee !== null ? ` · pristatymas ${loc.deliveryFee.toFixed(2)} €` : ""}
                    {loc._count?.orders ? ` · ${loc._count.orders} užsakymų` : ""}
                  </span>
                </div>
                <div className="adm-rowbtns">
                  {!loc.isDefault && (
                    <button title="Padaryti pagrindiniu" onClick={() => makeDefault(loc)}>
                      Pagrindinis
                    </button>
                  )}
                  <button onClick={() => toggleActive(loc)}>{loc.isActive ? "Sustabdyti" : "Aktyvuoti"}</button>
                  <button className="primary" onClick={() => setEditing(loc)}>
                    Keisti
                  </button>
                  <button className="danger" onClick={() => remove(loc)}>
                    ×
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
        {msg && <div className="adm-note">{msg}</div>}
      </Card>
      {editing && <LocationDialog loc={editing} onClose={() => setEditing(null)} onSaved={load} />}
    </>
  );
}

function LocationDialog({ loc, onClose, onSaved }: { loc: Partial<LocationRow>; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(loc.name || "");
  const [address, setAddress] = useState(loc.address || "");
  const [phone, setPhone] = useState(loc.phone || "");
  const [taxRate, setTaxRate] = useState(loc.taxRate === null || loc.taxRate === undefined ? "" : String(loc.taxRate));
  const [deliveryFee, setDeliveryFee] = useState(loc.deliveryFee === null || loc.deliveryFee === undefined ? "" : String(loc.deliveryFee));
  const [isActive, setIsActive] = useState(loc.isActive ?? true);
  const [isDefault, setIsDefault] = useState(loc.isDefault ?? false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  async function save() {
    setSaving(true);
    setErr("");
    try {
      const body = {
        id: loc.id || "",
        name,
        address,
        phone,
        taxRate: taxRate === "" ? null : Number(taxRate),
        deliveryFee: deliveryFee === "" ? null : Number(deliveryFee),
        isActive,
        isDefault,
      };
      if (loc.id) {
        await api("/api/admin/locations", { method: "PUT", body: JSON.stringify(body) });
      } else {
        await api("/api/admin/locations", { method: "POST", body: JSON.stringify(body) });
      }
      onSaved();
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Klaida");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="adm-dialog-backdrop" onClick={onClose}>
      <div className="adm-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="adm-dialog-head">
          <h4>{loc.id ? "Filialo redagavimas" : "Naujas filialas"}</h4>
          <button onClick={onClose}>×</button>
        </div>
        <Field label="Pavadinimas">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Alma Chaab — Kėdainiai" />
        </Field>
        <Field label="Adresas">
          <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Didžioji g. 25, Kėdainiai" />
        </Field>
        <Field label="Telefonas">
          <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+370..." />
        </Field>
        <Field label="PVM tarifas (%)" hint="Palikite tuščią, jei taikomas bendras tarifas iš Mokėjimų nustatymų.">
          <input type="number" step="0.1" min="0" max="100" value={taxRate} placeholder="Pagal bendrus" onChange={(e) => setTaxRate(e.target.value)} />
        </Field>
        <Field label="Pristatymo mokestis (€)" hint="Palikite tuščią, jei taikomas bendras mokestis.">
          <input
            type="number"
            step="0.5"
            min="0"
            value={deliveryFee}
            placeholder="Pagal bendrus"
            onChange={(e) => setDeliveryFee(e.target.value)}
          />
        </Field>
        <Switch checked={isActive} onChange={setIsActive} label={isActive ? "Aktyvus" : "Sustabdytas"} />
        <Switch checked={isDefault} onChange={setIsDefault} label="Pagrindinis filialas (naujiems užsakymams)" />
        {err && <div className="adm-note">{err}</div>}
        <button className="primary" disabled={saving || name.trim().length < 2} onClick={save}>
          {saving ? "Išsaugoma..." : "Išsaugoti"}
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Lojaluma — points program + rewards catalog                         */
/* ------------------------------------------------------------------ */

type Kind = "purchase" | "booking" | "visit" | "job" | "membership" | "referral";
type Rule = { enabled: boolean; pointsPerUnit: number; pointsFlat: number; stamps: number };
interface LoyaltyConfigView {
  enabled: boolean;
  businessType: string;
  language: "lt" | "en";
  programName: string;
  pointsLabel: string;
  stampLabel: string;
  stampGoal: number;
  welcomeBonus: number;
  voucherPrefix: string;
  rules: Record<Kind, Rule>;
  segments: { regularCount: number; atRiskDays: number; lapsedDays: number };
  winback: { title: string; message: string };
  pointsPerEuro: number;
}
interface RewardRow {
  id: string;
  name: string;
  description: string;
  pointsCost: number;
  active: boolean;
}
interface RecentTx {
  id: string;
  type: string;
  points: number;
  note: string;
  createdAt: string;
  profile: { user: { name: string; email: string } };
}
interface LoyaltyPayload {
  config: LoyaltyConfigView;
  businessTypes: { id: string; label: string; note: string }[];
  activityKinds: { id: Kind; label: string }[];
  rewards: RewardRow[];
  stats: { profileCount: number; openVouchers: number };
  recent: RecentTx[];
  owner: boolean;
}
const when = (iso: string) => new Date(iso).toLocaleString("lt-LT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/**
 * Loyalty for any business: choose the business type, then tune what earns
 * points and stamps (purchases, bookings, visits, jobs, memberships, referrals).
 */
export function LoyaltyTab() {
  const [data, setData] = useState<LoyaltyPayload | null>(null);
  const [cfg, setCfg] = useState<LoyaltyConfigView | null>(null);
  const [editing, setEditing] = useState<Partial<RewardRow> | null>(null);
  const [voucher, setVoucher] = useState("");
  const [voucherMsg, setVoucherMsg] = useState("");
  const [msg, setMsg] = useState("");
  const [type, setType] = useState("");

  const load = useCallback(() => {
    api<LoyaltyPayload>("/api/admin/loyalty")
      .then((r) => {
        setData(r);
        setCfg(r.config);
        setType(r.config.businessType);
      })
      .catch((e) => setMsg(e instanceof Error ? e.message : "Klaida"));
  }, []);
  useLoadEffect(load);

  async function save(next: LoyaltyConfigView) {
    try {
      const r = await api<{ config: LoyaltyConfigView }>("/api/admin/loyalty", { method: "PUT", body: JSON.stringify({ value: next }) });
      setCfg(r.config);
      setMsg("✓ Išsaugota");
      setTimeout(() => setMsg(""), 2500);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Klaida");
    }
  }
  async function applyPreset() {
    if (!cfg || !confirm("Pakeisti taškų taisykles ir segmentų ribas pagal pasirinktą veiklos tipą? Pavadinimai, prizai ir įjungimo būsena išliks.")) return;
    try {
      const r = await api<LoyaltyPayload>("/api/admin/loyalty", { method: "PUT", body: JSON.stringify({ applyPreset: type, language: cfg.language }) });
      setCfg(r.config);
      setData((d) => (d ? { ...d, config: r.config, businessTypes: r.businessTypes, activityKinds: r.activityKinds } : d));
      setMsg("✓ Pritaikytos veiklos tipo taisyklės");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Klaida");
    }
  }
  async function checkVoucher() {
    setVoucherMsg("");
    if (!voucher.trim()) return;
    try {
      await api("/api/admin/loyalty", { method: "POST", body: JSON.stringify({ action: "useVoucher", code: voucher.trim() }) });
      setVoucherMsg("✓ Kuponas panaudotas — prizas išduotas.");
      setVoucher("");
    } catch (e) {
      setVoucherMsg(e instanceof Error ? e.message : "Klaida");
    }
  }

  if (!cfg || !data) return <p className="adm-hint">{msg || "Kraunama..."}</p>;
  const owner = data.owner;
  const setRule = (k: Kind, patch: Partial<Rule>) => setCfg({ ...cfg, rules: { ...cfg.rules, [k]: { ...cfg.rules[k], ...patch } } });
  const chosen = data.businessTypes.find((t) => t.id === type);
  const num = (v: string) => (v === "" ? 0 : Number(v));

  return (
    <>
      <Card title={cfg.programName} actions={msg ? <span className="adm-hint">{msg}</span> : undefined}>
        {!owner && <p className="adm-hint">Nustatymus keisti gali tik savininkas. Apsilankymus ir pirkimus galite registruoti skiltyje „Klientai“.</p>}
        <Switch checked={cfg.enabled} onChange={(v) => owner && save({ ...cfg, enabled: v })} label={cfg.enabled ? `Įjungta — klientai renka ${cfg.pointsLabel}` : "Išjungta — taškai neskiriami"} />
        <div className="loy-type">
          <Field label="Veiklos tipas" hint="Pradinės taisyklės pagal veiklą. Jas galima keisti žemiau.">
            <select value={type} disabled={!owner} onChange={(e) => setType(e.target.value)}>
              {data.businessTypes.map((t) => (
                <option key={t.id} value={t.id}>{t.label}</option>
              ))}
            </select>
          </Field>
          <Field label="Programos kalba" hint="Klientų kortelės ir pranešimų kalba.">
            <select value={cfg.language} disabled={!owner} onChange={(e) => save({ ...cfg, language: e.target.value as "lt" | "en" })}>
              <option value="lt">Lietuvių</option>
              <option value="en">English</option>
            </select>
          </Field>
          {owner && (
            <button className="primary" disabled={type === cfg.businessType && !chosen?.note} onClick={applyPreset}>
              Pritaikyti veiklos taisykles
            </button>
          )}
        </div>
        {chosen?.note && <div className="adm-note">{chosen.note}</div>}
        <div className="loy-grid">
          <Field label="Programos pavadinimas">
            <input value={cfg.programName} disabled={!owner} maxLength={60} onChange={(e) => setCfg({ ...cfg, programName: e.target.value })} onBlur={() => save(cfg)} />
          </Field>
          <Field label="Taškų pavadinimas" hint="Pvz. taškai, žvaigždutės, kreditai.">
            <input value={cfg.pointsLabel} disabled={!owner} maxLength={24} onChange={(e) => setCfg({ ...cfg, pointsLabel: e.target.value })} onBlur={() => save(cfg)} />
          </Field>
          <Field label="Spaudo pavadinimas" hint="Pvz. spaudas, apsilankymas, kava.">
            <input value={cfg.stampLabel} disabled={!owner} maxLength={24} onChange={(e) => setCfg({ ...cfg, stampLabel: e.target.value })} onBlur={() => save(cfg)} />
          </Field>
          <Field label="Kortelės tikslas" hint="Kiek spaudų iki dovanos. Pilna kortelė prasideda iš naujo.">
            <input type="number" min="1" max="100" disabled={!owner} value={cfg.stampGoal} onChange={(e) => setCfg({ ...cfg, stampGoal: num(e.target.value) })} onBlur={() => save(cfg)} />
          </Field>
          <Field label="Sveikinimo dovana" hint="Taškai už paskyros sukūrimą. 0 = išjungta.">
            <input type="number" min="0" max="10000" disabled={!owner} value={cfg.welcomeBonus} onChange={(e) => setCfg({ ...cfg, welcomeBonus: num(e.target.value) })} onBlur={() => save(cfg)} />
          </Field>
          <Field label="Kuponų kodo pradžia" hint="2–8 raidės ar skaičiai. Tuščia — iš verslo pavadinimo.">
            <input value={cfg.voucherPrefix === "REWARD" ? "" : cfg.voucherPrefix} disabled={!owner} maxLength={8} placeholder="pvz. STUDIO" onChange={(e) => setCfg({ ...cfg, voucherPrefix: e.target.value.toUpperCase() })} onBlur={() => save(cfg)} />
          </Field>
        </div>
      </Card>

      <Card title="Kas suteikia taškus">
        <p className="adm-hint">Kiekviena veikla gali duoti taškus už sumą, fiksuotus taškus ir spaudus. Internetiniai užsakymai skaičiuojami kaip „{data.activityKinds.find((k) => k.id === "purchase")?.label}“.</p>
        <div className="loy-rules" role="table" aria-label="Taškų taisyklės">
          <div className="loy-rule head" role="row">
            <span role="columnheader">Veikla</span>
            <span role="columnheader">Taškai už 1 €</span>
            <span role="columnheader">Fiksuoti taškai</span>
            <span role="columnheader">Spaudai</span>
          </div>
          {data.activityKinds.map((k) => {
            const r = cfg.rules[k.id];
            return (
              <div key={k.id} className={`loy-rule ${r.enabled ? "" : "off"}`} role="row">
                <label role="cell">
                  <input type="checkbox" disabled={!owner} checked={r.enabled} onChange={(e) => save({ ...cfg, rules: { ...cfg.rules, [k.id]: { ...r, enabled: e.target.checked } } })} /> {k.label}
                </label>
                <input role="cell" aria-label={`${k.label}: taškai už 1 €`} type="number" step="0.5" min="0" max="100" disabled={!owner || !r.enabled} value={r.pointsPerUnit} onChange={(e) => setRule(k.id, { pointsPerUnit: num(e.target.value) })} onBlur={() => save(cfg)} />
                <input role="cell" aria-label={`${k.label}: fiksuoti taškai`} type="number" min="0" max="10000" disabled={!owner || !r.enabled} value={r.pointsFlat} onChange={(e) => setRule(k.id, { pointsFlat: num(e.target.value) })} onBlur={() => save(cfg)} />
                <input role="cell" aria-label={`${k.label}: spaudai`} type="number" min="0" max="10" disabled={!owner || !r.enabled} value={r.stamps} onChange={(e) => setRule(k.id, { stamps: num(e.target.value) })} onBlur={() => save(cfg)} />
              </div>
            );
          })}
        </div>
      </Card>

      <Card title="Klientų segmentai">
        <p className="adm-hint">Pagal tai klientai skirstomi į nuolatinius, galimai prarandamus ir nebegrįžtančius. Tos pačios ribos naudojamos grįžimo kampanijai.</p>
        <div className="loy-grid">
          <Field label="Nuolatinis nuo (kartų)">
            <input type="number" min="2" max="1000" disabled={!owner} value={cfg.segments.regularCount} onChange={(e) => setCfg({ ...cfg, segments: { ...cfg.segments, regularCount: num(e.target.value) } })} onBlur={() => save(cfg)} />
          </Field>
          <Field label="„Gali prarasti“ po (dienų)">
            <input type="number" min="1" max="3650" disabled={!owner} value={cfg.segments.atRiskDays} onChange={(e) => setCfg({ ...cfg, segments: { ...cfg.segments, atRiskDays: num(e.target.value) } })} onBlur={() => save(cfg)} />
          </Field>
          <Field label="„Nebegrįžta“ po (dienų)">
            <input type="number" min="2" max="3650" disabled={!owner} value={cfg.segments.lapsedDays} onChange={(e) => setCfg({ ...cfg, segments: { ...cfg.segments, lapsedDays: num(e.target.value) } })} onBlur={() => save(cfg)} />
          </Field>
        </div>
        <p className="adm-hint">
          Statistika: <b>{data.stats.profileCount}</b> lojalumo profilių · <b>{data.stats.openVouchers}</b> nepanaudotų kuponų.
        </p>
      </Card>

      {owner && (
        <Card title="Prizų katalogas">
          <div className="adm-toolbar">
            <button className="primary" onClick={() => setEditing({ name: "", pointsCost: 50, active: true })}>
              ＋ Naujas prizas
            </button>
          </div>
          <div className="adm-list">
            {data.rewards.length === 0 && <p className="adm-hint">Kol kas nėra prizų — pridėkite pirmąjį.</p>}
            {data.rewards.map((r) => (
              <div key={r.id} className={`adm-menuitem ${r.active ? "" : "inactive"}`}>
                <div className="adm-menuitem-info">
                  <strong>{r.name}</strong>
                  <span>
                    {r.pointsCost} {cfg.pointsLabel} {r.description ? `· ${r.description}` : ""}
                    {!r.active && " · neaktyvus"}
                  </span>
                </div>
                <div className="adm-rowbtns">
                  <button className="primary" onClick={() => setEditing(r)}>Keisti</button>
                  <button
                    className="danger"
                    aria-label={`Ištrinti ${r.name}`}
                    onClick={async () => {
                      if (!confirm(`Ištrinti prizą „${r.name}“?`)) return;
                      await api("/api/admin/loyalty", { method: "POST", body: JSON.stringify({ action: "deleteReward", id: r.id }) });
                      load();
                    }}
                  >
                    ×
                  </button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {owner && (
        <Card title="Kupono patikrinimas">
          <p className="adm-hint">Klientas parodo kodą — suveskite jį čia, kad prizas būtų pažymėtas kaip išduotas.</p>
          <div style={{ display: "flex", gap: 8 }}>
            <input value={voucher} onChange={(e) => setVoucher(e.target.value.toUpperCase())} placeholder={`${cfg.voucherPrefix === "REWARD" ? "KODAS" : cfg.voucherPrefix}-XXXX-XXXX`} aria-label="Kupono kodas" />
            <button className="primary" onClick={checkVoucher}>Panaudoti</button>
          </div>
          {voucherMsg && <div className="adm-note">{voucherMsg}</div>}
        </Card>
      )}

      <Card title="Paskutinės taškų operacijos">
        {data.recent.length === 0 ? (
          <p className="adm-hint">Kol kas nėra operacijų.</p>
        ) : (
          <div className="adm-list">
            {data.recent.map((t) => (
              <div key={t.id} className="adm-menuitem">
                <div className="adm-menuitem-info">
                  <strong>
                    {t.profile?.user?.name || t.profile?.user?.email || "Klientas"} · {t.type === "stamp" ? `+1 ${cfg.stampLabel}` : `${t.points > 0 ? `+${t.points}` : t.points} ${cfg.pointsLabel}`}
                  </strong>
                  <span>{t.note} · {when(t.createdAt)}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {editing && <RewardDialog reward={editing} onClose={() => setEditing(null)} onSaved={load} />}
    </>
  );
}

function RewardDialog({ reward, onClose, onSaved }: { reward: Partial<RewardRow>; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(reward.name || "");
  const [description, setDescription] = useState(reward.description || "");
  const [pointsCost, setPointsCost] = useState(String(reward.pointsCost ?? 50));
  const [active, setActive] = useState(reward.active ?? true);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  return (
    <div className="adm-dialog-backdrop" onClick={onClose}>
      <div className="adm-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="adm-dialog-head">
          <h4>{reward.id ? "Prizo redagavimas" : "Naujas prizas"}</h4>
          <button onClick={onClose}>×</button>
        </div>
        <Field label="Pavadinimas">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nemokamas gėrimas" />
        </Field>
        <Field label="Aprašymas">
          <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Trumpas aprašymas klientui" />
        </Field>
        <Field label="Kaina (taškais)">
          <input type="number" min="0" value={pointsCost} onChange={(e) => setPointsCost(e.target.value.replace(/\D/g, ""))} />
        </Field>
        <Switch checked={active} onChange={setActive} label={active ? "Aktyvus — rodomas klientams" : "Neaktyvus"} />
        {err && <div className="adm-note">{err}</div>}
        <button
          className="primary"
          disabled={saving || name.trim().length < 2}
          onClick={async () => {
            setSaving(true);
            setErr("");
            try {
              await api("/api/admin/loyalty", {
                method: "POST",
                body: JSON.stringify({
                  action: "saveReward",
                  id: reward.id || "",
                  name,
                  description,
                  pointsCost: Number(pointsCost) || 0,
                  active,
                }),
              });
              onSaved();
              onClose();
            } catch (e) {
              setErr(e instanceof Error ? e.message : "Klaida");
            } finally {
              setSaving(false);
            }
          }}
        >
          {saving ? "Išsaugoma..." : "Išsaugoti"}
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* CRM — win-back for customers who have gone quiet (any business)      */
/* ------------------------------------------------------------------ */

interface DormantRow {
  userId: string;
  name: string;
  email: string;
  lastOrderAt: string | null;
  lastActivityAt: string | null;
  daysSilent: number;
  hasPush: boolean;
  points: number;
}
interface LastRun {
  at: string;
  days: number;
  targeted: number;
  pushSent: number;
  emailsSent: number;
}
interface Preview { days: number; count: number; pushCount: number; customers: DormantRow[]; lastRun: LastRun | null }

/** Win-back for any business: quiet = no activity of any kind for N days. */
export function CrmTab() {
  const [days, setDays] = useState("");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [defaults, setDefaults] = useState<{ title: string; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");

  const loadPreview = useCallback(async (d: string) => {
    setBusy(true);
    setResult("");
    try {
      const r = await api<Preview>(`/api/admin/crm/winback${d ? `?days=${encodeURIComponent(d)}` : ""}`);
      setPreview(r);
      if (!d) setDays(String(r.days));
    } catch (e) {
      setResult(e instanceof Error ? e.message : "Klaida");
    } finally {
      setBusy(false);
    }
  }, []);
  const init = useCallback(() => {
    api<{ config: { winback: { title: string; message: string } } }>("/api/admin/loyalty").then((r) => setDefaults(r.config.winback)).catch(() => {});
    void loadPreview("");
  }, [loadPreview]);
  useLoadEffect(init);

  async function runCampaign() {
    if (!confirm(`Siųsti grįžimo pranešimą ${preview?.pushCount ?? 0} klientui(-ams), kurie įjungė pranešimus?`)) return;
    setBusy(true);
    setResult("");
    try {
      const r = await api<{ targeted: number; pushSent: number; emailsSent: number }>("/api/admin/crm/winback", {
        method: "POST",
        body: JSON.stringify({ days: Number(days) || undefined, title: title.trim() || undefined, message: message.trim() || undefined, sendEmail: false }),
      });
      setResult(`✓ Išsiųsta: ${r.targeted} tikslinių paskyrų, ${r.pushSent} push pranešimų.`);
      void loadPreview(days);
    } catch (e) {
      setResult(e instanceof Error ? e.message : "Klaida");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Card title="Grįžimo kampanija">
        <p className="adm-hint">
          Priminimas klientams, kurių nematėte nustatytą dienų skaičių — skaičiuojama pagal bet kokią veiklą: užsakymus, rezervacijas, vizitus, atliktus darbus ar narystę. Push siunčiamas tik tiems, kas /mano puslapyje įjungė pranešimus. Reklaminiai laiškai išjungti, kol neįdiegtas atskiras sutikimų ir atsisakymo procesas.
        </p>
        <Field label="Dienos be veiklos" hint="Numatyta — veiklos tipo „gali prarasti“ riba (Lojalumo nustatymuose).">
          <input type="number" min="1" max="3650" value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, ""))} onBlur={() => void loadPreview(days)} />
        </Field>
        <Field label="Antraštė (neprivaloma)">
          <input value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} placeholder={defaults?.title || "Seniai matėmės!"} />
        </Field>
        <Field label="Žinutė (neprivaloma)" hint="Tuščia — naudojamas tekstas iš Lojalumo nustatymų.">
          <textarea rows={3} value={message} maxLength={600} onChange={(e) => setMessage(e.target.value)} placeholder={defaults?.message || ""} />
        </Field>
        <div className="adm-rowbtns" style={{ marginTop: 10 }}>
          <button className="primary" disabled={busy} onClick={() => void loadPreview(days)}>{busy ? "Kraunama..." : "Atnaujinti sąrašą"}</button>
          <button className="primary" disabled={busy || !preview || preview.pushCount === 0} onClick={runCampaign}>Siųsti push</button>
        </div>
        {result && <div className="adm-note">{result}</div>}
        {preview?.lastRun && (
          <p className="adm-hint">
            Paskutinė kampanija: {new Date(preview.lastRun.at).toLocaleString("lt-LT")} · {preview.lastRun.targeted} paskyrų · {preview.lastRun.pushSent} push.
          </p>
        )}
      </Card>

      {preview && (
        <Card title={`Seniai matyti klientai (${preview.count}) · ${preview.pushCount} su pranešimais`}>
          {preview.count === 0 ? (
            <p className="adm-hint">Visi klientai aktyvūs — kampanijai siųsti nėra kam.</p>
          ) : (
            <div className="adm-list">
              {preview.customers.map((c) => (
                <div key={c.userId} className="adm-menuitem">
                  <div className="adm-menuitem-info">
                    <strong>{c.name || c.email}</strong>
                    <span>
                      {c.email} · nematyta {c.daysSilent} d. {c.lastActivityAt ? `· paskutinė veikla ${new Date(c.lastActivityAt).toLocaleDateString("lt-LT")}` : "· dar be veiklos"}
                      {c.points > 0 ? ` · ${c.points} taškų` : ""}
                      {c.hasPush ? " · ✓ push" : ""}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}
    </>
  );
}
