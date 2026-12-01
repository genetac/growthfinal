"use client";

import { useRef, useState } from "react";
import { useBotCheck } from "../../ui/bot-check";

type PublicService = {
  id: string;
  name: string;
  description: string;
  currency: string;
  priceType: string;
  amount: number | null;
  billingCadence: string;
  deliverables: string[];
};

const goals = [
  ["more-qualified-calls", "More qualified calls"],
  ["more-bookings", "More bookings"],
  ["more-sales", "More sales"],
  ["more-footfall", "More in-person visits"],
  ["improve-visibility", "Improve visibility"],
  ["fix-existing-website", "Fix an existing website"],
  ["launch-new-website", "Launch a new website"],
  ["understand-opportunity", "Understand the best opportunity"],
] as const;

function money(amount: number, currency: string) {
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function AgencyOrderForm({
  token,
  defaultCountry,
  services,
  privacyNotice,
  boundary,
}: {
  token: string;
  defaultCountry: string;
  services: PublicService[];
  privacyNotice: string;
  boundary: string;
}) {
  const submissionKey = useRef("");
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [category, setCategory] = useState("");
  const [city, setCity] = useState("");
  const [country, setCountry] = useState(defaultCountry);
  const [website, setWebsite] = useState("");
  const [goal, setGoal] = useState("");
  const [goalDetail, setGoalDetail] = useState("");
  const [budgetAmount, setBudgetAmount] = useState("");
  const [budgetCurrency, setBudgetCurrency] = useState("EUR");
  const [budgetCadence, setBudgetCadence] = useState("monthly");
  const [autonomyPreference, setAutonomyPreference] = useState(
    "approve-before-changes",
  );
  const [desiredStart, setDesiredStart] = useState("exploring");
  const [capacityNote, setCapacityNote] = useState("");
  const [consent, setConsent] = useState(false);
  const bot = useBotCheck();
  const [company, setCompany] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState("");

  if (receipt) {
    return (
      <section className="agency-order-receipt">
        <span>✓</span>
        <p className="eyebrow">Request received</p>
        <h2>{receipt}</h2>
        <p>
          The agency can now review your request, check whether an existing
          business record matches, and decide what evidence is needed. Nothing
          has been purchased, approved, published or changed.
        </p>
        <small>{boundary}</small>
      </section>
    );
  }

  return (
    <form
      className="agency-order-public-form"
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        setError("");
        if (!submissionKey.current) {
          submissionKey.current = `order:${crypto.randomUUID()}`;
        }
        try {
          const response = await fetch("/api/orders/submit", {
            method: "POST",
            headers: { "Content-Type": "application/json", ...bot.headers() },
            body: JSON.stringify({
              token,
              idempotencyKey: submissionKey.current,
              contactName,
              contactEmail,
              contactPhone,
              businessName,
              category,
              city,
              country,
              website,
              goal,
              goalDetail,
              budgetAmount,
              budgetCurrency,
              budgetCadence,
              autonomyPreference,
              selectedServiceIds,
              desiredStart,
              capacityNote,
              consent,
              company,
            }),
          });
          const payload = (await response.json()) as {
            result?: { reference?: string };
            error?: string;
          };
          if (!response.ok || !payload.result?.reference) {
            throw new Error(payload.error || "Request could not be recorded.");
          }
          setReceipt(payload.result.reference);
        } catch (cause) {
          setError(
            cause instanceof Error
              ? cause.message
              : "Request could not be recorded.",
          );
        } finally {
          setBusy(false);
          bot.reset();
        }
      }}
    >
      <section>
        <header>
          <span>1</span>
          <div>
            <p className="eyebrow">Business</p>
            <h2>Where should growth happen?</h2>
          </div>
        </header>
        <div className="agency-order-form-grid">
          <label>
            <span>Business name</span>
            <input required value={businessName} onChange={(event) => setBusinessName(event.target.value)} />
          </label>
          <label>
            <span>Business category</span>
            <input required value={category} onChange={(event) => setCategory(event.target.value)} placeholder="Restaurant, dentist, roofer…" />
          </label>
          <label>
            <span>City</span>
            <input required value={city} onChange={(event) => setCity(event.target.value)} />
          </label>
          <label>
            <span>Country</span>
            <input required value={country} onChange={(event) => setCountry(event.target.value)} />
          </label>
          <label className="full">
            <span>Website, if one exists</span>
            <input type="url" value={website} onChange={(event) => setWebsite(event.target.value)} placeholder="https://example.com" />
          </label>
        </div>
      </section>

      <section>
        <header>
          <span>2</span>
          <div>
            <p className="eyebrow">Objective</p>
            <h2>What should improve?</h2>
          </div>
        </header>
        <div className="agency-order-form-grid">
          <label>
            <span>Primary goal</span>
            <select required value={goal} onChange={(event) => setGoal(event.target.value)}>
              <option value="">Choose one</option>
              {goals.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label>
            <span>When would you like to start?</span>
            <select value={desiredStart} onChange={(event) => setDesiredStart(event.target.value)}>
              <option value="as-soon-as-possible">As soon as possible</option>
              <option value="this-month">This month</option>
              <option value="next-quarter">Next quarter</option>
              <option value="exploring">I am exploring</option>
            </select>
          </label>
          <label className="full">
            <span>What outcome matters most?</span>
            <textarea value={goalDetail} onChange={(event) => setGoalDetail(event.target.value)} placeholder="For example: more Tuesday–Thursday reservations, not simply more total traffic." />
          </label>
          <label className="full">
            <span>Capacity or constraints (optional)</span>
            <textarea value={capacityNote} onChange={(event) => setCapacityNote(event.target.value)} placeholder="Lead capacity, busy days, services to prioritize or avoid…" />
          </label>
        </div>
      </section>

      <section>
        <header>
          <span>3</span>
          <div>
            <p className="eyebrow">Scope</p>
            <h2>Which services are you considering?</h2>
          </div>
        </header>
        <div className="agency-order-service-options">
          {services.map((service) => (
            <label key={service.id}>
              <input
                type="checkbox"
                checked={selectedServiceIds.includes(service.id)}
                onChange={(event) =>
                  setSelectedServiceIds((current) =>
                    event.target.checked
                      ? [...current, service.id]
                      : current.filter((serviceId) => serviceId !== service.id),
                  )
                }
              />
              <span>
                <strong>{service.name}</strong>
                <small>{service.description}</small>
                {service.deliverables.length > 0 && (
                  <em>{service.deliverables.slice(0, 3).join(" · ")}</em>
                )}
              </span>
              <b>
                {service.priceType === "custom" || service.amount === null
                  ? "Reviewed quote"
                  : `${service.priceType === "from" ? "From " : ""}${money(service.amount, service.currency)}`}
                <small>{service.billingCadence === "monthly" ? "/ month" : " one time"}</small>
              </b>
            </label>
          ))}
        </div>
        <div className="agency-order-budget-row">
          <label>
            <span>Available budget (optional)</span>
            <input type="number" min="0" step="0.01" value={budgetAmount} onChange={(event) => setBudgetAmount(event.target.value)} />
          </label>
          <label>
            <span>Currency</span>
            <input maxLength={3} value={budgetCurrency} onChange={(event) => setBudgetCurrency(event.target.value.toUpperCase())} />
          </label>
          <label>
            <span>Budget period</span>
            <select value={budgetCadence} onChange={(event) => setBudgetCadence(event.target.value)}>
              <option value="monthly">Monthly</option>
              <option value="one-time">One time</option>
              <option value="unknown">Not decided</option>
            </select>
          </label>
        </div>
      </section>

      <section>
        <header>
          <span>4</span>
          <div>
            <p className="eyebrow">Collaboration</p>
            <h2>How should changes be handled?</h2>
          </div>
        </header>
        <select value={autonomyPreference} onChange={(event) => setAutonomyPreference(event.target.value)}>
          <option value="observe-only">Observe and report only</option>
          <option value="advice-only">Recommend what to do</option>
          <option value="prepare-for-me">Prepare exact implementation</option>
          <option value="approve-before-changes">Ask before every change</option>
        </select>
        <p className="agency-order-preference-note">
          This is a preference only. It never changes the business&apos;s Growth OS autonomy policy.
        </p>
      </section>

      <section>
        <header>
          <span>5</span>
          <div>
            <p className="eyebrow">Contact</p>
            <h2>Where should the reviewed response go?</h2>
          </div>
        </header>
        <div className="agency-order-form-grid">
          <label>
            <span>Your name</span>
            <input required value={contactName} onChange={(event) => setContactName(event.target.value)} />
          </label>
          <label>
            <span>Email</span>
            <input required type="email" value={contactEmail} onChange={(event) => setContactEmail(event.target.value)} />
          </label>
          <label className="full">
            <span>Phone (optional)</span>
            <input value={contactPhone} onChange={(event) => setContactPhone(event.target.value)} />
          </label>
          <label className="agency-order-honeypot" aria-hidden="true">
            <span>Company verification</span>
            <input tabIndex={-1} autoComplete="off" value={company} onChange={(event) => setCompany(event.target.value)} />
          </label>
        </div>
        <label className="agency-order-consent">
          <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
          <span>{privacyNotice}</span>
        </label>
      </section>

      {bot.widget}
      {error && <p className="agency-order-public-error">{error}</p>}
      <button
        type="submit"
        className="agency-order-submit"
        disabled={busy || !consent || !selectedServiceIds.length || !bot.ready}
      >
        {busy ? "Recording secure request…" : "Send growth request"}
      </button>
      <small className="agency-order-public-boundary">{boundary}</small>
    </form>
  );
}
