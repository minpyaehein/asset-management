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

type UserStatus = "Active" | "Inactive";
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
type RoleOption = { id: number; name: string; isActive?: boolean };
type UserRecord = {
  id: number;
  username: string;
  fullName: string;
  email: string | null;
  status: UserStatus;
  roleId: number;
  role: RoleOption;
  createdAt: string;
  updatedAt: string;
};
type UserForm = {
  username: string;
  fullName: string;
  email: string;
  password: string;
  roleId: string;
  status: UserStatus;
};
type CurrentUser = { id: number; roleId: number; status: UserStatus };
type AssignedRole = {
  id: number;
  isActive: boolean;
  permissions: Permission[];
};
type PageItem = number | "ellipsis";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";
const PAGE_SIZE = 10;

const PAGINATION_ACTIVE_STYLE: CSSProperties = {
  backgroundColor: "#112e6a",
  borderColor: "#112e6a",
  color: "#ffffff",
};

const CLOSE_BTN_STYLE: CSSProperties = {
  width: "auto",
  height: "auto",
  minWidth: 0,
  padding: "4px 8px",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  flexShrink: 0,
  border: "none",
  borderRadius: "6px",
  background: "transparent",
  boxShadow: "none",
  color: "#111827",
  fontSize: "20px",
  fontWeight: 600,
  lineHeight: 1,
  cursor: "pointer",
};

const emptyForm = (): UserForm => ({
  username: "",
  fullName: "",
  email: "",
  password: "",
  roleId: "",
  status: "Active",
});

