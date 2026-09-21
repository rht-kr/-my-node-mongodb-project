import React, { useState } from "react";

const starterMessages = [
    {
        id: "welcome",
        role: "assistant",
        text: "Hi! I am Yuwa AI. I can help you plan posts, write captions, and move around your workspace."
    }
];

function getAssistantReply(text, mode) {
    const prompt = text.toLowerCase();
    if (mode === "agent") {
        if (prompt.includes("post") || prompt.includes("composer")) return "I can open the post composer for you. Use the Create post action below to start sharing.";
        if (prompt.includes("message") || prompt.includes("chat")) return "I can take you to Messages. Use the Open messages action below to continue your conversation.";
        if (prompt.includes("notification")) return "Your notification center is ready. Use the Show notifications action to open it.";
        return "I am ready to help with Yuwa. Try asking me to create a post, open messages, or show notifications.";
    }
    if (prompt.includes("caption")) return "Try this: Making room for small ideas, bright moments, and the people who make them matter. ✦";
    if (prompt.includes("reel") || prompt.includes("video")) return "For a strong reel, start with the most interesting moment, keep the first line short, and finish with a simple question for your community.";
    if (prompt.includes("story")) return "A good story sequence has three beats: a moment, a detail, and a question. Keep it real and let your image do the work.";
    return "That sounds good. Tell me whether you want help with a caption, reel idea, story, or your next community post.";
}

function AIChat({ onAction }) {
    const [mode, setMode] = useState("chat");
    const [draft, setDraft] = useState("");
    const [messages, setMessages] = useState(starterMessages);

    const sendMessage = (event) => {
        event.preventDefault();
        const text = draft.trim();
        if (!text) return;
        setMessages((current) => [
            ...current,
            { id: `user-${Date.now()}`, role: "user", text },
            { id: `assistant-${Date.now()}`, role: "assistant", text: getAssistantReply(text, mode) }
        ]);
        setDraft("");
    };

    const runAction = (action, text) => {
        setMessages((current) => [...current, { id: `action-${Date.now()}`, role: "assistant", text }]);
        onAction(action);
    };

    return (
        <section className="ai-workspace">
            <aside className="ai-intro">
                <div className="ai-orb">✦</div>
                <p className="eyebrow">YUWA INTELLIGENCE</p>
                <h1>Your creative co-pilot.</h1>
                <p>Shape your next post, find the right words, or let an agent guide your workspace.</p>
                <div className="ai-capabilities"><span>Caption ideas</span><span>Reel planning</span><span>Workspace actions</span></div>
            </aside>
            <section className="ai-panel">
                <header className="ai-header"><div><strong>Yuwa AI</strong><small>Creative assistant · ready</small></div><div className="ai-mode-toggle"><button className={mode === "chat" ? "active" : ""} onClick={() => setMode("chat")}>Chat</button><button className={mode === "agent" ? "active" : ""} onClick={() => setMode("agent")}>Agent</button></div></header>
                <div className="ai-messages">{messages.map((message) => <div className={`ai-message ${message.role}`} key={message.id}><span className="ai-message-avatar">{message.role === "assistant" ? "✦" : "YU"}</span><div><p>{message.text}</p><small>{message.role === "assistant" ? "Yuwa AI" : "You"}</small></div></div>)}</div>
                {mode === "agent" && <div className="agent-actions"><button onClick={() => runAction("composer", "Opening the post composer for you.")}>＋ Create a post</button><button onClick={() => runAction("messages", "Opening your messages.")}>✧ Open messages</button><button onClick={() => runAction("notifications", "Opening your notifications.")}>♡ Show notifications</button></div>}
                <form className="ai-composer" onSubmit={sendMessage}><input value={draft} onChange={(event) => setDraft(event.target.value)} placeholder={mode === "agent" ? "Tell the agent what to do..." : "Ask for a caption, idea, or plan..."} aria-label="Message Yuwa AI" /><button type="submit" aria-label="Send message">↗</button></form>
            </section>
        </section>
    );
}

export default AIChat;
