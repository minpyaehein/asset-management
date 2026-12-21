"use client";

import {
  type CSSProperties,
  type FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import Master from "./master";
import AssignedUserSelect from "./assigned-user-select";

type AssetStatus = "Available" | "Assigned" | "Maintenance" | "Retired";

type AssetPermission = {
  module: string;
  access: "Own Only" | "Assigned" | "All";
  canView: boolean;
  canAdd: boolean;
  canEdit: boolean;
  canDeactivate: boolean;
  canExport: boolean;
};

type Asset = {
  id: number;
  assignedUserId: number | null;
  assetTag: string;
  category: string;
  brand: string | null;
  model: string | null;
  serialNumber: string | null;
  isSoftwareInstallable?: boolean;
  status: AssetStatus;
  assignedTo: string | null;
  purchaseDate: string | null;
  purchaseCost: string | null;
  warrantyEnd: string | null;
  location: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
};

type AssetForm = {
  assignedUserId: string;
  assetTag: string;
  category: string;
  brand: string;
  model: string;
  serialNumber: string;
  isSoftwareInstallable: boolean;
  status: AssetStatus;
  assignedTo: string;
  purchaseDate: string;
  purchaseCost: string;
  warrantyEnd: string;
  location: string;
  notes: string;
};

type CurrentUser = {
  id: number;
  roleId: number;
  status: "Active" | "Inactive";
};

type AssignedRole = {
  id: number;
  name: string;
  isActive: boolean;
  permissions: AssetPermission[];
};

type PageItem = number | "ellipsis";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";
const PAGE_SIZE = 10;

const FIELD_LABEL_STYLE = {
  display: "block",
  fontSize: "14px",
  fontWeight: 600,
  color: "#111827",
};

const FIELD_CONTROL_STYLE = {
  display: "block",
  width: "100%",
  padding: "10px 12px",
  fontSize: "14px",
  fontWeight: 500,
  border: "1px solid #d1d5db",
  borderRadius: "8px",
  backgroundColor: "#ffffff",
  color: "#111827",
  boxSizing: "border-box" as const,
};

const FIELD_SELECT_STYLE = {
  ...FIELD_CONTROL_STYLE,
  height: "44px",
  padding: "0 12px",
};

const PAGINATION_ACTIVE_STYLE: CSSProperties = {
  backgroundColor: "#112e6a",
  borderColor: "#112e6a",
  color: "#ffffff",
};

const categories = [
  "Laptop",
  "Desktop",
  "Monitor",
  "Printer",
  "Network Device",
  "Accessory",
];

const NEW_CATEGORY_OPTION = "__NEW_CATEGORY__";

const statuses: AssetStatus[] = [
  "Available",
  "Assigned",
  "Maintenance",
  "Retired",
];

const formStatuses: Exclude<AssetStatus, "Retired">[] = [
  "Available",
  "Assigned",
  "Maintenance",
];

function emptyForm(): AssetForm {
  return {
    assignedUserId: "",
    assetTag: "",
    category: "",
    brand: "",
    model: "",
    serialNumber: "",
    isSoftwareInstallable: false,
    status: "Available",
    assignedTo: "",
    purchaseDate: "",
    purchaseCost: "",
    warrantyEnd: "",
    location: "",
    notes: "",
  };
}

function dateInputValue(value: string | null) {
  return value ? value.slice(0, 10) : "";
}

function formatDate(value: string | null, includeTime = false) {
  if (!value) return "Not provided";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not provided";
  return includeTime ? date.toLocaleString() : date.toLocaleDateString();
}

function money(value: string | null) {
  if (!value) return "Not provided";
  const numericValue = Number(value);
  return Number.isFinite(numericValue)
    ? new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
      }).format(numericValue)
    : value;
}

