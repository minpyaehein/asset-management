"use client";

import {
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
const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";
const PAGE_SIZE = 10;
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
      setUsers(Array.isArray(u) ? u : []);
      setRoles(
        Array.isArray(r)
          ? r.filter((role: RoleOption) => role.isActive !== false)
          : [],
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
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function close() {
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
      close();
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
      <main className="user-loading">
        <div>
          <span className="user-spinner" />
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
      <section className="content user-page-wrap">
        <style jsx global>{`
.user-page-wrap { --ui-navy:#112e6a; --ui-border:#e5e7eb; color:#111827; font-size:14px; }
.user-page-wrap .user-hero h1 { font-size:clamp(25px,2.5vw,34px); font-weight:750; letter-spacing:-.025em; color:#111827; }
.user-page-wrap .user-hero p { font-size:14px; font-weight:400; line-height:1.6; color:#64748b; }
.user-page-wrap .eyebrow { font-size:11px; font-weight:750; letter-spacing:.09em; }
.user-page-wrap .user-card { border:1px solid var(--ui-border); border-radius:14px; background:#fff; overflow:hidden; }
.user-page-wrap .user-editor > header h2,.user-page-wrap .user-toolbar h2 { font-size:19px; font-weight:700; color:#111827; }
.user-page-wrap .user-editor > header p,.user-page-wrap .user-toolbar p { font-size:13px; font-weight:400; color:#64748b; }
.user-page-wrap .user-form-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:18px; align-items:start; }
.user-page-wrap .user-form-grid label { min-width:0; display:flex; flex-direction:column; gap:8px; font-size:14px; font-weight:600; color:#111827; }
.user-page-wrap .user-form-grid input,.user-page-wrap .user-form-grid select,.user-page-wrap .user-search input { width:100%; box-sizing:border-box; min-height:44px; border:1px solid #d1d5db; border-radius:9px; background:#fff; color:#111827; font-size:14px; font-weight:500; padding:0 12px; }
.user-page-wrap .btn { min-height:40px; border-radius:9px; font-size:13px; font-weight:600; }
.user-page-wrap .btn.primary { background:var(--ui-navy); color:#fff; }
.user-page-wrap .user-editor footer { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:12px; }
.user-page-wrap .user-editor footer > div { display:flex; flex-wrap:wrap; gap:8px; }
.user-page-wrap .table-wrap { width:100%; max-width:100%; overflow-x:auto; }
.user-page-wrap .table-wrap table { min-width:1000px; width:100%; table-layout:fixed; }
.user-page-wrap .table-wrap th { padding:13px 14px; font-size:12px; font-weight:700; color:#475569; white-space:normal !important; overflow:visible !important; text-overflow:clip !important; }
.user-page-wrap .table-wrap td { padding:13px 14px; font-size:13px; font-weight:400; max-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.user-page-wrap .table-wrap th:last-child,.user-page-wrap .table-wrap td:last-child { width:290px; min-width:290px; }
.user-page-wrap .table-wrap td:last-child { overflow:visible; }
.user-page-wrap .user-actions { display:flex; align-items:center; flex-wrap:nowrap; gap:7px; width:max-content; }
.user-page-wrap .user-actions button { display:inline-flex; flex:0 0 auto; align-items:center; justify-content:center; min-height:34px; padding:7px 10px; border-radius:8px; font-size:12px; font-weight:600; white-space:nowrap; }
.user-page-wrap .user-identity { display:flex; align-items:center; min-width:0; gap:10px; }
.user-page-wrap .user-identity > div { min-width:0; overflow:hidden; text-overflow:ellipsis; }
.user-page-wrap .user-identity strong { font-size:13px; font-weight:600; }
.user-page-wrap .user-identity small { font-size:12px; font-weight:400; color:#64748b; }
.user-page-wrap .role-chip,.user-page-wrap .status-chip,.user-page-wrap .current-user-badge { font-size:11px; font-weight:700; }
.user-page-wrap .user-modal { max-width:min(850px,96vw); border-radius:17px; }
.user-page-wrap .user-modal h2 { font-size:22px; font-weight:700; }
.user-page-wrap .user-detail-grid span { font-size:12px; font-weight:600; }
.user-page-wrap .user-detail-grid strong { font-size:14px; font-weight:500; overflow-wrap:anywhere; }
.user-page-wrap .user-pagination button { min-height:34px; border-radius:8px; font-size:12px; font-weight:600; }
.user-page-wrap .user-pagination button.active { background:var(--ui-navy); color:#fff; }
.user-page-wrap button:focus-visible,.user-page-wrap input:focus-visible,.user-page-wrap select:focus-visible { outline:2px solid var(--ui-navy); outline-offset:2px; }
@media(max-width:700px){ .user-page-wrap .user-form-grid { grid-template-columns:minmax(0,1fr); } .user-page-wrap .user-editor footer { align-items:stretch; } .user-page-wrap .user-hero { flex-wrap:wrap; } }
`}</style>
        <header className="user-hero">
          <div>
            <div className="eyebrow">Administration</div>
            <h1>User Management</h1>
            <p>Create accounts, assign roles, and control account access.</p>
          </div>
          <div>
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
                Create New User
              </button>
            )}
          </div>
        </header>
        {error && (
          <div className="user-message user-error" role="alert">
            {error}
          </div>
        )}
        {success && (
          <div className="user-message user-success" role="status">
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
              onMouseDown={(event) => event.stopPropagation()}
            >
              <header>
                <div>
                  <div className="eyebrow">User Detail</div>
                  <h2>{viewingUser.fullName}</h2>
                  <p>@{viewingUser.username}</p>
                </div>
                <button type="button" onClick={() => setViewingUser(null)}>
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
          <section className="user-card user-editor">
            <header>
              <div>
                <h2>{editingId === null ? "Create New User" : "Edit User"}</h2>
                <p>Enter account information and choose an active role.</p>
              </div>
              <button type="button" onClick={close}>
                ×
              </button>
            </header>
            <form onSubmit={save}>
              <div className="user-form-grid">
                <label>
                  Username
                  <input
                    value={form.username}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        username: event.target.value,
                      }))
                    }
                    required
                  />
                </label>
                <label>
                  Full Name
                  <input
                    value={form.fullName}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        fullName: event.target.value,
                      }))
                    }
                    required
                  />
                </label>
                <label>
                  Email
                  <input
                    type="email"
                    value={form.email}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        email: event.target.value,
                      }))
                    }
                  />
                </label>
                <label>
                  Role
                  <select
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
                </label>
                <label>
                  Status
                  <select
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
                </label>
                {editingId === null && (
                  <label>
                    Password
                    <input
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
                  </label>
                )}
              </div>
              <footer>
                <div>
                {editingId !== null && canEdit && (
                  <button
                    className="btn reset"
                    type="button"
                    disabled={busyId === editingId}
                    onClick={() => {
                      const user = users.find((item) => item.id === editingId);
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
                  <button className="btn" type="button" onClick={close}>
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
          </section>
        )}

        <section className="user-card">
          <div className="user-toolbar">
            <div>
              <h2>Users</h2>
              <p>
                {filtered.length} account{filtered.length === 1 ? "" : "s"}
              </p>
            </div>
            <div className="user-search">
              <span>⌕</span>
              <input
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
                        <div className="user-actions">
                          <button
                            type="button"
                            onClick={() => setViewingUser(user)}
                          >
                            View
                          </button>
                          {canEdit && (
                            <button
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
                                    ? "danger"
                                    : "success"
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
            <footer className="user-pagination">
              <p>
                Showing {start + 1} to{" "}
                {Math.min(start + PAGE_SIZE, filtered.length)} of{" "}
                {filtered.length}
              </p>
              <div>
                <button
                  type="button"
                  disabled={safePage === 1}
                  onClick={() => setPage(safePage - 1)}
                >
                  Previous
                </button>
                {Array.from(
                  { length: totalPages },
                  (_, index) => index + 1,
                ).map((number) => (
                  <button
                    type="button"
                    className={number === safePage ? "active" : ""}
                    key={number}
                    onClick={() => setPage(number)}
                  >
                    {number}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={safePage === totalPages}
                  onClick={() => setPage(safePage + 1)}
                >
                  Next
                </button>
              </div>
            </footer>
          )}
        </section>
      </section>
    </Master>
  );
}
