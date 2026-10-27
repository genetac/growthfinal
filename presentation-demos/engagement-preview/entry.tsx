import { useState } from "react";
import { createRoot } from "react-dom/client";
import { mockFetch } from "./mock-api";
import { CustomersTab } from "@/components/admin/CustomersTab";
import { LoyaltyTab, CrmTab } from "@/components/admin/EnterpriseTabs";

// The preview frame blocks dialogs and network: answer them locally.
window.fetch = mockFetch as typeof fetch;
window.confirm = () => true;
window.alert = () => {};

const tabs = [
  { id: "customers", label: "Klientai (CRM)" },
  { id: "loyalty", label: "Lojalumo programa" },
  { id: "crm", label: "Kvietimai sugrįžti (CRM)" },
];
function Preview() {
  const [t, setT] = useState(() => (["customers", "loyalty", "crm"].includes(location.hash.slice(1)) ? location.hash.slice(1) : "loyalty"));
  const go = (id: string) => { setT(id); try { history.replaceState(null, "", "#" + id); } catch {} };
  return (
    <div className="adm-root adm-v2">
      <aside className="adm-side" aria-label="Administravimo skiltys">
        <div className="adm-side-brand"><span className="adm-side-logo" aria-hidden="true">✦</span><span className="adm-side-label"><strong>Studio Club</strong><small>Peržiūra</small></span></div>
        <nav className="adm-side-nav"><button className="active"><span className="adm-side-icon" aria-hidden="true">♡</span><span className="adm-side-label">Klientai ir lojalumas</span></button></nav>
      </aside>
      <div className="adm-body">
        <header className="adm-topbar"><div className="adm-topbar-title"><h1>Klientai ir lojalumas</h1><small>Bet kokiai veiklai: rezervacijos, vizitai, darbai, narystės, pirkimai</small></div></header>
        <main className="adm-main">
          <p className="adm-note preview-banner"><b>Peržiūra.</b> Tikri kito atnaujinimo (adapter 4) komponentai su pavyzdiniais duomenimis naršyklėje. Niekas neišsaugoma ir nesiunčiama. Pabandykite: pakeiskite veiklos tipą į „Sporto klubas“ ir užregistruokite apsilankymą.</p>
          <div className="adm-tab">
            <div className="adm-subtabs" role="tablist">
              {tabs.map((x) => (<button key={x.id} role="tab" aria-selected={t === x.id} className={t === x.id ? "active" : ""} onClick={() => go(x.id)}>{x.label}</button>))}
            </div>
            {t === "customers" ? <CustomersTab /> : t === "loyalty" ? <LoyaltyTab /> : <CrmTab />}
          </div>
        </main>
      </div>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<Preview />);
