"use client";

// The user dashboard uses the same live, permission-scoped data as the main dashboard.
// This removes the previous hard-coded demo counts and unrestricted shortcuts.
import Dashboard from "./dashboard";

export default function UserDashboard() {
  return <Dashboard />;
}
