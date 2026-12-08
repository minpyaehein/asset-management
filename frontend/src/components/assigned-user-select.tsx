"use client";

import { useEffect, useState } from "react";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

type AppUser = {
  id: number;
  fullName: string;
  username: string;
  status: "Active" | "Inactive";
};

type Props = {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
};

export default function AssignedUserSelect({ value, onChange, disabled }: Props) {
  const [users, setUsers] = useState<AppUser[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    const token = sessionStorage.getItem("assetManagementAccessToken");
    if (!token) {
      setError("A login session is required.");
      return;
    }

    void fetch(`${API_URL}/users`, {
      headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
      cache: "no-store",
    })
      .then(async (response) => {
        const body = await response.json().catch(() => null);
        if (!response.ok) throw new Error(body?.message ?? "Unable to load users.");
        const rows = Array.isArray(body) ? (body as AppUser[]) : [];
        setUsers(rows.filter((user) => user.status === "Active"));
      })
      .catch((reason: unknown) => {
        setError(reason instanceof Error ? reason.message : "Unable to load users.");
      });
  }, []);

  return (
    <label>
      Assigned User
      <select value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled}>
        <option value="">Assign to myself</option>
        {users.map((user) => (
          <option key={user.id} value={String(user.id)}>
            {user.fullName} ({user.username})
          </option>
        ))}
      </select>
      {error ? <small className="field-error">{error}</small> : null}
    </label>
  );
}
