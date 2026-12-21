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

type Status = "Pending" | "Acknowledged" | "Declined";
type AccessLevel = "Own Only" | "Assigned" | "All";

type Permission = {
  module: string;
  access: AccessLevel;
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

type User = {
  id: number;
  roleId: number;
  status: "Active" | "Inactive";
};

type AssetOption = {
  id: number;
  assetTag: string;
  category?: string | null;
  brand?: string | null;
  model?: string | null;
  status: string;
};

type EmployeeOption = {
  id: number;
  fullName: string;
  status: string;
};

type RecordItem = {
  assignedUserId: number | null;
  id: number;
  reference: string;
  assetTag: string | null;
  employeeId: number | null;
  employeeName: string | null;
  issuedDate: string | null;
  status: Status;
  notes: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

type FormState = {
  assignedUserId: string;
  reference: string;
  assetTag: string;
  employeeId: string;
  employeeName: string;
  issuedDate: string;
  status: Status;
  notes: string;
};

type PageItem = number | "ellipsis";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";
const PAGE_SIZE = 10;

const PAGINATION_ACTIVE_STYLE: CSSProperties = {
  backgroundColor: "#112e6a",
  borderColor: "#112e6a",
  color: "#ffffff",
};

const emptyForm = (): FormState => ({
  assignedUserId: "",
  reference: "",
  assetTag: "",
  employeeId: "",
  employeeName: "",
  issuedDate: "",
  status: "Pending",
  notes: "",
});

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

export default function Acknowledgement() {
  const [userId, setUserId] = useState<number | null>(null);
  const [permission, setPermission] = useState<Permission | null>(null);
  const [records, setRecords] = useState<RecordItem[]>([]);
  const [assets, setAssets] = useState<AssetOption[]>([]);
  const [selectedCategory, setSelectedCategory] = useState("");
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [viewing, setViewing] = useState<RecordItem | null>(null);
  const [formOpen, setFormOpen] = useState(false);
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
        role.permissions.find((item) => item.module === "Acknowledgement") ??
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

      const [recordsResponse, assetsResponse, employeesResponse] =
        await Promise.all([
          fetch(`${API_URL}/acknowledgements`, {
            headers,
            cache: "no-store",
          }),
          fetch(`${API_URL}/assets`, { headers, cache: "no-store" }),
          fetch(`${API_URL}/employees`, { headers, cache: "no-store" }),
        ]);

      const [recordBody, assetBody, employeeBody] = await Promise.all([
        recordsResponse.json().catch(() => null),
        assetsResponse.json().catch(() => []),
        employeesResponse.json().catch(() => []),
      ]);

      if (!recordsResponse.ok) {
        throw new Error(
          recordBody?.message ?? "Unable to load acknowledgements.",
        );
      }

      const loaded = Array.isArray(recordBody) ? (recordBody as RecordItem[]) : [];
      setRecords(loaded);
      setAssets(
        Array.isArray(assetBody)
          ? assetBody.filter(
              (asset: { status?: string }) => asset.status !== "Retired",
            )
          : [],
      );
      setEmployees(
        Array.isArray(employeeBody)
          ? employeeBody.filter(
              (employee: EmployeeOption) => employee.status === "Active",
            )
          : [],
      );
      setPage((currentPage) =>
        Math.min(currentPage, Math.max(1, Math.ceil(loaded.length / PAGE_SIZE))),
      );
    } catch (value) {
      setError(value instanceof Error ? value.message : "Unable to load data.");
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

    return records.filter((item) => {
      const haystack = [
        item.reference,
        item.assetTag,
        item.employeeName,
        item.status,
        item.notes,
      ]
        .join(" ")
        .toLowerCase();

      return (
        (!query || haystack.includes(query)) &&
        (!filter || item.status === filter)
      );
    });
  }, [filter, records, search]);

  const statistics = {
    total: records.length,
    pending: records.filter((item) => item.status === "Pending").length,
    acknowledged: records.filter((item) => item.status === "Acknowledged")
      .length,
    declined: records.filter((item) => item.status === "Declined").length,
  };

  const totalPages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageStart = (safePage - 1) * PAGE_SIZE;
  const pageRows = visible.slice(pageStart, pageStart + PAGE_SIZE);
  const firstVisibleRecord = visible.length ? pageStart + 1 : 0;
  const lastVisibleRecord = Math.min(pageStart + PAGE_SIZE, visible.length);
  const paginationItems = useMemo(
    () => buildPaginationItems(safePage, totalPages),
    [safePage, totalPages],
  );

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
    setForm(emptyForm());
    setSelectedCategory("");
    setEditingId(null);
    setFormOpen(true);
    setError("");
    setSuccess("");
  }

  function openEdit(item: RecordItem) {
    if (!canEdit) return setError("Edit permission is required.");
    if (!item.isActive) return;

    const nextAssetTag = item.assetTag ?? "";
    const match = assets.find((a) => a.assetTag === nextAssetTag);
    setSelectedCategory(normalizeCategory(match?.category));
    setForm({
      assignedUserId: item.assignedUserId ? String(item.assignedUserId) : "",
      reference: item.reference,
      assetTag: nextAssetTag,
      employeeId: item.employeeId ? String(item.employeeId) : "",
      employeeName: item.employeeName ?? "",
      issuedDate: item.issuedDate?.slice(0, 10) ?? "",
      status: item.status,
      notes: item.notes ?? "",
    });
    setEditingId(item.id);
    setViewing(null);
    setFormOpen(true);
    setError("");
    setSuccess("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function closeForm() {
    setForm(emptyForm());
    setSelectedCategory("");
    setEditingId(null);
    setFormOpen(false);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!userId) return;
    const creating = editingId === null;
    if (creating && !canAdd) return setError("Add permission is required.");
    if (!creating && !canEdit) return setError("Edit permission is required.");
    if (!form.reference.trim()) {
      setError("Reference is required.");
      return;
    }

    setSaving(true);
    setError("");
    setSuccess("");

    try {
      const response = await fetch(
        creating
          ? `${API_URL}/acknowledgements`
          : `${API_URL}/acknowledgements/${editingId}`,
        {
          method: creating ? "POST" : "PATCH",
          headers: authHeaders(true),
          body: JSON.stringify({
            assignedUserId: form.assignedUserId
              ? Number(form.assignedUserId)
              : null,
            reference: form.reference.trim(),
            assetTag: form.assetTag || null,
            employeeId: form.employeeId ? Number(form.employeeId) : null,
            employeeName: form.employeeName || null,
            issuedDate: form.issuedDate || null,
            status: form.status,
            notes: form.notes.trim() || null,
          }),
        },
      );

      const body = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(
          Array.isArray(body?.message)
            ? body.message.join(", ")
            : (body?.message ?? "Unable to save acknowledgement."),
        );
      }

      setSuccess(
        creating
          ? "Acknowledgement created successfully."
          : "Acknowledgement updated successfully.",
      );
      closeForm();
      await loadData();
    } catch (value) {
      setError(
        value instanceof Error
          ? value.message
          : "Unable to save acknowledgement.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(item: RecordItem) {
    if (!userId || !canDeactivate) {
      return setError("Deactivate permission is required.");
    }
    const next = !item.isActive;

    if (
      !window.confirm(
        `${next ? "Activate" : "Deactivate"} acknowledgement "${item.reference}"?`,
      )
    ) {
      return;
    }

    setUpdatingId(item.id);
    setError("");
    setSuccess("");

    try {
      const response = await fetch(
        `${API_URL}/acknowledgements/${item.id}/active`,
        {
          method: "PATCH",
          headers: authHeaders(true),
          body: JSON.stringify({ isActive: next }),
        },
      );

      const body = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(
          body?.message ?? "Unable to update acknowledgement status.",
        );
      }

      setSuccess(
        `Acknowledgement ${next ? "activated" : "deactivated"} successfully.`,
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

    const rows = [
      ["Reference", "Asset Tag", "Employee", "Issued Date", "Status", "Notes"],
      ...visible.map((item) => [
        item.reference,
        item.assetTag ?? "",
        item.employeeName ?? "",
        item.issuedDate ?? "",
        item.status,
        item.notes ?? "",
      ]),
    ];

    const csv = rows
      .map((row) =>
        row.map((value) => `"${value.replaceAll('"', '""')}"`).join(","),
      )
      .join("\n");

    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "acknowledgements.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  if (accessLoading) {
    return (
      <main className="session-loading">
        <div className="session-loading-card">
          <span className="session-loading-spinner" />
          <p>Loading acknowledgement permissions...</p>
        </div>
      </main>
    );
  }

  if (!canView) {
    return (
      <Master>
        <section className="content">
          <div className="ack-denied">
            <h1>Access denied</h1>
            <p>
              Your assigned role does not have View permission for
              Acknowledgement.
            </p>
            {error && <p>{error}</p>}
          </div>
        </section>
      </Master>
    );
  }

  return (
    <Master>
      <section className="content acknowledgement-page employees-page">
        <header className="ack-hero employee-hero">
          <div>
            <div className="eyebrow">Asset assignment</div>
            <h1>Acknowledgement</h1>
            <p>Confirm that assigned equipment has been received.</p>
          </div>
          <div className="button-row">
            {canExport && (
              <button className="btn" type="button" onClick={exportCsv}>
                Export CSV
              </button>
            )}
            {canAdd && !formOpen && (
              <button
                className="btn primary"
                type="button"
                onClick={openCreate}
              >
                Add Acknowledgement
              </button>
            )}
          </div>
        </header>

        {error && (
          <div className="ack-message employee-message error">{error}</div>
        )}
        {success && (
          <div className="ack-message employee-message success">{success}</div>
        )}

        <div className="ack-stats employee-stats">
          <article>
            <span>Total</span>
            <strong>{statistics.total}</strong>
          </article>
          <article>
            <span>Pending</span>
            <strong>{statistics.pending}</strong>
          </article>
          <article>
            <span>Acknowledged</span>
            <strong>{statistics.acknowledged}</strong>
          </article>
          <article>
            <span>Declined</span>
            <strong>{statistics.declined}</strong>
          </article>
        </div>

        {viewing && (
          <div
            className="ack-modal-backdrop"
            onMouseDown={() => setViewing(null)}
          >
            <section
              className="ack-modal"
              role="dialog"
              aria-modal="true"
              onMouseDown={(event) => event.stopPropagation()}
            >
              <header>
                <div>
                  <div className="eyebrow">Acknowledgement Detail</div>
                  <h2>{viewing.reference}</h2>
                  <p>{viewing.assetTag || "No asset selected"}</p>
                </div>
                <button type="button" onClick={() => setViewing(null)}>
                  x
                </button>
              </header>
              <div className="ack-detail-grid">
                {[
                  ["Employee", viewing.employeeName || "Not provided"],
                  ["Issued Date", viewing.issuedDate || "Not provided"],
                  ["Status", viewing.status],
                  ["Record", viewing.isActive ? "Active" : "Inactive"],
                  ["Created", new Date(viewing.createdAt).toLocaleString()],
                  ["Updated", new Date(viewing.updatedAt).toLocaleString()],
                ].map(([label, value]) => (
                  <div key={label}>
                    <span>{label}</span>
                    <strong>{value}</strong>
                  </div>
                ))}
                <div className="wide">
                  <span>Notes</span>
                  <strong>{viewing.notes || "No notes"}</strong>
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
                    Edit Acknowledgement
                  </button>
                )}
              </footer>
            </section>
          </div>
        )}

        {formOpen && (
          <section className="panel employee-editor">
            <div className="panel-head employee-heading ack-editor-head">
              <div>
                <h2>
                  {editingId === null
                    ? "Add New Acknowledgement"
                    : "Edit Acknowledgement"}
                </h2>
                <p>Enter asset receipt and acknowledgement details.</p>
              </div>
              <button
                className="employee-close"
                type="button"
                onClick={closeForm}
              >
                x
              </button>
            </div>
            <div className="panel-body">
              <form onSubmit={save}>
                <div className="ack-form-grid employee-form-grid">
                  <AssignedUserSelect
                    value={form.assignedUserId}
                    onChange={(assignedUserId) =>
                      setForm((current) => ({ ...current, assignedUserId }))
                    }
                    disabled={saving}
                  />
                  <div className="employee-field">
                    <label htmlFor="ack-reference">Reference</label>
                    <input
                      id="ack-reference"
                      type="text"
                      value={form.reference}
                      maxLength={100}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          reference: event.target.value,
                        }))
                      }
                      required
                    />
                  </div>

                  <div className="ack-asset-fields">
                    <div className="employee-field">
                      <label htmlFor="ack-category">Asset Category</label>
                      <select
                        id="ack-category"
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
                      <label htmlFor="ack-assetTag">Asset Tag</label>
                      <select
                        id="ack-assetTag"
                        value={form.assetTag}
                        onChange={(event) =>
                          handleAssetTagChange(event.target.value)
                        }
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
                    <label htmlFor="ack-employee">Employee</label>
                    <select
                      id="ack-employee"
                      value={form.employeeId}
                      onChange={(event) => {
                        const employee = employees.find(
                          (item) => String(item.id) === event.target.value,
                        );
                        setForm((current) => ({
                          ...current,
                          employeeId: event.target.value,
                          employeeName: employee?.fullName ?? "",
                        }));
                      }}
                    >
                      <option value="">Select employee</option>
                      {employees.map((employee) => (
                        <option key={employee.id} value={employee.id}>
                          {employee.fullName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="employee-field">
                    <label htmlFor="ack-issuedDate">Issued Date</label>
                    <input
                      id="ack-issuedDate"
                      type="date"
                      value={form.issuedDate}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          issuedDate: event.target.value,
                        }))
                      }
                    />
                  </div>
                  <div className="employee-field">
                    <label htmlFor="ack-status">Status</label>
                    <select
                      id="ack-status"
                      value={form.status}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          status: event.target.value as Status,
                        }))
                      }
                    >
                      <option value="Pending">Pending</option>
                      <option value="Acknowledged">Acknowledged</option>
                      <option value="Declined">Declined</option>
                    </select>
                  </div>
                  <div className="employee-field wide">
                    <label htmlFor="ack-notes">Notes</label>
                    <textarea
                      id="ack-notes"
                      rows={4}
                      maxLength={1000}
                      value={form.notes}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          notes: event.target.value,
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
                        ? "Create Acknowledgement"
                        : "Update Acknowledgement"}
                  </button>
                </div>
              </form>
            </div>
          </section>
        )}

        {!formOpen && (
          <section className="panel">
            <div className="ack-toolbar employee-toolbar">
              <div>
                <h2>Acknowledgement Records</h2>
                <p>{visible.length} matching records</p>
              </div>
              <div className="employee-filter-tools">
                <input
                  aria-label="Search acknowledgements"
                  placeholder="Search acknowledgements"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
                <select
                  aria-label="Filter by status"
                  value={filter}
                  onChange={(event) => setFilter(event.target.value)}
                >
                  <option value="">All statuses</option>
                  <option value="Pending">Pending</option>
                  <option value="Acknowledged">Acknowledged</option>
                  <option value="Declined">Declined</option>
                </select>
              </div>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Reference</th>
                    <th>Asset Tag</th>
                    <th>Employee</th>
                    <th>Issued Date</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={6} className="empty-table">
                        Loading acknowledgements...
                      </td>
                    </tr>
                  ) : pageRows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="empty-table">
                        No acknowledgements found.
                      </td>
                    </tr>
                  ) : (
                    pageRows.map((item) => (
                      <tr
                        key={item.id}
                        className={item.isActive ? "" : "ack-inactive"}
                      >
                        <td>
                          <strong>{item.reference}</strong>
                        </td>
                        <td>{item.assetTag || "-"}</td>
                        <td>{item.employeeName || "-"}</td>
                        <td>{item.issuedDate || "-"}</td>
                        <td>
                          <span
                            className={`ack-badge ${item.status.toLowerCase()}`}
                          >
                            {item.status}
                          </span>
                        </td>
                        <td>
                          <div className="table-actions">
                            <button
                              className="mini-btn view"
                              type="button"
                              onClick={() => setViewing(item)}
                            >
                              View
                            </button>
                            {canEdit && (
                              <button
                                className="mini-btn"
                                type="button"
                                disabled={!item.isActive}
                                onClick={() => openEdit(item)}
                              >
                                Edit
                              </button>
                            )}
                            {canDeactivate && (
                              <button
                                className={
                                  item.isActive
                                    ? "mini-btn deactivate"
                                    : "mini-btn activate"
                                }
                                type="button"
                                disabled={updatingId === item.id}
                                onClick={() => void toggleActive(item)}
                              >
                                {updatingId === item.id
                                  ? "Updating..."
                                  : item.isActive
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
              <footer className="ack-pagination employee-pagination">
                <p>
                  Showing {firstVisibleRecord} to {lastVisibleRecord} of{" "}
                  {visible.length} records
                </p>
                <div role="navigation" aria-label="Acknowledgements pagination">
                  <button
                    className="ack-page-number employee-page"
                    type="button"
                    aria-label="Previous page"
                    disabled={safePage === 1}
                    onClick={() => goToPage(safePage - 1)}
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
                        className="ack-page-number employee-page"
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
                          item === safePage
                            ? "ack-page-number employee-page active"
                            : "ack-page-number employee-page"
                        }
                        aria-current={item === safePage ? "page" : undefined}
                        style={
                          item === safePage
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
                    className="ack-page-number employee-page"
                    type="button"
                    aria-label="Next page"
                    disabled={safePage === totalPages}
                    onClick={() => goToPage(safePage + 1)}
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
        )}
      </section>
    </Master>
  );
}