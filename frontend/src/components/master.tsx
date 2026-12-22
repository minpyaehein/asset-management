"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

type AccessLevel = "Own Only" | "Assigned" | "All";
type PermissionKey =
  | "canView"
  | "canAdd"
  | "canEdit"
  | "canDeactivate"
  | "canExport";

type RolePermission = {
  id?: number;
  roleId?: number;
  module: string;
  access: AccessLevel;
  canView: boolean;
  canAdd: boolean;
  canEdit: boolean;
  canDeactivate: boolean;
  canExport: boolean;
};

type UserRecord = {
  id: number;
  username: string;
  fullName: string;
  email: string | null;
  status: "Active" | "Inactive";
  roleId: number;
};

type RoleRecord = {
  id: number;
  name: string;
  description: string | null;
  isActive: boolean;
  permissions: RolePermission[];
};

type NotificationRecord = {
  id: number;
  isRead: boolean;
};

type MasterProps = {
  children: ReactNode;
  title?: string;
  section?: string;
  showSearch?: boolean;
  showFilter?: boolean;
  onSearchChange?: (value: string) => void;
  onFilterChange?: (value: string) => void;
  filterOptions?: Array<{ label: string; value: string }>;
};

type NavigationItem = {
  label: string;
  href: string;
  icon: string;
  module: string;
  permission?: PermissionKey;
};

type NavigationGroup = {
  caption: string;
  items: NavigationItem[];
};

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";
const SIDEBAR_SCROLL_KEY = "assetManagementSidebarScrollTop";
const NOTIFICATION_REFRESH_MS = 10_000;

const navigationGroups: NavigationGroup[] = [
  {
    caption: "Overview",
    items: [
      { label: "Dashboard", href: "/dashboard", icon: "▦", module: "Dashboard" },
    ],
  },
  {
    caption: "Inventory",
    items: [
      {
        label: "Assets & Hardware",
        href: "/assets",
        icon: "▣",
        module: "Assets & Hardware",
      },
      { label: "Employees", href: "/employees", icon: "♙", module: "Employees" },
      {
        label: "Check-in / Check-out",
        href: "/checkin-checkout",
        icon: "⇄",
        module: "Check-in / Check-out",
      },
    ],
  },
  {
    caption: "Software",
    items: [
      {
        label: "Software Management",
        href: "/software-management",
        icon: "▤",
        module: "Software & Warranty",
      },
    ],
  },
  {
    caption: "Operations",
    items: [
      {
        label: "Asset Transfer",
        href: "/asset-transfer",
        icon: "⇆",
        module: "Asset Transfer",
      },
      {
        label: "Acknowledgement",
        href: "/acknowledgement",
        icon: "✓",
        module: "Acknowledgement",
      },
    ],
  },
  {
    caption: "Maintenance",
    items: [
      {
        label: "Maintenance Center",
        href: "/maintenance-center",
        icon: "↻",
        module: "Maintenance Center",
      },
    ],
  },
  {
    caption: "Insights",
    items: [
      {
        label: "Reports & Analytics",
        href: "/reports",
        icon: "▥",
        module: "Reports & Analytics",
      },
      {
        label: "Notifications",
        href: "/notifications",
        icon: "♢",
        module: "Notifications",
      },
      { label: "Audit Logs", href: "/audit-logs", icon: "☷", module: "Audit Logs" },
    ],
  },
  {
    caption: "Administration",
    items: [
      {
        label: "User Management",
        href: "/user-management",
        icon: "♙",
        module: "User Management",
      },
      {
        label: "Role Management",
        href: "/role-management",
        icon: "⚿",
        module: "Role Management",
      },
    ],
  },
];

const protectedRoutes: NavigationItem[] = [
  ...navigationGroups.flatMap((group) => group.items),
  {
    label: "Bulk Asset Import",
    href: "/bulk-asset-import",
    icon: "⇧",
    module: "Assets & Hardware",
    permission: "canAdd",
  },
];