function statusClass(status: AssetStatus) {
  return status.toLowerCase().replaceAll(" ", "-");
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

export default function Assets() {
  const router = useRouter();

  const [userId, setUserId] = useState<number | null>(null);
  const [permission, setPermission] = useState<AssetPermission | null>(null);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [form, setForm] = useState<AssetForm>(emptyForm);
  const [customCategoryMode, setCustomCategoryMode] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [viewingAsset, setViewingAsset] = useState<Asset | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [accessLoading, setAccessLoading] = useState(true);
  const [loading, setLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const [saving, setSaving] = useState(false);
  const [updatingStatusId, setUpdatingStatusId] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const canView = permission?.canView === true;
  const canAdd = permission?.canAdd === true;
  const canEdit = permission?.canEdit === true;
  const canDeactivate = permission?.canDeactivate === true;
  const canExport = permission?.canExport === true;

  const requestHeaders = useCallback(
    (json = false): Record<string, string> => {
      const token = sessionStorage.getItem("assetManagementAccessToken");
      return {
        Accept: "application/json",
        ...(json ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      };
    },
    [],
  );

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
      const user = userBody as CurrentUser;
      if (user.status !== "Active")
        throw new Error("Your user account is inactive.");
      const roleResponse = await fetch(`${API_URL}/roles/${user.roleId}`, {
        headers,
        cache: "no-store",
      });
      const roleBody = await roleResponse.json().catch(() => null);
      if (!roleResponse.ok)
        throw new Error(roleBody?.message ?? "Unable to load assigned role.");
      const role = roleBody as AssignedRole;
      if (!role.isActive) throw new Error("Your assigned role is inactive.");
      setUserId(user.id);

      setPermission(
        role.permissions.find((item) => item.module === "Assets & Hardware") ??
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

  const loadAssets = useCallback(async () => {
    if (!userId || !canView) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");

    try {
      const response = await fetch(`${API_URL}/assets`, {
        headers: requestHeaders(),
        cache: "no-store",
      });
      const body = await response.json().catch(() => null);

      if (!response.ok) {
        const message = Array.isArray(body?.message)
          ? body.message.join(", ")
          : body?.message;
        throw new Error(message || "Unable to load assets.");
      }

      const loadedAssets = Array.isArray(body) ? (body as Asset[]) : [];
      setAssets(loadedAssets);
      setCurrentPage((page) =>
        Math.min(page, Math.max(1, Math.ceil(loadedAssets.length / PAGE_SIZE))),
      );
    } catch (value) {
      setAssets([]);
      setError(
        value instanceof Error ? value.message : "Unable to load assets.",
      );
    } finally {
      setLoading(false);
    }
  }, [canView, requestHeaders, userId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadAccess();
  }, [loadAccess]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!accessLoading && canView) void loadAssets();
  }, [accessLoading, canView, loadAssets]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCurrentPage(1);
  }, [search, categoryFilter, statusFilter]);

  const categoryOptions = useMemo(() => {
    const extraCategories = assets
      .map((asset) => asset.category)
      .filter((category) => category && !categories.includes(category));
    return [...categories, ...Array.from(new Set(extraCategories))];
  }, [assets]);

  const formCategoryOptions = useMemo(() => {
    const combined = [...categoryOptions];
    if (form.category && !combined.includes(form.category)) {
      combined.push(form.category);
    }
    return Array.from(new Set(combined));
  }, [categoryOptions, form.category]);

  const filteredAssets = useMemo(() => {
    const query = search.trim().toLowerCase();

    return assets.filter((asset) => {
      const matchesCategory =
        categoryFilter === "All" || asset.category === categoryFilter;
      const matchesStatus =
        statusFilter === "All" || asset.status === statusFilter;
      const matchesSearch =
        !query ||
        [
          asset.assetTag,
          asset.category,
          asset.brand,
          asset.model,
          asset.serialNumber,
          asset.assignedTo,
          asset.location,
        ].some((value) =>
          String(value ?? "")
            .toLowerCase()
            .includes(query),
        );

      return matchesCategory && matchesStatus && matchesSearch;
    });
  }, [assets, search, categoryFilter, statusFilter]);

  const summary = useMemo(
    () => ({
      total: assets.length,
      available: assets.filter((asset) => asset.status === "Available").length,
      assigned: assets.filter((asset) => asset.status === "Assigned").length,
      maintenance: assets.filter((asset) => asset.status === "Maintenance")
        .length,
    }),
    [assets],
  );

  function handleCategorySelectChange(selectedValue: string) {
    if (selectedValue === NEW_CATEGORY_OPTION) {
      setCustomCategoryMode(true);
      setForm((current) => ({
        ...current,
        category: "",
      }));
      return;
    }

    setCustomCategoryMode(false);
    setForm((current) => ({
      ...current,
      category: selectedValue,
    }));
  }

  function openCreate() {
    if (!canAdd) {
      setError("Your role does not have Add permission for Assets & Hardware.");
      return;
    }

    setForm(emptyForm());
    setCustomCategoryMode(false);
    setEditingId(null);
    setFormOpen(true);
    setError("");
    setSuccess("");
  }

  function closeForm() {
    setForm(emptyForm());
    setCustomCategoryMode(false);
    setEditingId(null);
    setFormOpen(false);
  }

  function openEdit(asset: Asset) {
    if (!canEdit) {
      setError(
        "Your role does not have Edit permission for Assets & Hardware.",
      );
      return;
    }

    setForm({
      assignedUserId: asset.assignedUserId ? String(asset.assignedUserId) : "",
      assetTag: asset.assetTag,
      category: asset.category,
      brand: asset.brand ?? "",
      model: asset.model ?? "",
      serialNumber: asset.serialNumber ?? "",
      isSoftwareInstallable: Boolean(asset.isSoftwareInstallable),
      status: asset.status === "Retired" ? "Available" : asset.status,
      assignedTo: asset.assignedTo ?? "",
      purchaseDate: dateInputValue(asset.purchaseDate),
      purchaseCost: asset.purchaseCost ?? "",
      warrantyEnd: dateInputValue(asset.warrantyEnd),
      location: asset.location ?? "",
      notes: asset.notes ?? "",
    });
    setCustomCategoryMode(false);
    setEditingId(asset.id);
    setFormOpen(true);
    setViewingAsset(null);
    setError("");
    setSuccess("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function saveAsset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const creating = editingId === null;
    if (creating && !canAdd) return setError("Add permission is required.");
    if (!creating && !canEdit) return setError("Edit permission is required.");
    if (!form.assetTag.trim() || !form.category.trim()) {
      return setError("Asset tag and category are required.");
    }
    if (form.purchaseCost && Number(form.purchaseCost) < 0) {
      return setError("Purchase cost cannot be negative.");
    }

    setSaving(true);
    setError("");
    setSuccess("");

    try {
      const response = await fetch(
        creating ? `${API_URL}/assets` : `${API_URL}/assets/${editingId}`,
        {
          method: creating ? "POST" : "PATCH",
          headers: requestHeaders(true),
          body: JSON.stringify({
            assignedUserId: form.assignedUserId
              ? Number(form.assignedUserId)
              : null,
            assetTag: form.assetTag.trim(),
            category: form.category.trim(),
            brand: form.brand.trim() || null,
            model: form.model.trim() || null,
            serialNumber: form.serialNumber.trim() || null,
            isSoftwareInstallable: form.isSoftwareInstallable,
            status: form.status,
            assignedTo: form.assignedTo.trim() || null,
            purchaseDate: form.purchaseDate || null,
            purchaseCost: form.purchaseCost ? Number(form.purchaseCost) : null,
            warrantyEnd: form.warrantyEnd || null,
            location: form.location.trim() || null,
            notes: form.notes.trim() || null,
          }),
        },
      );
      const body = await response.json().catch(() => null);

      if (!response.ok) {
        const message = Array.isArray(body?.message)
          ? body.message.join(", ")
          : body?.message;
        throw new Error(message || "Unable to save asset.");
      }

      setSuccess(
        creating
          ? "Asset created successfully."
          : "Asset updated successfully.",
      );
      closeForm();
      await loadAssets();
    } catch (value) {
      setError(
        value instanceof Error ? value.message : "Unable to save asset.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function changeAssetStatus(asset: Asset) {
    if (!canDeactivate) {
      setError(
        "Your role does not have Deactivate permission for Assets & Hardware.",
      );
      return;
    }

    if (asset.status !== "Available" && asset.status !== "Retired") {
      setError('Only assets with "Available" status can be retired.');
      return;
    }

    const status: AssetStatus =
      asset.status === "Retired" ? "Available" : "Retired";
    const action = status === "Retired" ? "retire" : "restore";

    if (
      !window.confirm(
        `Are you sure you want to ${action} asset "${asset.assetTag}"?`,
      )
    ) {
      return;
    }

    setUpdatingStatusId(asset.id);
    setError("");
    setSuccess("");

    try {
      const response = await fetch(`${API_URL}/assets/${asset.id}/status`, {
        method: "PATCH",
        headers: requestHeaders(true),
        body: JSON.stringify({ status }),
      });
      const body = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(body?.message ?? `Unable to ${action} asset.`);
      }

      setSuccess(
        status === "Retired"
          ? "Asset retired successfully."
          : "Asset restored to available successfully.",
      );
      setViewingAsset(null);
      await loadAssets();
    } catch (value) {
      setError(
        value instanceof Error ? value.message : `Unable to ${action} asset.`,
      );
    } finally {
      setUpdatingStatusId(null);
    }
  }

  function exportCsv() {
    if (!canExport) {
      setError(
        "Your role does not have Export permission for Assets & Hardware.",
      );
      return;
    }

    const rows = [
      [
        "Asset Tag",
        "Category",
        "Brand",
        "Model",
        "Serial Number",
        "Status",
        "Assigned To",
        "Location",
      ],
      ...filteredAssets.map((asset) => [
        asset.assetTag,
        asset.category,
        asset.brand ?? "",
        asset.model ?? "",
        asset.serialNumber ?? "",
        asset.status,
        asset.assignedTo ?? "",
        asset.location ?? "",
      ]),
    ];

    const csv = rows
      .map((row) =>
        row
          .map((value) => `"${String(value).replaceAll('"', '""')}"`)
          .join(","),
      )
      .join("\n");

    const url = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "assets.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  const totalPages = Math.max(1, Math.ceil(filteredAssets.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pageStart = (safePage - 1) * PAGE_SIZE;
  const paginatedAssets = filteredAssets.slice(
    pageStart,
    pageStart + PAGE_SIZE,
  );
  const firstVisibleRecord = filteredAssets.length ? pageStart + 1 : 0;
  const lastVisibleRecord = Math.min(
    pageStart + PAGE_SIZE,
    filteredAssets.length,
  );
  const paginationItems = useMemo(
    () => buildPaginationItems(safePage, totalPages),
    [safePage, totalPages],
  );

  function goToPage(page: number) {
    setCurrentPage(Math.min(Math.max(page, 1), totalPages));
  }

  if (accessLoading) {
    return (
      <main className="session-loading">
        <div className="session-loading-card">
          <span className="session-loading-spinner" />
          <p>Loading asset permissions...</p>
        </div>
      </main>
    );
  }

  if (!canView) {
    return (
      <Master>
        <section className="content">
          <div className="asset-permission-denied">
            <h1>Access denied</h1>
            <p>
              Your assigned role does not have View permission for Assets &amp;
              Hardware.
            </p>
            {error && <p>{error}</p>}
          </div>
        </section>
      </Master>
    );
  }

  return (
    <Master>
      <section className="content assets-page">
        <header className="assets-hero">
          <div>
            <div className="eyebrow">Inventory</div>
            <h1>Assets &amp; Hardware</h1>
            <p>
              Manage asset details, assignment, warranty, and lifecycle status.
            </p>
          </div>
          <div className="button-row">
            {canExport && (
              <button className="btn" type="button" onClick={exportCsv}>
                Export CSV
              </button>
            )}
            {canAdd && (
              <button
                className="btn"
                type="button"
                onClick={() => router.push("/bulk-asset-import")}
              >
                Import Assets
              </button>
            )}
            {canAdd && !formOpen && (
              <button
                className="btn primary"
                type="button"
                onClick={openCreate}
              >
                Add New Asset
              </button>
            )}
          </div>
        </header>

        {error && (
          <div className="asset-message asset-error" role="alert">
            {error}
          </div>
        )}
        {success && (
          <div className="asset-message asset-success" role="status">
            {success}
          </div>
        )}

        <div className="asset-stats">
          <article>
            <span>Total assets</span>
            <strong>{summary.total}</strong>
          </article>
          <article>
            <span>Available</span>
            <strong>{summary.available}</strong>
          </article>
          <article>
            <span>Assigned</span>
            <strong>{summary.assigned}</strong>
          </article>
          <article>
            <span>Maintenance</span>
            <strong>{summary.maintenance}</strong>
          </article>
        </div>

        {viewingAsset && (
          <div
            className="asset-detail-backdrop"
            onMouseDown={() => setViewingAsset(null)}
          >
            <section
              className="asset-detail-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="asset-detail-title"
              onMouseDown={(event) => event.stopPropagation()}
            >
              <div className="asset-detail-header">
                <div>
                  <div className="eyebrow">Asset Detail</div>
                  <h2 id="asset-detail-title">{viewingAsset.assetTag}</h2>
                  <p>
                    {[viewingAsset.brand, viewingAsset.model]
                      .filter(Boolean)
                      .join(" · ") || viewingAsset.category}
                  </p>
                </div>
                <button
                  className="asset-close"
                  type="button"
                  aria-label="Close asset detail"
                  onClick={() => setViewingAsset(null)}
                >
                  ×
                </button>
              </div>

              <div className="asset-detail-grid">
                <div>
                  <span>Asset Tag</span>
                  <strong>{viewingAsset.assetTag}</strong>
                </div>
                <div>
                  <span>Category</span>
                  <strong>{viewingAsset.category}</strong>
                </div>
                <div>
                  <span>Brand</span>
                  <strong>{viewingAsset.brand || "Not provided"}</strong>
                </div>
                <div>
                  <span>Model</span>
                  <strong>{viewingAsset.model || "Not provided"}</strong>
                </div>
                <div>
                  <span>Serial Number</span>
                  <strong>{viewingAsset.serialNumber || "Not provided"}</strong>
                </div>
                <div>
                  <span>Software Installable</span>
                  <strong>
                    {viewingAsset.isSoftwareInstallable ? "Yes" : "No"}
                  </strong>
                </div>
                <div>
                  <span>Status</span>
                  <strong
                    className={`asset-status ${statusClass(viewingAsset.status)}`}
                  >
                    {viewingAsset.status}
                  </strong>
                </div>
                <div>
                  <span>Assigned To</span>
                  <strong>{viewingAsset.assignedTo || "Unassigned"}</strong>
                </div>
                <div>
                  <span>Location</span>
                  <strong>{viewingAsset.location || "Not provided"}</strong>
                </div>
                <div>
                  <span>Purchase Date</span>
                  <strong>{formatDate(viewingAsset.purchaseDate)}</strong>
                </div>
                <div>
                  <span>Purchase Cost</span>
                  <strong>{money(viewingAsset.purchaseCost)}</strong>
                </div>
                <div>
                  <span>Warranty End</span>
                  <strong>{formatDate(viewingAsset.warrantyEnd)}</strong>
                </div>
                <div>
                  <span>Created</span>
                  <strong>{formatDate(viewingAsset.createdAt, true)}</strong>
                </div>
                <div>
                  <span>Updated</span>
                  <strong>{formatDate(viewingAsset.updatedAt, true)}</strong>
                </div>
                <div className="asset-detail-notes">
                  <span>Notes</span>
                  <strong>{viewingAsset.notes || "No notes"}</strong>
                </div>
              </div>

              <div className="asset-detail-footer">
                <button
                  className="btn"
                  type="button"
                  onClick={() => setViewingAsset(null)}
                >
                  Close
                </button>
                {canEdit && (
                  <button
                    className="btn primary"
                    type="button"
                    onClick={() => openEdit(viewingAsset)}
                  >
                    Edit Asset
                  </button>
                )}
              </div>
            </section>
          </div>
        )}

        {formOpen && (
          <section className="panel asset-editor">
            <div className="panel-head asset-heading">
              <div>
                <h2>{editingId === null ? "Add New Asset" : "Edit Asset"}</h2>
                <p>
                  Enter the asset identity, assignment, cost, and warranty
                  details.
                </p>
              </div>
              <button
                className="asset-close"
                type="button"
                aria-label="Close asset form"
                onClick={closeForm}
              >
                ×
              </button>
            </div>

            <div className="panel-body">
              <form onSubmit={saveAsset}>
                <div className="asset-form-grid">
                  <div className="asset-field asset-assigned-user-field">
                    <AssignedUserSelect
                      value={form.assignedUserId}
                      onChange={(assignedUserId) =>
                        setForm((current) => ({
                          ...current,
                          assignedUserId,
                        }))
                      }
                      disabled={saving}
                    />
                  </div>
                  <div className="asset-field">
                    <label htmlFor="asset-tag" style={FIELD_LABEL_STYLE}>
                      Asset Tag
                    </label>
                    <input
                      id="asset-tag"
                      style={FIELD_SELECT_STYLE}
                      value={form.assetTag}
                      maxLength={100}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          assetTag: event.target.value,
                        }))
                      }
                      required
                    />
                  </div>
                  <div className="asset-field">
                    <label htmlFor="asset-category" style={FIELD_LABEL_STYLE}>
                      Category
                    </label>
                    {customCategoryMode ? (
                      <div style={{ display: "flex", gap: "8px" }}>
                        <input
                          id="asset-category"
                          style={FIELD_SELECT_STYLE}
                          placeholder="Enter new category"
                          value={form.category}
                          maxLength={100}
                          onChange={(event) =>
                            setForm((current) => ({
                              ...current,
                              category: event.target.value,
                            }))
                          }
                          required
                        />
                        <button
                          className="btn"
                          type="button"
                          onClick={() => {
                            setCustomCategoryMode(false);
                            setForm((current) => ({
                              ...current,
                              category: "",
                            }));
                          }}
                        >
                          List
                        </button>
                      </div>
                    ) : (
                      <select
                        id="asset-category"
                        style={FIELD_SELECT_STYLE}
                        value={form.category}
                        onChange={(event) =>
                          handleCategorySelectChange(event.target.value)
                        }
                        required
                      >
                        <option value="" disabled>
                          Select category
                        </option>
                        {formCategoryOptions.map((value) => (
                          <option key={value} value={value}>
                            {value}
                          </option>
                        ))}
                        <option value={NEW_CATEGORY_OPTION}>New Category</option>
                      </select>
                    )}
                  </div>
                  <div className="asset-field">
                    <label htmlFor="asset-brand" style={FIELD_LABEL_STYLE}>
                      Brand
                    </label>
                    <input
                      id="asset-brand"
                      style={FIELD_SELECT_STYLE}
                      value={form.brand}
                      maxLength={100}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          brand: event.target.value,
                        }))
                      }
                    />
                  </div>
                  <div className="asset-field">
                    <label htmlFor="asset-model" style={FIELD_LABEL_STYLE}>
                      Model
                    </label>
                    <input
                      id="asset-model"
                      style={FIELD_SELECT_STYLE}
                      value={form.model}
                      maxLength={100}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          model: event.target.value,
                        }))
                      }
                    />
                  </div>
                  <div className="asset-field">
                    <label htmlFor="asset-serial" style={FIELD_LABEL_STYLE}>
                      Serial Number
                    </label>
                    <input
                      id="asset-serial"
                      style={FIELD_SELECT_STYLE}
                      value={form.serialNumber}
                      maxLength={150}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          serialNumber: event.target.value,
                        }))
                      }
                    />
                  </div>
                  <div className="asset-field">
                    <label htmlFor="asset-status" style={FIELD_LABEL_STYLE}>
                      Status
                    </label>
                    <select
                      id="asset-status"
                      style={FIELD_SELECT_STYLE}
                      value={form.status}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          status: event.target.value as AssetStatus,
                        }))
                      }
                    >
                      {formStatuses.map((value) => (
                        <option key={value} value={value}>
                          {value}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="asset-field">
                    <label htmlFor="asset-location" style={FIELD_LABEL_STYLE}>
                      Location
                    </label>
                    <input
                      id="asset-location"
                      style={FIELD_SELECT_STYLE}
                      value={form.location}
                      maxLength={150}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          location: event.target.value,
                        }))
                      }
                    />
                  </div>
                  <div className="asset-field">
                    <label htmlFor="purchase-date" style={FIELD_LABEL_STYLE}>
                      Purchase Date
                    </label>
                    <input
                      id="purchase-date"
                      type="date"
                      style={FIELD_SELECT_STYLE}
                      value={form.purchaseDate}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          purchaseDate: event.target.value,
                        }))
                      }
                    />
                  </div>
                  <div className="asset-field">
                    <label htmlFor="purchase-cost" style={FIELD_LABEL_STYLE}>
                      Purchase Cost
                    </label>
                    <input
                      id="purchase-cost"
                      type="number"
                      min="0"
                      step="0.01"
                      style={FIELD_SELECT_STYLE}
                      value={form.purchaseCost}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          purchaseCost: event.target.value,
                        }))
                      }
                    />
                  </div>
                  <div className="asset-field">
                    <label htmlFor="warranty-end" style={FIELD_LABEL_STYLE}>
                      Warranty End
                    </label>
                    <input
                      id="warranty-end"
                      type="date"
                      style={FIELD_SELECT_STYLE}
                      value={form.warrantyEnd}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          warrantyEnd: event.target.value,
                        }))
                      }
                    />
                  </div>
                  <div className="asset-field asset-checkbox-field">
                    <label
                      htmlFor="asset-software-installable"
                      className="asset-inline-checkbox"
                    >
                      <input
                        id="asset-software-installable"
                        type="checkbox"
                        className="asset-checkbox-input"
                        checked={form.isSoftwareInstallable}
                        disabled={saving}
                        onChange={(event) =>
                          setForm((current) => ({
                            ...current,
                            isSoftwareInstallable: event.target.checked,
                          }))
                        }
                      />
                      <span>Software-installable</span>
                    </label>
                  </div>
                  <div className="asset-field asset-notes-field">
                    <label htmlFor="asset-notes" style={FIELD_LABEL_STYLE}>
                      Notes
                    </label>
                    <textarea
                      id="asset-notes"
                      rows={4}
                      maxLength={1000}
                      style={FIELD_CONTROL_STYLE}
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
                  <button
                    className="btn"
                    type="button"
                    onClick={closeForm}
                    disabled={saving}
                  >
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
                        ? "Create Asset"
                        : "Update Asset"}
                  </button>
                </div>
              </form>
            </div>
          </section>
        )}

        {!formOpen && (
          <section className="panel asset-records">
            <div className="asset-toolbar">
              <div>
                <h2>Asset Records</h2>
                <p>{filteredAssets.length} matching assets</p>
              </div>
              <div className="asset-filter-tools">
                <input
                  aria-label="Search assets"
                  placeholder="Search tag, model, serial, person, or location"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
                <select
                  aria-label="Filter assets by category"
                  value={categoryFilter}
                  onChange={(event) => setCategoryFilter(event.target.value)}
                >
                  <option value="All">All categories</option>
                  {categoryOptions.map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter assets by status"
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value)}
                >
                  <option value="All">All statuses</option>
                  {statuses.map((status) => (
                    <option key={status}>{status}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Asset Tag</th>
                    <th>Category</th>
                    <th>Brand / Model</th>
                    <th>Status</th>
                    <th>Location</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={6} className="empty-table">
                        Loading assets...
                      </td>
                    </tr>
                  ) : paginatedAssets.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="empty-table">
                        No assets found.
                      </td>
                    </tr>
                  ) : (
                    paginatedAssets.map((asset) => {
                      const isRetired = asset.status === "Retired";
                      const canRetireOrRestore =
                        asset.status === "Available" || isRetired;

                      return (
                        <tr
                          key={asset.id}
                          className={isRetired ? "asset-inactive-row" : ""}
                          style={isRetired ? { opacity: 0.55 } : undefined}
                        >
                          <td>
                            <strong>{asset.assetTag}</strong>
                            <small className="asset-serial-copy">
                              {asset.serialNumber || "No serial number"}
                            </small>
                          </td>
                          <td>{asset.category}</td>
                          <td>
                            {[asset.brand, asset.model]
                              .filter(Boolean)
                              .join(" · ") || "—"}
                          </td>
                          <td>
                            <span
                              className={`asset-status ${statusClass(asset.status)}`}
                            >
                              {asset.status}
                            </span>
                          </td>
                          <td>{asset.location || "—"}</td>
                          <td>
                            <div className="table-actions">
                              <button
                                className="mini-btn view"
                                type="button"
                                onClick={() => setViewingAsset(asset)}
                              >
                                View
                              </button>
                              {canEdit && (
                                <button
                                  className="mini-btn"
                                  type="button"
                                  onClick={() => openEdit(asset)}
                                >
                                  Edit
                                </button>
                              )}
                              {canDeactivate && (
                                <button
                                  className={
                                    isRetired
                                      ? "mini-btn activate"
                                      : "mini-btn deactivate"
                                  }
                                  type="button"
                                  disabled={
                                    updatingStatusId === asset.id ||
                                    !canRetireOrRestore
                                  }
                                  aria-disabled={!canRetireOrRestore}
                                  style={
                                    canRetireOrRestore
                                      ? undefined
                                      : { opacity: 0.45, cursor: "not-allowed" }
                                  }
                                  title={
                                    canRetireOrRestore
                                      ? isRetired
                                        ? "Restore asset to Available"
                                        : "Retire available asset"
                                      : 'Only "Available" assets can be retired'
                                  }
                                  onClick={() => void changeAssetStatus(asset)}
                                >
                                  {updatingStatusId === asset.id
                                    ? "Updating..."
                                    : isRetired
                                      ? "Restore"
                                      : "Retire"}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {filteredAssets.length > PAGE_SIZE && (
              <footer className="asset-pagination">
                <p>
                  Showing {firstVisibleRecord} to {lastVisibleRecord} of{" "}
                  {filteredAssets.length} assets
                </p>
                <div role="navigation" aria-label="Assets pagination">
                  <button
                    className="asset-page"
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
                        className="asset-page"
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
                          item === safePage ? "asset-page active" : "asset-page"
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
                    className="asset-page"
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