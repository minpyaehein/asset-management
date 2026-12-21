"use client";

import {
  type CSSProperties,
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
type PageItem = number | "ellipsis";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";
const PAGE_SIZE = 10;

const PAGINATION_ACTIVE_STYLE: CSSProperties = {
  backgroundColor: "#112e6a",
  borderColor: "#112e6a",
  color: "#ffffff",
};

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
  return v === "in progress"
    ? "in-progress"
    : ["scheduled", "completed", "cancelled"].includes(v)
      ? v
      : "unknown";
}
function isOpenMaintenance(row: Row): boolean {
  return (
    row.isActive &&
    !["completed", "cancelled", "canceled"].includes(
      (row.status ?? "").trim().toLowerCase(),
    )
  );
}
function normalizeCategory(category?: string | null) {
  return category?.trim() || "";
}

function buildPaginationItems(
  currentPage: number,
  totalPages: number,
): PageItem[] {
  if (totalPages <= 5) {
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  }

  if (currentPage <= 3) {
    return [1, 2, 3, "ellipsis", totalPages];
  }

  if (currentPage >= totalPages - 2) {
    return [1, "ellipsis", totalPages - 2, totalPages - 1, totalPages];
  }

  return [1, "ellipsis", currentPage, "ellipsis", totalPages];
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

      const loaded = Array.isArray(body) ? (body as Row[]) : [];
      setRows(loaded);
      setAssets(
        Array.isArray(assetBody)
          ? (assetBody as Asset[]).filter(
              (asset) =>
                asset.status !== "Inactive" && asset.status !== "Retired",
            )
          : [],
      );
      setPage((currentPage) =>
        Math.min(currentPage, Math.max(1, Math.ceil(loaded.length / PAGE_SIZE))),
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
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPage(1);
  }, [search, filter]);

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
    const list = selectedCategory
      ? assets.filter(
          (asset) => normalizeCategory(asset.category) === selectedCategory,
        )
      : assets;
    return [...list].sort((a, b) =>
      a.assetTag.localeCompare(b.assetTag, undefined, {
        numeric: true,
        sensitivity: "base",
      }),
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
  const firstVisibleRecord = visible.length ? start + 1 : 0;
  const lastVisibleRecord = Math.min(start + PAGE_SIZE, visible.length);
  const paginationItems = useMemo(
    () => buildPaginationItems(currentPage, totalPages),
    [currentPage, totalPages],
  );
  const filterOptions = [
    ...new Set(
      rows.flatMap((row) => [row.type, row.status].filter(Boolean) as string[]),
    ),
  ];

  function goToPage(nextPage: number) {
    setPage(Math.min(Math.max(nextPage, 1), totalPages));
  }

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
    setSuccess("");
    setForm(makeForm());
    setSelectedCategory("");
    setEditingId(null);
    setView("create");
  }

  function openEdit(row: Row) {
    if (!canEdit) return setError("Edit permission is required.");
    if (!row.isActive) return;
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
    setError("");
    setSuccess("");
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
    const creating = editingId === null;
    if (creating && !canAdd) return setError("Add permission is required.");
    if (!creating && !canEdit) return setError("Edit permission is required.");
    if (!form.assetTag || !form.date) {
      setError("Asset Tag and Date are required.");
      return;
    }

    if (
      !["completed", "cancelled", "canceled"].includes(
        form.status.trim().toLowerCase(),
      ) &&
      rows.some(
        (row) =>
          row.id !== editingId &&
          row.assetTag.trim().toLowerCase() ===
            form.assetTag.trim().toLowerCase() &&
          isOpenMaintenance(row),
      )
    ) {
      setError(
        "This asset already has an open maintenance record. Complete or cancel it first.",
      );
      return;
    }
    setSaving(true);
    setError("");
    setSuccess("");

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
    if (!userId || !canDeactivate) {
      return setError("Deactivate permission is required.");
    }
    const next = !row.isActive;
    if (
      !window.confirm(
        `${next ? "Activate" : "Deactivate"} record "${row.recordCode}"?`,
      )
    ) {
      return;
    }

    setUpdatingId(row.id);
    setError("");
    setSuccess("");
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
      <section className="content maintenance-page employees-page">
        <header className="maintenance-hero employee-hero">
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

        {error && (
          <div className="maintenance-message employee-message error">
            {error}
          </div>
        )}
        {success && (
          <div className="maintenance-message employee-message success">
            {success}
          </div>
        )}

        {viewing && (
          <div
            className="maintenance-modal-backdrop"
            onMouseDown={() => setViewing(null)}
          >
            <section
              className="maintenance-modal"
              role="dialog"
              aria-modal="true"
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
                    <strong>
                      {label === "Status" ? (
                        <span
                          className={`maintenance-status-badge ${maintenanceStatusClass(viewing.status)}`}
                        >
                          {value}
                        </span>
                      ) : (
                        value
                      )}
                    </strong>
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
          <section className="panel employee-editor">
            <div className="panel-head employee-heading maintenance-editor-head">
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
              <button
                className="employee-close"
                type="button"
                onClick={closeForm}
                aria-label="Close"
              >
                x
              </button>
            </div>
            <div className="panel-body">
              <form onSubmit={save}>
                <div className="maintenance-form-grid employee-form-grid">
                  <AssignedUserSelect
                    value={form.assignedUserId}
                    onChange={(assignedUserId) =>
                      setForm((current) => ({ ...current, assignedUserId }))
                    }
                    disabled={saving}
                  />

                  <div className="maintenance-asset-fields">
                    <div className="employee-field">
                      <label htmlFor="maintenance-category">
                        Asset Category
                      </label>
                      <select
                        id="maintenance-category"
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
                    </div>

                    <div className="employee-field">
                      <label htmlFor="maintenance-assetTag">Asset Tag</label>
                      <select
                        id="maintenance-assetTag"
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
                    </div>
                  </div>

                  <div className="employee-field">
                    <label htmlFor="maintenance-type">Maintenance Type</label>
                    <select
                      id="maintenance-type"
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
                          <option key={value} value={value}>
                            {value}
                          </option>
                        ),
                      )}
                    </select>
                  </div>
                  <div className="employee-field">
                    <label htmlFor="maintenance-date">Date</label>
                    <input
                      id="maintenance-date"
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
                  </div>
                  <div className="employee-field">
                    <label htmlFor="maintenance-technician">Technician</label>
                    <input
                      id="maintenance-technician"
                      type="text"
                      value={form.technician}
                      maxLength={150}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          technician: event.target.value,
                        }))
                      }
                    />
                  </div>
                  <div className="employee-field">
                    <label htmlFor="maintenance-status">Status</label>
                    <select
                      id="maintenance-status"
                      value={form.status}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          status: event.target.value,
                        }))
                      }
                    >
                      <option value="Scheduled">Scheduled</option>
                      <option value="In Progress">In Progress</option>
                      <option value="Completed">Completed</option>
                      <option value="Cancelled">Cancelled</option>
                    </select>
                  </div>
                  <div className="employee-field">
                    <label htmlFor="maintenance-cost">Cost</label>
                    <input
                      id="maintenance-cost"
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
                  </div>
                  <div className="employee-field wide">
                    <label htmlFor="maintenance-detail">Details</label>
                    <textarea
                      id="maintenance-detail"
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
                  </div>
                </div>
                <div className="form-footer">
                  <button className="btn" type="button" onClick={closeForm}>
                    Cancel
                  </button>
                  <button
                    className="btn primary"
                    type="submit"
                    disabled={saving}
                  >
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
            <div className="maintenance-stats employee-stats">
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
              <div className="maintenance-toolbar employee-toolbar">
                <div>
                  <h2>Maintenance</h2>
                  <p>{visible.length} matching records</p>
                </div>
                <div className="employee-filter-tools">
                  <input
                    aria-label="Search maintenance records"
                    placeholder="Search records"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                  />
                  <select
                    aria-label="Filter by type or status"
                    value={filter}
                    onChange={(event) => setFilter(event.target.value)}
                  >
                    <option value="">All types and statuses</option>
                    {filterOptions.map((value) => (
                      <option key={value} value={value}>
                        {value}
                      </option>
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
                          <td>
                            <span
                              className={`maintenance-status-badge ${maintenanceStatusClass(row.status)}`}
                            >
                              {row.status || "Unknown"}
                            </span>
                          </td>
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
                <footer className="maintenance-pagination employee-pagination">
                  <p>
                    Showing {firstVisibleRecord} to {lastVisibleRecord} of{" "}
                    {visible.length}
                  </p>
                  <div
                    role="navigation"
                    aria-label="Maintenance records pagination"
                  >
                    <button
                      className="maintenance-page-number employee-page"
                      type="button"
                      aria-label="Previous page"
                      disabled={currentPage === 1}
                      onClick={() => goToPage(currentPage - 1)}
                    >
                      <svg
                        width="15"
                        height="15"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <polyline points="15 18 9 12 15 6" />
                      </svg>
                    </button>

                    {paginationItems.map((item, index) =>
                      item === "ellipsis" ? (
                        <span
                          key={`ellipsis-${index}`}
                          className="maintenance-page-number employee-page"
                          aria-hidden="true"
                          style={{ pointerEvents: "none" }}
                        >
                          ...
                        </span>
                      ) : (
                        <button
                          key={item}
                          type="button"
                          className={
                            item === currentPage
                              ? "maintenance-page-number employee-page active"
                              : "maintenance-page-number employee-page"
                          }
                          aria-current={
                            item === currentPage ? "page" : undefined
                          }
                          style={
                            item === currentPage
                              ? PAGINATION_ACTIVE_STYLE
                              : undefined
                          }
                          onClick={() => goToPage(item)}
                        >
                          {item}
                        </button>
                      ),
                    )}

                    <button
                      className="maintenance-page-number employee-page"
                      type="button"
                      aria-label="Next page"
                      disabled={currentPage === totalPages}
                      onClick={() => goToPage(currentPage + 1)}
                    >
                      <svg
                        width="15"
                        height="15"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <polyline points="9 18 15 12 9 6" />
                      </svg>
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