function getSessionUserId(): number | null {
  const value = Number(
    sessionStorage.getItem("assetManagementUserId") ??
      sessionStorage.getItem("stockwiseUserId") ??
      "0",
  );

  return Number.isFinite(value) && value > 0 ? value : null;
}

export default function Master({ children }: MasterProps) {
  const router = useRouter();
  const pathname = usePathname();
  const sidebarNavigationRef = useRef<HTMLDivElement | null>(null);
  const restoredScrollRef = useRef(false);

  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [roleName, setRoleName] = useState("");
  const [permissions, setPermissions] = useState<RolePermission[]>([]);
  const [unreadNotificationCount, setUnreadNotificationCount] = useState(0);
  const [isCheckingSession, setIsCheckingSession] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [accessError, setAccessError] = useState("");

  const permissionMap = useMemo(
    () => new Map(permissions.map((permission) => [permission.module, permission])),
    [permissions],
  );

  const saveSidebarScroll = useCallback(() => {
    const navigation = sidebarNavigationRef.current;
    if (!navigation) return;
    sessionStorage.setItem(SIDEBAR_SCROLL_KEY, String(navigation.scrollTop));
  }, []);

  const loadUnreadNotificationCount = useCallback(async () => {
    try {
      const response = await fetch(`${API_URL}/notifications`, {
        headers: {
          Accept: "application/json",
          ...(sessionStorage.getItem("assetManagementAccessToken")
            ? { Authorization: `Bearer ${sessionStorage.getItem("assetManagementAccessToken")}` }
            : {}),
        },
        cache: "no-store",
      });

      if (!response.ok) {
        setUnreadNotificationCount(0);
        return;
      }

      const body = await response.json().catch(() => null);
      const notifications: NotificationRecord[] = Array.isArray(body)
        ? body
        : Array.isArray(body?.data)
          ? body.data
          : [];

      setUnreadNotificationCount(
        notifications.filter((notification) => !notification.isRead).length,
      );
    } catch {
      setUnreadNotificationCount(0);
    }
  }, []);

  const loadCurrentUserAccess = useCallback(async () => {
    setIsCheckingSession(true);
    setAccessError("");

    const userId = getSessionUserId();
    if (!userId) {
      router.replace("/login");
      return;
    }

    try {
      const token = sessionStorage.getItem("assetManagementAccessToken");
      const authHeaders = {
        Accept: "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      };
      const userResponse = await fetch(`${API_URL}/users/me`, {
        headers: authHeaders,
        cache: "no-store",
      });
      const userBody = await userResponse.json().catch(() => null);
      if (!userResponse.ok) {
        throw new Error(userBody?.message ?? "Unable to load the current user.");
      }

      const currentUser = userBody as UserRecord;
      if (currentUser.status !== "Active") {
        throw new Error("Your user account is inactive.");
      }

      const roleResponse = await fetch(`${API_URL}/roles/${currentUser.roleId}`, {
        headers: authHeaders,
        cache: "no-store",
      });
      const roleBody = await roleResponse.json().catch(() => null);
      if (!roleResponse.ok) {
        throw new Error(roleBody?.message ?? "Unable to load the assigned role.");
      }

      const assignedRole = roleBody as RoleRecord;
      if (!assignedRole.isActive) {
        throw new Error("Your assigned role is inactive.");
      }

      const loadedPermissions = Array.isArray(assignedRole.permissions)
        ? assignedRole.permissions
        : [];

      setName(currentUser.fullName || currentUser.username);
      setUsername(currentUser.username);
      setRoleName(assignedRole.name);
      setPermissions(loadedPermissions);

      sessionStorage.setItem("assetManagementUserId", String(currentUser.id));
      sessionStorage.setItem(
        "assetManagementName",
        currentUser.fullName || currentUser.username,
      );
      sessionStorage.setItem("assetManagementUsername", currentUser.username);
      sessionStorage.setItem("assetManagementDatabaseRole", assignedRole.name);
      sessionStorage.setItem("assetManagementDatabaseRoleId", String(assignedRole.id));
      sessionStorage.setItem(
        "assetManagementPermissions",
        JSON.stringify(loadedPermissions),
      );

      void loadUnreadNotificationCount();
    } catch (value) {
      setPermissions([]);
      setUnreadNotificationCount(0);
      setAccessError(
        value instanceof Error ? value.message : "Unable to load role permissions.",
      );
    } finally {
      setIsCheckingSession(false);
    }
  }, [loadUnreadNotificationCount, router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadCurrentUserAccess();
  }, [loadCurrentUserAccess]);

  useEffect(() => {
    if (isCheckingSession || accessError) return;
    const check = async () => {
      const token = sessionStorage.getItem("assetManagementAccessToken");
      if (!token) return;
      try {
        const response = await fetch(`${API_URL}/users/me`, {
          headers: { Authorization: `Bearer ${token}` }, cache: "no-store",
        });
        if (response.status === 401) {
          const lastActivity = Number(sessionStorage.getItem("assetManagementLastUserActivity"));
          const inactive = Number.isFinite(lastActivity) && lastActivity > 0 &&
            Date.now() - lastActivity >= 5 * 60_000;
          sessionStorage.clear();
          router.replace(inactive ? "/login?reason=inactive" : "/login?reason=session-replaced");
        }
      } catch { /* network interruptions are not a logout */ }
    };
    const timer = window.setInterval(() => void check(), 15000);
    window.addEventListener("focus", check);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", check); };
  }, [isCheckingSession, accessError, router]);
  useEffect(() => {
    if (isCheckingSession || accessError) return;
    const idleMs = 5 * 60_000;
    const lastKey = 'assetManagementLastUserActivity';
    let lastActivity = Number(sessionStorage.getItem(lastKey)) || Date.now();
    let lastSent = 0;
    let lastRenewed = Date.now();
    let stopped = false;
    sessionStorage.setItem(lastKey, String(lastActivity));
    const logoutInactive = () => {
      if (stopped) return;
      stopped = true;
      const token = sessionStorage.getItem('assetManagementAccessToken');
      if (token) void fetch(`${API_URL}/auth/logout`, {
        method: 'POST', headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
      sessionStorage.clear();
      router.replace('/login?reason=inactive');
    };
    const send = async (path: 'activity' | 'renew') => {
      const token = sessionStorage.getItem('assetManagementAccessToken');
      if (!token || stopped) return;
      try {
        const response = await fetch(`${API_URL}/auth/${path}`, {
          method: 'POST', headers: { Authorization: `Bearer ${token}` }, cache: 'no-store',
        });
        if (response.status === 401) { logoutInactive(); return; }
        if (!response.ok) return;
        if (path === 'renew') {
          const result = await response.json();
          if (typeof result?.accessToken === 'string') {
            sessionStorage.setItem('assetManagementAccessToken', result.accessToken);
            lastRenewed = Date.now();
          }
        }
      } catch { /* network errors do not imply logout */ }
    };
    const onActivity = () => {
      if (stopped) return;
      const now = Date.now();
      if (now - lastActivity >= idleMs) { logoutInactive(); return; }
      lastActivity = now;
      sessionStorage.setItem(lastKey, String(now));
      if (now - lastSent >= 20_000) {
        lastSent = now;
        void send('activity');
      }
    };
    const events = ['pointerdown', 'keydown', 'touchstart', 'scroll'] as const;
    for (const event of events) window.addEventListener(event, onActivity, { passive: true });
    const timer = window.setInterval(() => {
      if (Date.now() - lastActivity >= idleMs) { logoutInactive(); return; }
      if (Date.now() - lastRenewed >= 10 * 60_000 &&
          Date.now() - lastActivity < 60_000) void send('renew');
    }, 5000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      for (const event of events) window.removeEventListener(event, onActivity);
    };
  }, [isCheckingSession, accessError, router]);

  useEffect(() => {
    const userId = getSessionUserId();
    if (!userId || isCheckingSession || accessError) return;

    const refresh = () => void loadUnreadNotificationCount();
    const timer = window.setInterval(refresh, NOTIFICATION_REFRESH_MS);

    window.addEventListener("focus", refresh);
    window.addEventListener("asset-management-notifications-updated", refresh);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("asset-management-notifications-updated", refresh);
    };
  }, [accessError, isCheckingSession, loadUnreadNotificationCount]);

  useEffect(() => {
    if (isCheckingSession || restoredScrollRef.current) return;

    const frame = window.requestAnimationFrame(() => {
      const navigation = sidebarNavigationRef.current;
      if (!navigation) return;

      const savedPosition = Number(sessionStorage.getItem(SIDEBAR_SCROLL_KEY) ?? "0");
      navigation.scrollTop = Number.isFinite(savedPosition) ? savedPosition : 0;
      restoredScrollRef.current = true;
    });

    return () => window.cancelAnimationFrame(frame);
  }, [isCheckingSession]);

  useEffect(() => {
    const navigation = sidebarNavigationRef.current;
    if (!navigation || !restoredScrollRef.current) return;

    const frame = window.requestAnimationFrame(() => {
      const savedPosition = Number(sessionStorage.getItem(SIDEBAR_SCROLL_KEY) ?? "0");
      navigation.scrollTop = Number.isFinite(savedPosition) ? savedPosition : 0;
    });

    return () => window.cancelAnimationFrame(frame);
  }, [pathname]);

  function hasNavigationPermission(item: NavigationItem): boolean {
    const permission = permissionMap.get(item.module);
    const key = item.permission ?? "canView";
    return permission?.[key] === true;
  }

  function isActiveRoute(href: string) {
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  const visibleNavigationGroups = useMemo(
    () =>
      navigationGroups
        .map((group) => ({
          ...group,
          items: group.items.filter((item) => {
            const permission = permissionMap.get(item.module);
            return permission?.canView === true;
          }),
        }))
        .filter((group) => group.items.length > 0),
    [permissionMap],
  );

  const firstAvailableRoute = useMemo(() => {
    for (const group of visibleNavigationGroups) {
      if (group.items[0]) return group.items[0].href;
    }
    return "/profile";
  }, [visibleNavigationGroups]);

  useEffect(() => {
    if (isCheckingSession || accessError || pathname === "/profile") return;

    const requestedItem = protectedRoutes.find(
      (item) => pathname === item.href || pathname.startsWith(`${item.href}/`),
    );

    if (requestedItem && !hasNavigationPermission(requestedItem)) {
      router.replace(firstAvailableRoute);
    }
  }, [accessError, firstAvailableRoute, isCheckingSession, pathname, permissionMap, router]);

  function handleNavigationClick() {
    saveSidebarScroll();
    setSidebarOpen(false);
  }

  async function handleLogout() {
    const token = sessionStorage.getItem("assetManagementAccessToken");
    if (token) {
      try { await fetch(`${API_URL}/auth/logout`, { method: "POST", headers: { Authorization: `Bearer ${token}` } }); } catch { /* local logout still proceeds */ }
    }
    [
      "assetManagementAccessToken",
      "assetManagementRole",
      "assetManagementName",
      "assetManagementUserId",
      "assetManagementUsername",
      "assetManagementDatabaseRole",
      "assetManagementDatabaseRoleId",
      "assetManagementPermissions",
      SIDEBAR_SCROLL_KEY,
      "stockwiseRole",
      "stockwiseName",
      "stockwiseUserId",
      "stockwisePermissions",
    ].forEach((key) => sessionStorage.removeItem(key));

    router.replace("/login");
  }

  if (isCheckingSession) {
    return (
      <main className="session-loading">
        <div className="session-loading-card">
          <span className="session-loading-spinner" />
          <p>Loading role permissions...</p>
        </div>
      </main>
    );
  }

  if (accessError) {
    return (
      <main className="session-loading">
        <div className="session-access-error">
          <h1>Access unavailable</h1>
          <p>{accessError}</p>
          <button className="btn" type="button" onClick={handleLogout}>
            Return to Sign In
          </button>
        </div>
      </main>
    );
  }

  return (
    <div className="layout">
      <style jsx global>{`
.layout { --ui-navy:#112e6a; font-size:14px; }
.layout .sidebar { background:var(--ui-navy); }
.layout .sidebar .brand { font-weight:750; letter-spacing:.015em; }
.layout .sidebar .brand small { font-size:11px; font-weight:600; letter-spacing:.07em; }
.layout .nav-caption { font-size:11px; font-weight:750; letter-spacing:.08em; }
.layout .nav-link { font-size:14px; font-weight:500; line-height:1.4; border-radius:9px; }
.layout .nav-link.active { font-weight:700; }
.layout .nav-icon { font-size:16px; font-weight:600; }
.layout .sidebar-profile-copy strong { font-size:13px; font-weight:700; }
.layout .sidebar-profile-copy small { font-size:11px; font-weight:400; line-height:1.5; }
.layout .sidebar-logout-button { font-size:13px; font-weight:600; border-radius:9px; }
.layout .mobile-menu-button { font-weight:700; }
.layout .sidebar a:focus-visible,.layout .sidebar button:focus-visible,.layout .mobile-menu-button:focus-visible { outline:2px solid #e2e8f0; outline-offset:2px; }
`}</style>
      <button
        className="sidebar-backdrop"
        aria-label="Close navigation"
        type="button"
        hidden={!sidebarOpen}
        onClick={() => setSidebarOpen(false)}
      />

      <aside className={`sidebar${sidebarOpen ? " sidebar-open" : ""}`}>
        <div className="sidebar-header">
          <Link className="brand" href={firstAvailableRoute} onClick={handleNavigationClick}>
            <span className="brand-mark">
              <Image
                src="/asset-management-system/logo.png"
                alt="Golden Pride logo"
                width={38}
                height={38}
                priority
              />
            </span>
            <span>
              Golden Pride
              <small>Asset Management</small>
            </span>
          </Link>
        </div>

        <div
          className="sidebar-navigation"
          ref={sidebarNavigationRef}
          onScroll={saveSidebarScroll}
        >
          <nav aria-label="Main navigation">
            {visibleNavigationGroups.map((group) => (
              <div className="nav-group" key={group.caption}>
                <div className="nav-caption">{group.caption}</div>
                <div className="nav-list">
                  {group.items.map((item) => {
                    const active = isActiveRoute(item.href);
                    const isNotifications = item.href === "/notifications";

                    return (
                      <Link
                        className={`nav-link${active ? " active" : ""}`}
                        href={item.href}
                        key={item.href}
                        aria-current={active ? "page" : undefined}
                        onClick={handleNavigationClick}
                      >
                        <span className="nav-icon" aria-hidden="true">
                          {item.icon}
                        </span>
                        <span className="nav-label">{item.label}</span>
                        {isNotifications && unreadNotificationCount > 0 && (
                          <span
                            className="notification-nav-badge"
                            aria-label={`${unreadNotificationCount} unread notifications`}
                          >
                            {unreadNotificationCount > 99
                              ? "99+"
                              : unreadNotificationCount}
                          </span>
                        )}
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>
        </div>

        <div className="sidebar-user-section">
          <Link
            className={`sidebar-profile-link${pathname === "/profile" ? " active" : ""}`}
            href="/profile"
            onClick={handleNavigationClick}
          >
            <span className="sidebar-profile-avatar" aria-hidden="true">
              {name.trim().charAt(0).toUpperCase() || "U"}
            </span>
            <span className="sidebar-profile-copy">
              <strong>{name}</strong>
              <small>{roleName} · View profile</small>
              {username && <small>@{username}</small>}
            </span>
          </Link>

          <button className="sidebar-logout-button" type="button" onClick={handleLogout}>
            Sign out
          </button>
        </div>
      </aside>

      <main className="main">
        <button
          className="mobile-menu-button"
          type="button"
          aria-label="Open navigation"
          aria-expanded={sidebarOpen}
          onClick={() => setSidebarOpen(true)}
        >
          ☰
        </button>
        {children}
      </main>
    </div>
  );
}
