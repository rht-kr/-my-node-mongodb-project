import React, { useState } from "react";

function Login({ onSignup, onLogin }) {
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [resetToken, setResetToken] = useState("");
    const [mode, setMode] = useState("login");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    const resetForm = () => {
        setMode("login");
        setError("");
        setPassword("");
        setConfirmPassword("");
        setResetToken("");
    };

    const handleForgotPassword = async (e) => {
        e.preventDefault();
        setError("");
        if (!email.trim()) {
            setError("Enter your account email first.");
            return;
        }
        setLoading(true);
        try {
            const response = await fetch("http://localhost:4000/api/auth/forgot-password", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email })
            });
            const data = await response.json();
            if (!response.ok) {
                setError(data.message || "Unable to create a reset code.");
                return;
            }
            setResetToken(data.resetToken || "");
            setMode("reset");
            setError("Reset code created. Enter a new password below.");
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
            const response = await fetch("http://localhost:4000/api/auth/reset-password", {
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

        if (!email.trim() || !password) {
            setError("Enter your email and password.");
            return;
        }

        setLoading(true);

        try {
            const response = await fetch("http://localhost:4000/api/auth/login", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    email,
                    password
                })
            });

            const data = await response.json();

            if (response.ok) {
                localStorage.setItem("token", data.token);
                onLogin(data.user, data.token);
            } else {
                setError(data.message || "Invalid email or password.");
            }
        } catch (error) {
            setError("Unable to connect to Yuwa. Start the server and try again.");
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="auth-box">
            <h1>Yuwaaa</h1>
            <p>{mode === "login" ? "Connect. Create. Grow." : mode === "forgot" ? "Recover your account" : "Choose a new password"}</p>

            {error && <p className="auth-error" role="alert">{error}</p>}

            {mode === "login" && <form onSubmit={handleLogin}>
                <input
                    type="email"
                    placeholder="Email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                />

                <input
                    type="password"
                    placeholder="Password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                />

                <button type="submit" disabled={loading}>{loading ? "Signing in..." : "Login"}</button>
            </form>}

            {mode === "forgot" && <form onSubmit={handleForgotPassword}>
                <input type="email" placeholder="Your account email" value={email} onChange={(e) => setEmail(e.target.value)} />
                <button type="submit" disabled={loading}>{loading ? "Creating reset code..." : "Continue"}</button>
            </form>}

            {mode === "reset" && <form onSubmit={handleResetPassword}>
                <input type="text" placeholder="Reset code" value={resetToken} onChange={(e) => setResetToken(e.target.value)} required />
                <input type="password" placeholder="New password" value={password} onChange={(e) => setPassword(e.target.value)} required />
                <input type="password" placeholder="Confirm new password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required />
                <button type="submit" disabled={loading}>{loading ? "Updating password..." : "Create new password"}</button>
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