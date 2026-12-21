"use client";

import { type CSSProperties, useCallback, useEffect, useMemo, useState } from "react";
import Master from "./master";

function toLocalIsoDate(date: Date): string {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return localDate.toISOString().slice(0, 10);
}

function today(): string {
  return toLocalIsoDate(new Date());
}

const INITIAL_TODAY = today();

type AuditLog = {
  id: number;
  fullName?: string | null;
  userFullName?: string | null;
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

type UserDirectoryItem = {
  id: number;
  fullName?: string | null;
  name?: string | null;
  username?: string | null;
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
type PageItem = number | "ellipsis";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";
const PAGE_SIZE = 10;
const REFRESH_SECONDS = 5;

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

function resolveFullName(
  row: Pick<AuditLog, "fullName" | "userFullName" | "userName" | "userId">,
  userNamesById: Record<number, string>,
): string {
  const fromRow =
    row.fullName?.trim() ||
    row.userFullName?.trim() ||
    (row.userId ? userNamesById[row.userId]?.trim() : "") ||
    row.userName?.trim();
  if (fromRow) return fromRow;
  return row.userId ? `User #${row.userId}` : "System";
}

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
  const [userNamesById, setUserNamesById] = useState<Record<number, string>>(
    {},
  );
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

  const loadUserDirectory = useCallback(async () => {
    try {
      const response = await fetch(`${API_URL}/users`, {
        headers: authHeaders(),
        cache: "no-store",
      });
      if (!response.ok) return;
      const body = await response.json().catch(() => null);
      const list: UserDirectoryItem[] = Array.isArray(body)
        ? body
        : Array.isArray(body?.data)
          ? body.data
          : [];
      const nextMap: Record<number, string> = {};
      for (const item of list) {
        if (typeof item?.id === "number") {
          const label =
            item.fullName?.trim() || item.name?.trim() || item.username?.trim();
          if (label) nextMap[item.id] = label;
        }
      }
      setUserNamesById(nextMap);
    } catch {
      // Optional directory lookup; ignore errors if /users is restricted
    }
  }, [authHeaders]);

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
    void loadUserDirectory();
    void loadLogs();
    const timer = window.setInterval(
      () => void loadLogs(true),
      REFRESH_SECONDS * 1000,
    );
    return () => window.clearInterval(timer);
  }, [accessLoading, canView, loadLogs, loadUserDirectory]);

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
      const displayName = resolveFullName(row, userNamesById);
      const matchesSearch =
        !query ||
        [
          displayName,
          row.fullName,
          row.userFullName,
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
  }, [actionFilter, moduleFilter, rows, search, userNamesById]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCurrentPage(1);
  }, [search, moduleFilter, actionFilter, fromDate, toDate]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const start = (safePage - 1) * PAGE_SIZE;
  const pageRows = filteredRows.slice(start, start + PAGE_SIZE);
  const paginationItems = useMemo(
    () => buildPaginationItems(safePage, totalPages),
    [safePage, totalPages],
  );

  function goToPage(page: number) {
    setCurrentPage(Math.min(Math.max(page, 1), totalPages));
  }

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

  const activeFilterCount = [
    Boolean(search.trim()),
    moduleFilter !== "All",
    actionFilter !== "All",
    fromDate !== INITIAL_TODAY || toDate !== INITIAL_TODAY,
  ].filter(Boolean).length;

  const clearAllFilters = () => {
    setSearch("");
    setModuleFilter("All");
    setActionFilter("All");
    setFromDate(INITIAL_TODAY);
    setToDate(INITIAL_TODAY);
  };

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
          <style jsx global>{`
.audit-page { --ui-navy:#112e6a; --ui-border:#e5e7eb; color:#111827; font-size:14px; }
.audit-page .audit-hero h1 { font-size:clamp(25px,2.5vw,34px); font-weight:750; letter-spacing:-.025em; color:#111827; }
.audit-page .audit-hero p { font-size:14px; line-height:1.6; color:#64748b; }
.audit-page .audit-stats article { border:1px solid var(--ui-border); border-radius:14px; background:#fff; padding:17px; }
.audit-page .audit-stats small { font-size:12px; color:#64748b; font-weight:600; }
.audit-page .audit-stats strong { font-size:24px; font-weight:750; color:#111827; }
.audit-page .audit-card { border:1px solid var(--ui-border); border-radius:14px; background:#fff; overflow:hidden; }
.audit-page .audit-toolbar { padding:17px 20px; gap:10px; }
.audit-page .audit-toolbar input, .audit-page .audit-toolbar select { min-height:42px !important; border:1px solid #d1d5db !important; border-radius:8px !important; background:#fff !important; color:#111827 !important; font-size:14px !important; font-weight:500; }
.audit-page .audit-toolbar label { font-size:13px !important; font-weight:600 !important; color:#111827 !important; }
.audit-page .audit-toolbar button { min-height:40px; border-radius:8px; font-weight:600; }
.audit-page .audit-table-wrap { overflow-x:auto; width:100%; }
.audit-page .audit-table { min-width:850px; width:100%; table-layout:fixed; }
.audit-page .audit-table th { white-space:normal !important; overflow:visible !important; text-overflow:clip !important; font-size:12px; font-weight:700; color:#475569; padding:13px 14px; }
.audit-page .audit-table td { max-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; padding:13px 14px; font-size:13px; }
.audit-page .audit-table td:nth-child(2) { width:34%; }
.audit-page .audit-table td:last-child { overflow:visible; width:60px; }
.audit-page .audit-activity { min-width:0; }
.audit-page .audit-activity p { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.audit-page .audit-modal { max-width:min(900px,95vw); border-radius:17px; }
.audit-page .audit-detail-grid strong, .audit-page .audit-description p { overflow-wrap:anywhere; }
.audit-page button:focus-visible, .audit-page input:focus-visible, .audit-page select:focus-visible { outline:2px solid var(--ui-navy); outline-offset:2px; }
@media(max-width:650px){ .audit-page .audit-toolbar { padding:14px; } .audit-page .audit-stats { grid-template-columns:repeat(2,minmax(0,1fr)); } }

.audit-page .eyebrow { font-size:11px; font-weight:750; letter-spacing:.09em; }
.audit-page .audit-hero h1 { font-weight:750; }
.audit-page .audit-table td { font-weight:400; }
.audit-page .audit-table td strong { font-weight:600; }
.audit-page .audit-table td:last-child { min-width:72px; width:72px; text-align:center; }
.audit-page .audit-open { min-width:34px; min-height:34px; display:inline-flex; align-items:center; justify-content:center; border-radius:8px; }
.audit-page .audit-action,.audit-page .audit-module { font-size:11px; font-weight:700; }
.audit-page .audit-toolbar select { font-weight:500 !important; }
.audit-page .audit-pagination button { font-size:12px; font-weight:600; }
.audit-page .audit-pagination button.active,
.audit-page .audit-pagination button:focus-visible { background:#112e6a; border-color:#112e6a; color:white; }
.audit-page .audit-modal h2 { font-size:22px; font-weight:700; }
.audit-page .audit-detail-grid span,.audit-page .audit-description > span { font-size:12px; font-weight:600; }
.audit-page .audit-detail-grid strong { font-size:14px; font-weight:500; }
`}</style>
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
              gap: "10px",
            }}
          >
            <div
              className="audit-search-wrap"
              style={{
                flex: "1 1 200px",
                minWidth: "170px",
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
              style={{
                width: "auto",
                minWidth: "130px",
                flex: "0 0 auto",
                height: "36px",
                borderRadius: "8px",
                padding: "0 10px",
                fontSize: "13px",
              }}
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
              style={{
                width: "auto",
                minWidth: "120px",
                flex: "0 0 auto",
                height: "36px",
                borderRadius: "8px",
                padding: "0 10px",
                fontSize: "13px",
              }}
            >
              {actions.map((action) => (
                <option key={action} value={action}>
                  {action === "All" ? "All actions" : action}
                </option>
              ))}
            </select>

            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "8px",
                padding: "4px 10px",
                borderRadius: "10px",
                border: "1px solid rgba(148, 163, 184, 0.35)",
                backgroundColor: "rgba(148, 163, 184, 0.06)",
                flex: "0 0 auto",
              }}
            >
              <label
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  fontSize: "12px",
                  fontWeight: 600,
                  color: "#475569",
                  margin: 0,
                  whiteSpace: "nowrap",
                }}
              >
                <span>From date</span>
                <input
                  type="date"
                  aria-label="From date"
                  value={fromDate}
                  onChange={(e) => {
                    const nextFrom = e.target.value;
                    setFromDate(nextFrom);
                    if (toDate && nextFrom > toDate) {
                      setToDate(nextFrom);
                    }
                  }}
                  style={{
                    height: "28px",
                    padding: "0 6px",
                    fontSize: "12px",
                    borderRadius: "6px",
                    border: "1px solid rgba(148, 163, 184, 0.4)",
                    backgroundColor: "transparent",
                    color: "inherit",
                  }}
                />
              </label>

              <label
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  fontSize: "12px",
                  fontWeight: 600,
                  color: "#475569",
                  margin: 0,
                  whiteSpace: "nowrap",
                }}
              >
                <span>To date</span>
                <input
                  type="date"
                  aria-label="To date"
                  min={fromDate}
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  style={{
                    height: "28px",
                    padding: "0 6px",
                    fontSize: "12px",
                    borderRadius: "6px",
                    border: "1px solid rgba(148, 163, 184, 0.4)",
                    backgroundColor: "transparent",
                    color: "inherit",
                  }}
                />
              </label>
            </div>

            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={clearAllFilters}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  height: "36px",
                  padding: "0 12px",
                  borderRadius: "8px",
                  border: "1px solid rgba(239, 68, 68, 0.35)",
                  backgroundColor: "rgba(239, 68, 68, 0.08)",
                  color: "#dc2626",
                  fontSize: "12.5px",
                  fontWeight: 600,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                  flex: "0 0 auto",
                }}
              >
                <CloseIcon />
                <span>Clear filters</span>
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    minWidth: "18px",
                    height: "18px",
                    padding: "0 5px",
                    borderRadius: "999px",
                    backgroundColor: "#dc2626",
                    color: "#ffffff",
                    fontSize: "11px",
                    fontWeight: 700,
                    lineHeight: 1,
                  }}
                >
                  {activeFilterCount}
                </span>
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
                  pageRows.map((row) => {
                    const displayName = resolveFullName(row, userNamesById);
                    return (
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
                              {initials(displayName, row.userId)}
                            </span>
                            <div>
                              <strong>{displayName}</strong>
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
                    );
                  })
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
              <div role="navigation" aria-label="Audit logs pagination">
                <button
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
                      aria-hidden="true"
                      style={{ pointerEvents: "none" }}
                    >
                      ...
                    </span>
                  ) : (
                    <button
                      key={item}
                      type="button"
                      className={item === safePage ? "active" : ""}
                      aria-current={item === safePage ? "page" : undefined}
                      style={
                        item === safePage ? PAGINATION_ACTIVE_STYLE : undefined
                      }
                      onClick={() => goToPage(item)}
                    >
                      {item}
                    </button>
                  ),
                )}

                <button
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
                    {resolveFullName(selectedLog, userNamesById)}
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