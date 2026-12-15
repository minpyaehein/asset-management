"use client";

import {
  type FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import AssignedUserSelect from "./assigned-user-select";
import Master from "./master";

type ViewMode = "maintenance" | "create";
type Permission = {
  module: string;
  access: "Own Only" | "Assigned" | "All";
  canView: boolean;
  canAdd: boolean;
  canEdit: boolean;
  canDeactivate: boolean;
  canExport: boolean;
};
type Role = {
  id: number;
  name: string;
  isActive: boolean;
  permissions: Permission[];
};
type User = { id: number; roleId: number; status: "Active" | "Inactive" };
type Asset = {
  id: number;
  assetTag: string;
  category?: string | null;
  brand?: string | null;
  model?: string | null;
  status: string;
};
type Row = {
  assignedUserId: number | null;
  id: number;
  recordCode: string;
  tab?: string;
  assetTag: string;
  type: string;
  date: string;
  technician: string | null;
  status: string | null;
  cost: string | null;
  detail: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};
type FormState = {
  assignedUserId: string;
  recordCode: string;
  assetTag: string;
  type: string;
  date: string;
  technician: string;
  status: string;
  cost: string;
  detail: string;
};

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";
const PAGE_SIZE = 10;

const makeForm = (): FormState => ({
  assignedUserId: "",
  recordCode: "",
  assetTag: "",
  type: "Preventive",
  date: "",
  technician: "",
  status: "Scheduled",
  cost: "",
  detail: "",
});

function maintenanceStatusClass(value: string | null | undefined): string {
  const v = (value ?? "").trim().toLowerCase();
  return v === "in progress" ? "in-progress" : ["scheduled", "completed", "cancelled"].includes(v) ? v : "unknown";
}
function isOpenMaintenance(row: Row): boolean {
  return row.isActive && !["completed", "cancelled", "canceled"].includes((row.status ?? "").trim().toLowerCase());
}
function normalizeCategory(category?: string | null) {
  return category?.trim() || "";
}

export default function MaintenanceCenter() {
  const [userId, setUserId] = useState<number | null>(null);
  const [permission, setPermission] = useState<Permission | null>(null);
  const [view, setView] = useState<ViewMode>("maintenance");
  const [rows, setRows] = useState<Row[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [selectedCategory, setSelectedCategory] = useState("");
  const [form, setForm] = useState<FormState>(() => makeForm());
  const [editingId, setEditingId] = useState<number | null>(null);
  const [viewing, setViewing] = useState<Row | null>(null);
  const [accessLoading, setAccessLoading] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [updatingId, setUpdatingId] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const canView = permission?.canView === true;
  const canAdd = permission?.canAdd === true;
  const canEdit = permission?.canEdit === true;
  const canDeactivate = permission?.canDeactivate === true;
  const canExport = permission?.canExport === true;

  const authHeaders = useCallback((json = false): Record<string, string> => {
    const token = sessionStorage.getItem("assetManagementAccessToken");
    return {
      Accept: "application/json",
      ...(json ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  }, []);

  const loadAccess = useCallback(async () => {
    setAccessLoading(true);
    setError("");
    try {
      const token = sessionStorage.getItem("assetManagementAccessToken");
      if (!token)
        throw new Error("Your login session has expired. Sign in again.");
      const headers = {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
      };
      const userResponse = await fetch(`${API_URL}/users/me`, {
        headers,
        cache: "no-store",
      });
      const userBody = await userResponse.json().catch(() => null);
      if (userResponse.status === 401) {
        sessionStorage.clear();
        window.location.href = "/asset-management-system/login";
        return;
      }
      if (!userResponse.ok)
        throw new Error(userBody?.message ?? "Unable to load current user.");
      const user = userBody as User;
      if (user.status !== "Active")
        throw new Error("Your user account is inactive.");
      const roleResponse = await fetch(`${API_URL}/roles/${user.roleId}`, {
        headers,
        cache: "no-store",
      });
      const roleBody = await roleResponse.json().catch(() => null);
      if (!roleResponse.ok)
        throw new Error(roleBody?.message ?? "Unable to load assigned role.");
      const role = roleBody as Role;
      if (!role.isActive) throw new Error("Your assigned role is inactive.");
      setUserId(user.id);
      setPermission(
        role.permissions.find((item) => item.module === "Maintenance Center") ??
          null,
      );
    } catch (value) {
      setPermission(null);
      setError(
        value instanceof Error ? value.message : "Unable to load permissions.",
      );
    } finally {
      setAccessLoading(false);
    }
  }, []);

  const loadData = useCallback(async () => {
    if (!userId || !canView) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");

    try {
      const headers = authHeaders();
      const [recordsResponse, assetsResponse] = await Promise.all([
        fetch(`${API_URL}/maintenance-center`, {
          headers,
          cache: "no-store",
        }),
        fetch(`${API_URL}/assets`, { headers, cache: "no-store" }),
      ]);
      const [body, assetBody] = await Promise.all([
        recordsResponse.json().catch(() => null),
        assetsResponse.json().catch(() => []),
      ]);

      if (!recordsResponse.ok) {
        throw new Error(body?.message ?? "Unable to load maintenance records.");
      }

      setRows(Array.isArray(body) ? body : []);
      setAssets(
        Array.isArray(assetBody)
          ? (assetBody as Asset[]).filter(
              (asset) =>
                asset.status !== "Inactive" && asset.status !== "Retired",
            )
          : [],
      );
    } catch (value) {
      setError(
        value instanceof Error
          ? value.message
          : "Unable to load maintenance data.",
      );
    } finally {
      setLoading(false);
    }
  }, [authHeaders, canView, userId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadAccess();
  }, [loadAccess]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!accessLoading && canView) void loadData();
  }, [accessLoading, canView, loadData]);

  useEffect(() => {
    if (!form.assetTag || selectedCategory) return;
    const match = assets.find((a) => a.assetTag === form.assetTag);
    const cat = normalizeCategory(match?.category);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (cat) setSelectedCategory(cat);
  }, [assets, form.assetTag, selectedCategory]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    assets.forEach((asset) => {
      const cat = normalizeCategory(asset.category);
      if (cat) set.add(cat);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [assets]);

  const filteredAssets = useMemo(() => {
    if (!selectedCategory) return assets;
    return assets.filter(
      (asset) => normalizeCategory(asset.category) === selectedCategory,
    );
  }, [assets, selectedCategory]);

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    return rows.filter((row) => {
      const text = [
        row.recordCode,
        row.assetTag,
        row.type,
        row.technician,
        row.status,
        row.detail,
      ]
        .join(" ")
        .toLowerCase();
      return (
        (!query || text.includes(query)) &&
        (!filter || row.type === filter || row.status === filter)
      );
    });
  }, [filter, rows, search]);

  const statistics = {
    total: rows.length,
    scheduled: rows.filter((row) => row.status === "Scheduled").length,
    inProgress: rows.filter((row) => row.status === "In Progress").length,
    completed: rows.filter((row) => row.status === "Completed").length,
  };

  const totalPages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const start = (currentPage - 1) * PAGE_SIZE;
  const pageRows = visible.slice(start, start + PAGE_SIZE);
  const filterOptions = [
    ...new Set(
      rows.flatMap((row) => [row.type, row.status].filter(Boolean) as string[]),
    ),
  ];

  function handleCategoryChange(nextCategory: string) {
    setSelectedCategory(nextCategory);
    setForm((current) => {
      if (!current.assetTag || !nextCategory) return current;
      const match = assets.find((a) => a.assetTag === current.assetTag);
      if (!match || normalizeCategory(match.category) !== nextCategory) {
        return { ...current, assetTag: "" };
      }
      return current;
    });
  }

  function handleAssetTagChange(nextAssetTag: string) {
    setForm((current) => ({ ...current, assetTag: nextAssetTag }));
    if (!nextAssetTag) return;
    const match = assets.find((a) => a.assetTag === nextAssetTag);
    const cat = normalizeCategory(match?.category);
    if (cat) setSelectedCategory(cat);
  }

  function openCreate() {
    if (!canAdd) return setError("Add permission is required.");
    setError("");
    setForm(makeForm());
    setSelectedCategory("");
    setEditingId(null);
    setView("create");
  }

  function openEdit(row: Row) {
    if (!canEdit || !row.isActive) return;
    const match = assets.find((a) => a.assetTag === row.assetTag);
    setSelectedCategory(normalizeCategory(match?.category));
    setForm({
      assignedUserId: row.assignedUserId ? String(row.assignedUserId) : "",
      recordCode: row.recordCode,
      assetTag: row.assetTag,
      type: row.type,
      date: row.date.slice(0, 10),
      technician: row.technician ?? "",
      status: row.status ?? "Scheduled",
      cost: row.cost ?? "",
      detail: row.detail ?? "",
    });
    setEditingId(row.id);
    setViewing(null);
    setView("create");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function closeForm() {
    setForm(makeForm());
    setSelectedCategory("");
    setEditingId(null);
    setView("maintenance");
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!userId) return;
    if (!form.assetTag || !form.date) {
      setError("Asset Tag and Date are required.");
      return;
    }

    if (!["completed", "cancelled", "canceled"].includes(form.status.trim().toLowerCase()) &&
        rows.some(row => row.id !== editingId && row.assetTag.trim().toLowerCase() === form.assetTag.trim().toLowerCase() && isOpenMaintenance(row))) {
      setError("This asset already has an open maintenance record. Complete or cancel it first.");
      return;
    }
    setSaving(true);
    setError("");
    setSuccess("");
    const creating = editingId === null;

    try {
      const response = await fetch(
        creating
          ? `${API_URL}/maintenance-center`
          : `${API_URL}/maintenance-center/${editingId}`,
        {
          method: creating ? "POST" : "PATCH",
          headers: authHeaders(true),
          body: JSON.stringify({
            assignedUserId: form.assignedUserId
              ? Number(form.assignedUserId)
              : null,
            assetTag: form.assetTag,
            type: form.type,
            date: form.date,
            technician: form.technician.trim() || null,
            status: form.status.trim() || null,
            cost: form.cost ? Number(form.cost) : null,
            detail: form.detail.trim() || null,
          }),
        },
      );

      const body = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(
          Array.isArray(body?.message)
            ? body.message.join(", ")
            : (body?.message ?? "Unable to save maintenance record."),
        );
      }

      setSuccess(
        creating
          ? "Maintenance record created successfully."
          : "Maintenance record updated successfully.",
      );
      closeForm();
      await loadData();
    } catch (value) {
      setError(
        value instanceof Error
          ? value.message
          : "Unable to save maintenance record.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function toggle(row: Row) {
    if (!userId || !canDeactivate) return;
    const next = !row.isActive;
    if (
      !window.confirm(
        `${next ? "Activate" : "Deactivate"} record "${row.recordCode}"?`,
      )
    ) {
      return;
    }

    setUpdatingId(row.id);
    try {
      const response = await fetch(
        `${API_URL}/maintenance-center/${row.id}/active`,
        {
          method: "PATCH",
          headers: authHeaders(true),
          body: JSON.stringify({ isActive: next }),
        },
      );
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(body?.message ?? "Unable to update status.");
      }
      setSuccess(
        `Maintenance record ${next ? "activated" : "deactivated"} successfully.`,
      );
      setViewing(null);
      await loadData();
    } catch (value) {
      setError(
        value instanceof Error ? value.message : "Unable to update status.",
      );
    } finally {
      setUpdatingId(null);
    }
  }

  function exportCsv() {
    if (!canExport) return setError("Export permission is required.");
    const headers = [
      "Record ID",
      "Asset Tag",
      "Type",
      "Date",
      "Technician",
      "Status",
      "Cost",
      "Details",
    ];
    const data = visible.map((row) => [
      row.recordCode,
      row.assetTag,
      row.type,
      row.date,
      row.technician ?? "",
      row.status ?? "",
      row.cost ?? "",
      row.detail ?? "",
    ]);
    const csv = [headers, ...data]
      .map((line) =>
        line.map((value) => `"${value.replaceAll('"', '""')}"`).join(","),
      )
      .join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "maintenance.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  if (accessLoading) {
    return (
      <main className="session-loading">
        <div className="session-loading-card">
          <span className="session-loading-spinner" />
          <p>Loading Maintenance Center permissions...</p>
        </div>
      </main>
    );
  }

  if (!canView) {
    return (
      <Master>
        <section className="content">
          <div className="maintenance-denied">
            <h1>Access denied</h1>
            <p>
              Your assigned role does not have View permission for Maintenance
              Center.
            </p>
            {error && <p>{error}</p>}
          </div>
        </section>
      </Master>
    );
  }

  return (
    <Master>
      <section className="content maintenance-page">
          <style jsx global>{`
.maintenance-page { --ui-navy:#112e6a; --ui-border:#e5e7eb; color:#111827; font-size:14px; }
.maintenance-page .maintenance-status-badge { display:inline-flex; padding:5px 10px; border-radius:999px; font-size:11px; font-weight:700; white-space:nowrap; }
.maintenance-page .maintenance-status-badge.scheduled { background:#dbeafe; color:#1d4ed8; }
.maintenance-page .maintenance-status-badge.in-progress { background:#fef3c7; color:#92400e; }
.maintenance-page .maintenance-status-badge.completed { background:#dcfce7; color:#166534; }
.maintenance-page .maintenance-status-badge.cancelled { background:#fee2e2; color:#991b1b; }
.maintenance-page .maintenance-status-badge.unknown { background:#f1f5f9; color:#475569; }
.maintenance-page .maintenance-hero h1 { font-size:clamp(25px,2.5vw,34px); font-weight:750; letter-spacing:-.025em; color:#111827; }
.maintenance-page .maintenance-hero p { font-size:14px; line-height:1.6; color:#64748b; }
.maintenance-page .maintenance-stats article { padding:17px; border:1px solid var(--ui-border); border-radius:14px; background:#fff; }
.maintenance-page .maintenance-stats span { font-size:12px; color:#64748b; font-weight:600; }
.maintenance-page .maintenance-stats strong { font-size:24px; font-weight:750; color:#111827; }
.maintenance-page .panel { border:1px solid var(--ui-border); border-radius:14px; background:#fff; overflow:hidden; }
.maintenance-page .panel-head h2, .maintenance-page .maintenance-toolbar h2 { font-size:19px; font-weight:750; color:#111827; }
.maintenance-page .panel-head p, .maintenance-page .maintenance-toolbar p { font-size:13px; color:#64748b; }
.maintenance-page .maintenance-form-grid label { font-size:14px; font-weight:650; color:#111827; }
.maintenance-page .maintenance-form-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:18px; align-items:start; }
.maintenance-page .maintenance-form-grid > * { min-width:0; }
.maintenance-page .maintenance-form-grid > :first-child { grid-column:1/-1; width:100%; }
.maintenance-page .maintenance-form-grid label { display:flex; flex-direction:column; gap:8px; min-width:0; font-weight:600; }
.maintenance-page .maintenance-form-grid input, .maintenance-page .maintenance-form-grid select, .maintenance-page .maintenance-form-grid textarea { width:100%; box-sizing:border-box; font-weight:500; }
.maintenance-page .maintenance-form-grid .maintenance-asset-fields { grid-column:1/-1; display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:18px; min-width:0; }
.maintenance-page .maintenance-form-grid .wide { grid-column:1/-1; }
.maintenance-page .maintenance-form-grid textarea { width:100%; }
.maintenance-page .table-wrap th:last-child, .maintenance-page .table-wrap td:last-child { width:300px; min-width:300px; }
.maintenance-page .table-wrap td:last-child .table-actions { display:flex; flex-wrap:nowrap; align-items:center; gap:7px; width:max-content; }
.maintenance-page .table-wrap td:last-child .mini-btn { display:inline-flex; flex:0 0 auto; align-items:center; justify-content:center; min-width:55px; min-height:34px; padding:7px 10px; white-space:nowrap; font-size:12px; font-weight:600; }
@media(max-width:700px) { .maintenance-page .maintenance-form-grid { grid-template-columns:minmax(0,1fr); } .maintenance-page .maintenance-form-grid > * { grid-column:1/-1 !important; } .maintenance-page .maintenance-form-grid .maintenance-asset-fields { grid-template-columns:minmax(0,1fr); } }

.maintenance-page .maintenance-form-grid input, .maintenance-page .maintenance-form-grid select, .maintenance-page .maintenance-form-grid textarea, .maintenance-page .maintenance-toolbar input, .maintenance-page .maintenance-toolbar select { min-height:44px; border:1px solid #d1d5db; border-radius:9px; background:#fff; color:#111827; font-size:14px; padding:10px 12px; }
.maintenance-page .maintenance-form-grid textarea { min-height:110px; resize:vertical; }
.maintenance-page .table-wrap { width:100%; overflow-x:auto; }
.maintenance-page .table-wrap table { width:100%; min-width:1100px; table-layout:fixed; }
.maintenance-page .table-wrap th { white-space:normal !important; overflow:visible !important; text-overflow:clip !important; padding:13px 14px; font-size:12px; font-weight:700; color:#475569; }
.maintenance-page .table-wrap td { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; padding:13px 14px; font-size:13px; }
.maintenance-page .table-wrap td:last-child { overflow:visible; width:205px; }
.maintenance-page .maintenance-modal { max-width:min(850px,95vw); border-radius:17px; }
.maintenance-page .maintenance-detail-grid strong { overflow-wrap:anywhere; }
.maintenance-page .btn { min-height:40px; border-radius:9px; font-weight:650; }
.maintenance-page .btn.primary, .maintenance-page .maintenance-page-number.active { background:var(--ui-navy); color:#fff; }
.maintenance-page button:focus-visible, .maintenance-page input:focus-visible, .maintenance-page select:focus-visible, .maintenance-page textarea:focus-visible { outline:2px solid var(--ui-navy); outline-offset:2px; }
@media(max-width:650px){ .maintenance-page .maintenance-stats { grid-template-columns:repeat(2,minmax(0,1fr)); } .maintenance-page .maintenance-toolbar { flex-direction:column; align-items:stretch; } }
`}</style>
        <header className="maintenance-hero">
          <div>
            <div className="eyebrow">Maintenance workspace</div>
            <h1>Maintenance Center</h1>
            <p>View and create asset maintenance records.</p>
          </div>
          <div className="button-row">
            {canExport && view === "maintenance" && (
              <button className="btn" type="button" onClick={exportCsv}>
                Export CSV
              </button>
            )}
            {canAdd && view === "maintenance" && (
              <button className="btn primary" type="button" onClick={openCreate}>
                Create Maintenance
              </button>
            )}
          </div>
        </header>

        {error && <div className="maintenance-message error">{error}</div>}
        {success && (
          <div className="maintenance-message success">{success}</div>
        )}

        {viewing && (
          <div
            className="maintenance-modal-backdrop"
            onMouseDown={() => setViewing(null)}
          >
            <section
              className="maintenance-modal"
              onMouseDown={(event) => event.stopPropagation()}
            >
              <header>
                <div>
                  <div className="eyebrow">Maintenance Detail</div>
                  <h2>{viewing.recordCode}</h2>
                  <p>{viewing.assetTag}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setViewing(null)}
                  aria-label="Close"
                >
                  x
                </button>
              </header>
              <div className="maintenance-detail-grid">
                {[
                  ["Maintenance Type", viewing.type],
                  ["Date", viewing.date],
                  ["Technician", viewing.technician || "Not provided"],
                  ["Status", viewing.status || "Not provided"],
                  [
                    "Cost",
                    viewing.cost
                      ? `$${Number(viewing.cost).toFixed(2)}`
                      : "Not provided",
                  ],
                  ["Record Status", viewing.isActive ? "Active" : "Inactive"],
                ].map(([label, value]) => (
                  <div key={label}>
                    <span>{label}</span>
                    <strong>{label === "Status" ? <span className={`maintenance-status-badge ${maintenanceStatusClass(viewing.status)}`}>{value}</span> : value}</strong>
                  </div>
                ))}
                <div className="wide">
                  <span>Details</span>
                  <strong>{viewing.detail || "Not provided"}</strong>
                </div>
              </div>
              <footer>
                <button
                  className="btn"
                  type="button"
                  onClick={() => setViewing(null)}
                >
                  Close
                </button>
                {canEdit && (
                  <button
                    className="btn primary"
                    type="button"
                    disabled={!viewing.isActive}
                    onClick={() => openEdit(viewing)}
                  >
                    Edit Record
                  </button>
                )}
              </footer>
            </section>
          </div>
        )}

        {view === "create" ? (
          <section className="panel">
            <div className="panel-head maintenance-editor-head">
              <div>
                <h2>
                  {editingId === null
                    ? "Create Maintenance"
                    : "Edit Maintenance"}
                </h2>
                <p>
                  Enter asset, schedule, technician, and maintenance
                  information.
                </p>
              </div>
              <button type="button" onClick={closeForm} aria-label="Close">
                x
              </button>
            </div>
            <div className="panel-body">
              <form onSubmit={save}>
                <div className="maintenance-form-grid">
                  <AssignedUserSelect
                    value={form.assignedUserId}
                    onChange={(assignedUserId) =>
                      setForm((current) => ({ ...current, assignedUserId }))
                    }
                    disabled={saving}
                  />

                  <div className="maintenance-asset-fields">
                    <label>
                      Asset Category
                      <select
                        value={selectedCategory}
                        onChange={(event) =>
                          handleCategoryChange(event.target.value)
                        }
                      >
                        <option value="">All categories</option>
                        {categories.map((category) => (
                          <option key={category} value={category}>
                            {category}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label>
                      Asset Tag
                      <select
                        value={form.assetTag}
                        onChange={(event) =>
                          handleAssetTagChange(event.target.value)
                        }
                        required
                      >
                        <option value="">Select asset</option>
                        {filteredAssets.map((asset) => {
                          const brandAndModel = [asset.brand, asset.model]
                            .map((value) => value?.trim())
                            .filter(Boolean)
                            .join(" · ");
                          const label = [asset.assetTag, brandAndModel]
                            .filter(Boolean)
                            .join(" · ");
                          return (
                            <option key={asset.id} value={asset.assetTag}>
                              {label || asset.assetTag}
                            </option>
                          );
                        })}
                      </select>
                    </label>
                  </div>

                  <label>
                    Maintenance Type
                    <select
                      value={form.type}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          type: event.target.value,
                        }))
                      }
                    >
                      {["Preventive", "Inspection", "Repair", "Upgrade"].map(
                        (value) => (
                          <option key={value}>{value}</option>
                        ),
                      )}
                    </select>
                  </label>
                  <label>
                    Date
                    <input
                      type="date"
                      value={form.date}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          date: event.target.value,
                        }))
                      }
                      required
                    />
                  </label>
                  <label>
                    Technician
                    <input
                      value={form.technician}
                      maxLength={150}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          technician: event.target.value,
                        }))
                      }
                    />
                  </label>
                  <label>
                    Status
                    <select
                      value={form.status}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          status: event.target.value,
                        }))
                      }
                    >
                      <option>Scheduled</option>
                      <option>In Progress</option>
                      <option>Completed</option>
                      <option>Cancelled</option>
                    </select>
                  </label>
                  <label>
                    Cost
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.cost}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          cost: event.target.value,
                        }))
                      }
                    />
                  </label>
                  <label className="wide">
                    Details
                    <textarea
                      rows={4}
                      maxLength={2000}
                      value={form.detail}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          detail: event.target.value,
                        }))
                      }
                    />
                  </label>
                </div>
                <div className="form-footer">
                  <button className="btn" type="button" onClick={closeForm}>
                    Cancel
                  </button>
                  <button className="btn primary" disabled={saving}>
                    {saving
                      ? "Saving..."
                      : editingId === null
                        ? "Save Maintenance"
                        : "Update Maintenance"}
                  </button>
                </div>
              </form>
            </div>
          </section>
        ) : (
          <>
            <div className="maintenance-stats">
              <article>
                <span>Total</span>
                <strong>{statistics.total}</strong>
              </article>
              <article>
                <span>Scheduled</span>
                <strong>{statistics.scheduled}</strong>
              </article>
              <article>
                <span>In Progress</span>
                <strong>{statistics.inProgress}</strong>
              </article>
              <article>
                <span>Completed</span>
                <strong>{statistics.completed}</strong>
              </article>
            </div>

            <section className="panel">
              <div className="maintenance-toolbar">
                <div>
                  <h2>Maintenance</h2>
                  <p>{visible.length} matching records</p>
                </div>
                <div>
                  <input
                    placeholder="Search records"
                    value={search}
                    onChange={(event) => {
                      setSearch(event.target.value);
                      setPage(1);
                    }}
                  />
                  <select
                    value={filter}
                    onChange={(event) => {
                      setFilter(event.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="">All types and statuses</option>
                    {filterOptions.map((value) => (
                      <option key={value}>{value}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Record ID</th>
                      <th>Asset Tag</th>
                      <th>Type</th>
                      <th>Date</th>
                      <th>Technician</th>
                      <th>Status</th>
                      <th>Details</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      <tr>
                        <td colSpan={8} className="empty-table">
                          Loading maintenance records...
                        </td>
                      </tr>
                    ) : pageRows.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="empty-table">
                          No maintenance records found.
                        </td>
                      </tr>
                    ) : (
                      pageRows.map((row) => (
                        <tr
                          key={row.id}
                          className={row.isActive ? "" : "maintenance-inactive"}
                        >
                          <td>
                            <strong>{row.recordCode}</strong>
                          </td>
                          <td>{row.assetTag}</td>
                          <td>{row.type}</td>
                          <td>{row.date}</td>
                          <td>{row.technician || "-"}</td>
                          <td><span className={`maintenance-status-badge ${maintenanceStatusClass(row.status)}`}>{row.status || "Unknown"}</span></td>
                          <td>{row.detail || "-"}</td>
                          <td>
                            <div className="table-actions">
                              <button
                                className="mini-btn view"
                                type="button"
                                onClick={() => setViewing(row)}
                              >
                                View
                              </button>
                              {canEdit && (
                                <button
                                  className="mini-btn"
                                  type="button"
                                  disabled={!row.isActive}
                                  onClick={() => openEdit(row)}
                                >
                                  Edit
                                </button>
                              )}
                              {canDeactivate && (
                                <button
                                  className={
                                    row.isActive
                                      ? "mini-btn deactivate"
                                      : "mini-btn activate"
                                  }
                                  type="button"
                                  disabled={updatingId === row.id}
                                  onClick={() => void toggle(row)}
                                >
                                  {updatingId === row.id
                                    ? "Updating..."
                                    : row.isActive
                                      ? "Deactivate"
                                      : "Activate"}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              {visible.length > PAGE_SIZE && (
                <footer className="maintenance-pagination">
                  <p>
                    Showing {start + 1} to{" "}
                    {Math.min(start + PAGE_SIZE, visible.length)} of{" "}
                    {visible.length}
                  </p>
                  <div>
                    <button
                      className="btn"
                      type="button"
                      disabled={currentPage === 1}
                      onClick={() => setPage(currentPage - 1)}
                    >
                      Previous
                    </button>
                    {Array.from(
                      { length: totalPages },
                      (_, index) => index + 1,
                    ).map((number) => (
                      <button
                        className={
                          number === currentPage
                            ? "maintenance-page-number active"
                            : "maintenance-page-number"
                        }
                        type="button"
                        key={number}
                        onClick={() => setPage(number)}
                      >
                        {number}
                      </button>
                    ))}
                    <button
                      className="btn"
                      type="button"
                      disabled={currentPage === totalPages}
                      onClick={() => setPage(currentPage + 1)}
                    >
                      Next
                    </button>
                  </div>
                </footer>
              )}
            </section>
          </>
        )}
      </section>
    </Master>
  );
}
