import React, { useEffect, useMemo, useRef, useState } from "react";
import { io } from "socket.io-client";

const demoChats = [
    { id: "demo-maya", name: "Maya Chen", handle: "mayamakes", avatar: "MC", preview: "That color palette is perfect.", time: "10:42", online: true, unread: 2 },
    { id: "demo-noah", name: "Noah Williams", handle: "noahoutside", avatar: "NW", preview: "Sent a photo", time: "Yesterday", online: false, unread: 0 }
];

const demoMessages = {
    "demo-maya": [
        { id: "m1", sender: "them", text: "Hey! I saw your new post. The color palette is beautiful.", time: "10:39" },
        { id: "m2", sender: "me", text: "Thank you, Maya. I have been trying to make things feel a little lighter lately.", time: "10:40", delivered: true, seen: true },
        { id: "m3", sender: "them", text: "That color palette is perfect.", time: "10:42" }
    ],
    "demo-noah": [{ id: "n1", sender: "them", text: "Sent a photo", time: "Yesterday" }]
};

const API_URL = "http://localhost:4000";

const formatTime = (date) => new Date(date).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

function mapConversation(conversation, currentUserId) {
    const other = conversation.participants.find((participant) => String(participant._id) !== String(currentUserId)) || conversation.participants[0];
    return {
        id: conversation._id,
        conversationId: conversation._id,
        name: other?.name || other?.username || "Yuwa member",
        handle: other?.username || "member",
        avatar: (other?.name || other?.username || "YM").slice(0, 2).toUpperCase(),
        preview: conversation.lastMessage?.message || "Start a conversation",
        time: conversation.lastMessage?.createdAt ? formatTime(conversation.lastMessage.createdAt) : "New",
        online: other?.status === "online",
        unread: 0,
        participantId: other?._id
    };
}

function mapMessage(message, currentUserId) {
    return {
        id: message._id,
        sender: String(message.sender?._id || message.sender) === String(currentUserId) ? "me" : "them",
        text: message.deletedAt ? "Message deleted" : message.message,
        time: formatTime(message.createdAt),
        delivered: message.delivered,
        seen: message.seen,
        edited: Boolean(message.editedAt),
        messageId: message._id
    };
}

