"use client";

import { type FormEvent, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Master from "./master";

type UserStatus = "Active" | "Inactive";

type ProfileRecord = {
  id: number;
  username: string;
  fullName: string;
  email: string | null;
  status: UserStatus;
  roleId: number;
  role: {
    id: number;
    name: string;
    isActive: boolean;
  };
  createdAt: string;
  updatedAt: string;
};

type ProfileForm = {
  fullName: string;
  email: string;
};

type PasswordForm = {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
};

function authHeaders(json = false): Record<string, string> {
  const token = sessionStorage.getItem("assetManagementAccessToken");
  return {
    Accept: "application/json",
    ...(json ? { "Content-Type": "application/json" } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}
const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

export default function Profile() {
  const router = useRouter();
  const [profile, setProfile] = useState<ProfileRecord | null>(null);
  const [form, setForm] = useState<ProfileForm>({
    fullName: "",
    email: "",
  });
  const [checking, setChecking] = useState(true);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [passwordForm, setPasswordForm] = useState<PasswordForm>({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const response = await fetch(`${API_URL}/users/me`, {
        method: "GET",
        headers: authHeaders(false),
        cache: "no-store",
      });
      if (response.status === 401) {
        sessionStorage.clear();
        router.replace("/asset-management-system/login");
        return;
      }

      const body = await response.json().catch(() => null);

      if (!response.ok) {
        const message = Array.isArray(body?.message)
          ? body.message.join(", ")
          : body?.message;

        throw new Error(message || "Unable to load profile.");
      }

      const user = body as ProfileRecord;
      setProfile(user);
      setForm({
        fullName: user.fullName,
        email: user.email ?? "",
      });
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Unable to load profile.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const role =
      sessionStorage.getItem("assetManagementRole") ??
      sessionStorage.getItem("stockwiseRole");

    const userId = sessionStorage.getItem("assetManagementUserId");

    if ((role !== "Admin" && role !== "Agent") || !userId) {
      router.replace("/asset-management-system/login");
      return;
    }

    // eslint-disable-next-line react-hooks/set-state-in-effect
    setChecking(false);
    void loadProfile();
  }, [loadProfile, router]);

  function startEditing() {
    if (!profile) return;

    setForm({
      fullName: profile.fullName,
      email: profile.email ?? "",
    });
    setError("");
    setSuccess("");
    setEditing(true);
  }

  function cancelEditing() {
    if (profile) {
      setForm({
        fullName: profile.fullName,
        email: profile.email ?? "",
      });
    }

    setEditing(false);
    setError("");
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!profile) return;

    const fullName = form.fullName.trim();

    if (!fullName) {
      setError("Full name is required.");
      return;
    }

    setSaving(true);
    setError("");
    setSuccess("");

    try {
      const response = await fetch(`${API_URL}/users/${profile.id}`, {
        method: "PATCH",
        headers: authHeaders(true),
        body: JSON.stringify({
          fullName,
          email: form.email.trim() || null,
        }),
      });

      const body = await response.json().catch(() => null);

      if (!response.ok) {
        const message = Array.isArray(body?.message)
          ? body.message.join(", ")
          : body?.message;

        throw new Error(message || "Unable to update profile.");
      }

      const updatedProfile = body as ProfileRecord;
      setProfile(updatedProfile);
      setForm({
        fullName: updatedProfile.fullName,
        email: updatedProfile.email ?? "",
      });

      sessionStorage.setItem(
        "assetManagementName",
        updatedProfile.fullName,
      );
      sessionStorage.setItem(
        "stockwiseName",
        updatedProfile.fullName,
      );

      setEditing(false);
      setSuccess("Profile updated successfully.");
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Unable to update profile.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!profile) return;

    if (passwordForm.newPassword.length < 8) {
      setError("New password must contain at least 8 characters.");
      return;
    }

    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setError("New password and confirmation do not match.");
      return;
    }

    setChangingPassword(true);
    setError("");
    setSuccess("");

    try {
      const response = await fetch(
        `${API_URL}/users/${profile.id}/change-password`,
        {
          method: "PATCH",
          headers: authHeaders(true),
          body: JSON.stringify({
            currentPassword: passwordForm.currentPassword,
            newPassword: passwordForm.newPassword,
          }),
        },
      );

      const body = await response.json().catch(() => null);

      if (!response.ok) {
        const message = Array.isArray(body?.message)
          ? body.message.join(", ")
          : body?.message;

        throw new Error(message || "Unable to change password.");
      }

      setPasswordForm({
        currentPassword: "",
        newPassword: "",
        confirmPassword: "",
      });
      setShowPasswordForm(false);
      setSuccess("Password changed successfully.");
    } catch (passwordError) {
      setError(
        passwordError instanceof Error
          ? passwordError.message
          : "Unable to change password.",
      );
    } finally {
      setChangingPassword(false);
    }
  }

  if (checking) {
    return (
      <main className="session-loading">
        <div className="session-loading-card">
          <span className="session-loading-spinner" />
          <p>Checking access...</p>
        </div>
      </main>
    );
  }

  return (
    <Master>
      <section className="content profile-page-content">
          <style jsx global>{`
.profile-page-content { --ui-navy:#112e6a; --ui-border:#e5e7eb; color:#111827; font-size:14px; }
.profile-page-content .page-head h1 { font-size:clamp(25px,2.5vw,34px); font-weight:750; letter-spacing:-.025em; color:#111827; }
.profile-page-content .page-head p { font-size:14px; font-weight:400; color:#64748b; line-height:1.6; }
.profile-page-content .eyebrow { font-size:11px; font-weight:750; letter-spacing:.09em; }
.profile-page-content .panel { border:1px solid var(--ui-border); border-radius:14px; background:#fff; overflow:hidden; }
.profile-page-content .profile-hero h2 { font-size:22px; font-weight:700; color:#111827; }
.profile-page-content .profile-hero p { font-size:13px; font-weight:400; color:#64748b; }
.profile-page-content .profile-role-badge,.profile-page-content .profile-status-badge { font-size:11px; font-weight:700; }
.profile-page-content .profile-detail-item { min-width:0; }
.profile-page-content .profile-detail-item span { font-size:12px; font-weight:600; color:#64748b; }
.profile-page-content .profile-detail-item strong { font-size:14px; font-weight:500; color:#111827; overflow-wrap:anywhere; }
.profile-page-content .profile-form-grid,.profile-page-content .profile-password-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:18px; }
.profile-page-content .profile-field { min-width:0; }
.profile-page-content .profile-field label { display:block; margin-bottom:8px; font-size:14px; font-weight:600; color:#111827; }
.profile-page-content .profile-field input { width:100%; min-width:0; min-height:44px; box-sizing:border-box; padding:0 12px; border:1px solid #d1d5db; border-radius:9px; background:#fff; color:#111827; font-size:14px; font-weight:500; }
.profile-page-content .profile-field input:disabled { background:#f8fafc; color:#64748b; }
.profile-page-content .profile-field small { display:block; margin-top:7px; font-size:12px; font-weight:400; color:#64748b; }
.profile-page-content .profile-password-section { border-top:1px solid var(--ui-border); }
.profile-page-content .profile-password-heading h2 { font-size:19px; font-weight:700; }
.profile-page-content .btn { min-height:40px; border-radius:9px; font-size:13px; font-weight:600; }
.profile-page-content .btn.primary { background:var(--ui-navy); color:#fff; }
.profile-page-content .profile-form-actions,.profile-page-content .profile-password-actions { display:flex; flex-wrap:wrap; gap:10px; justify-content:flex-end; }
.profile-page-content button:focus-visible,.profile-page-content input:focus-visible { outline:2px solid var(--ui-navy); outline-offset:2px; }
@media(max-width:700px){ .profile-page-content .profile-form-grid,.profile-page-content .profile-password-grid { grid-template-columns:minmax(0,1fr); } .profile-page-content .page-head { flex-wrap:wrap; } }
`}</style>
        <div className="page-head">
          <div>
            <div className="eyebrow">Account</div>
            <h1>My Profile</h1>
            <p>View and update your personal account information.</p>
          </div>

          {!editing && profile && (
            <button
              className="btn primary"
              type="button"
              onClick={startEditing}
            >
              Edit Profile
            </button>
          )}
        </div>

        {error && (
          <div className="profile-message profile-error" role="alert">
            {error}
          </div>
        )}

        {success && (
          <div className="profile-message profile-success" role="status">
            {success}
          </div>
        )}

        <div className="panel profile-panel">
          {loading ? (
            <div className="profile-loading">Loading profile...</div>
          ) : !profile ? (
            <div className="profile-loading">Profile is unavailable.</div>
          ) : (
            <>
              <div className="profile-hero">
                <div className="profile-avatar" aria-hidden="true">
                  {profile.fullName.trim().charAt(0).toUpperCase() || "U"}
                </div>

                <div className="profile-identity">
                  <h2>{profile.fullName}</h2>
                  <p>@{profile.username}</p>

                  <div className="profile-badges">
                    <span className="profile-role-badge">
                      {profile.role?.name || "Unassigned"}
                    </span>

                    <span
                      className={
                        profile.status === "Active"
                          ? "profile-status-badge active"
                          : "profile-status-badge inactive"
                      }
                    >
                      {profile.status}
                    </span>
                  </div>
                </div>
              </div>

              {editing ? (
                <form className="profile-form" onSubmit={saveProfile}>
                  <div className="profile-form-grid">
                    <div className="profile-field">
                      <label htmlFor="profile-username">Username</label>
                      <input
                        id="profile-username"
                        value={profile.username}
                        disabled
                        readOnly
                      />
                      <small>Username cannot be changed from this page.</small>
                    </div>

                    <div className="profile-field">
                      <label htmlFor="profile-role">Role</label>
                      <input
                        id="profile-role"
                        value={profile.role?.name || "Unassigned"}
                        disabled
                        readOnly
                      />
                      <small>Role assignments are managed by an administrator.</small>
                    </div>

                    <div className="profile-field">
                      <label htmlFor="profile-full-name">Full Name</label>
                      <input
                        id="profile-full-name"
                        value={form.fullName}
                        maxLength={150}
                        onChange={(event) =>
                          setForm((current) => ({
                            ...current,
                            fullName: event.target.value,
                          }))
                        }
                        required
                      />
                    </div>

                    <div className="profile-field">
                      <label htmlFor="profile-email">Email</label>
                      <input
                        id="profile-email"
                        type="email"
                        value={form.email}
                        maxLength={255}
                        onChange={(event) =>
                          setForm((current) => ({
                            ...current,
                            email: event.target.value,
                          }))
                        }
                      />
                    </div>
                  </div>

                  <div className="profile-form-actions">
                    <button
                      className="btn"
                      type="button"
                      onClick={cancelEditing}
                      disabled={saving}
                    >
                      Cancel
                    </button>

                    <button
                      className="btn primary"
                      type="submit"
                      disabled={saving}
                    >
                      {saving ? "Saving..." : "Save Changes"}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="profile-detail-grid">
                  <div className="profile-detail-item">
                    <span>Username</span>
                    <strong>{profile.username}</strong>
                  </div>

                  <div className="profile-detail-item">
                    <span>Full Name</span>
                    <strong>{profile.fullName}</strong>
                  </div>

                  <div className="profile-detail-item">
                    <span>Email</span>
                    <strong>{profile.email || "Not provided"}</strong>
                  </div>

                  <div className="profile-detail-item">
                    <span>Role</span>
                    <strong>{profile.role?.name || "Unassigned"}</strong>
                  </div>

                  <div className="profile-detail-item">
                    <span>Status</span>
                    <strong>{profile.status}</strong>
                  </div>

                  <div className="profile-detail-item">
                    <span>Created</span>
                    <strong>
                      {new Date(profile.createdAt).toLocaleString()}
                    </strong>
                  </div>

                  <div className="profile-detail-item">
                    <span>Last Updated</span>
                    <strong>
                      {new Date(profile.updatedAt).toLocaleString()}
                    </strong>
                  </div>
                </div>
              )}

              <section className="profile-password-section">
                <div className="profile-password-heading">

                  {!showPasswordForm && (
                    <button
                      className="btn"
                      type="button"
                      onClick={() => {
                        setError("");
                        setSuccess("");
                        setShowPasswordForm(true);
                      }}
                    >
                      Change Password
                    </button>
                  )}
                </div>

                {showPasswordForm && (
                  <form className="profile-password-form" onSubmit={changePassword}>
                    <div className="profile-password-grid">
                      <div className="profile-field">
                        <label htmlFor="current-password">Current Password</label>
                        <input
                          id="current-password"
                          type="password"
                          autoComplete="current-password"
                          value={passwordForm.currentPassword}
                          onChange={(event) =>
                            setPasswordForm((current) => ({
                              ...current,
                              currentPassword: event.target.value,
                            }))
                          }
                          required
                        />
                      </div>

                      <div className="profile-field">
                        <label htmlFor="new-password">New Password</label>
                        <input
                          id="new-password"
                          type="password"
                          autoComplete="new-password"
                          minLength={8}
                          maxLength={128}
                          value={passwordForm.newPassword}
                          onChange={(event) =>
                            setPasswordForm((current) => ({
                              ...current,
                              newPassword: event.target.value,
                            }))
                          }
                          required
                        />
                      </div>

                      <div className="profile-field">
                        <label htmlFor="confirm-password">Confirm New Password</label>
                        <input
                          id="confirm-password"
                          type="password"
                          autoComplete="new-password"
                          minLength={8}
                          maxLength={128}
                          value={passwordForm.confirmPassword}
                          onChange={(event) =>
                            setPasswordForm((current) => ({
                              ...current,
                              confirmPassword: event.target.value,
                            }))
                          }
                          required
                        />
                      </div>
                    </div>

                    <div className="profile-password-actions">
                      <button
                        className="btn"
                        type="button"
                        disabled={changingPassword}
                        onClick={() => {
                          setPasswordForm({
                            currentPassword: "",
                            newPassword: "",
                            confirmPassword: "",
                          });
                          setShowPasswordForm(false);
                          setError("");
                        }}
                      >
                        Cancel
                      </button>

                      <button
                        className="btn primary"
                        type="submit"
                        disabled={changingPassword}
                      >
                        {changingPassword
                          ? "Changing..."
                          : "Update Password"}
                      </button>
                    </div>
                  </form>
                )}
              </section>
            </>
          )}
        </div>
      </section>
    </Master>
  );
}
