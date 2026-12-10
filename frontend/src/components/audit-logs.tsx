"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Master from "./master";

function today(): string {
  const now = new Date();
  const localDate = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return localDate.toISOString().slice(0, 10);
}

const INITIAL_TODAY = today();

type AuditLog = {
  id: number;
  userName: string | null;
  userId: number | null;
  action: string;
  module: string;
  entityType?: string | null;
  entityId?: string | null;
  entityName?: string | null;
  entityUsername?: string | null;
  description: string;
  oldValues?: unknown;
  newValues?: unknown;
  ipAddress?: string | null;
  createdAt: string;
};

type CurrentUser = {
  id: number;
  roleId: number;
  status: "Active" | "Inactive";
};
type AccessLevel = "Own Only" | "Assigned" | "All";
type Permission = { module: string; access: AccessLevel; canView: boolean };
type AssignedRole = {
  id: number;
  isActive: boolean;
  permissions: Permission[];
};

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";
const PAGE_SIZE = 10;
const REFRESH_SECONDS = 5;

function actionClass(action: string) {
  const value = action.toUpperCase();
  if (["CREATE", "ADD", "ACTIVATE", "CHECK_IN"].includes(value))
    return "success";
  if (["DELETE", "DEACTIVATE", "FAILED"].includes(value)) return "danger";
  if (["UPDATE", "EDIT", "CHECK_OUT"].includes(value)) return "warning";
  return "info";
}

function initials(name: string | null, userId: number | null) {
  if (!name) return userId ? `U${userId}`.slice(0, 2).toUpperCase() : "SY";
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unknown date";
  return new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(date);
}

function jsonText(value: unknown) {
  if (value === null || value === undefined) return "No data";
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function statusValue(value: unknown) {
  if (!value || typeof value !== "object") return null;
  const status = (value as Record<string, unknown>).status;
  return typeof status === "string" ? status : null;
}

function ActivityIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
    </svg>
  );
}

function ClockIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="10" />
      <polyline points="12 6 12 12 16 14" />
    </svg>
  );
}

function UsersIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

function PencilIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
      <path d="m15 5 4 4" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.3-4.3" />
    </svg>
  );
}

function EyeIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}

