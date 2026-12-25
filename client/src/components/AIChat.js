import React from "react";

function AIChat() {
    return (
        <section className="ai-workspace">
            <aside className="ai-intro">
                <div className="ai-orb">✦</div>
                <p className="eyebrow">YUWA INTELLIGENCE</p>
                <h1>Your creative co-pilot.</h1>
                <p>Connect an AI service to enable caption ideas, reel planning, and workspace actions.</p>
            </aside>
            <section className="ai-panel">
                <header className="ai-header">
                    <div><strong>Yuwa AI</strong><small>Not configured</small></div>
                </header>
                <div className="ai-messages">
                    <p className="empty-state">The AI assistant is unavailable until a backend provider is configured.</p>
                </div>
            </section>
        </section>
    );
}

export default AIChat;
