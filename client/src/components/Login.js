import React, { useState } from "react";
import { apiFetch } from "../api";

function Login({ onSignup, onLogin }) {
    const [identifier, setIdentifier] = useState("");
    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [resetToken, setResetToken] = useState("");
    const [localDevelopmentReset, setLocalDevelopmentReset] = useState(false);
    const [verificationEmail, setVerificationEmail] = useState("");
    const [verificationToken, setVerificationToken] = useState("");
    const [challengeToken, setChallengeToken] = useState("");
    const [twoFactorCode, setTwoFactorCode] = useState("");
    const [mode, setMode] = useState("login");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    const resetForm = () => {
        setMode("login");
        setError("");
        setPassword("");
        setConfirmPassword("");
        setResetToken("");
        setLocalDevelopmentReset(false);
        setVerificationToken("");
        setChallengeToken("");
        setTwoFactorCode("");
    };

    const handleForgotPassword = async (e) => {
        e.preventDefault();
        setError("");
        if (!identifier.trim()) {
            setError("Enter your username or account email first.");
            return;
        }
        setResetToken("");
        setLocalDevelopmentReset(false);
        setLoading(true);
        try {
            const response = await apiFetch("/api/auth/forgot-password", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email: identifier })
            });
            const data = await response.json();
            if (!response.ok) {
                setError(data.message || "Unable to create a reset code.");
                return;
            }
            if (data.localDevelopmentReset && typeof data.resetToken === "string") {
                setResetToken(data.resetToken);
                setLocalDevelopmentReset(true);
            }
            setMode("reset");
            setError(data.message || "Check your email for a reset code.");
        } catch (error) {
            setError("Unable to connect to Yuwa. Start the server and try again.");
        } finally {
            setLoading(false);
        }
    };

    const handleResetPassword = async (e) => {
        e.preventDefault();
        setError("");
        if (password !== confirmPassword) {
            setError("Passwords do not match.");
            return;
        }
        setLoading(true);
        try {
            const response = await apiFetch("/api/auth/reset-password", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ resetToken, password, confirmPassword })
            });
            const data = await response.json();
            if (!response.ok) {
                setError(data.message || "Unable to update your password.");
                return;
            }
            resetForm();
            setError("Password updated. Log in with your new password.");
        } catch (error) {
            setError("Unable to connect to Yuwa. Start the server and try again.");
        } finally {
            setLoading(false);
        }
    };

    const handleLogin = async (e) => {
        e.preventDefault();
        setError("");

        if (!identifier.trim() || !password) {
            setError("Enter your username or email and password.");
            return;
        }

        setLoading(true);

        try {
            const response = await apiFetch("/api/auth/login", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    identifier,
                    password
                })
            });

            const data = await response.json();

            if (data.twoFactorRequired) {
                setChallengeToken(data.challengeToken);
                setMode("two-factor");
                setError("");
            } else if (data.verificationRequired) {
                setVerificationEmail(data.email || identifier);
                setMode("verify-email");
                setError(data.message || "Verify your email address to continue.");
            } else if (response.ok) {
                onLogin(data.user);
            } else {
                setError(data.message || "Invalid email or password.");
            }
        } catch (error) {
            setError("Unable to connect to Yuwa. Start the server and try again.");
        } finally {
            setLoading(false);
        }
    };

    const handleVerifyEmail = async (event) => {
        event.preventDefault();
        setError("");
        setLoading(true);
        try {
            const response = await apiFetch("/api/auth/verify-email", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ token: verificationToken })
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.message || "Unable to verify your email.");
            onLogin(data.user);
        } catch (error) {
            setError(error.message || "Unable to verify your email.");
        } finally {
            setLoading(false);
        }
    };

    const handleResendVerification = async () => {
        setError("");
        setLoading(true);
        try {
            const response = await apiFetch("/api/auth/resend-verification", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email: verificationEmail })
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.message || "Unable to send a verification code.");
            setError(data.message || "If your account needs verification, a new code has been sent.");
        } catch (error) {
            setError(error.message || "Unable to send a verification code.");
        } finally {
            setLoading(false);
        }
    };

    const handleVerifyTwoFactor = async (event) => {
        event.preventDefault();
        setError("");
        setLoading(true);
        const isRecoveryCode = !/^\d{6}$/.test(twoFactorCode.trim());
        try {
            const response = await apiFetch("/api/auth/login/verify-2fa", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    challengeToken,
                    ...(isRecoveryCode ? { recoveryCode: twoFactorCode } : { code: twoFactorCode })
                })
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.message || "Unable to verify the code.");
            onLogin(data.user);
        } catch (error) {
            setError(error.message || "Unable to verify the code.");
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="auth-box">
            <h1>Yuwaaa</h1>
            <p>{mode === "login" ? "Connect. Create. Grow." : mode === "forgot" ? "Recover your account" : mode === "reset" ? "Choose a new password" : mode === "verify-email" ? "Verify your email address" : "Two-factor authentication"}</p>

            {error && <p className="auth-error" role="alert">{error}</p>}

            {mode === "login" && <form onSubmit={handleLogin}>
                <input type="text" autoComplete="username" placeholder="Username or email" value={identifier} onChange={(e) => setIdentifier(e.target.value)} />

                <input
                    type="password"
                    placeholder="Password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                />

                <button type="submit" disabled={loading}>{loading ? "Signing in..." : "Login"}</button>
            </form>}

            {mode === "forgot" && <form onSubmit={handleForgotPassword}>
                <input type="email" autoComplete="email" placeholder="Your account email" value={identifier} onChange={(e) => setIdentifier(e.target.value)} />
                <button type="submit" disabled={loading}>{loading ? "Creating reset code..." : "Continue"}</button>
            </form>}

            {mode === "reset" && <form onSubmit={handleResetPassword}>
                {localDevelopmentReset && <p role="status">Local reset code (valid for 15 minutes) is prefilled below.</p>}
                <input type="text" placeholder="Reset code" value={resetToken} onChange={(e) => setResetToken(e.target.value)} required />
                <input type="password" placeholder="New password" value={password} onChange={(e) => setPassword(e.target.value)} required />
                <input type="password" placeholder="Confirm new password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required />
                <button type="submit" disabled={loading}>{loading ? "Updating password..." : "Create new password"}</button>
            </form>}

            {mode === "verify-email" && <form onSubmit={handleVerifyEmail}>
                <p>Enter the verification code sent to {verificationEmail || "your email"}.</p>
                <input type="text" autoComplete="one-time-code" placeholder="Email verification code" value={verificationToken} onChange={(event) => setVerificationToken(event.target.value)} required />
                <button type="submit" disabled={loading}>{loading ? "Verifying..." : "Verify email"}</button>
                <button type="button" className="link-btn" onClick={handleResendVerification} disabled={loading}>Resend verification code</button>
            </form>}

            {mode === "two-factor" && <form onSubmit={handleVerifyTwoFactor}>
                <p>Enter an authenticator code or an unused recovery code.</p>
                <input type="text" inputMode="numeric" autoComplete="one-time-code" placeholder="Code or recovery code" value={twoFactorCode} onChange={(event) => setTwoFactorCode(event.target.value)} required />
                <button type="submit" disabled={loading}>{loading ? "Verifying..." : "Continue"}</button>
            </form>}

            {mode === "login" && <button className="link-btn auth-forgot" onClick={() => { setMode("forgot"); setError(""); }}>Forgot password?</button>}

            <p>{mode !== "login" ? <button className="link-btn" onClick={resetForm}>Back to login</button> : <>
                Don't have an account?
                <button className="link-btn" onClick={onSignup}>
                    Sign up
                </button>
            </>}</p>
        </div>
    );
}

export default Login;