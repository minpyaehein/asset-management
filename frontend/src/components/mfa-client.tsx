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
    <main className="mfa-shell">
      <section className="mfa-shell-card">
        <div className="mfa-shell-eyebrow">GOLDEN PRIDE · ACCOUNT SECURITY</div>
        <h1>{title}</h1>
        {children}
      </section>
      <style jsx>{`
        .mfa-shell { min-height:100vh; display:grid; place-items:center; padding:24px 16px; background:#f3f6fb; color:#111827; font-size:14px; }
        .mfa-shell-card { width:min(100%,480px); padding:30px; background:#fff; border:1px solid #e5e7eb; border-radius:16px; box-shadow:0 12px 35px rgba(15,23,42,.07); }
        .mfa-shell-eyebrow { color:#112e6a; font-size:11px; font-weight:750; letter-spacing:.09em; }
        .mfa-shell-card h1 { margin:12px 0 22px; font-size:24px; font-weight:750; letter-spacing:-.02em; }
        .mfa-shell-card :global(label) { font-size:14px; font-weight:600; }
        .mfa-shell-card :global(input) { min-height:44px; font-size:14px; font-weight:500; border-radius:9px; }
        .mfa-shell-card :global(button) { min-height:40px; font-size:13px; font-weight:600; border-radius:9px; }
        .mfa-shell-card :global(button:focus-visible),.mfa-shell-card :global(input:focus-visible) { outline:2px solid #112e6a; outline-offset:2px; }
        @media(max-width:480px){ .mfa-shell-card { padding:22px 18px; } }
      `}</style>
    </main>
  );
}

export const fieldStyle: React.CSSProperties = {
  width: "100%",
  minHeight: 44,
  padding: "10px 12px",
  border: "1px solid #d1d5db",
  borderRadius: 9,
  fontSize: 14,
  fontWeight: 500,
  margin: "10px 0",
};

export const buttonStyle: React.CSSProperties = {
  minHeight: 40,
  padding: "10px 18px",
  background: "#112e6a",
  color: "white",
  border: 0,
  borderRadius: 9,
  fontSize: 13,
  fontWeight: 600,
  cursor: "pointer",
};
