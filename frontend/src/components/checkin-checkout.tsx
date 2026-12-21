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

type Permission = {
  module: string;
  access: "Own Only" | "Assigned" | "All";
  canView: boolean;
  canAdd: boolean;
  canEdit: boolean;
  canDeactivate: boolean;
  canExport: boolean;
};
type UserResponse = { id: number; roleId: number; status: "Active" | "Inactive" };
type RoleResponse = { id: number; isActive: boolean; permissions: Permission[] };
type AssetOption = {
  id: number;
  assetTag: string;
  category: string;
  brand: string | null;
  model: string | null;
  status: string;
};
type EmployeeOption = {
  id: number;
  staffCode: string;
  fullName: string;
  status: string;
};
type Allocation = {
  assignedUserId: number | null;
  id: number;
  assetId: number;
  employeeId: number;
  assetTag: string;
  employeeName: string;
  employeeStaffCode: string;
  issuedAt: string;
  returnedAt: string | null;
  checkoutNotes: string | null;
  returnNotes: string | null;
  createdByUserId: number | null;
};
type FormState = {
  assetId: string;
  employeeId: string;
  assignedUserId: string;
  notes: string;
};
type CheckInFormState = {
  notes: string;
};
type PageItem = number | "ellipsis";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";
const PAGE_SIZE = 10;
const emptyForm = (): FormState => ({
  assetId: "",
  employeeId: "",
  assignedUserId: "",
  notes: "",
});
const emptyCheckInForm = (): CheckInFormState => ({
  notes: "",
});

const PAGINATION_ACTIVE_STYLE: CSSProperties = {
  backgroundColor: "#112e6a",
  borderColor: "#112e6a",
  color: "#ffffff",
};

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