export default function AuditLogs() {
  const [currentUserId, setCurrentUserId] = useState<number | null>(null);
  const [canView, setCanView] = useState(false);
  const [accessLoading, setAccessLoading] = useState(true);
  const [rows, setRows] = useState<AuditLog[]>([]);
  const [selectedLog, setSelectedLog] = useState<AuditLog | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [fromDate, setFromDate] = useState(INITIAL_TODAY);
  const [toDate, setToDate] = useState(INITIAL_TODAY);
  const [moduleFilter, setModuleFilter] = useState("All");
  const [actionFilter, setActionFilter] = useState("All");
  const [currentPage, setCurrentPage] = useState(1);
  const [, setLastUpdated] = useState<Date | null>(null);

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
      if (!token) throw new Error("Your login session has expired. Sign in again.");
      const jwtHeaders = {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
      };
      const userResponse = await fetch(`${API_URL}/users/me`, {
        headers: jwtHeaders,
        cache: "no-store",
      });
      const userBody = await userResponse.json().catch(() => null);
      if (!userResponse.ok)
        throw new Error(userBody?.message ?? "Unable to load current user.");
      const user = userBody as CurrentUser;
      const roleResponse = await fetch(`${API_URL}/roles/${user.roleId}`, {
        headers: jwtHeaders,
        cache: "no-store",
      });
      const roleBody = await roleResponse.json().catch(() => null);
      if (!roleResponse.ok)
        throw new Error(roleBody?.message ?? "Unable to load assigned role.");
      const role = roleBody as AssignedRole;
      setCurrentUserId(user.id);
      setCanView(
        role.isActive &&
          role.permissions.some((p) => p.module === "Audit Logs" && p.canView),
      );
    } catch (value) {
      setCanView(false);
      setError(
        value instanceof Error
          ? value.message
          : "Unable to load Audit Logs permission.",
      );
    } finally {
      setAccessLoading(false);
    }
  }, []);

  const loadLogs = useCallback(
    async (background = false) => {
      if (!currentUserId || !canView) return;
      // eslint-disable-next-line @typescript-eslint/no-unused-expressions
      background ? setRefreshing(true) : setLoading(true);
      try {
        const response = await fetch(
          `${API_URL}/audit-logs?${new URLSearchParams({ from: fromDate, to: toDate }).toString()}`,
          {
            headers: authHeaders(),
            cache: "no-store",
          },
        );
        const body = await response.json().catch(() => null);
        if (!response.ok)
          throw new Error(body?.message ?? "Unable to load audit logs.");
        setRows(
          Array.isArray(body)
            ? body
            : Array.isArray(body?.data)
              ? body.data
              : [],
        );
        setLastUpdated(new Date());
        setError("");
      } catch (value) {
        setError(
          value instanceof Error ? value.message : "Unable to load audit logs.",
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [authHeaders, canView, currentUserId, fromDate, toDate],
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadAccess();
  }, [loadAccess]);

  useEffect(() => {
    if (accessLoading || !canView) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadLogs();
    const timer = window.setInterval(
      () => void loadLogs(true),
      REFRESH_SECONDS * 1000,
    );
    return () => window.clearInterval(timer);
  }, [accessLoading, canView, loadLogs]);

  const modules = useMemo(
    () => ["All", ...Array.from(new Set(rows.map((row) => row.module))).sort()],
    [rows],
  );
  const actions = useMemo(
    () => ["All", ...Array.from(new Set(rows.map((row) => row.action))).sort()],
    [rows],
  );

  const filteredRows = useMemo(() => {
    const query = search.trim().toLowerCase();
    return rows.filter((row) => {
      const matchesSearch =
        !query ||
        [
          row.userName,
          row.userId,
          row.module,
          row.action,
          row.description,
          row.entityType,
          row.entityId,
        ].some((value) =>
          String(value ?? "")
            .toLowerCase()
            .includes(query),
        );
      return (
        matchesSearch &&
        (moduleFilter === "All" || row.module === moduleFilter) &&
        (actionFilter === "All" || row.action === actionFilter)
      );
    });
  }, [actionFilter, moduleFilter, rows, search]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCurrentPage(1);
  }, [search, moduleFilter, actionFilter, fromDate, toDate]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const start = (safePage - 1) * PAGE_SIZE;
  const pageRows = filteredRows.slice(start, start + PAGE_SIZE);

  const todayCount = rows.filter(
    (row) =>
      new Date(row.createdAt).toDateString() === new Date().toDateString(),
  ).length;
  const uniqueUsers = new Set(
    rows.map((row) => row.userId ?? row.userName).filter(Boolean),
  ).size;
  const changedCount = rows.filter((row) =>
    ["UPDATE", "EDIT"].includes(row.action.toUpperCase()),
  ).length;

  const hasActiveFilters =
    Boolean(search) ||
    moduleFilter !== "All" ||
    actionFilter !== "All" ||
    fromDate !== INITIAL_TODAY ||
    toDate !== INITIAL_TODAY;

  if (accessLoading)
    return (
      <main className="audit-loading">
        <div className="audit-loading-card">
          <span className="audit-spinner" />
          <p>Loading Audit Logs permissions...</p>
        </div>
      </main>
    );

  if (!canView)
    return (
      <Master>
        <section className="content">
          <div className="audit-denied">
            <div className="audit-denied-icon">!</div>
            <h1>Access denied</h1>
            <p>
              Your assigned role does not have View permission for Audit Logs.
            </p>
            {error && <small>{error}</small>}
          </div>
        </section>
      </Master>
    );

  return (
    <Master>
      <section className="content audit-page">
        <header className="audit-hero">
          <div>
            <div className="eyebrow">Security & Monitoring</div>
            <h1>Audit Logs</h1>
            <p>
              Review system activity, permission changes, and administrative
              actions in real time.
            </p>
          </div>
          <div className="audit-live-control">
            <button
              className="btn audit-refresh"
              type="button"
              disabled={refreshing}
              onClick={() => void loadLogs(true)}
            >
              {refreshing ? "Refreshing..." : "Refresh now"}
            </button>
          </div>
        </header>

        {error && (
          <div className="audit-alert" role="alert">
            <strong>Unable to refresh data</strong>
            <span>{error}</span>
          </div>
        )}

        <div className="audit-stats">
          <article>
            <span className="audit-stat-icon blue">
              <ActivityIcon />
            </span>
            <div>
              <small>Total events</small>
              <strong>{rows.length}</strong>
            </div>
          </article>
          <article>
            <span className="audit-stat-icon green">
              <ClockIcon />
            </span>
            <div>
              <small>Events today</small>
              <strong>{todayCount}</strong>
            </div>
          </article>
          <article>
            <span className="audit-stat-icon violet">
              <UsersIcon />
            </span>
            <div>
              <small>Active users</small>
              <strong>{uniqueUsers}</strong>
            </div>
          </article>
          <article>
            <span className="audit-stat-icon amber">
              <PencilIcon />
            </span>
            <div>
              <small>Updates</small>
              <strong>{changedCount}</strong>
            </div>
          </article>
        </div>

        <section className="audit-card">
          <div
            className="audit-toolbar"
            style={{
              display: "flex",
              flexDirection: "row",
              flexWrap: "wrap",
              alignItems: "center",
              gap: "8px",
            }}
          >
            <div
              className="audit-search-wrap"
              style={{
                flex: "1 1 170px",
                minWidth: "150px",
                width: "auto",
              }}
            >
              <span>
                <SearchIcon />
              </span>
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search user, module, action..."
                aria-label="Search audit logs"
                style={{ width: "100%" }}
              />
            </div>
            <select
              value={moduleFilter}
              onChange={(event) => setModuleFilter(event.target.value)}
              aria-label="Filter by module"
              style={{ width: "auto", minWidth: "115px", flex: "0 0 auto" }}
            >
              {modules.map((module) => (
                <option key={module} value={module}>
                  {module === "All" ? "All modules" : module}
                </option>
              ))}
            </select>
            <select
              value={actionFilter}
              onChange={(event) => setActionFilter(event.target.value)}
              aria-label="Filter by action"
              style={{ width: "auto", minWidth: "110px", flex: "0 0 auto" }}
            >
              {actions.map((action) => (
                <option key={action} value={action}>
                  {action === "All" ? "All actions" : action}
                </option>
              ))}
            </select>
            <label
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                whiteSpace: "nowrap",
                fontSize: "12.5px",
                fontWeight: 500,
                width: "auto",
                flex: "0 0 auto",
              }}
            >
              <span>From</span>
              <input
                type="date"
                aria-label="From Date"
                value={fromDate}
                onChange={(e) => {
                  const nextFrom = e.target.value;
                  setFromDate(nextFrom);
                  if (toDate && nextFrom > toDate) {
                    setToDate(nextFrom);
                  }
                }}
                style={{
                  padding: "7px 8px",
                  fontSize: "12.5px",
                  width: "124px",
                }}
              />
            </label>
            <label
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                whiteSpace: "nowrap",
                fontSize: "12.5px",
                fontWeight: 500,
                width: "auto",
                flex: "0 0 auto",
              }}
            >
              <span>To</span>
              <input
                type="date"
                aria-label="To Date"
                min={fromDate}
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                style={{
                  padding: "7px 8px",
                  fontSize: "12.5px",
                  width: "124px",
                }}
              />
            </label>
            {hasActiveFilters && (
              <button
                className="audit-clear"
                type="button"
                onClick={() => {
                  setSearch("");
                  setModuleFilter("All");
                  setActionFilter("All");
                  setFromDate(INITIAL_TODAY);
                  setToDate(INITIAL_TODAY);
                }}
                style={{
                  whiteSpace: "nowrap",
                  padding: "7px 10px",
                  width: "auto",
                  flex: "0 0 auto",
                }}
              >
                Clear filters
              </button>
            )}
          </div>

          <div className="audit-table-header">
            <div>
              <h2>Activity history</h2>
              <p>
                {filteredRows.length} matching{" "}
                {filteredRows.length === 1 ? "event" : "events"}
              </p>
            </div>
          </div>

          <div className="audit-table-wrap">
            <table className="audit-table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Activity</th>
                  <th>Module</th>
                  <th>Date & time</th>
                  <th aria-label="Open details" />
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={5}>
                      <div className="audit-empty">
                        <span className="audit-spinner" />
                        <strong>Loading activity...</strong>
                      </div>
                    </td>
                  </tr>
                ) : pageRows.length === 0 ? (
                  <tr>
                    <td colSpan={5}>
                      <div className="audit-empty">
                        <span className="audit-empty-icon">⌕</span>
                        <strong>No audit records found</strong>
                        <p>
                          Try changing the filters, or perform a system action.
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  pageRows.map((row) => (
                    <tr
                      key={row.id}
                      onClick={() => setSelectedLog(row)}
                      tabIndex={0}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") setSelectedLog(row);
                      }}
                    >
                      <td>
                        <div className="audit-user">
                          <span className="audit-avatar">
                            {initials(row.userName, row.userId)}
                          </span>
                          <div>
                            <strong>
                              {row.userName ??
                                (row.userId ? `User #${row.userId}` : "System")}
                            </strong>
                            <small>
                              {row.userId
                                ? `ID ${row.userId}`
                                : "Automated action"}
                            </small>
                          </div>
                        </div>
                      </td>
                      <td>
                        <div className="audit-activity">
                          <span
                            className={`audit-action ${actionClass(row.action)}`}
                          >
                            {row.action}
                          </span>
                          <p>{row.description}</p>
                        </div>
                      </td>
                      <td>
                        <span className="audit-module">{row.module}</span>
                      </td>
                      <td>
                        <time>{formatDate(row.createdAt)}</time>
                      </td>
                      <td>
                        <button
                          className="audit-open"
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            setSelectedLog(row);
                          }}
                          aria-label={`View audit record ${row.id}`}
                        >
                          <EyeIcon />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {filteredRows.length > PAGE_SIZE && (
            <footer className="audit-pagination">
              <p>
                Showing {start + 1} to{" "}
                {Math.min(start + PAGE_SIZE, filteredRows.length)} of{" "}
                {filteredRows.length}
              </p>
              <div>
                <button
                  type="button"
                  disabled={safePage === 1}
                  onClick={() => setCurrentPage(safePage - 1)}
                >
                  Previous
                </button>
                {Array.from({ length: totalPages }, (_, i) => i + 1).map(
                  (page) => (
                    <button
                      type="button"
                      className={page === safePage ? "active" : ""}
                      key={page}
                      onClick={() => setCurrentPage(page)}
                    >
                      {page}
                    </button>
                  ),
                )}
                <button
                  type="button"
                  disabled={safePage === totalPages}
                  onClick={() => setCurrentPage(safePage + 1)}
                >
                  Next
                </button>
              </div>
            </footer>
          )}
        </section>

        {selectedLog && (
          <div
            className="audit-modal-backdrop"
            onMouseDown={() => setSelectedLog(null)}
          >
            <section
              className="audit-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="audit-detail-title"
              onMouseDown={(event) => event.stopPropagation()}
            >
              <header>
                <div>
                  <div className="eyebrow">Event #{selectedLog.id}</div>
                  <h2 id="audit-detail-title">Audit event details</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedLog(null)}
                  aria-label="Close"
                >
                  <CloseIcon />
                </button>
              </header>
              <div className="audit-detail-grid">
                <div>
                  <span>Action</span>
                  <strong
                    className={`audit-action ${actionClass(selectedLog.action)}`}
                  >
                    {selectedLog.action}
                  </strong>
                </div>
                <div>
                  <span>Module</span>
                  <strong>{selectedLog.module}</strong>
                </div>
                <div>
                  <span>User</span>
                  <strong>
                    {selectedLog.userName ??
                      (selectedLog.userId
                        ? `User #${selectedLog.userId}`
                        : "System")}
                  </strong>
                </div>
                <div>
                  <span>Date</span>
                  <strong>{formatDate(selectedLog.createdAt)}</strong>
                </div>
                <div>
                  <span>Entity</span>
                  <strong>
                    {selectedLog.entityName ||
                      selectedLog.entityType ||
                      "Not specified"}
                  </strong>
                  {selectedLog.entityUsername && (
                    <small className="audit-entity-username">
                      @{selectedLog.entityUsername}
                    </small>
                  )}
                  {selectedLog.entityId && (
                    <small className="audit-entity-id">
                      {selectedLog.entityType || "Record"} ID:{" "}
                      {selectedLog.entityId}
                    </small>
                  )}
                </div>
                <div>
                  <span>IP address</span>
                  <strong>{selectedLog.ipAddress || "Not recorded"}</strong>
                </div>
              </div>
              <div className="audit-description">
                <span>Description</span>
                <p>{selectedLog.description}</p>
              </div>
              {statusValue(selectedLog.oldValues) &&
              statusValue(selectedLog.newValues) ? (
                <div className="audit-status-change">
                  <span>Status change</span>
                  <div>
                    <strong className="audit-status-old">
                      {statusValue(selectedLog.oldValues)}
                    </strong>
                    <b>→</b>
                    <strong className="audit-status-new">
                      {statusValue(selectedLog.newValues)}
                    </strong>
                  </div>
                </div>
              ) : (
                <div className="audit-values">
                  <div>
                    <span>Previous values</span>
                    <pre>{jsonText(selectedLog.oldValues)}</pre>
                  </div>
                  <div>
                    <span>New values</span>
                    <pre>{jsonText(selectedLog.newValues)}</pre>
                  </div>
                </div>
              )}
              <footer>
                <button
                  className="btn"
                  type="button"
                  onClick={() => setSelectedLog(null)}
                >
                  Close
                </button>
              </footer>
            </section>
          </div>
        )}
      </section>
    </Master>
  );
}