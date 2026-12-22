"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";

type LoginResponse = {
  accessToken: string;
  tokenType: "Bearer";
  expiresIn: string;
  user: {
    id: number;
    username: string;
    fullName: string;
    email: string | null;
    status: "Active" | "Inactive";
  };
  role: {
    id: number;
    name: string;
  };
  accessRole: "Admin" | "Agent";
};

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [retryAt, setRetryAt] = useState<number | null>(null);
  const [secondsRemaining, setSecondsRemaining] = useState(0);

  useEffect(() => {
    if (retryAt === null) return;
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((retryAt - Date.now()) / 1000));
      setSecondsRemaining(remaining);
      if (remaining === 0) setRetryAt(null);
    };
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [retryAt]);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("reason") === "inactive") {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setError("Your session ended after 5 minutes of inactivity. Please sign in again.");
      return;
    }
    if (new URLSearchParams(window.location.search).get("reason") === "session-replaced") {
      setError("Your session ended because this account signed in on another device.");
      return;
    }
    const role =
      sessionStorage.getItem("assetManagementRole") ??
      sessionStorage.getItem("stockwiseRole");

    if (role === "Admin") {
      router.replace("/dashboard");
    } else if (role === "Agent") {
      router.replace("/user-dashboard");
    }
  }, [router]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (retryAt !== null && Date.now() < retryAt) return;
    setError("");
    setIsSubmitting(true);

    try {
      const response = await fetch(`${API_URL}/auth/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          username: username.trim(),
          password,
        }),
      });

      const body = await response.json().catch(() => null);

      if (response.status === 429) {
        const retryHeader = response.headers.get("Retry-After");
        const parsedSeconds = retryHeader ? Number(retryHeader) : NaN;
        const retryDate = retryHeader ? Date.parse(retryHeader) : NaN;
        const seconds = Number.isFinite(parsedSeconds) && parsedSeconds > 0
          ? Math.ceil(parsedSeconds)
          : Number.isFinite(retryDate) && retryDate > Date.now()
            ? Math.ceil((retryDate - Date.now()) / 1000)
            : 60;
        const wait = Math.min(Math.max(seconds, 1), 3600);
        setSecondsRemaining(wait);
        setRetryAt(Date.now() + wait * 1000);
        throw new Error("Too many login attempts. Please try again later.");
      }

      if (!response.ok) {
        const message = Array.isArray(body?.message)
          ? body.message.join(", ")
          : body?.message;

        throw new Error(message || "Username or password is incorrect.");
      }

      const result = body as LoginResponse;

      if ((result as LoginResponse & { challengeId?: string; nextStep?: string }).challengeId) {
        const challenge = result as LoginResponse & { challengeId: string; nextStep: string };
        sessionStorage.setItem("assetManagementMfaChallenge", challenge.challengeId);
        router.replace(challenge.nextStep === "setup" ? "/mfa/setup" : "/mfa/verify");
        return;
      }
      if (!result.accessToken) {
        throw new Error("The server did not return an access token.");
      }

      sessionStorage.setItem(
        "assetManagementAccessToken",
        result.accessToken,
      );

      sessionStorage.setItem(
        "assetManagementUserId",
        String(result.user.id),
      );

      sessionStorage.setItem("assetManagementRole", result.accessRole);
      sessionStorage.setItem("assetManagementName", result.user.fullName);
      sessionStorage.setItem("assetManagementUserId", String(result.user.id));
      sessionStorage.setItem("assetManagementUsername", result.user.username);
      sessionStorage.setItem("assetManagementDatabaseRole", result.role.name);
      sessionStorage.setItem("assetManagementDatabaseRoleId", String(result.role.id));

      sessionStorage.setItem("stockwiseRole", result.accessRole);
      sessionStorage.setItem("stockwiseName", result.user.fullName);

      router.replace(result.accessRole === "Admin" ? "/dashboard" : "/user-dashboard");
    } catch (loginError) {
      setError(
        loginError instanceof Error
          ? loginError.message
          : "Unable to sign in.",
      );
      setIsSubmitting(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-art" aria-label="Golden Pride introduction">
        <div className="brand">
          <span className="brand-mark">
            <Image
              src="/asset-management-system/logo.png"
              alt="Golden Pride logo"
              width={42}
              height={42}
              priority
            />
          </span>

          <span className="brand-name">
            Golden Pride
            <small>ASSET MANAGEMENT</small>
          </span>
        </div>

        <div className="login-art-content">
          <div className="login-eyebrow">ASSET MANAGEMENT, SIMPLIFIED</div>

          <h1>
            Every asset.
            <br />
            One clear view.
          </h1>

          <p>
            Manage company equipment, software licenses, employee assignments,
            and maintenance records in one practical workspace.
          </p>
        </div>

        <small className="login-edition">
          Golden Pride · Asset Management
        </small>
      </section>

      <section className="login-card-wrap">
        <form className="login-card" onSubmit={handleSubmit}>
          <div className="eyebrow">Welcome back</div>
          <h2>Sign in to Asset Management</h2>
          <p className="login-description">
            Enter the username and password stored in User Management.
          </p>

          <div className="field">
            <label htmlFor="username">Username</label>
            <input
              id="username"
              name="username"
              type="text"
              autoComplete="username"
              placeholder="Enter username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              required
              autoFocus
            />
          </div>

          <div className="field">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              placeholder="Enter password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </div>

          <button
            className="login-button"
            type="submit"
            disabled={isSubmitting || secondsRemaining > 0}
          >
            {isSubmitting ? "Signing in..." : secondsRemaining > 0 ? `Try again in ${secondsRemaining}s` : "Sign In →"}
          </button>

          <div className="login-error" role="alert" aria-live="polite">
            {error}
          </div>
        </form>
      </section>
    </main>
  );
}
