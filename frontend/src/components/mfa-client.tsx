"use client";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";
type AuthResult = {
  accessToken: string;
  user: { id: number; fullName: string; username: string };
  role: { id: number; name: string };
  accessRole: "Admin" | "Agent";
  recoveryCodes?: string[];
};
export function completeLogin(
  result: AuthResult,
  router: ReturnType<typeof useRouter>,
) {
  sessionStorage.setItem("assetManagementAccessToken", result.accessToken);
  sessionStorage.setItem("assetManagementUserId", String(result.user.id));
  sessionStorage.setItem("assetManagementRole", result.accessRole);
  sessionStorage.setItem("assetManagementName", result.user.fullName);
  sessionStorage.setItem("assetManagementUsername", result.user.username);
  sessionStorage.setItem("assetManagementDatabaseRole", result.role.name);
  sessionStorage.setItem(
    "assetManagementDatabaseRoleId",
    String(result.role.id),
  );
  sessionStorage.setItem("stockwiseRole", result.accessRole);
  sessionStorage.setItem("stockwiseName", result.user.fullName);
  sessionStorage.removeItem("assetManagementMfaChallenge");
  router.replace(
    result.accessRole === "Admin" ? "/dashboard" : "/user-dashboard",
  );
}
export function useMfa() {
  const router = useRouter();
  const [challengeId, setChallengeId] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const id = sessionStorage.getItem("assetManagementMfaChallenge");
    if (!id) router.replace("/login");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    else setChallengeId(id);
  }, [router]);
  async function post(path: string, payload: Record<string, string>) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`${API}/auth/mfa/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challengeId, ...payload }),
        cache: "no-store",
      });
      const body = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(
          Array.isArray(body?.message)
            ? body.message.join(", ")
            : body?.message || "MFA verification failed.",
        );
      return body;
    } catch (e) {
      setError(e instanceof Error ? e.message : "MFA verification failed.");
      return null;
    } finally {
      setBusy(false);
    }
  }
  return { router, challengeId, error, busy, post };
}
export function MfaShell({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <main
      style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        background: "#f1f5f9",
        padding: 16,
      }}
    >
      <section
        style={{
          background: "white",
          padding: 28,
          borderRadius: 16,
          width: "min(100%,460px)",
          boxShadow: "0 8px 30px #0001",
        }}
      >
        <h1>{title}</h1>
        {children}
      </section>
    </main>
  );
}
export const fieldStyle: React.CSSProperties = {
  width: "100%",
  padding: 12,
  border: "1px solid #94a3b8",
  borderRadius: 8,
  margin: "10px 0",
};
export const buttonStyle: React.CSSProperties = {
  padding: "12px 18px",
  background: "#123777",
  color: "white",
  border: 0,
  borderRadius: 8,
  cursor: "pointer",
};