export default function CheckinCheckout() {
  const [userId, setUserId] = useState<number | null>(null);
  const [permission, setPermission] = useState<Permission | null>(null);
  const [rows, setRows] = useState<Allocation[]>([]);
  const [assets, setAssets] = useState<AssetOption[]>([]);
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [selectedCategory, setSelectedCategory] = useState("");
  const [form, setForm] = useState<FormState>(emptyForm);
  const [formOpen, setFormOpen] = useState(false);
  const [checkingInRow, setCheckingInRow] = useState<Allocation | null>(null);
  const [checkInForm, setCheckInForm] =
    useState<CheckInFormState>(emptyCheckInForm);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [accessLoading, setAccessLoading] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [checkingInId, setCheckingInId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const canView = permission?.canView === true;
  const canCheckOut = permission?.canAdd === true;
  const canCheckIn = permission?.canEdit === true;
  const canExport = permission?.canExport === true;

  const requestHeaders = useCallback((json = false): Record<string, string> => {
    const token = sessionStorage.getItem("assetManagementAccessToken");
    const storedUserId = sessionStorage.getItem("assetManagementUserId");
    return {
      Accept: "application/json",
      ...(json ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(storedUserId ? { "X-User-Id": storedUserId } : {}),
    };
  }, []);

  const loadAccess = useCallback(async () => {
    setAccessLoading(true);
    setError("");
    try {
      const token = sessionStorage.getItem("assetManagementAccessToken");
      if (!token) {
        throw new Error("Your login session has expired. Sign in again.");
      }
      const jwtHeaders = {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
      };
      const userResponse = await fetch(`${API_URL}/users/me`, {
        headers: jwtHeaders,
        cache: "no-store",
      });
      const userBody = await userResponse.json().catch(() => null);
      if (userResponse.status === 401) {
        sessionStorage.clear();
        window.location.href = "/asset-management-system/login";
        return;
      }
      if (!userResponse.ok) {
        throw new Error(userBody?.message ?? "Unable to load current user.");
      }
      const user = userBody as UserResponse;
      if (user.status !== "Active") {
        throw new Error("Your user account is inactive.");
      }
      const roleResponse = await fetch(`${API_URL}/roles/${user.roleId}`, {
        headers: jwtHeaders,
        cache: "no-store",
      });
      const roleBody = await roleResponse.json().catch(() => null);
      if (!roleResponse.ok) {
        throw new Error(roleBody?.message ?? "Unable to load assigned role.");
      }
      const role = roleBody as RoleResponse;
      if (!role.isActive) {
        throw new Error("Your assigned role is inactive.");
      }
      setUserId(user.id);
      setPermission(
        role.permissions.find((item) => item.module === "Check-in / Check-out") ??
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
      const [recordsResponse, assetsResponse, employeesResponse] =
        await Promise.all([
          fetch(`${API_URL}/checkin-checkout`, {
            headers: requestHeaders(),
            cache: "no-store",
          }),
          fetch(`${API_URL}/checkin-checkout/options/assets`, {
            headers: requestHeaders(),
            cache: "no-store",
          }),
          fetch(`${API_URL}/checkin-checkout/options/employees`, {
            headers: requestHeaders(),
            cache: "no-store",
          }),
        ]);
      const [recordsBody, assetsBody, employeesBody] = await Promise.all([
        recordsResponse.json().catch(() => null),
        assetsResponse.json().catch(() => null),
        employeesResponse.json().catch(() => null),
      ]);
      if (!recordsResponse.ok) {
        throw new Error(
          recordsBody?.message ?? "Unable to load allocation history.",
        );
      }
      if (!assetsResponse.ok) {
        throw new Error(
          assetsBody?.message ?? "Unable to load available assets.",
        );
      }
      if (!employeesResponse.ok) {
        throw new Error(
          employeesBody?.message ?? "Unable to load active employees.",
        );
      }
      const records = Array.isArray(recordsBody)
        ? (recordsBody as Allocation[])
        : [];
      setRows(records);
      setAssets(Array.isArray(assetsBody) ? assetsBody : []);
      setEmployees(Array.isArray(employeesBody) ? employeesBody : []);
      setCurrentPage((page) =>
        Math.min(page, Math.max(1, Math.ceil(records.length / PAGE_SIZE))),
      );
    } catch (value) {
      setError(
        value instanceof Error
          ? value.message
          : "Unable to load check-in/check-out data.",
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
    if (!accessLoading && canView) void loadData();
  }, [accessLoading, canView, loadData]);

  const assetCategories = useMemo(() => {
    const categories = new Set<string>();
    assets.forEach((asset) => {
      const trimmed = asset.category?.trim();
      if (trimmed) categories.add(trimmed);
    });
    return Array.from(categories).sort((a, b) => a.localeCompare(b));
  }, [assets]);

  const filteredAssets = useMemo(() => {
    const list =
      !selectedCategory || selectedCategory.trim().toLowerCase() === "all"
        ? assets
        : assets.filter(
            (asset) =>
              asset.category?.trim().toLowerCase() ===
              selectedCategory.trim().toLowerCase(),
          );
    return [...list].sort((a, b) =>
      a.assetTag.localeCompare(b.assetTag, undefined, {
        numeric: true,
        sensitivity: "base",
      }),
    );
  }, [assets, selectedCategory]);

  const filteredRows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return rows.filter((row) => {
      const open = !row.returnedAt;
      const matchesText =
        !term ||
        [
          row.assetTag,
          row.employeeName,
          row.employeeStaffCode,
          row.checkoutNotes ?? "",
          row.returnNotes ?? "",
        ]
          .join(" ")
          .toLowerCase()
          .includes(term);
      const matchesStatus = !filter || (filter === "out" ? open : !open);
      return matchesText && matchesStatus;
    });
  }, [filter, rows, search]);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setCurrentPage(1), [search, filter]);

  const checkedOutCount = rows.filter((row) => !row.returnedAt).length;
  const returnedCount = rows.length - checkedOutCount;
  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pageStart = (safePage - 1) * PAGE_SIZE;
  const pageRows = filteredRows.slice(pageStart, pageStart + PAGE_SIZE);
  const firstVisibleRecord = filteredRows.length ? pageStart + 1 : 0;
  const lastVisibleRecord = Math.min(
    pageStart + PAGE_SIZE,
    filteredRows.length,
  );
  const paginationItems = useMemo(
    () => buildPaginationItems(safePage, totalPages),
    [safePage, totalPages],
  );
  const isEditorOpen =
    (canCheckOut && formOpen) || (canCheckIn && !!checkingInRow);

  function goToPage(page: number) {
    setCurrentPage(Math.min(Math.max(page, 1), totalPages));
  }

  function openCheckoutForm() {
    if (!canCheckOut) {
      return setError("Your role does not have Check Out permission.");
    }
    setCheckingInRow(null);
    setCheckInForm(emptyCheckInForm());
    setForm(emptyForm());
    setSelectedCategory("");
    setFormOpen(true);
    setError("");
    setSuccess("");
  }

  function closeCheckoutForm() {
    setForm(emptyForm());
    setSelectedCategory("");
    setFormOpen(false);
  }

  function openCheckInForm(row: Allocation) {
    if (!canCheckIn) {
      return setError("Your role does not have Check In permission.");
    }
    setFormOpen(false);
    setForm(emptyForm());
    setSelectedCategory("");
    setCheckingInRow(row);
    setCheckInForm({ notes: row.returnNotes ?? "" });
    setError("");
    setSuccess("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function closeCheckInForm() {
    setCheckingInRow(null);
    setCheckInForm(emptyCheckInForm());
  }

  function handleCategoryChange(nextCategory: string) {
    setSelectedCategory(nextCategory);
    setForm((current) => ({ ...current, assetId: "" }));
  }

  async function checkOut(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canCheckOut) {
      return setError("Your role does not have Check Out permission.");
    }
    if (!form.assetId || !form.employeeId) {
      return setError("Asset and employee are required.");
    }
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const response = await fetch(`${API_URL}/checkin-checkout/checkout`, {
        method: "POST",
        headers: requestHeaders(true),
        body: JSON.stringify({
          assignedUserId: form.assignedUserId
            ? Number(form.assignedUserId)
            : null,
          assetId: Number(form.assetId),
          employeeId: Number(form.employeeId),
          notes: form.notes.trim() || null,
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(
          Array.isArray(body?.message)
            ? body.message.join(", ")
            : (body?.message ?? "Unable to check out the asset."),
        );
      }
      closeCheckoutForm();
      setSuccess("Asset checked out successfully.");
      await loadData();
    } catch (value) {
      setError(
        value instanceof Error
          ? value.message
          : "Unable to check out the asset.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function submitCheckIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!checkingInRow) return;
    if (!canCheckIn) {
      return setError("Your role does not have Check In permission.");
    }
    setCheckingInId(checkingInRow.id);
    setError("");
    setSuccess("");
    try {
      const response = await fetch(
        `${API_URL}/checkin-checkout/${checkingInRow.id}/checkin`,
        {
          method: "PATCH",
          headers: requestHeaders(true),
          body: JSON.stringify({ notes: checkInForm.notes.trim() || null }),
        },
      );
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(body?.message ?? "Unable to check in the asset.");
      }
      closeCheckInForm();
      setSuccess("Asset checked in successfully.");
      await loadData();
    } catch (value) {
      setError(
        value instanceof Error
          ? value.message
          : "Unable to check in the asset.",
      );
    } finally {
      setCheckingInId(null);
    }
  }

  function exportCsv() {
    if (!canExport) {
      setError("Your role does not have Export permission.");
      return;
    }
    const lines = [
      [
        "Asset Tag",
        "Employee Code",
        "Employee",
        "Issued At",
        "Returned At",
        "Checkout Notes",
        "Return Notes",
        "Status",
      ],
      ...filteredRows.map((row) => [
        row.assetTag,
        row.employeeStaffCode,
        row.employeeName,
        new Date(row.issuedAt).toLocaleString(),
        row.returnedAt ? new Date(row.returnedAt).toLocaleString() : "",
        row.checkoutNotes ?? "",
        row.returnNotes ?? "",
        row.returnedAt ? "Returned" : "Checked Out",
      ]),
    ];
    const csv = lines
      .map((line) =>
        line
          .map((value) => `"${String(value).replaceAll('"', '""')}"`)
          .join(","),
      )
      .join("\n");
    const url = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "checkin-checkout.csv";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  if (accessLoading) {
    return (
      <main className="session-loading">
        <div className="session-loading-card">
          <span className="session-loading-spinner" />
          <p>Loading role permissions...</p>
        </div>
      </main>
    );
  }

  if (!canView) {
    return (
      <Master>
        <section className="content">
          <div className="allocation-permission-denied">
            <h1>Access denied</h1>
            <p>
              Your assigned role does not have View permission for Check-in /
              Check-out.
            </p>
            {error && <p>{error}</p>}
          </div>
        </section>
      </Master>
    );
  }

  return (
    <Master>
      <section className="content allocation-page employees-page">
        <header className="allocation-hero employee-hero">
          <div>
            <div className="eyebrow">Asset allocation</div>
            <h1>Check-in / Check-out</h1>
            <p>
              Issue hardware to employees and maintain a complete return
              history.
            </p>
          </div>
          <div className="button-row">
            {canExport && (
              <button type="button" className="btn" onClick={exportCsv}>
                Export CSV
              </button>
            )}
            {canCheckOut && !isEditorOpen && (
              <button
                type="button"
                className="btn primary"
                onClick={openCheckoutForm}
              >
                Check Out Asset
              </button>
            )}
          </div>
        </header>

        {error && (
          <div className="allocation-message employee-message error">
            {error}
          </div>
        )}
        {success && (
          <div className="allocation-message employee-message success">
            {success}
          </div>
        )}

        <div className="allocation-stats employee-stats">
          <article>
            <span>Total Records</span>
            <strong>{rows.length}</strong>
          </article>
          <article>
            <span>Checked Out</span>
            <strong>{checkedOutCount}</strong>
          </article>
          <article>
            <span>Returned</span>
            <strong>{returnedCount}</strong>
          </article>
          <article>
            <span>Available Assets</span>
            <strong>{assets.length}</strong>
          </article>
        </div>

        {canCheckIn && checkingInRow ? (
          <section className="panel employee-editor">
            <div className="panel-head employee-heading">
              <div>
                <h2>Check In Asset</h2>
                <p>
                  Record return details for {checkingInRow.assetTag} assigned to{" "}
                  {checkingInRow.employeeStaffCode} ·{" "}
                  {checkingInRow.employeeName}.
                </p>
              </div>
              <button
                className="employee-close"
                type="button"
                onClick={closeCheckInForm}
                disabled={checkingInId === checkingInRow.id}
              >
                x
              </button>
            </div>
            <div className="panel-body">
              <form onSubmit={submitCheckIn}>
                <div className="allocation-form-grid employee-form-grid">
                  <div className="employee-field">
                    <label htmlFor="checkin-asset">Asset Tag</label>
                    <input
                      id="checkin-asset"
                      type="text"
                      value={checkingInRow.assetTag}
                      readOnly
                    />
                  </div>
                  <div className="employee-field">
                    <label htmlFor="checkin-employee">Employee</label>
                    <input
                      id="checkin-employee"
                      type="text"
                      value={`${checkingInRow.employeeStaffCode} · ${checkingInRow.employeeName}`}
                      readOnly
                    />
                  </div>
                  <div className="employee-field">
                    <label htmlFor="checkin-notes">Return Notes</label>
                    <input
                      id="checkin-notes"
                      type="text"
                      value={checkInForm.notes}
                      maxLength={500}
                      disabled={checkingInId === checkingInRow.id}
                      onChange={(event) =>
                        setCheckInForm({ notes: event.target.value })
                      }
                    />
                  </div>
                </div>
                <div className="form-footer">
                  <button
                    type="button"
                    className="btn"
                    onClick={closeCheckInForm}
                    disabled={checkingInId === checkingInRow.id}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn primary"
                    disabled={checkingInId === checkingInRow.id}
                  >
                    {checkingInId === checkingInRow.id
                      ? "Checking in..."
                      : "Confirm Check In"}
                  </button>
                </div>
              </form>
            </div>
          </section>
        ) : canCheckOut && formOpen ? (
          <section className="panel employee-editor">
            <div className="panel-head employee-heading">
              <div>
                <h2>Check Out Hardware</h2>
                <p>
                  Select All categories to view every eligible asset, or choose a
                  category to filter the list.
                </p>
              </div>
              <button
                className="employee-close"
                type="button"
                onClick={closeCheckoutForm}
              >
                x
              </button>
            </div>
            <div className="panel-body">
              <form onSubmit={checkOut}>
                <div className="allocation-form-grid employee-form-grid">
                  <AssignedUserSelect
                    value={form.assignedUserId}
                    onChange={(assignedUserId) =>
                      setForm((current) => ({ ...current, assignedUserId }))
                    }
                    disabled={saving}
                  />
                  <div className="employee-field">
                    <label htmlFor="checkout-category">Category</label>
                    <select
                      id="checkout-category"
                      value={selectedCategory}
                      onChange={(event) =>
                        handleCategoryChange(event.target.value)
                      }
                      disabled={saving}
                    >
                      <option value="">All categories</option>
                      {assetCategories.map((category) => (
                        <option key={category} value={category}>
                          {category}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="employee-field">
                    <label htmlFor="checkout-asset">Asset</label>
                    <select
                      id="checkout-asset"
                      value={form.assetId}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          assetId: event.target.value,
                        }))
                      }
                      disabled={saving || !filteredAssets.length}
                      required
                    >
                      <option value="">
                        {filteredAssets.length
                          ? "Select asset"
                          : selectedCategory
                            ? "No assets in this category"
                            : "No eligible assets available"}
                      </option>
                      {filteredAssets.map((asset) => (
                        <option key={asset.id} value={asset.id}>
                          {asset.assetTag} ·{" "}
                          {[asset.brand, asset.model]
                            .filter(Boolean)
                            .join(" · ") || "Asset"}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="employee-field">
                    <label htmlFor="checkout-employee">Employee</label>
                    <select
                      id="checkout-employee"
                      value={form.employeeId}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          employeeId: event.target.value,
                        }))
                      }
                      disabled={saving}
                      required
                    >
                      <option value="">Select employee</option>
                      {employees.map((employee) => (
                        <option key={employee.id} value={employee.id}>
                          {employee.staffCode} · {employee.fullName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="employee-field">
                    <label htmlFor="checkout-notes">Notes</label>
                    <input
                      id="checkout-notes"
                      value={form.notes}
                      maxLength={500}
                      disabled={saving}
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
                    type="button"
                    className="btn"
                    onClick={closeCheckoutForm}
                    disabled={saving}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn primary"
                    disabled={
                      saving || !filteredAssets.length || !employees.length
                    }
                  >
                    {saving ? "Checking out..." : "Check Out Asset"}
                  </button>
                </div>
              </form>
            </div>
          </section>
        ) : (
          <section className="panel">
            <div className="allocation-toolbar employee-toolbar">
              <div>
                <h2>Allocation History</h2>
                <p>{filteredRows.length} matching records</p>
              </div>
              <div className="employee-filter-tools">
                <input
                  aria-label="Search allocations"
                  placeholder="Search asset, employee, or notes"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
                <select
                  aria-label="Filter by status"
                  value={filter}
                  onChange={(event) => setFilter(event.target.value)}
                >
                  <option value="">All statuses</option>
                  <option value="out">Checked Out</option>
                  <option value="in">Returned</option>
                </select>
              </div>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Asset</th>
                    <th>Employee</th>
                    <th>Issued At</th>
                    <th>Returned At</th>
                    <th>Notes</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={7} className="empty-table">
                        Loading records...
                      </td>
                    </tr>
                  ) : !pageRows.length ? (
                    <tr>
                      <td colSpan={7} className="empty-table">
                        No records found.
                      </td>
                    </tr>
                  ) : (
                    pageRows.map((row) => (
                      <tr
                        key={row.id}
                        className={row.returnedAt ? "allocation-returned-row" : ""}
                      >
                        <td>
                          <strong>{row.assetTag}</strong>
                        </td>
                        <td>
                          {row.employeeStaffCode} · {row.employeeName}
                        </td>
                        <td>{new Date(row.issuedAt).toLocaleString()}</td>
                        <td>
                          {row.returnedAt
                            ? new Date(row.returnedAt).toLocaleString()
                            : "—"}
                        </td>
                        <td>
                          {[
                            row.checkoutNotes,
                            row.returnNotes
                              ? `Return: ${row.returnNotes}`
                              : "",
                          ]
                            .filter(Boolean)
                            .join(" | ") || "—"}
                        </td>
                        <td>
                          <span
                            className={
                              row.returnedAt
                                ? "allocation-status returned"
                                : "allocation-status checked-out"
                            }
                          >
                            {row.returnedAt ? "Returned" : "Checked Out"}
                          </span>
                        </td>
                        <td>
                          <div className="table-actions">
                            {!row.returnedAt && canCheckIn ? (
                              <button
                                type="button"
                                className="mini-btn"
                                disabled={checkingInId === row.id}
                                onClick={() => openCheckInForm(row)}
                              >
                                {checkingInId === row.id
                                  ? "Checking in..."
                                  : "Check In"}
                              </button>
                            ) : (
                              "—"
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            {filteredRows.length > PAGE_SIZE && (
              <footer className="allocation-pagination employee-pagination">
                <p>
                  Showing {firstVisibleRecord} to {lastVisibleRecord} of{" "}
                  {filteredRows.length} records
                </p>
                <div role="navigation" aria-label="Allocation history pagination">
                  <button
                    type="button"
                    className="page-number employee-page"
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
                        className="page-number employee-page"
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
                            ? "page-number employee-page active"
                            : "page-number employee-page"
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
                    type="button"
                    className="page-number employee-page"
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