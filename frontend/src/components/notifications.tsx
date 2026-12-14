"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Master from "./master";

type Notice = {
  id: number;
  type: string;
  title: string;
  message: string;
  referenceType: string | null;
  referenceId: string | null;
  isRead: boolean;
  createdAt: string;
};

type FilterTab = "All" | "Unread" | "Read";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

function authHeaders(): Record<string, string> {
  const token = sessionStorage.getItem("assetManagementAccessToken");
  return {
    Accept: "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

function formatTypeLabel(type: string): string {
  return type
    .trim()
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");
}

function formatRelativeTime(isoDate: string): string {
  const timestamp = new Date(isoDate).getTime();
  if (Number.isNaN(timestamp)) return isoDate;

  const diffSeconds = Math.round((Date.now() - timestamp) / 1000);
  if (diffSeconds < 15) return "Just now";
  if (diffSeconds < 60) return `${diffSeconds}s ago`;

  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60)
    return `${diffMinutes} min${diffMinutes === 1 ? "" : "s"} ago`;

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24)
    return `${diffHours} hr${diffHours === 1 ? "" : "s"} ago`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7)
    return `${diffDays} day${diffDays === 1 ? "" : "s"} ago`;

  return new Date(isoDate).toLocaleDateString();
}

function badgeCode(type: string): string {
  if (type.includes("PASSWORD")) return "P";
  if (type.includes("ROLE")) return "R";
  return "U";
}

export default function Notifications() {
  const [rows, setRows] = useState<Notice[]>([]);
  const [filter, setFilter] = useState<FilterTab>("All");
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState<number | "all" | null>(null);

  const load = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      const response = await fetch(`${API_URL}/notifications`, {
        headers: authHeaders(),
        cache: "no-store",
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(body?.message ?? "Unable to load notifications.");
      }
      setRows(Array.isArray(body) ? body : []);
      setError("");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load notifications.",
      );
    } finally {
      setLoading(false);
      if (isManual) setRefreshing(false);
    }
  }, []);

  const markAsRead = async (path: string, target: number | "all") => {
    setBusy(target);
    setError("");
    setFeedback("");
    try {
      const response = await fetch(`${API_URL}${path}`, {
        method: "PATCH",
        headers: authHeaders(),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(body?.message ?? "Unable to update notification.");
      }
      await load(false);
      setFeedback(
        target === "all"
          ? "All unread notifications marked as read."
          : "Notification marked as read.",
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to update notification.",
      );
    } finally {
      setBusy(null);
    }
  };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(false);
    const timer = window.setInterval(() => {
      void load(false);
    }, 10000);
    return () => window.clearInterval(timer);
  }, [load]);

  const unreadCount = useMemo(
    () => rows.filter((item) => !item.isRead).length,
    [rows],
  );
  const readCount = rows.length - unreadCount;

  const visibleRows = useMemo(() => {
    const query = search.trim().toLowerCase();
    return rows.filter((item) => {
      const matchesTab =
        filter === "All" || (filter === "Unread" ? !item.isRead : item.isRead);
      if (!matchesTab) return false;
      if (!query) return true;
      return (
        item.title.toLowerCase().includes(query) ||
        item.message.toLowerCase().includes(query) ||
        formatTypeLabel(item.type).toLowerCase().includes(query)
      );
    });
  }, [filter, rows, search]);

  return (
    <Master>
      <section className="content personal-notices">
        <header className="notice-head">
          <div>
            <div className="eyebrow">Personal Alerts</div>
            <h1>Notifications</h1>
            <p>
              Account updates, role changes, and actions that directly affect
              you.
            </p>
          </div>
          <div className="button-row">
            <button
              type="button"
              className="btn"
              disabled={refreshing || loading}
              onClick={() => void load(true)}
            >
              {refreshing ? "Refreshing..." : "Refresh"}
            </button>
            <button
              type="button"
              className="btn primary"
              disabled={unreadCount === 0 || busy === "all"}
              onClick={() => void markAsRead("/notifications/read-all", "all")}
            >
              {busy === "all"
                ? "Updating..."
                : `Mark all as read${unreadCount > 0 ? ` (${unreadCount})` : ""}`}
            </button>
          </div>
        </header>

        {error && (
          <div className="notice-error" role="alert">
            <span>{error}</span>
            <button
              type="button"
              className="mini-btn"
              onClick={() => setError("")}
            >
              Dismiss
            </button>
          </div>
        )}

        {feedback && !error && (
          <div className="notice-feedback" role="status">
            <span>{feedback}</span>
            <button
              type="button"
              className="mini-btn"
              onClick={() => setFeedback("")}
            >
              Dismiss
            </button>
          </div>
        )}

        <div className="notice-controls">
          <div
            className="notice-tabs"
            role="tablist"
            aria-label="Filter notifications"
          >
            {(
              [
                ["All", rows.length],
                ["Unread", unreadCount],
                ["Read", readCount],
              ] as const
            ).map(([tabName, count]) => (
              <button
                key={tabName}
                type="button"
                role="tab"
                aria-selected={filter === tabName}
                className={filter === tabName ? "active" : ""}
                onClick={() => setFilter(tabName)}
              >
                {tabName}
                <span>{count}</span>
              </button>
            ))}
          </div>

          <div className="notice-search">
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search notifications..."
              aria-label="Search notifications"
            />
            {search && (
              <button
                type="button"
                className="mini-btn"
                onClick={() => setSearch("")}
              >
                Clear
              </button>
            )}
          </div>
        </div>

        <div className="notice-list">
          {loading ? (
            <div className="notice-empty">
              <span className="session-loading-spinner" />
              <p>Loading your notifications...</p>
            </div>
          ) : visibleRows.length === 0 ? (
            <div className="notice-empty">
              <strong>
                {search.trim()
                  ? "No matching notifications"
                  : filter === "Unread"
                    ? "You're all caught up"
                    : "No personal notifications"}
              </strong>
              <p>
                {search.trim()
                  ? "Try another keyword or clear your search."
                  : filter === "Unread"
                    ? "There are no unread alerts right now."
                    : "Account changes that affect you will appear here."}
              </p>
              {(search.trim() || filter !== "All") && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setSearch("");
                    setFilter("All");
                  }}
                >
                  Show all notifications
                </button>
              )}
            </div>
          ) : (
            visibleRows.map((notice) => {
              const isItemBusy = busy === notice.id;
              return (
                <article
                  key={notice.id}
                  className={notice.isRead ? "notice read" : "notice unread"}
                >
                  <div className="notice-icon" aria-hidden="true">
                    {badgeCode(notice.type)}
                  </div>
                  <div>
                    <div className="notice-title">
                      <h3>{notice.title}</h3>
                      {!notice.isRead && <span aria-label="Unread" />}
                    </div>
                    <p>{notice.message}</p>
                    <small title={new Date(notice.createdAt).toLocaleString()}>
                      {formatRelativeTime(notice.createdAt)} ·{" "}
                      {formatTypeLabel(notice.type)}
                    </small>
                  </div>
                  <div className="notice-action-cell">
                    {!notice.isRead ? (
                      <button
                        type="button"
                        disabled={isItemBusy || busy === "all"}
                        onClick={() =>
                          void markAsRead(
                            `/notifications/${notice.id}/read`,
                            notice.id,
                          )
                        }
                      >
                        {isItemBusy ? "Saving..." : "Mark read"}
                      </button>
                    ) : (
                      <span className="read-label">Read</span>
                    )}
                  </div>
                </article>
              );
            })
          )}
        </div>
      </section>
    </Master>
  );
}