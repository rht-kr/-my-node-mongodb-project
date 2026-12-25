import React, { useState } from "react";
import { apiFetch } from "../api";

function Signup({ onLogin, onSignup }) {
    const [fullName, setFullName] = useState("");
    const [username, setUsername] = useState("");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [verificationToken, setVerificationToken] = useState("");
    const [verificationRequired, setVerificationRequired] = useState(false);
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    const handleSignup = async (e) => {
        e.preventDefault();
        setError("");

        if (!fullName.trim() || !username.trim() || !email.trim() || !password || !confirmPassword) {
            setError("Please complete all fields.");
            return;
        }

        if (!/^[a-zA-Z0-9_]{3,24}$/.test(username.trim())) {
            setError("Username must be 3-24 characters and contain only letters, numbers, or underscores.");
            return;
        }

        if (password !== confirmPassword) {
            setError("Passwords do not match.");
            return;
        }

        if (password.length < 8 || !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
            setError("Use at least 8 characters with an uppercase letter, a lowercase letter, a number, and a symbol.");
            return;
        }

        setLoading(true);

        try {
            const response = await apiFetch("/api/auth/signup", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    fullName,
                    username,
                    email,
                    password,
                    confirmPassword
                })
            });

            const data = await response.json();

            if (data.verificationRequired) {
                setVerificationRequired(true);
                setError(data.message || "Check your email for a verification code.");
            } else if (response.ok) {
                onSignup(data.user);
            } else {
                setError(data.message || "Unable to create your account.");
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
            onSignup(data.user);
        } catch (error) {
            setError(error.message || "Unable to verify your email.");
        } finally {
            setLoading(false);
        }
    };

    const resendVerification = async () => {
        setError("");
        setLoading(true);
        try {
            const response = await apiFetch("/api/auth/resend-verification", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email })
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

    return (
        <div className="auth-box">
            <h1>Yuwaaa</h1>
            <p>{verificationRequired ? "Verify your email address" : "Create your account"}</p>

            {error && <p className="auth-error" role="alert">{error}</p>}

            {verificationRequired ? <form onSubmit={handleVerifyEmail}>
                <p>Enter the verification code sent to {email}.</p>
                <input type="text" autoComplete="one-time-code" placeholder="Email verification code" value={verificationToken} onChange={(event) => setVerificationToken(event.target.value)} required />
                <button type="submit" disabled={loading}>{loading ? "Verifying..." : "Verify email"}</button>
                <button type="button" className="link-btn" onClick={resendVerification} disabled={loading}>Resend verification code</button>
            </form> : <form onSubmit={handleSignup}>
                <input
                    type="text"
                    placeholder="Full name"
                    autoComplete="name"
                    maxLength={80}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    required
                />

                <input
                    type="text"
                    placeholder="Username"
                    autoComplete="username"
                    minLength={3}
                    maxLength={24}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    required
                />

                <input
                    type="email"
                    placeholder="Email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                />

                <input
                    type="password"
                    placeholder="Password"
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                />

                <input
                    type="password"
                    placeholder="Confirm password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                />

                <button type="submit" disabled={loading}>{loading ? "Creating account..." : "Create Account"}</button>
            </form>}

            {!verificationRequired && <p>
                Already have an account?
                <button className="link-btn" onClick={onLogin}>
                    Login
                </button>
            </p>}
        </div>
    );
}

export default Signup;