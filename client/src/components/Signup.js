import React, { useState } from "react";

function Signup({ onLogin, onSignup }) {
    const [name, setName] = useState("");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    const handleSignup = async (e) => {
        e.preventDefault();
        setError("");

        if (!name.trim() || !email.trim() || !password || !confirmPassword) {
            setError("Please complete all fields.");
            return;
        }

        if (password !== confirmPassword) {
            setError("Passwords do not match.");
            return;
        }

        if (password.length < 6) {
            setError("Password must be at least 6 characters.");
            return;
        }

        setLoading(true);

        try {
            const response = await fetch("http://localhost:4000/api/auth/signup", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    name,
                    email,
                    password,
                    confirmPassword
                })
            });

            const data = await response.json();

            if (response.ok) {
                localStorage.setItem("token", data.token);
                onSignup(data.user, data.token);
            } else {
                alert(data.message);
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
            <p>Create your account</p>

            {error && <p className="auth-error" role="alert">{error}</p>}

            <form onSubmit={handleSignup}>
                <input
                    type="text"
                    placeholder="Full name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                />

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

                <input
                    type="password"
                    placeholder="Confirm password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                />

                <button type="submit" disabled={loading}>{loading ? "Creating account..." : "Create Account"}</button>
            </form>

            <p>
                Already have an account?
                <button className="link-btn" onClick={onLogin}>
                    Login
                </button>
            </p>
        </div>
    );
}

export default Signup;