function ChatWorkspace({ user }) {
    const [chats, setChats] = useState(demoChats);
    const [messages, setMessages] = useState(demoMessages);
    const [selectedId, setSelectedId] = useState(demoChats[0].id);
    const [draft, setDraft] = useState("");
    const [typing, setTyping] = useState(false);
    const [mobileChatOpen, setMobileChatOpen] = useState(false);
    const [notifications, setNotifications] = useState(0);
    const [connectionState, setConnectionState] = useState("connecting");
    const socketRef = useRef(null);
    const typingTimerRef = useRef(null);
    const streamRef = useRef(null);
    const chatsRef = useRef(chats);
    const selectedIdRef = useRef(selectedId);
    const selectedChat = useMemo(() => chats.find((chat) => chat.id === selectedId) || chats[0], [chats, selectedId]);
    const selectedMessages = messages[selectedId] || [];

    useEffect(() => {
        chatsRef.current = chats;
        selectedIdRef.current = selectedId;
    }, [chats, selectedId]);

    useEffect(() => {
        const token = localStorage.getItem("token");
        if (!token) return undefined;
        let active = true;

        fetch(`${API_URL}/api/messages/conversations`, { headers: { Authorization: `Bearer ${token}` } })
            .then((response) => (response.ok ? response.json() : []))
            .then((conversations) => {
                if (!active || !conversations.length) return;
                const mapped = conversations.map((conversation) => mapConversation(conversation, user.id));
                setChats(mapped);
                setSelectedId(mapped[0].id);
            })
            .catch(() => setConnectionState("offline"));

        return () => { active = false; };
    }, [user.id]);

    useEffect(() => {
        const token = localStorage.getItem("token");
        if (!token) return undefined;
        const socket = io(API_URL, { auth: { token }, reconnection: true });
        socketRef.current = socket;
        socket.on("connect", () => setConnectionState("online"));
        socket.on("disconnect", () => setConnectionState("offline"));
        socket.on("connect_error", () => setConnectionState("offline"));
        socket.on("presence:update", ({ userId, status }) => {
            setChats((current) => current.map((chat) => chat.participantId === userId ? { ...chat, online: status === "online" } : chat));
        });
        socket.on("typing:start", ({ conversationId, userId }) => {
            const activeChat = chatsRef.current.find((chat) => chat.id === selectedIdRef.current);
            if (conversationId === activeChat?.conversationId && userId !== user.id) setTyping(true);
        });
        socket.on("typing:stop", ({ conversationId, userId }) => {
            const activeChat = chatsRef.current.find((chat) => chat.id === selectedIdRef.current);
            if (conversationId === activeChat?.conversationId && userId !== user.id) setTyping(false);
        });
        socket.on("message:new", (message) => {
            const conversationId = String(message.conversation);
            const chatId = chatsRef.current.find((chat) => chat.conversationId === conversationId)?.id || conversationId;
            const mapped = mapMessage(message, user.id);
            setMessages((current) => ({ ...current, [chatId]: [...(current[chatId] || []), mapped] }));
            setChats((current) => current.map((chat) => chat.id === chatId ? { ...chat, preview: mapped.text, time: mapped.time, unread: chat.id === selectedId ? 0 : chat.unread + 1 } : chat));
            if (chatId !== selectedIdRef.current && mapped.sender === "them") setNotifications((count) => count + 1);
        });
        socket.on("message:notification", (message) => {
            const conversationId = String(message.conversation);
            const chatId = chatsRef.current.find((chat) => chat.conversationId === conversationId)?.id;
            if (chatId && chatId !== selectedIdRef.current) {
                setNotifications((count) => count + 1);
                setChats((current) => current.map((chat) => chat.id === chatId ? { ...chat, unread: chat.unread + 1, preview: message.message, time: formatTime(message.createdAt) } : chat));
            }
        });
        socket.on("message:delivered", ({ messageId }) => updateMessage(messageId, { delivered: true }));
        socket.on("message:seen", ({ messageId }) => updateMessage(messageId, { seen: true, delivered: true }));

        return () => {
            socket.disconnect();
            socketRef.current = null;
        };
    }, [user.id]);

    useEffect(() => {
        const token = localStorage.getItem("token");
        if (!token || !selectedChat?.conversationId) return undefined;
        socketRef.current?.emit("conversation:join", selectedChat.conversationId);
        fetch(`${API_URL}/api/messages/conversations/${selectedChat.conversationId}/messages`, { headers: { Authorization: `Bearer ${token}` } })
            .then((response) => (response.ok ? response.json() : []))
            .then((loaded) => setMessages((current) => ({ ...current, [selectedId]: loaded.map((message) => mapMessage(message, user.id)) })))
            .catch(() => undefined);
        return () => socketRef.current?.emit("conversation:leave", selectedChat.conversationId);
    }, [selectedChat?.conversationId, selectedId, user.id]);

    useEffect(() => {
        if (streamRef.current) streamRef.current.scrollTop = streamRef.current.scrollHeight;
    }, [selectedMessages.length, typing]);

    function updateMessage(messageId, changes) {
        setMessages((current) => Object.fromEntries(Object.entries(current).map(([chatId, chatMessages]) => [chatId, chatMessages.map((message) => message.messageId === messageId || message.id === messageId ? { ...message, ...changes } : message)])));
    }

    const selectChat = (chatId) => {
        setSelectedId(chatId);
        setMobileChatOpen(true);
        setNotifications(0);
        setChats((current) => current.map((chat) => chat.id === chatId ? { ...chat, unread: 0 } : chat));
        setTyping(false);
    };

    const handleDraftChange = (event) => {
        const value = event.target.value;
        setDraft(value);
        if (!selectedChat?.conversationId || !socketRef.current?.connected) return;
        socketRef.current.emit("typing:start", selectedChat.conversationId);
        clearTimeout(typingTimerRef.current);
        typingTimerRef.current = setTimeout(() => socketRef.current?.emit("typing:stop", selectedChat.conversationId), 900);
    };

    const sendMessage = (event) => {
        event.preventDefault();
        const text = draft.trim();
        if (!text) return;
        if (!selectedChat?.conversationId) {
            setMessages((current) => ({ ...current, [selectedId]: [...(current[selectedId] || []), { id: `local-${Date.now()}`, sender: "me", text, time: formatTime(Date.now()), delivered: false, seen: false }] }));
            setDraft("");
            return;
        }
        socketRef.current?.emit("message:send", { conversationId: selectedChat.conversationId, message: text, messageType: "text" }, (result) => {
            if (result?.error) setConnectionState("offline");
        });
        socketRef.current?.emit("typing:stop", selectedChat.conversationId);
        setDraft("");
    };

    const markSeen = (message) => {
        if (message.sender === "them" && message.messageId) socketRef.current?.emit("message:seen", message.messageId);
    };

    const deleteMessage = (message) => {
        if (!message.messageId || !window.confirm("Delete this message?")) return;
        fetch(`${API_URL}/api/messages/messages/${message.messageId}`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${localStorage.getItem("token") || ""}` }
        }).then((response) => {
            if (response.ok) updateMessage(message.messageId, { text: "Message deleted", deleted: true });
        }).catch(() => undefined);
    };

    return (
        <section className={`chat-workspace ${mobileChatOpen ? "mobile-chat-open" : ""}`}>
            <aside className="chat-list-panel">
                <div className="chat-list-heading"><div><p className="eyebrow">YOUR INBOX</p><h1>Messages {notifications > 0 && <sup className="notification-badge">{notifications}</sup>}</h1></div><button className="new-chat-button" aria-label="New message">＋</button></div>
                <label className="chat-search"><span>⌕</span><input placeholder="Search conversations" /></label>
                <div className="chat-filters"><button className="active">All</button><button>Unread</button><button>Groups</button></div>
                <div className="chat-list">{chats.map((chat) => <button className={`chat-preview ${selectedId === chat.id ? "active" : ""}`} key={chat.id} onClick={() => selectChat(chat.id)}><span className="avatar">{chat.avatar}{chat.online && <i className="online-dot" />}</span><span className="chat-preview-copy"><strong>{chat.name}</strong><small>{chat.preview}</small></span><span className="chat-preview-meta"><small>{chat.time}</small>{chat.unread > 0 && <b>{chat.unread}</b>}</span></button>)}</div>
            </aside>

            <section className="chat-panel">
                <header className="chat-header"><button className="chat-back" onClick={() => setMobileChatOpen(false)} aria-label="Back to conversations">‹</button><span className="avatar">{selectedChat.avatar}</span><div><strong>{selectedChat.name}</strong><small>{selectedChat.online ? "Active now" : selectedChat.handle} · {connectionState === "online" ? "connected" : "offline"}</small></div><div className="chat-header-actions"><button aria-label="Start voice call">♧</button><button aria-label="Start video call">◉</button><button aria-label="Conversation details">•••</button></div></header>
                <div className="message-stream" ref={streamRef}>{selectedMessages.map((message) => <div className={`message-row ${message.sender === "me" ? "mine" : "theirs"}`} key={message.id} onMouseEnter={() => markSeen(message)}><div className="message-bubble">{message.text}{message.edited && <em> edited</em>}<small>{message.time}{message.sender === "me" && <span className="seen-mark"> {message.seen ? "✓✓ read" : message.delivered ? "✓✓ delivered" : "✓ sent"}</span>}</small>{message.sender === "me" && message.messageId && <button className="message-delete" onClick={() => deleteMessage(message)} aria-label="Delete message">⌫</button>}</div></div>)}{typing && <div className="typing-indicator"><span /><span /><span /> typing</div>}</div>
                <form className="message-composer" onSubmit={sendMessage}><button type="button" aria-label="Attach media">＋</button><input value={draft} onChange={handleDraftChange} placeholder={`Message ${selectedChat.name.split(" ")[0]}...`} /><button type="button" aria-label="Add emoji" onClick={() => setDraft((value) => `${value} 😊`)}>☺</button><button className="send-button" type="submit" aria-label="Send message">↗</button></form>
            </section>
        </section>
    );
}

export default ChatWorkspace;
