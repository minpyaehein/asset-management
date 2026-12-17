"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import Master from "./master";

type Section = "inventory" | "software" | "maintenance";
type ReportData = {
  generatedAt: string;
  access: "Own Only" | "Assigned" | "All";
  sections: Record<Section, boolean>;
  inventory: {
    total: number;
    available: number;
    assigned: number;
    maintenance: number;
    categories: { name: string; value: number }[];
  };
  software: {
    upcomingRenewals: { name: string; expiryDate: string; owner: string }[];
    dueWithin30Days: number;
  };
  maintenance: {
    total: number;
    planned: number;
    open: number;
    completed: number;
    cost: number;
  };
};

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";
const safeNumber = (value: unknown) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

function daysRemaining(expiry: string, generatedAt: string) {
  return Math.ceil(
    (new Date(`${expiry}T00:00:00.000Z`).getTime() -
      new Date(generatedAt).getTime()) /
      86400000,
  );
}

function normalize(value: unknown): ReportData {
  const body = (
    value && typeof value === "object" ? value : {}
  ) as Partial<ReportData>;
  return {
    generatedAt:
      typeof body.generatedAt === "string"
        ? body.generatedAt
        : new Date().toISOString(),
    access:
      body.access === "Own Only" ||
      body.access === "Assigned" ||
      body.access === "All"
        ? body.access
        : "All",
    sections: {
      inventory: body.sections?.inventory === true,
      software: body.sections?.software === true,
      maintenance: body.sections?.maintenance === true,
    },
    inventory: {
      total: safeNumber(body.inventory?.total),
      available: safeNumber(body.inventory?.available),
      assigned: safeNumber(body.inventory?.assigned),
      maintenance: safeNumber(body.inventory?.maintenance),
      categories: Array.isArray(body.inventory?.categories)
        ? body.inventory.categories
        : [],
    },
    software: {
      upcomingRenewals: Array.isArray(body.software?.upcomingRenewals)
        ? body.software.upcomingRenewals
        : [],
      dueWithin30Days: safeNumber(body.software?.dueWithin30Days),
    },
    maintenance: {
      total: safeNumber(body.maintenance?.total),
      planned: safeNumber(body.maintenance?.planned),
      open: safeNumber(body.maintenance?.open),
      completed: safeNumber(body.maintenance?.completed),
      cost: safeNumber(body.maintenance?.cost),
    },
  };
}

