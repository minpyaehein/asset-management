"use client";

import Image from "next/image";
import { useState, type FormEvent } from "react";
import { useMfa, completeLogin } from "../../../components/mfa-client";

export default function MfaVerifyPage() {
  const { router, error, busy, post } = useMfa();
  const [code, setCode] = useState("");

  async function handleVerify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!/^\d{6}$/.test(code) || busy) return;
    const result = await post("verify", { code });
    if (result?.accessToken) completeLogin(result, router);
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
        <form className="login-card mfa-card" onSubmit={handleVerify} noValidate>
          <div className="eyebrow">ACCOUNT SECURITY</div>
          <div className="mfa-icon" aria-hidden="true">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/></svg>
          </div>
          <h2>Verify Your Identity</h2>
          <p className="login-description">Enter the six-digit verification code from Microsoft Authenticator or Google Authenticator to continue.</p>
          <div className="mfa-instruction"><strong>01</strong><div><b>Open your authenticator app</b><p>Find your Golden Pride Asset Management account and enter its current code.</p></div></div>
          <div className="field">
            <label htmlFor="mfa-code">Authentication Code</label>
            <input id="mfa-code" name="mfa-code" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" placeholder="Enter 6-digit code" value={code} onChange={e => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} required autoFocus disabled={busy} aria-invalid={Boolean(error)} aria-describedby={error ? "mfa-error" : undefined} />
          </div>
          <button className="login-button" type="submit" disabled={busy || code.length !== 6}>{busy ? "Verifying..." : "Verify and Continue"}</button>
          <div id="mfa-error" className="login-error" role="alert" aria-live="polite">{error}</div>
          <div className="mfa-back-section"><button type="button" disabled={busy} onClick={() => { sessionStorage.removeItem("assetManagementMfaChallenge"); router.replace("/login"); }}>Back to Login</button></div>
        </form>
      </section>
      <style jsx>{`
        .mfa-card { max-width: 480px; }
        .mfa-icon { display: grid; place-items: center; width: 58px; height: 58px; margin: 22px 0 18px; border-radius: 16px; background: #e8efff; color: #112e6a; }
        .mfa-instruction { display: flex; align-items: flex-start; gap: 13px; margin: 25px 0; padding: 15px; border: 1px solid #dbeafe; border-radius: 12px; background: #f0f6ff; }
        .mfa-instruction strong { display: grid; place-items: center; width: 34px; height: 34px; flex-shrink: 0; border-radius: 9px; background: #dbeafe; color: #112e6a; font-size: 12px; }
        .mfa-instruction b { color: #112e6a; font-size: 13px; }
        .mfa-instruction p { margin: 5px 0 0; color: #64748b; font-size: 12px; line-height: 1.6; }
        .login-button:disabled { opacity: .55; cursor: not-allowed; }
        .mfa-back-section { margin-top: 18px; text-align: center; border-top: 1px solid #e2e8f0; padding-top: 15px; }
        .mfa-back-section button { border: 0; background: transparent; padding: 8px 12px; color: #64748b; font-size: 12px; font-weight: 600; cursor: pointer; }
        .mfa-back-section button:hover { color: #112e6a; text-decoration: underline; }
      `}</style>
    </main>
  );
}
