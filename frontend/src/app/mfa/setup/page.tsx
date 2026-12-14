"use client";

import Image from "next/image";
import { useEffect, useState, type FormEvent } from "react";
import QRCode from "qrcode";
import { useMfa, completeLogin } from "../../../components/mfa-client";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

export default function MfaSetupPage() {
  const { router, challengeId, error, busy, post } = useMfa();
  const [qr, setQr] = useState("");
  const [manual, setManual] = useState("");
  const [code, setCode] = useState("");
  const [loadingQr, setLoadingQr] = useState(true);
  const [setupError, setSetupError] = useState("");

  useEffect(() => {
    if (!challengeId) return;
    let cancelled = false;
    async function loadQr() {
      setLoadingQr(true);
      setSetupError("");
      try {
        const response = await fetch(`${API_URL}/auth/mfa/setup`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ challengeId }),
          cache: "no-store",
        });
        const data = await response.json().catch(() => null);
        if (!response.ok) {
          throw new Error(Array.isArray(data?.message) ? data.message.join(", ") : data?.message || "Unable to generate QR code.");
        }
        if (typeof data?.otpauthUri !== "string" || typeof data?.manualKey !== "string") {
          throw new Error("Invalid MFA setup response.");
        }
        const image = await QRCode.toDataURL(data.otpauthUri, { width: 240, margin: 2 });
        if (!cancelled) { setQr(image); setManual(data.manualKey); }
      } catch (value) {
        if (!cancelled) setSetupError(value instanceof Error ? value.message : "Unable to load MFA setup.");
      } finally {
        if (!cancelled) setLoadingQr(false);
      }
    }
    void loadQr();
    return () => { cancelled = true; };
  }, [challengeId]);

  async function handleVerify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!/^\d{6}$/.test(code) || busy) return;
    setSetupError("");
    const data = await post("confirm", { code });
    if (data?.accessToken) completeLogin(data, router);
  }

  return (
    <main className="login-page">
      <section className="login-art" aria-label="Golden Pride introduction">
        <div className="brand">
          <span className="brand-mark"><Image src="/asset-management-system/logo.png" alt="Golden Pride logo" width={42} height={42} priority /></span>
          <span className="brand-name">Golden Pride<small>ASSET MANAGEMENT</small></span>
        </div>
        <div className="login-art-content">
          <div className="login-eyebrow">SECURE ASSET MANAGEMENT</div>
          <h1>Your account.<br />Better protected.</h1>
          <p>Protect company equipment, software licenses, employee assignments, and maintenance records with two-factor authentication.</p>
        </div>
        <small className="login-edition">Golden Pride · Asset Management</small>
      </section>

      <section className="login-card-wrap">
        <div className="login-card mfa-card">
          <div className="eyebrow">ACCOUNT SECURITY</div>
          <h2>Set Up Authenticator</h2>
          <p className="login-description">Scan the QR code using Microsoft Authenticator or Google Authenticator, then enter the six-digit code.</p>
          <div className="mfa-step"><strong>01</strong><div><b>Scan QR Code</b><p>Open your authenticator app and add an account.</p></div></div>
          <div className="mfa-qr" aria-live="polite">
            {loadingQr ? <p>Generating QR code...</p> : qr ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qr} alt="Authenticator setup QR code" width={220} height={220} />
            ) : <p>QR code unavailable.</p>}
          </div>
          <div className="mfa-divider" />
          <div className="mfa-step"><strong>02</strong><div><b>Verify Authenticator</b><p>Enter the current six-digit code.</p></div></div>
          <form onSubmit={handleVerify} noValidate>
            <div className="field">
              <label htmlFor="mfa-code">Authentication Code</label>
              <input id="mfa-code" type="text" inputMode="numeric" autoComplete="one-time-code" placeholder="Enter 6-digit code" maxLength={6} pattern="[0-9]{6}" value={code} onChange={e => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} required disabled={busy} />
            </div>
            <button className="login-button" type="submit" disabled={busy || loadingQr || !qr || code.length !== 6}>{busy ? "Verifying..." : "Verify and Continue"}</button>
            <div className="login-error" role="alert" aria-live="polite">{error || setupError}</div>
          </form>
          <button className="mfa-back" type="button" onClick={() => { sessionStorage.removeItem("assetManagementMfaChallenge"); router.replace("/login"); }} disabled={busy}>Back to Login</button>
        </div>
      </section>
      <style jsx>{`
        .mfa-card { max-width: 520px; }
        .mfa-step { display: flex; gap: 12px; align-items: flex-start; margin: 24px 0 15px; }
        .mfa-step strong { display: grid; place-items: center; width: 34px; height: 34px; flex-shrink: 0; border-radius: 9px; background: #e8efff; color: #112e6a; font-size: 12px; }
        .mfa-step b { font-size: 14px; color: #0f172a; }
        .mfa-step p { margin: 5px 0 0; color: #64748b; font-size: 12px; line-height: 1.5; }
        .mfa-qr { min-height: 250px; display: grid; place-items: center; padding: 14px; border: 1px dashed #cbd5e1; border-radius: 12px; background: #f8fafc; }
        .mfa-qr img { max-width: 100%; height: auto; padding: 8px; border-radius: 8px; background: #fff; }
        .mfa-manual { margin-top: 15px; text-align: center; font-size: 12px; }
        .mfa-manual p { color: #64748b; }
        .mfa-manual code { display: block; margin-top: 8px; padding: 12px; border-radius: 8px; background: #f1f5f9; overflow-wrap: anywhere; }
        .mfa-divider { border-top: 1px solid #e2e8f0; margin: 24px 0; }
        .mfa-back { display: block; margin: 14px auto 0; padding: 8px 12px; border: 0; background: transparent; color: #64748b; cursor: pointer; }
        .mfa-back:hover { color: #112e6a; text-decoration: underline; }
        .login-button:disabled { opacity: .55; cursor: not-allowed; }
      `}</style>
    </main>
  );
}