function authHeaders(json = false): Record<string, string> {
  const token = sessionStorage.getItem("assetManagementAccessToken");
  return {
    Accept: "application/json",
    ...(json ? { "Content-Type": "application/json" } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

function formatMMK(value: number): string {
  if (!Number.isFinite(value)) return "Unavailable";
  const units = [
    { threshold: 1e12, suffix: "T" },
    { threshold: 1e9, suffix: "B" },
    { threshold: 1e6, suffix: "M" },
    { threshold: 1e3, suffix: "K" },
  ];
  for (const unit of units) {
    if (Math.abs(value) >= unit.threshold) {
      return `${Number((value / unit.threshold).toFixed(2))}${unit.suffix} MMK`;
    }
  }
  return `${value.toLocaleString("en-US", { maximumFractionDigits: 2 })} MMK`;
}

export default function Reports() {
  const [data, setData] = useState<ReportData | null>(null);
  const [assetTotals, setAssetTotals] = useState<{
    count: number;
    value: number;
    priced: number;
  } | null>(null);
  const [section, setSection] = useState<"" | Section>("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [live] = useState(true);
  const [error, setError] = useState("");

  const loadReports = useCallback(async (silent = false) => {
    if (!silent) setRefreshing(true);
    try {
      const response = await fetch(`${API_URL}/reports/summary`, {
        headers: authHeaders(),
        cache: "no-store",
      });
      const body = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(
          Array.isArray(body?.message)
            ? body.message.join(", ")
            : body?.message || "Unable to load reports.",
        );
      setData(normalize(body));
      if (normalize(body).sections.inventory) {
        const assetsResponse = await fetch(`${API_URL}/assets`, {
          headers: authHeaders(),
          cache: "no-store",
        });
        const assetsBody = await assetsResponse.json().catch(() => null);
        if (assetsResponse.ok) {
          const assets: Record<string, unknown>[] = Array.isArray(assetsBody)
            ? assetsBody
            : Array.isArray(assetsBody?.data)
              ? assetsBody.data
              : Array.isArray(assetsBody?.items)
                ? assetsBody.items
                : [];
          let totalValue = 0;
          let pricedAssets = 0;
          for (const asset of assets) {
            const amount = asset.purchaseCost;
            if (
              amount !== null &&
              amount !== undefined &&
              String(amount).trim() !== ""
            ) {
              const numeric = Number(amount);
              if (Number.isFinite(numeric) && numeric >= 0) {
                totalValue += numeric;
                pricedAssets += 1;
              }
            }
          }
          setAssetTotals({
            count: assets.length,
            value: totalValue,
            priced: pricedAssets,
          });
        } else {
          setAssetTotals(null);
        }
      } else {
        setAssetTotals(null);
      }
      setError("");
    } catch (value) {
      setError(
        value instanceof Error ? value.message : "Unable to load reports.",
      );
    } finally {
      setLoading(false);
      if (!silent) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadReports();
  }, [loadReports]);

  useEffect(() => {
    if (!live) return;
    const refresh = () => {
      if (document.visibilityState === "visible") void loadReports(true);
    };
    const interval = window.setInterval(refresh, 10000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [live, loadReports]);

  const allowedSections = useMemo(
    () =>
      (["inventory", "software", "maintenance"] as Section[]).filter(
        (name) => data?.sections[name],
      ),
    [data],
  );
  const show = (name: Section) =>
    data?.sections[name] && (!section || section === name);
  const total = Math.max(data?.inventory.total ?? 0, 1);

  return (
    <Master>
      <section className="content reports-content">
        <style jsx global>{`
.reports-content { --ui-navy:#112e6a; --ui-border:#e5e7eb; color:#111827; font-size:14px; }
.reports-content .reports-hero h1 { font-size:clamp(25px,2.5vw,34px); font-weight:750; letter-spacing:-.025em; color:#111827; }
.reports-content .reports-hero p { font-size:14px; font-weight:400; line-height:1.6; color:#64748b; }
.reports-content .eyebrow { font-size:11px; font-weight:750; letter-spacing:.09em; }
.reports-content .btn { min-height:40px; border-radius:9px; font-size:13px; font-weight:600; }
.reports-content .btn.primary { background:var(--ui-navy); color:#fff; }
.reports-content .reports-toolbar { display:flex; flex-wrap:wrap; align-items:center; gap:12px; padding:16px 18px; border:1px solid var(--ui-border); border-radius:12px; background:#fff; }
.reports-content .reports-toolbar small { font-size:12px; font-weight:400; color:#64748b; }
.reports-content .reports-toolbar label { font-size:13px; font-weight:600; color:#111827; }
.reports-content .reports-toolbar select { min-height:44px; border:1px solid #d1d5db; border-radius:9px; padding:0 12px; font-size:14px; font-weight:500; color:#111827; background:#fff; }
.reports-content .reports-stats { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:14px; }
.reports-content .reports-stats article { min-width:0; padding:18px; border:1px solid var(--ui-border); border-radius:14px; background:#fff; }
.reports-content .reports-stats article span { display:block; font-size:12px; font-weight:600; color:#64748b; }
.reports-content .reports-stats article strong { display:block; margin-top:8px; font-size:clamp(20px,2vw,26px); line-height:1.25; font-weight:750; color:#111827; overflow-wrap:anywhere; }
.reports-content .panel { border:1px solid var(--ui-border); border-radius:14px; background:#fff; overflow:hidden; }
.reports-content .panel-head h2 { font-size:19px; font-weight:700; color:#111827; }
.reports-content .panel-head p { font-size:13px; font-weight:400; color:#64748b; }
.reports-content .report-label span { font-size:13px; font-weight:500; color:#334155; }
.reports-content .report-label strong { font-size:13px; font-weight:700; color:#111827; }
.reports-content .report-fill { background:var(--ui-navy); }
.reports-content .table-wrap { width:100%; max-width:100%; overflow-x:auto; }
.reports-content .table-wrap table { min-width:760px; width:100%; table-layout:fixed; }
.reports-content .table-wrap th { white-space:normal !important; overflow:visible !important; text-overflow:clip !important; padding:13px 14px; font-size:12px; font-weight:700; color:#475569; }
.reports-content .table-wrap td { padding:13px 14px; font-size:13px; font-weight:400; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.reports-content .table-wrap td strong { font-weight:600; }
.reports-content .maintenance-report-grid > div { min-width:0; border:1px solid var(--ui-border); border-radius:12px; padding:16px; background:#fff; }
.reports-content .maintenance-report-grid span { display:block; font-size:12px; font-weight:600; color:#64748b; }
.reports-content .maintenance-report-grid strong { display:block; margin-top:8px; font-size:22px; font-weight:750; color:#111827; overflow-wrap:anywhere; }
.reports-content button:focus-visible,.reports-content a:focus-visible,.reports-content select:focus-visible { outline:2px solid var(--ui-navy); outline-offset:2px; }
@media(max-width:900px){ .reports-content .reports-stats { grid-template-columns:repeat(2,minmax(0,1fr)); } }
@media(max-width:600px){ .reports-content .reports-stats { grid-template-columns:minmax(0,1fr); } .reports-content .reports-toolbar { align-items:stretch; flex-direction:column; } .reports-content .reports-toolbar label { width:100%; } .reports-content .reports-toolbar select { width:100%; } }

@media print {
  * {
    print-color-adjust: exact !important;
    -webkit-print-color-adjust: exact !important;
  }

  aside,
  nav,
  header.topbar,
  .sidebar,
  .app-sidebar,
  .reports-content .reports-hero .button-row,
  .reports-content .reports-toolbar label,
  .reports-content .reports-toolbar select {
    display: none !important;
  }

  body,
  main,
  .content.reports-content {
    margin: 0 !important;
    padding: 0 !important;
    width: 100% !important;
    max-width: 100% !important;
    background: #fff !important;
    box-shadow: none !important;
  }

  .reports-content .reports-hero {
    margin-bottom: 12px !important;
  }

  .reports-content .reports-toolbar {
    border: 0 !important;
    padding: 0 0 12px !important;
    margin-bottom: 12px !important;
  }

  .reports-content .reports-stats {
    grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
    gap: 10px !important;
    margin-bottom: 14px !important;
    break-inside: avoid;
    page-break-inside: avoid;
  }

  .reports-content .panel,
  .reports-content .report-row,
  .reports-content .maintenance-report-grid > div,
  .reports-content tr {
    break-inside: avoid;
    page-break-inside: avoid;
  }

  .reports-content .panel {
    margin-bottom: 14px !important;
    box-shadow: none !important;
  }

  .reports-content .table-wrap {
    overflow: visible !important;
  }

  .reports-content .table-wrap table {
    min-width: 0 !important;
    width: 100% !important;
    table-layout: auto !important;
  }

  .reports-content .table-wrap td {
    white-space: normal !important;
    overflow: visible !important;
    text-overflow: clip !important;
  }
}
`}</style>
        <header className="reports-hero">
          <div>
            <div className="eyebrow">Insights</div>
            <h1>Reports &amp; Analytics</h1>
            <p>
              Active inventory, software renewal, and maintenance reporting.
            </p>
          </div>
          <div className="button-row">
            <button
              className="btn"
              disabled={refreshing}
              onClick={() => void loadReports()}
            >
              {refreshing ? "Refreshing..." : "Refresh Now"}
            </button>
            {data?.sections.inventory && (
              <Link className="btn" href="/assets">
                Inventory List
              </Link>
            )}
            <button className="btn primary" onClick={() => window.print()}>
              Print Report
            </button>
          </div>
        </header>
        <div className="reports-toolbar">
          <small>
            {data
              ? `Updated ${new Date(data.generatedAt).toLocaleString()}`
              : "Waiting for data"}
          </small>
          <label>
            Report section
            <select
              value={section}
              onChange={(event) =>
                setSection(event.target.value as "" | Section)
              }
            >
              <option value="">All permitted sections</option>
              {allowedSections.map((name) => (
                <option key={name} value={name}>
                  {name[0].toUpperCase() + name.slice(1)}
                </option>
              ))}
            </select>
          </label>
        </div>
        {error && <div className="reports-message error">{error}</div>}
        {loading && (
          <section className="panel">
            <div className="panel-body reports-empty">Loading reports...</div>
          </section>
        )}
        {show("inventory") && data && (
          <>
            <div className="reports-stats">
              {[
                ["Total Assets", assetTotals?.count ?? "Unavailable"],
                [
                  "Total Asset Value",
                  assetTotals === null
                    ? "Unavailable"
                    : assetTotals.priced === 0 && assetTotals.count > 0
                      ? "No purchase costs recorded"
                      : formatMMK(assetTotals.value),
                ],
                ["Active Inventory", data.inventory.total],
                ["Available", data.inventory.available],
                ["Assigned", data.inventory.assigned],
                ["Maintenance", data.inventory.maintenance],
              ].map(([label, value]) => (
                <article key={String(label)}>
                  <span>{label}</span>
                  <strong>
                    {typeof value === "number"
                      ? value.toLocaleString()
                      : String(value)}
                  </strong>
                </article>
              ))}
            </div>
            <section className="panel">
              <div className="panel-head">
                <h2>Active Inventory by Category</h2>
              </div>
              <div className="panel-body">
                {data.inventory.categories.length === 0 ? (
                  <div className="reports-empty">
                    No category data is available.
                  </div>
                ) : (
                  data.inventory.categories.map((item) => (
                    <div className="report-row" key={item.name}>
                      <div className="report-label">
                        <span>{item.name}</span>
                        <strong>{safeNumber(item.value)}</strong>
                      </div>
                      <div className="report-track">
                        <div
                          className="report-fill"
                          style={{
                            width: `${Math.max((safeNumber(item.value) / total) * 100, 3)}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          </>
        )}
        {show("software") && data && (
          <section className="panel">
            <div className="panel-head reports-panel-head">
              <div>
                <h2>Software Renewals</h2>
                <p>
                  {data.software.dueWithin30Days} renewal(s) due within 30 days.
                </p>
              </div>
              <Link className="btn" href="/software-management">
                Manage Software
              </Link>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Software</th>
                    <th>Expiry Date</th>
                    <th>Owner</th>
                    <th>Days Remaining</th>
                  </tr>
                </thead>
                <tbody>
                  {data.software.upcomingRenewals.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="empty-table">
                        No upcoming software renewals found.
                      </td>
                    </tr>
                  ) : (
                    data.software.upcomingRenewals.map((item, index) => {
                      const days = daysRemaining(
                        item.expiryDate,
                        data.generatedAt,
                      );
                      return (
                        <tr key={`${item.name}-${index}`}>
                          <td>
                            <strong>{item.name}</strong>
                          </td>
                          <td>{item.expiryDate}</td>
                          <td>{item.owner}</td>
                          <td>
                            <span
                              className={
                                days <= 30 ? "renewal-due" : "renewal-ok"
                              }
                            >
                              {days} days
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}
        {show("maintenance") && data && (
          <section className="panel">
            <div className="panel-head reports-panel-head">
              <div>
                <h2>Maintenance Summary</h2>
                <p>Active planner workload and maintenance history.</p>
              </div>
              <Link className="btn" href="/maintenance-center">
                Open Maintenance Center
              </Link>
            </div>
            <div className="panel-body maintenance-report-grid">
              {[
                ["Total Records", data.maintenance.total],
                ["Planned", data.maintenance.planned],
                ["Open Work", data.maintenance.open],
                ["History Records", data.maintenance.completed],
                [
                  "Recorded Cost",
                  data.maintenance.cost.toLocaleString(undefined, {
                    style: "currency",
                    currency: "USD",
                  }),
                ],
              ].map(([label, value]) => (
                <div key={String(label)}>
                  <span>{label}</span>
                  <strong>{value}</strong>
                </div>
              ))}
            </div>
          </section>
        )}
        {!loading && data && allowedSections.length === 0 && (
          <section className="panel">
            <div className="panel-body reports-empty">
              <h2>No report sections available</h2>
              <p>
                The assigned role needs View permission for Assets, Software, or
                Maintenance.
              </p>
            </div>
          </section>
        )}
      </section>
    </Master>
  );
}