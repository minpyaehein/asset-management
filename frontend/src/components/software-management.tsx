"use client";

import {
  type CSSProperties,
  type FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import Master from "./master";
import AssignedUserSelect from "./assigned-user-select";

type Tab = "licenses" | "installations";
type Permission = {
  module: string;
  access: "Own Only" | "Assigned" | "All";
  canView: boolean;
  canAdd: boolean;
  canEdit: boolean;
  canDeactivate: boolean;
  canExport: boolean;
};
type Row = Record<string, string | number | boolean | null> & {
  id: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};
type UserResponse = {
  id: number;
  roleId: number;
  fullName: string;
  status: "Active" | "Inactive";
};
type RoleResponse = {
  id: number;
  name: string;
  isActive: boolean;
  permissions: Permission[];
};
type AssetResponse = {
  id: number;
  assetTag: string;
  category?: string | null;
  isSoftwareInstallable?: boolean | null;
  brand?: string | null;
  name?: string | null;
  assetName?: string | null;
  product?: string | null;
  model?: string | null;
  isActive: boolean;
  status?: string | null;
};
type Field = {
  key: string;
  label: string;
  type?:
    | "text"
    | "date"
    | "number"
    | "select"
    | "asset-select"
    | "license-select";
  optional?: boolean;
  options?: string[];
};
type PageItem = number | "ellipsis";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";
const PAGE_SIZE = 10;

const PAGINATION_ACTIVE_STYLE: CSSProperties = {
  backgroundColor: "#112e6a",
  borderColor: "#112e6a",
  color: "#ffffff",
};

const config: Record<
  Tab,
  { title: string; intro: string; endpoint: string; fields: Field[] }
> = {
  licenses: {
    title: "Software Licenses",
    intro:
      "Manage license keys, purchased seats, purchase dates, and license end dates.",
    endpoint: "licenses",
    fields: [
      { key: "product", label: "Product" },
      { key: "vendor", label: "Vendor" },
      { key: "licenseKey", label: "License Key", optional: true },
      { key: "seats", label: "Seats Used", type: "number", optional: true },
      { key: "purchasedDate", label: "Purchased Date", type: "date" },
      { key: "expiry", label: "License End Date", type: "date" },
      { key: "notes", label: "Notes", optional: true },
    ],
  },
  installations: {
    title: "Software Installations",
    intro: "Register software against an asset and a valid license.",
    endpoint: "installations",
    fields: [
      { key: "assetTag", label: "Asset Tag", type: "asset-select" },
      { key: "license", label: "License", type: "license-select" },
      { key: "installedDate", label: "Installed Date", type: "date" },
      { key: "installedBy", label: "Installed By" },
      { key: "notes", label: "Notes", optional: true },
    ],
  },
};

function recordStatus(row: Row) {
  return row.isActive ? "Active" : "Inactive";
}

function readRows(body: unknown): Row[] {
  if (Array.isArray(body)) return body as Row[];
  if (body && typeof body === "object") {
    const value = body as { data?: unknown; items?: unknown };
    if (Array.isArray(value.data)) return value.data as Row[];
    if (Array.isArray(value.items)) return value.items as Row[];
  }
  return [];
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

export default function SoftwareManagement() {
  const [userId, setUserId] = useState<number | null>(null);
  const [permission, setPermission] = useState<Permission | null>(null);
  const [currentUserName, setCurrentUserName] = useState("");
  const [tab, setTab] = useState<Tab>("licenses");
  const [rows, setRows] = useState<Record<Tab, Row[]>>({
    licenses: [],
    installations: [],
  });
  const [assets, setAssets] = useState<AssetResponse[]>([]);
  const [selectedAssetCategory, setSelectedAssetCategory] = useState("");
  const [assetsLoading, setAssetsLoading] = useState(false);
  const [licenseProducts, setLicenseProducts] = useState<Row[]>([]);
  const [licensesLoading, setLicensesLoading] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});
  const [formOpen, setFormOpen] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [editingId, setEditingId] = useState<number | null>(null);
  const [viewingRow, setViewingRow] = useState<Row | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const [accessLoading, setAccessLoading] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [updatingId, setUpdatingId] = useState<number | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const current = config[tab];
  const canView = permission?.canView === true;
  const canAdd = permission?.canAdd === true;
  const canEdit = permission?.canEdit === true;
  const canDeactivate = permission?.canDeactivate === true;
  const canExport = permission?.canExport === true;

  const headers = useCallback(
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
      const auth = {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
      };
      const userResponse = await fetch(`${API_URL}/users/me`, {
        headers: auth,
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
      const user = userBody as UserResponse;
      if (user.status !== "Active")
        throw new Error("Your user account is inactive.");
      const roleResponse = await fetch(`${API_URL}/roles/${user.roleId}`, {
        headers: auth,
        cache: "no-store",
      });
      const roleBody = await roleResponse.json().catch(() => null);
      if (!roleResponse.ok)
        throw new Error(roleBody?.message ?? "Unable to load assigned role.");
      const role = roleBody as RoleResponse;
      if (!role.isActive) throw new Error("Your assigned role is inactive.");
      setUserId(user.id);
      setCurrentUserName(user.fullName?.trim() || "");
      setPermission(
        role.permissions.find((item) => item.module === "Software & Warranty") ??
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
    if (!userId || !canView) return;
    setAssetsLoading(true);
    try {
      const response = await fetch(`${API_URL}/assets`, {
        headers: headers(),
        cache: "no-store",
      });
      const body = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(
          Array.isArray(body?.message)
            ? body.message.join(", ")
            : body?.message || "Unable to load assets.",
        );
      const loaded: AssetResponse[] = Array.isArray(body)
        ? body
        : Array.isArray(body?.data)
          ? body.data
          : Array.isArray(body?.items)
            ? body.items
            : [];
      setAssets(
        loaded
          .filter((asset) => {
            const status = String(asset.status ?? "")
              .trim()
              .toLowerCase();
            return (
              asset.isSoftwareInstallable === true &&
              asset.isActive !== false &&
              Boolean(asset.assetTag?.trim()) &&
              status !== "inactive" &&
              status !== "retired"
            );
          })
          .sort((a, b) =>
            a.assetTag.localeCompare(b.assetTag, undefined, {
              numeric: true,
              sensitivity: "base",
            }),
          ),
      );
    } catch (value) {
      setAssets([]);
      setError(
        value instanceof Error ? value.message : "Unable to load assets.",
      );
    } finally {
      setAssetsLoading(false);
    }
  }, [canView, headers, userId]);

  const loadLicenseProducts = useCallback(async () => {
    if (!userId || !canView) return;
    setLicensesLoading(true);
    try {
      const response = await fetch(`${API_URL}/software-management/licenses`, {
        headers: headers(),
        cache: "no-store",
      });
      const body = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(
          Array.isArray(body?.message)
            ? body.message.join(", ")
            : body?.message || "Unable to load software license products.",
        );
      setLicenseProducts(
        readRows(body).filter(
          (license) =>
            license.isActive !== false && String(license.product ?? "").trim(),
        ),
      );
    } catch (value) {
      setLicenseProducts([]);
      setError(
        value instanceof Error
          ? value.message
          : "Unable to load software license products.",
      );
    } finally {
      setLicensesLoading(false);
    }
  }, [canView, headers, userId]);

  const loadRows = useCallback(async () => {
    if (!userId || !canView) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const response = await fetch(
        `${API_URL}/software-management/${current.endpoint}`,
        { headers: headers(), cache: "no-store" },
      );
      const body = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(body?.message ?? `Unable to load ${current.title}.`);

      const loadedCurrent = readRows(body);
      let loadedInstallations: Row[] | null = null;
      if (tab === "licenses") {
        const installsResponse = await fetch(
          `${API_URL}/software-management/installations`,
          { headers: headers(), cache: "no-store" },
        );
        if (installsResponse.ok) {
          const installsBody = await installsResponse.json().catch(() => null);
          loadedInstallations = readRows(installsBody);
        }
      }

      setRows((all) => ({
        ...all,
        [tab]: loadedCurrent,
        ...(loadedInstallations !== null
          ? { installations: loadedInstallations }
          : {}),
      }));
      setCurrentPage((page) =>
        Math.min(page, Math.max(1, Math.ceil(loadedCurrent.length / PAGE_SIZE))),
      );
    } catch (value) {
      setError(
        value instanceof Error
          ? value.message
          : `Unable to load ${current.title}.`,
      );
    } finally {
      setLoading(false);
    }
  }, [canView, current.endpoint, current.title, headers, tab, userId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadAccess();
  }, [loadAccess]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!accessLoading && canView) void loadRows();
  }, [accessLoading, canView, loadRows]);

  useEffect(() => {
    if (!accessLoading && canView && tab === "installations") {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      void loadAssets();
      // eslint-disable-next-line react-hooks/set-state-in-effect
      void loadLicenseProducts();
    }
  }, [accessLoading, canView, loadAssets, loadLicenseProducts, tab]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCurrentPage(1);
  }, [search, filter, tab]);

  useEffect(() => {
    if (
      tab === "installations" &&
      editingId === null &&
      currentUserName &&
      !form.installedBy
    ) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setForm((currentForm) => ({
        ...currentForm,
        installedBy: currentUserName,
      }));
    }
  }, [currentUserName, editingId, form.installedBy, tab]);

  useEffect(() => {
    if (tab !== "installations" || !form.assetTag || selectedAssetCategory) {
      return;
    }
    const matchedAsset = assets.find((a) => a.assetTag === form.assetTag);
    const matchedCategory = normalizeCategory(matchedAsset?.category);
    if (matchedCategory) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSelectedAssetCategory(matchedCategory);
    }
  }, [assets, form.assetTag, selectedAssetCategory, tab]);

  const assetCategories = useMemo(() => {
    const categories = new Set<string>();
    assets.forEach((asset) => {
      const cat = normalizeCategory(asset.category);
      if (cat) categories.add(cat);
    });
    return Array.from(categories).sort((a, b) => a.localeCompare(b));
  }, [assets]);

  const filteredAssets = useMemo(() => {
    const list = selectedAssetCategory
      ? assets.filter(
          (asset) => normalizeCategory(asset.category) === selectedAssetCategory,
        )
      : assets;
    return [...list].sort((a, b) =>
      a.assetTag.localeCompare(b.assetTag, undefined, {
        numeric: true,
        sensitivity: "base",
      }),
    );
  }, [assets, selectedAssetCategory]);

  const availableLicenseProducts = useMemo(() => {
    const products = new Map<string, Row>();
    licenseProducts.forEach((license) => {
      const product = String(license.product ?? "").trim();
      if (product && !products.has(product)) products.set(product, license);
    });
    return [...products.values()].sort((a, b) =>
      String(a.product).localeCompare(String(b.product), undefined, {
        numeric: true,
        sensitivity: "base",
      }),
    );
  }, [licenseProducts]);

  const visibleRows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return rows[tab].filter((row) => {
      const matchesSearch =
        !term ||
        Object.values(row).map(String).join(" ").toLowerCase().includes(term);
      return matchesSearch && (!filter || recordStatus(row) === filter);
    });
  }, [filter, rows, search, tab]);

  const totalPages = Math.max(1, Math.ceil(visibleRows.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pageStart = (safePage - 1) * PAGE_SIZE;
  const pageRows = visibleRows.slice(pageStart, pageStart + PAGE_SIZE);
  const firstVisibleRecord = visibleRows.length ? pageStart + 1 : 0;
  const lastVisibleRecord = Math.min(
    pageStart + PAGE_SIZE,
    visibleRows.length,
  );
  const paginationItems = useMemo(
    () => buildPaginationItems(safePage, totalPages),
    [safePage, totalPages],
  );
  const filterOptions = ["Active", "Inactive"];

  function goToPage(page: number) {
    setCurrentPage(Math.min(Math.max(page, 1), totalPages));
  }

  function formatLicenseSeatsUsed(row: Row) {
    const productName = String(row.product ?? "").trim();
    const used = rows.installations.filter(
      (item) =>
        item.isActive !== false &&
        String(item.license ?? "").trim().toLowerCase() ===
          productName.toLowerCase(),
    ).length;

    const rawSeats = row.seats;
    const isUnlimited =
      rawSeats === null ||
      rawSeats === undefined ||
      String(rawSeats).trim() === "";
    const totalSeats = isUnlimited ? "Unlimited" : String(rawSeats);
    return `${used}/${totalSeats}`;
  }

  function updateField(key: string, value: string) {
    setForm((old) => ({ ...old, [key]: value }));
    setFieldErrors((old) => {
      if (!old[key]) return old;
      const next = { ...old };
      delete next[key];
      return next;
    });
  }

  function handleAssetCategoryChange(nextCategory: string) {
    setSelectedAssetCategory(nextCategory);
    setForm((old) => {
      if (!old.assetTag || !nextCategory) return old;
      const match = assets.find((a) => a.assetTag === old.assetTag);
      if (!match || normalizeCategory(match.category) !== nextCategory) {
        return { ...old, assetTag: "" };
      }
      return old;
    });
    setFieldErrors((old) => {
      if (!old.assetTag) return old;
      const next = { ...old };
      delete next.assetTag;
      return next;
    });
  }

  function handleAssetTagChange(nextAssetTag: string) {
    updateField("assetTag", nextAssetTag);
    if (!nextAssetTag) return;
    const match = assets.find((a) => a.assetTag === nextAssetTag);
    const cat = normalizeCategory(match?.category);
    if (cat) {
      setSelectedAssetCategory(cat);
    }
  }

  function resetForm(targetTab: Tab = tab, close = false) {
    setForm(
      targetTab === "installations" && currentUserName
        ? { installedBy: currentUserName, assignedUserId: "" }
        : { assignedUserId: "" },
    );
    setSelectedAssetCategory("");
    setFieldErrors({});
    setEditingId(null);
    if (close) setFormOpen(false);
  }

  function openCreateForm() {
    if (!canAdd) return setError("Add permission is required.");
    resetForm(tab, false);
    setFormOpen(true);
    setError("");
    setSuccess("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function changeTab(next: Tab) {
    setTab(next);
    setFilter("");
    setSearch("");
    resetForm(next, true);
    setViewingRow(null);
  }

  function editRow(row: Row) {
    if (!canEdit) return setError("Edit permission is required.");
    const next: Record<string, string> = {};
    next.assignedUserId =
      row.assignedUserId == null ? "" : String(row.assignedUserId);
    current.fields.forEach(({ key }) => {
      next[key] = row[key] == null ? "" : String(row[key]);
    });
    const matchedAsset = assets.find((a) => a.assetTag === next.assetTag);
    setSelectedAssetCategory(normalizeCategory(matchedAsset?.category));
    setForm(next);
    setFieldErrors({});
    setEditingId(row.id);
    setFormOpen(true);
    setViewingRow(null);
    setError("");
    setSuccess("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const creating = editingId === null;
    if (creating && !canAdd) return setError("Add permission is required.");
    if (!creating && !canEdit) return setError("Edit permission is required.");
    setError("");
    setSuccess("");
    setFieldErrors({});
    const validationErrors: Record<string, string> = {};
    current.fields.forEach((field) => {
      if (!field.optional && !(form[field.key]?.trim() ?? ""))
        validationErrors[field.key] = `${field.label} is required.`;
    });

    if (tab === "installations") {
      const product = form.license?.trim() ?? "";
      const selectedAssetTag = String(form.assetTag ?? "")
        .trim()
        .toLowerCase();
      const selectedLicense = String(form.license ?? "")
        .trim()
        .toLowerCase();
      const duplicateInstallation = rows.installations.some(
        (item) =>
          item.id !== editingId &&
          String(item.assetTag ?? "")
            .trim()
            .toLowerCase() === selectedAssetTag &&
          String(item.license ?? "")
            .trim()
            .toLowerCase() === selectedLicense,
      );
      if (selectedAssetTag && selectedLicense && duplicateInstallation) {
        validationErrors.assetTag =
          "This asset already has the selected license installed.";
        validationErrors.license =
          "This Asset Tag and License combination already exists.";
      }

      const license = licenseProducts.find(
        (item) => String(item.product ?? "").trim() === product,
      );
      if (product && !license)
        validationErrors.license =
          "Select a valid active software license product.";
      if (license) {
        const rawSeats = license.seats;
        const hasSeatLimit =
          rawSeats !== null &&
          rawSeats !== undefined &&
          String(rawSeats).trim() !== "";
        const seats = hasSeatLimit ? Number(rawSeats) : null;
        const used = rows.installations.filter(
          (item) =>
            item.isActive !== false &&
            item.id !== editingId &&
            String(item.license ?? "").trim() === product,
        ).length;
        if (hasSeatLimit && (!Number.isFinite(seats) || Number(seats) <= 0))
          validationErrors.license = `${product} has an invalid purchased seat limit.`;
        else if (hasSeatLimit && used >= Number(seats))
          validationErrors.license = `${product} has reached its seat limit (${used}/${seats}).`;
      }
    }

    if (Object.keys(validationErrors).length) {
      setFieldErrors(validationErrors);
      setError("Please correct the highlighted fields.");
      return;
    }
    setSaving(true);
    try {
      const payload: Record<string, string | number | null> = {
        assignedUserId: form.assignedUserId ? Number(form.assignedUserId) : null,
      };
      current.fields.forEach((field) => {
        const value = form[field.key]?.trim() ?? "";
        payload[field.key] =
          field.type === "number"
            ? value === ""
              ? null
              : Number.parseInt(value, 10)
            : value || null;
      });
      const response = await fetch(
        editingId === null
          ? `${API_URL}/software-management/${current.endpoint}`
          : `${API_URL}/software-management/${current.endpoint}/${editingId}`,
        {
          method: editingId === null ? "POST" : "PATCH",
          headers: headers(true),
          body: JSON.stringify(payload),
        },
      );
      const body = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(
          Array.isArray(body?.message)
            ? body.message.join(", ")
            : body?.message || "Unable to save record.",
        );
      setSuccess(
        creating
          ? "Record created successfully."
          : "Record updated successfully.",
      );
      resetForm(tab, true);
      await loadRows();
    } catch (value) {
      setError(
        value instanceof Error ? value.message : "Unable to save record.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function changeStatus(row: Row) {
    if (!canDeactivate) return setError("Deactivate permission is required.");
    const next = !row.isActive;
    if (
      !window.confirm(
        `Are you sure you want to ${next ? "activate" : "deactivate"} this record?`,
      )
    )
      return;
    setUpdatingId(row.id);
    setError("");
    setSuccess("");
    try {
      const response = await fetch(
        `${API_URL}/software-management/${current.endpoint}/${row.id}/status`,
        {
          method: "PATCH",
          headers: headers(true),
          body: JSON.stringify({ isActive: next }),
        },
      );
      const body = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(body?.message ?? "Unable to update record status.");
      setSuccess(
        next
          ? "Record activated successfully."
          : "Record deactivated successfully.",
      );
      await loadRows();
    } catch (value) {
      setError(
        value instanceof Error
          ? value.message
          : "Unable to update record status.",
      );
    } finally {
      setUpdatingId(null);
    }
  }

  function exportCsv() {
    if (!canExport) {
      setError("Export permission is required.");
      return;
    }
    const data = [
      current.fields.map((field) => field.label),
      ...visibleRows.map((row) =>
        current.fields.map((field) =>
          field.key === "seats" && tab === "licenses"
            ? formatLicenseSeatsUsed(row)
            : String(row[field.key] ?? ""),
        ),
      ),
    ];
    const csv = data
      .map((line) =>
        line.map((value) => `"${value.replaceAll('"', '""')}"`).join(","),
      )
      .join("\n");
    const url = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `software-${tab}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  if (accessLoading)
    return (
      <main className="session-loading">
        <div className="session-loading-card">
          <span className="session-loading-spinner" />
          <p>Loading Software &amp; Warranty permissions...</p>
        </div>
      </main>
    );
  if (!canView)
    return (
      <Master>
        <section className="content">
          <div className="software-permission-denied">
            <h1>Access denied</h1>
            <p>
              Your assigned role does not have View permission for Software
              &amp; Warranty.
            </p>
            {error && <p>{error}</p>}
          </div>
        </section>
      </Master>
    );

  return (
    <Master>
      <section className="content software-page employees-page">
        <header className="software-hero employee-hero">
          <div>
            <div className="eyebrow">Software workspace</div>
            <h1>Software Management</h1>
            <p>Manage software licenses and installations.</p>
          </div>
          <div className="button-row software-hero-actions">
            {canExport && (
              <button className="btn" type="button" onClick={exportCsv}>
                Export Current Tab
              </button>
            )}
            {canAdd && !formOpen && (
              <button
                className="btn primary"
                type="button"
                onClick={openCreateForm}
              >
                Create
              </button>
            )}
          </div>
        </header>

        {error && (
          <div className="software-message employee-message error">{error}</div>
        )}
        {success && (
          <div className="software-message employee-message success">
            {success}
          </div>
        )}

        <div className="software-stats employee-stats">
          <article>
            <span>Current Records</span>
            <strong>{rows[tab].length}</strong>
          </article>
          <article>
            <span>Active</span>
            <strong>{rows[tab].filter((row) => row.isActive).length}</strong>
          </article>
          <article>
            <span>Inactive</span>
            <strong>{rows[tab].filter((row) => !row.isActive).length}</strong>
          </article>
          <article>
            <span>Workspace</span>
            <strong>{tab === "licenses" ? "Licenses" : "Installs"}</strong>
          </article>
        </div>

        {viewingRow && (
          <div
            className="software-detail-backdrop"
            onMouseDown={() => setViewingRow(null)}
          >
            <section
              className="software-detail-dialog"
              role="dialog"
              aria-modal="true"
              onMouseDown={(event) => event.stopPropagation()}
            >
              <header>
                <div>
                  <div className="eyebrow">{current.title}</div>
                  <h2>
                    {String(
                      viewingRow.product ??
                        viewingRow.license ??
                        viewingRow.assetTag ??
                        "Record details",
                    )}
                  </h2>
                  <p>
                    {viewingRow.isActive ? "Active record" : "Inactive record"}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Close details"
                  onClick={() => setViewingRow(null)}
                >
                  ×
                </button>
              </header>
              <div className="software-detail-grid">
                {current.fields.map((field) => (
                  <div
                    className={
                      field.key === "notes" || field.key === "licenseKey"
                        ? "wide"
                        : ""
                    }
                    key={field.key}
                  >
                    <span>{field.label}</span>
                    <strong>
                      {field.key === "seats" && tab === "licenses"
                        ? formatLicenseSeatsUsed(viewingRow)
                        : String(viewingRow[field.key] ?? "").trim() ||
                          "Not provided"}
                    </strong>
                  </div>
                ))}
              </div>
              <footer>
                <button
                  className="btn"
                  type="button"
                  onClick={() => setViewingRow(null)}
                >
                  Close
                </button>
                {canEdit && (
                  <button
                    className="btn primary"
                    type="button"
                    disabled={!viewingRow.isActive}
                    onClick={() => editRow(viewingRow)}
                  >
                    Edit Record
                  </button>
                )}
              </footer>
            </section>
          </div>
        )}

        {!formOpen && (
          <div className="tab-bar">
            {(Object.keys(config) as Tab[]).map((key) => (
              <button
                className={`tab-button${tab === key ? " active" : ""}`}
                type="button"
                key={key}
                onClick={() => changeTab(key)}
              >
                {config[key].title}
              </button>
            ))}
          </div>
        )}

        {formOpen && (canAdd || (canEdit && editingId !== null)) && (
          <section className="panel employee-editor">
            <div className="panel-head employee-heading">
              <div>
                <h2>
                  {editingId === null
                    ? `Add New ${current.title}`
                    : `Edit ${current.title}`}
                </h2>
                <p>{current.intro}</p>
              </div>
              <button
                className="employee-close"
                type="button"
                aria-label="Close form"
                onClick={() => resetForm(tab, true)}
              >
                ×
              </button>
            </div>
            <div className="panel-body">
              <form onSubmit={save} noValidate>
                <div className="software-form-grid employee-form-grid">
                  <div className="employee-field software-assigned-user-field">
                    <AssignedUserSelect
                      value={form.assignedUserId ?? ""}
                      onChange={(assignedUserId) =>
                        updateField("assignedUserId", assignedUserId)
                      }
                      disabled={saving}
                    />
                  </div>

                  {tab === "installations" && (
                    <div className="employee-field">
                      <label htmlFor="software-asset-category">
                        Asset Category
                      </label>
                      <select
                        id="software-asset-category"
                        value={selectedAssetCategory}
                        onChange={(event) =>
                          handleAssetCategoryChange(event.target.value)
                        }
                        disabled={
                          assetsLoading || assetCategories.length === 0
                        }
                      >
                        <option value="">All asset categories</option>
                        {assetCategories.map((category) => (
                          <option key={category} value={category}>
                            {category}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {current.fields.map((field) => {
                    const invalid = Boolean(fieldErrors[field.key]);
                    const errorId = `${field.key}-error`;
                    const common = {
                      value: form[field.key] ?? "",
                      required: !field.optional,
                      "aria-invalid": invalid,
                      "aria-describedby": invalid ? errorId : undefined,
                      className: invalid ? "input-invalid" : "",
                    };

                    if (field.type === "asset-select") {
                      return (
                        <div className="employee-field" key={field.key}>
                          <label htmlFor={`software-${field.key}`}>
                            {field.label}
                          </label>
                          <select
                            id={`software-${field.key}`}
                            {...common}
                            onChange={(event) =>
                              handleAssetTagChange(event.target.value)
                            }
                            disabled={
                              assetsLoading || filteredAssets.length === 0
                            }
                          >
                            <option value="">
                              {assetsLoading
                                ? "Loading assets..."
                                : filteredAssets.length === 0
                                  ? selectedAssetCategory
                                    ? `No software-installable assets in ${selectedAssetCategory}`
                                    : "No software-installable assets available"
                                  : "Select asset tag"}
                            </option>
                            {filteredAssets.map((asset) => {
                              const brandAndModel = [asset.brand, asset.model]
                                .map((value) => value?.trim())
                                .filter(Boolean)
                                .join(" · ");
                              const description =
                                brandAndModel ||
                                asset.assetName?.trim() ||
                                asset.name?.trim() ||
                                asset.product?.trim() ||
                                "";
                              return (
                                <option key={asset.id} value={asset.assetTag}>
                                  {[asset.assetTag, description]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </option>
                              );
                            })}
                          </select>
                          {invalid && (
                            <span
                              id={errorId}
                              className="field-error"
                              role="alert"
                            >
                              {fieldErrors[field.key]}
                            </span>
                          )}
                        </div>
                      );
                    }

                    return (
                      <div
                        className={`employee-field${
                          field.key === "notes" ? " software-notes-field" : ""
                        }`}
                        key={field.key}
                      >
                        <label htmlFor={`software-${field.key}`}>
                          {field.key === "seats" && tab === "licenses"
                            ? "Purchased Seats"
                            : field.label}
                        </label>
                        {field.type === "license-select" ? (
                          <select
                            id={`software-${field.key}`}
                            {...common}
                            onChange={(event) =>
                              updateField(field.key, event.target.value)
                            }
                            disabled={
                              licensesLoading ||
                              availableLicenseProducts.length === 0
                            }
                          >
                            <option value="">
                              {licensesLoading
                                ? "Loading software licenses..."
                                : availableLicenseProducts.length === 0
                                  ? "No active software license products"
                                  : "Select software license product"}
                            </option>
                            {availableLicenseProducts.map((license) => {
                              const product = String(license.product ?? "");
                              const rawSeats = license.seats;
                              const isUnlimited =
                                rawSeats === null ||
                                rawSeats === undefined ||
                                String(rawSeats).trim() === "";
                              const seatLimit = isUnlimited
                                ? null
                                : Number(rawSeats);
                              const used = rows.installations.filter(
                                (item) =>
                                  item.isActive !== false &&
                                  item.id !== editingId &&
                                  String(item.license ?? "").trim() === product,
                              ).length;
                              const hasAvailableSeats =
                                isUnlimited ||
                                (Number.isInteger(seatLimit) &&
                                  Number(seatLimit) > used);
                              const remaining = isUnlimited
                                ? null
                                : Math.max(0, Number(seatLimit) - used);

                              return (
                                <option
                                  key={license.id}
                                  value={product}
                                  disabled={!hasAvailableSeats}
                                >
                                  {product}
                                  {license.vendor
                                    ? ` - ${String(license.vendor)}`
                                    : ""}
                                  {isUnlimited
                                    ? " (Unlimited)"
                                    : ` (${remaining}/${seatLimit} seats available)`}
                                </option>
                              );
                            })}
                          </select>
                        ) : field.type === "select" ? (
                          <select
                            id={`software-${field.key}`}
                            {...common}
                            onChange={(event) =>
                              updateField(field.key, event.target.value)
                            }
                          >
                            <option value="">
                              Select {field.label.toLowerCase()}
                            </option>
                            {field.options?.map((value) => (
                              <option key={value} value={value}>
                                {value}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            id={`software-${field.key}`}
                            {...common}
                            type={field.type ?? "text"}
                            min={field.type === "number" ? 0 : undefined}
                            onChange={(event) =>
                              updateField(field.key, event.target.value)
                            }
                          />
                        )}
                        {invalid && (
                          <span
                            id={errorId}
                            className="field-error"
                            role="alert"
                          >
                            {fieldErrors[field.key]}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
                <div className="form-footer">
                  <button
                    className="btn"
                    type="button"
                    onClick={() => resetForm(tab, true)}
                  >
                    Cancel
                  </button>
                  <button
                    className="btn primary"
                    type="submit"
                    disabled={
                      saving ||
                      assetsLoading ||
                      (tab === "installations" && licensesLoading)
                    }
                  >
                    {saving
                      ? "Saving..."
                      : editingId === null
                        ? "Save Record"
                        : "Update Record"}
                  </button>
                </div>
              </form>
            </div>
          </section>
        )}

        {!formOpen && (
          <section className="panel">
            <div className="software-toolbar employee-toolbar">
              <div>
                <h2>{current.title} Records</h2>
                <p>{visibleRows.length} matching records</p>
              </div>
              <div className="employee-filter-tools">
                <input
                  aria-label="Search current tab"
                  placeholder="Search current tab"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
                <select
                  aria-label="Filter by status"
                  value={filter}
                  onChange={(event) => setFilter(event.target.value)}
                >
                  <option value="">All statuses</option>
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
                    {current.fields.map((field) => (
                      <th key={field.key}>{field.label}</th>
                    ))}
                    <th>Record</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td
                        colSpan={current.fields.length + 2}
                        className="empty-table"
                      >
                        Loading records...
                      </td>
                    </tr>
                  ) : !pageRows.length ? (
                    <tr>
                      <td
                        colSpan={current.fields.length + 2}
                        className="empty-table"
                      >
                        No records found.
                      </td>
                    </tr>
                  ) : (
                    pageRows.map((row) => (
                      <tr
                        key={row.id}
                        className={row.isActive ? "" : "software-inactive-row"}
                      >
                        {current.fields.map((field) => (
                          <td key={field.key}>
                            {field.key === "status" ? (
                              <span
                                className={`software-status ${String(
                                  row[field.key] ?? "Inactive",
                                )
                                  .trim()
                                  .toLowerCase()
                                  .replace(/\s+/g, "-")}`}
                              >
                                {String(row[field.key] ?? "Inactive")}
                              </span>
                            ) : field.key === "seats" && tab === "licenses" ? (
                              formatLicenseSeatsUsed(row)
                            ) : (
                              String(row[field.key] ?? "") || "-"
                            )}
                          </td>
                        ))}
                        <td>
                          <span
                            className={
                              row.isActive
                                ? "software-status active"
                                : "software-status inactive"
                            }
                          >
                            {row.isActive ? "Active" : "Inactive"}
                          </span>
                        </td>
                        <td>
                          <div className="table-actions">
                            <button
                              className="mini-btn view"
                              type="button"
                              onClick={() => setViewingRow(row)}
                            >
                              View
                            </button>
                            {canEdit && (
                              <button
                                className="mini-btn"
                                type="button"
                                disabled={!row.isActive}
                                onClick={() => editRow(row)}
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
                                onClick={() => void changeStatus(row)}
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
            {visibleRows.length > PAGE_SIZE && (
              <footer className="software-pagination employee-pagination">
                <p>
                  Showing {firstVisibleRecord} to {lastVisibleRecord} of{" "}
                  {visibleRows.length} records
                </p>
                <div role="navigation" aria-label={`${current.title} pagination`}>
                  <button
                    className="software-page-number employee-page"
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
                        className="software-page-number employee-page"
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
                          safePage === item
                            ? "software-page-number employee-page active"
                            : "software-page-number employee-page"
                        }
                        aria-current={safePage === item ? "page" : undefined}
                        style={
                          safePage === item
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
                    className="software-page-number employee-page"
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