function responseMessage(
  body: { message?: string | string[] } | null,
  fallback: string,
): string {
  return Array.isArray(body?.message)
    ? body.message.join(", ")
    : body?.message || fallback;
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

export default function UserManagement() {
  const [currentUserId, setCurrentUserId] = useState<number | null>(null);
  const [permission, setPermission] = useState<Permission | null>(null);
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [roles, setRoles] = useState<RoleOption[]>([]);
  const [form, setForm] = useState<UserForm>(emptyForm);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [viewingUser, setViewingUser] = useState<UserRecord | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [accessLoading, setAccessLoading] = useState(true);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [search, setSearch] = useState("");

  const canView = permission?.canView === true;
  const canAdd = permission?.canAdd === true;
  const canEdit = permission?.canEdit === true;
  const canDeactivate = permission?.canDeactivate === true;
  const canExport = permission?.canExport === true;

  const headers = useCallback((json = false): Record<string, string> => {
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
      const requestHeaders = {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
      };
      const userResponse = await fetch(`${API_URL}/users/me`, {
        headers: requestHeaders,
        cache: "no-store",
      });
      const userBody = await userResponse.json().catch(() => null);
      if (userResponse.status === 401) {
        sessionStorage.clear();
        window.location.href = "/asset-management-system/login";
        return;
      }
      if (!userResponse.ok)
        throw new Error(
          responseMessage(userBody, "Unable to load current user."),
        );
      const user = userBody as CurrentUser;
      if (user.status !== "Active")
        throw new Error("Your account is inactive.");
      const roleResponse = await fetch(`${API_URL}/roles/${user.roleId}`, {
        headers: requestHeaders,
        cache: "no-store",
      });
      const roleBody = await roleResponse.json().catch(() => null);
      if (!roleResponse.ok)
        throw new Error(
          responseMessage(roleBody, "Unable to load assigned role."),
        );
      const role = roleBody as AssignedRole;
      if (!role.isActive) throw new Error("Your assigned role is inactive.");
      setCurrentUserId(user.id);
      setPermission(
        role.permissions.find((item) => item.module === "User Management") ??
          null,
      );
      sessionStorage.setItem("assetManagementUserId", String(user.id));
    } catch (value) {
      setCurrentUserId(null);
      setPermission(null);
      setError(
        value instanceof Error
          ? value.message
          : "Unable to load User Management permission.",
      );
    } finally {
      setAccessLoading(false);
    }
  }, []);

  const load = useCallback(async () => {
    if (!currentUserId || !canView) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [ur, rr] = await Promise.all([
        fetch(`${API_URL}/users`, { headers: headers(), cache: "no-store" }),
        fetch(`${API_URL}/roles`, { headers: headers(), cache: "no-store" }),
      ]);
      const [u, r] = await Promise.all([
        ur.json().catch(() => null),
        rr.json().catch(() => null),
      ]);
      if (!ur.ok) throw new Error(responseMessage(u, "Unable to load users."));
      if (!rr.ok) throw new Error(responseMessage(r, "Unable to load roles."));
      const loadedUsers = Array.isArray(u) ? (u as UserRecord[]) : [];
      setUsers(loadedUsers);
      setRoles(
        Array.isArray(r)
          ? r.filter((role: RoleOption) => role.isActive !== false)
          : [],
      );
      setPage((currentPage) =>
        Math.min(
          currentPage,
          Math.max(1, Math.ceil(loadedUsers.length / PAGE_SIZE)),
        ),
      );
      setError("");
    } catch (value) {
      setError(
        value instanceof Error ? value.message : "Unable to load users.",
      );
    } finally {
      setLoading(false);
    }
  }, [currentUserId, canView, headers]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadAccess();
  }, [loadAccess]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!accessLoading && canView) void load();
  }, [accessLoading, canView, load]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPage(1);
  }, [search]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return !term
      ? users
      : users.filter((user) =>
          [
            user.username,
            user.fullName,
            user.email,
            user.role?.name,
            user.status,
          ].some((value) =>
            String(value ?? "")
              .toLowerCase()
              .includes(term),
          ),
        );
  }, [users, search]);
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * PAGE_SIZE;
  const paged = filtered.slice(start, start + PAGE_SIZE);
  const firstVisibleRecord = filtered.length ? start + 1 : 0;
  const lastVisibleRecord = Math.min(start + PAGE_SIZE, filtered.length);
  const paginationItems = useMemo(
    () => buildPaginationItems(safePage, totalPages),
    [safePage, totalPages],
  );

  function goToPage(nextPage: number) {
    setPage(Math.min(Math.max(nextPage, 1), totalPages));
  }

  function openCreate() {
    if (!canAdd) {
      setError("Add permission is required.");
      return;
    }
    setForm(emptyForm());
    setEditingId(null);
    setFormOpen(true);
    setError("");
    setSuccess("");
  }
  function openEdit(user: UserRecord) {
    if (!canEdit) {
      setError("Edit permission is required.");
      return;
    }
    setForm({
      username: user.username,
      fullName: user.fullName,
      email: user.email ?? "",
      password: "",
      roleId: String(user.roleId),
      status: user.status,
    });
    setEditingId(user.id);
    setViewingUser(null);
    setFormOpen(true);
    setError("");
    setSuccess("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function closeForm() {
    setForm(emptyForm());
    setEditingId(null);
    setFormOpen(false);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const creating = editingId === null;
    if (creating && !canAdd) return setError("Add permission is required.");
    if (!creating && !canEdit) return setError("Edit permission is required.");
    if (!form.username.trim() || !form.fullName.trim() || !form.roleId)
      return setError("Username, full name, and role are required.");
    if (creating && form.password.length < 8)
      return setError("Password must contain at least 8 characters.");
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const payload: Record<string, unknown> = {
        username: form.username.trim(),
        fullName: form.fullName.trim(),
        email: form.email.trim() || null,
        roleId: Number(form.roleId),
        status: form.status,
      };
      if (creating) payload.password = form.password;
      const response = await fetch(
        creating ? `${API_URL}/users` : `${API_URL}/users/${editingId}`,
        {
          method: creating ? "POST" : "PATCH",
          headers: headers(true),
          body: JSON.stringify(payload),
        },
      );
      const body = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(responseMessage(body, "Unable to save user."));
      setSuccess(
        creating ? "User created successfully." : "User updated successfully.",
      );
      closeForm();
      await load();
    } catch (value) {
      setError(value instanceof Error ? value.message : "Unable to save user.");
    } finally {
      setSaving(false);
    }
  }

  async function resetQr(user: UserRecord) {
    if (!canEdit || permission?.access !== "All" || user.id === currentUserId)
      return;
    if (
      !window.confirm(
        `Reset MFA for ${user.username}? Their active session and authenticator enrollment will be revoked.`,
      )
    )
      return;
    const code = window.prompt(
      "Enter your current six-digit administrator authenticator code:",
    );
    if (!code) return;
    if (!/^\d{6}$/.test(code.trim()))
      return setError("Enter a valid six-digit code.");
    setBusyId(user.id);
    setError("");
    setSuccess("");
    try {
      const response = await fetch(`${API_URL}/users/${user.id}/reset-mfa`, {
        method: "POST",
        headers: headers(true),
        body: JSON.stringify({ code: code.trim() }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(responseMessage(body, "MFA reset failed."));
      setSuccess(
        body?.message ??
          "MFA reset successfully. User must scan a new QR code at next login.",
      );
      await load();
    } catch (value) {
      setError(value instanceof Error ? value.message : "MFA reset failed.");
    } finally {
      setBusyId(null);
    }
  }

  async function action(user: UserRecord, kind: "status" | "reset") {
    if (kind === "reset" && !canEdit)
      return setError("Edit permission is required.");
    if (kind === "status" && !canDeactivate)
      return setError("Deactivate permission is required.");
    if (
      kind === "status" &&
      user.id === currentUserId &&
      user.status === "Active"
    )
      return setError("You cannot deactivate your own account.");
    const question =
      kind === "reset"
        ? `Reset password for ${user.username} to Default@12345?`
        : `${user.status === "Active" ? "Deactivate" : "Activate"} ${user.username}?`;
    if (!window.confirm(question)) return;
    setBusyId(user.id);
    setError("");
    setSuccess("");
    try {
      const response = await fetch(
        kind === "reset"
          ? `${API_URL}/users/${user.id}/reset-password`
          : `${API_URL}/users/${user.id}/status`,
        {
          method: "PATCH",
          headers: headers(true),
          ...(kind === "status"
            ? {
                body: JSON.stringify({
                  status: user.status === "Active" ? "Inactive" : "Active",
                }),
              }
            : {}),
        },
      );
      const body = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(responseMessage(body, "Action failed."));
      setSuccess(
        kind === "reset"
          ? "Password reset. Temporary password: Default@12345"
          : "User status updated.",
      );
      setViewingUser(null);
      await load();
    } catch (value) {
      setError(value instanceof Error ? value.message : "Action failed.");
    } finally {
      setBusyId(null);
    }
  }

  function exportCsv() {
    if (!canExport) return setError("Export permission is required.");
    const rows = [
      ["Username", "Full Name", "Email", "Role", "Status", "Created"],
      ...filtered.map((user) => [
        user.username,
        user.fullName,
        user.email ?? "",
        user.role?.name ?? "",
        user.status,
        new Date(user.createdAt).toLocaleDateString(),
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
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "users.csv";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  if (accessLoading)
    return (
      <main className="session-loading user-loading">
        <div className="session-loading-card">
          <span className="session-loading-spinner user-spinner" />
          <p>Loading permissions...</p>
        </div>
      </main>
    );
  if (!canView)
    return (
      <Master>
        <section className="content">
          <div className="user-denied">
            <h1>Access denied</h1>
            <p>
              Your assigned role does not have View permission for User
              Management.
            </p>
            {error && <p className="user-message user-error">{error}</p>}
          </div>
        </section>
      </Master>
    );

  return (
    <Master>
      <section className="content user-page-wrap employees-page">
        <style jsx global>{`
          .user-page-wrap .panel-head.employee-heading,
          .user-page-wrap .user-modal header {
            display: flex;
            align-items: flex-start;
            justify-content: space-between;
            gap: 12px;
          }
          .user-page-wrap .employee-close,
          .user-page-wrap .user-modal-close {
            width: auto !important;
            height: auto !important;
            min-width: 0 !important;
            padding: 4px 8px !important;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
            border: none !important;
            border-radius: 6px;
            background: transparent !important;
            box-shadow: none !important;
            color: #111827;
            font-size: 20px;
            font-weight: 600;
            line-height: 1;
            cursor: pointer;
          }
          .user-page-wrap .employee-close:hover,
          .user-page-wrap .user-modal-close:hover {
            background: rgba(15, 23, 42, 0.06) !important;
            color: #0f172a;
          }
          .user-page-wrap .employee-close:focus-visible,
          .user-page-wrap .user-modal-close:focus-visible {
            outline: 2px solid #112e6a;
            outline-offset: 2px;
          }
        `}</style>
        <header className="user-hero employee-hero">
          <div>
            <div className="eyebrow">Administration</div>
            <h1>User Management</h1>
            <p>Create accounts, assign roles, and control account access.</p>
          </div>
          <div className="button-row">
            {canExport && (
              <button className="btn" type="button" onClick={exportCsv}>
                Export CSV
              </button>
            )}
            {canAdd && !formOpen && (
              <button className="btn primary" type="button" onClick={openCreate}>
                Create New User
              </button>
            )}
          </div>
        </header>
        {error && (
          <div className="user-message employee-message user-error" role="alert">
            {error}
          </div>
        )}
        {success && (
          <div
            className="user-message employee-message user-success"
            role="status"
          >
            {success}
          </div>
        )}

        {viewingUser && (
          <div
            className="user-modal-bg"
            onMouseDown={() => setViewingUser(null)}
          >
            <section
              className="user-modal"
              role="dialog"
              aria-modal="true"
              onMouseDown={(event) => event.stopPropagation()}
            >
              <header>
                <div>
                  <div className="eyebrow">User Detail</div>
                  <h2>{viewingUser.fullName}</h2>
                  <p>@{viewingUser.username}</p>
                </div>
                <button
                  className="user-modal-close"
                  type="button"
                  aria-label="Close user details"
                  style={CLOSE_BTN_STYLE}
                  onClick={() => setViewingUser(null)}
                >
                  ×
                </button>
              </header>
              <div className="user-detail-grid">
                {(
                  [
                    ["Username", viewingUser.username],
                    ["Full Name", viewingUser.fullName],
                    ["Email", viewingUser.email || "Not provided"],
                    ["Role", viewingUser.role?.name || "Unassigned"],
                    ["Status", viewingUser.status],
                    [
                      "Created",
                      new Date(viewingUser.createdAt).toLocaleString(),
                    ],
                    [
                      "Updated",
                      new Date(viewingUser.updatedAt).toLocaleString(),
                    ],
                  ] as string[][]
                ).map(([key, value]) => (
                  <div key={key}>
                    <span>{key}</span>
                    <strong>{value}</strong>
                  </div>
                ))}
              </div>
              <footer>
                <button
                  className="btn"
                  type="button"
                  onClick={() => setViewingUser(null)}
                >
                  Close
                </button>
                {canEdit && (
                  <button
                    className="btn primary"
                    type="button"
                    disabled={viewingUser.status !== "Active"}
                    onClick={() => openEdit(viewingUser)}
                  >
                    Edit User
                  </button>
                )}
              </footer>
            </section>
          </div>
        )}

        {formOpen && (
          <section className="panel user-card user-editor employee-editor">
            <header className="panel-head employee-heading">
              <div>
                <h2>{editingId === null ? "Create New User" : "Edit User"}</h2>
                <p>Enter account information and choose an active role.</p>
              </div>
              <button
                className="employee-close"
                type="button"
                aria-label="Close user form"
                style={CLOSE_BTN_STYLE}
                onClick={closeForm}
              >
                x
              </button>
            </header>
            <div className="panel-body">
              <form onSubmit={save}>
                <div className="user-form-grid employee-form-grid">
                  <div className="employee-field">
                    <label htmlFor="user-username">Username</label>
                    <input
                      id="user-username"
                      type="text"
                      value={form.username}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          username: event.target.value,
                        }))
                      }
                      required
                    />
                  </div>
                  <div className="employee-field">
                    <label htmlFor="user-fullName">Full Name</label>
                    <input
                      id="user-fullName"
                      type="text"
                      value={form.fullName}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          fullName: event.target.value,
                        }))
                      }
                      required
                    />
                  </div>
                  <div className="employee-field">
                    <label htmlFor="user-email">Email</label>
                    <input
                      id="user-email"
                      type="email"
                      value={form.email}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          email: event.target.value,
                        }))
                      }
                    />
                  </div>
                  <div className="employee-field">
                    <label htmlFor="user-roleId">Role</label>
                    <select
                      id="user-roleId"
                      value={form.roleId}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          roleId: event.target.value,
                        }))
                      }
                      required
                    >
                      <option value="">Select role</option>
                      {roles.map((role) => (
                        <option key={role.id} value={role.id}>
                          {role.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="employee-field">
                    <label htmlFor="user-status">Status</label>
                    <select
                      id="user-status"
                      value={form.status}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          status: event.target.value as UserStatus,
                        }))
                      }
                    >
                      <option value="Active">Active</option>
                      <option value="Inactive">Inactive</option>
                    </select>
                  </div>
                  {editingId === null && (
                    <div className="employee-field">
                      <label htmlFor="user-password">Password</label>
                      <input
                        id="user-password"
                        type="password"
                        minLength={8}
                        value={form.password}
                        onChange={(event) =>
                          setForm((current) => ({
                            ...current,
                            password: event.target.value,
                          }))
                        }
                        required
                      />
                    </div>
                  )}
                </div>
                <footer className="form-footer user-editor-footer">
                  <div>
                    {editingId !== null && canEdit && (
                      <button
                        className="btn reset"
                        type="button"
                        disabled={busyId === editingId}
                        onClick={() => {
                          const user = users.find(
                            (item) => item.id === editingId,
                          );
                          if (user) void action(user, "reset");
                        }}
                      >
                        Reset Password
                      </button>
                    )}
                    {editingId !== null &&
                      canEdit &&
                      permission?.access === "All" &&
                      editingId !== currentUserId && (
                        <button
                          className="btn reset"
                          type="button"
                          disabled={busyId === editingId}
                          onClick={() => {
                            const user = users.find(
                              (item) => item.id === editingId,
                            );
                            if (user) void resetQr(user);
                          }}
                        >
                          Reset QR
                        </button>
                      )}
                  </div>
                  <div>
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
                          ? "Create User"
                          : "Update User"}
                    </button>
                  </div>
                </footer>
              </form>
            </div>
          </section>
        )}

        {!formOpen && (
          <section className="panel user-card">
            <div className="user-toolbar employee-toolbar">
              <div>
                <h2>Users</h2>
                <p>
                  {filtered.length} account{filtered.length === 1 ? "" : "s"}
                </p>
              </div>
              <div className="user-search employee-filter-tools">
                <span>⌕</span>
                <input
                  aria-label="Search users"
                  placeholder="Search users"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </div>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Email</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th>Created</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={6} className="empty-table">
                        Loading users...
                      </td>
                    </tr>
                  ) : !paged.length ? (
                    <tr>
                      <td colSpan={6} className="empty-table">
                        No users found.
                      </td>
                    </tr>
                  ) : (
                    paged.map((user) => (
                      <tr
                        key={user.id}
                        className={user.status === "Inactive" ? "inactive" : ""}
                      >
                        <td>
                          <div className="user-identity">
                            <span>
                              {user.fullName
                                .split(/\s+/)
                                .slice(0, 2)
                                .map((part) => part[0])
                                .join("")
                                .toUpperCase()}
                            </span>
                            <div>
                              <strong>{user.fullName}</strong>
                              <small>@{user.username}</small>
                            </div>
                          </div>
                        </td>
                        <td>{user.email || "Not provided"}</td>
                        <td>
                          <span className="role-chip">
                            {user.role?.name || "Unassigned"}
                          </span>
                        </td>
                        <td>
                          <span
                            className={`status-chip ${user.status.toLowerCase()}`}
                          >
                            {user.status}
                          </span>
                        </td>
                        <td>{new Date(user.createdAt).toLocaleDateString()}</td>
                        <td>
                          <div className="table-actions user-actions">
                            <button
                              className="mini-btn view"
                              type="button"
                              onClick={() => setViewingUser(user)}
                            >
                              View
                            </button>
                            {canEdit && (
                              <button
                                className="mini-btn"
                                type="button"
                                disabled={user.status !== "Active"}
                                onClick={() => openEdit(user)}
                              >
                                Edit
                              </button>
                            )}
                            {canDeactivate &&
                              (user.id === currentUserId &&
                              user.status === "Active" ? (
                                <span
                                  className="current-user-badge"
                                  title="This is your signed-in account"
                                >
                                  <span className="current-user-dot" />
                                  Signed in
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  className={
                                    user.status === "Active"
                                      ? "mini-btn deactivate danger"
                                      : "mini-btn activate success"
                                  }
                                  disabled={busyId === user.id}
                                  onClick={() => void action(user, "status")}
                                >
                                  {busyId === user.id
                                    ? "Updating..."
                                    : user.status === "Active"
                                      ? "Deactivate"
                                      : "Activate"}
                                </button>
                              ))}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            {filtered.length > PAGE_SIZE && (
              <footer className="user-pagination employee-pagination">
                <p>
                  Showing {firstVisibleRecord} to {lastVisibleRecord} of{" "}
                  {filtered.length}
                </p>
                <div role="navigation" aria-label="Users pagination">
                  <button
                    className="employee-page"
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
                        className="employee-page"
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
                            ? "employee-page active"
                            : "employee-page"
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
                    className="employee-page"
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
