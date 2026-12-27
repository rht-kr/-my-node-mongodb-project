import React, { useEffect, useMemo, useRef, useState } from "react";
import { io } from "socket.io-client";
import API_URL, { apiFetch } from "../api";

const formatTime = (date) => new Date(date).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

function mapConversation(conversation, currentUserId) {
    const other = conversation.participants.find((participant) => String(participant._id) !== String(currentUserId)) || conversation.participants[0];
    const isGroup = conversation.type === "group";
    return {
        id: conversation._id,
        conversationId: conversation._id,
        name: (isGroup && (conversation.group?.groupName || conversation.group?.name)) || other?.name || other?.username || "Yuwa member",
        handle: other?.username || "member",
        avatar: (other?.name || other?.username || "YM").slice(0, 2).toUpperCase(),
        preview: conversation.lastMessage?.message || "Start a conversation",
        time: conversation.lastMessage?.createdAt ? formatTime(conversation.lastMessage.createdAt) : "New",
        online: other?.status === "online",
        unread: 0,
        participantId: other?._id,
        type: conversation.type || "direct"
    };
}

function mapMessage(message, currentUserId) {
    return {
        id: message._id,
        sender: String(message.sender?._id || message.sender) === String(currentUserId) ? "me" : "them",
        text: message.deletedAt ? "Message deleted" : message.message,
        mediaUrl: message.deletedAt ? "" : message.mediaUrl || "",
        messageType: message.messageType || "text",
        time: formatTime(message.createdAt),
        delivered: message.delivered,
        seen: message.seen,
        edited: Boolean(message.editedAt),
        messageId: message._id
    };
}

function ChatWorkspace({ user }) {
    const [chats, setChats] = useState([]);
    const [messages, setMessages] = useState({});
    const [selectedId, setSelectedId] = useState(null);
    const [draft, setDraft] = useState("");
    const [typing, setTyping] = useState(false);
    const [mobileChatOpen, setMobileChatOpen] = useState(false);
    const [notifications, setNotifications] = useState(0);
    const [connectionState, setConnectionState] = useState("connecting");
    const [chatError, setChatError] = useState("");
    const [detailsOpen, setDetailsOpen] = useState(false);
    const [chatQuery, setChatQuery] = useState("");
    const [chatFilter, setChatFilter] = useState("all");
    const [uploading, setUploading] = useState(false);
    const attachmentRef = useRef(null);
    const socketRef = useRef(null);
    const typingTimerRef = useRef(null);
    const streamRef = useRef(null);
    const chatsRef = useRef(chats);
    const selectedIdRef = useRef(selectedId);
    const selectedChat = useMemo(() => chats.find((chat) => chat.id === selectedId) || null, [chats, selectedId]);
    const selectedMessages = messages[selectedId] || [];
    const visibleChats = chats.filter((chat) => {
        const matchesQuery = `${chat.name} ${chat.handle} ${chat.preview}`.toLowerCase().includes(chatQuery.trim().toLowerCase());
        const matchesFilter = chatFilter === "all"
            || (chatFilter === "unread" && chat.unread > 0)
            || (chatFilter === "groups" && chat.type === "group");
        return matchesQuery && matchesFilter;
    });

    useEffect(() => {
        chatsRef.current = chats;
        selectedIdRef.current = selectedId;
    }, [chats, selectedId]);

    useEffect(() => {
        let active = true;

        apiFetch("/api/messages/conversations")
            .then((response) => {
                if (!response.ok) throw new Error("Unable to load conversations");
                return response.json();
            })
            .then((conversations) => {
                if (!active) return;
                const mapped = conversations.map((conversation) => mapConversation(conversation, user.id));
                setChats(mapped);
                setSelectedId((current) => current && mapped.some((chat) => chat.id === current) ? current : mapped[0]?.id || null);
            })
            .catch(() => {
                setConnectionState("offline");
                setChatError("Unable to load conversations. Please try again.");
            });

        return () => { active = false; };
    }, [user.id]);

    useEffect(() => {
        const socket = io(API_URL, { withCredentials: true, reconnection: true });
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
            setChats((current) => current.map((chat) => chat.id === chatId ? { ...chat, preview: mapped.text, time: mapped.time, unread: chat.id === selectedIdRef.current ? 0 : chat.unread + 1 } : chat));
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
        socket.on("conversation:unavailable", ({ conversationId }) => {
            const id = String(conversationId);
            setChats((current) => current.filter((chat) => chat.conversationId !== id));
            setMessages((current) => {
                const next = { ...current };
                delete next[id];
                return next;
            });
            if (selectedIdRef.current === id) {
                setSelectedId(null);
                setMobileChatOpen(false);
            }
            setChatError("Messaging is unavailable for this conversation.");
        });

        return () => {
            socket.disconnect();
            socketRef.current = null;
        };
    }, [user.id]);

    useEffect(() => {
        if (!selectedChat?.conversationId) return undefined;
        socketRef.current?.emit("conversation:join", selectedChat.conversationId);
        apiFetch(`/api/messages/conversations/${selectedChat.conversationId}/messages`)
            .then((response) => {
                if (!response.ok) throw new Error("Unable to load messages");
                return response.json();
            })
            .then((loaded) => setMessages((current) => ({ ...current, [selectedId]: loaded.map((message) => mapMessage(message, user.id)) })))
            .catch(() => setChatError("Unable to load messages. Please try again."));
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
        setChatError("");
    };

    const startNewChat = async () => {
        const username = window.prompt("Enter the username to message")
            ?.trim()
            .replace(/^@/, "");
        if (!username) return;

        try {
            const searchResponse = await apiFetch(`/api/users/search?q=${encodeURIComponent(username)}`);
            const users = await searchResponse.json();
            if (!searchResponse.ok) throw new Error(users.message || "Unable to search users.");

            const participant = users.find((item) => item.username?.toLowerCase() === username.toLowerCase());
            if (!participant) throw new Error("No matching user found.");

            const response = await apiFetch("/api/messages/conversations/direct", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ participantId: participant._id })
            });
            const conversation = await response.json();
            if (!response.ok) throw new Error(conversation.message || "Unable to start conversation.");

            const chat = mapConversation(conversation, user.id);
            setChats((current) => [chat, ...current.filter((item) => item.id !== chat.id)]);
            selectChat(chat.id);
        } catch (error) {
            setChatError(error.message || "Unable to start conversation.");
        }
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
        if (!selectedChat?.conversationId) return;
        if (!socketRef.current?.connected) {
            setChatError("You are offline. Reconnect before sending this message.");
            return;
        }
        socketRef.current.timeout(10000).emit("message:send", { conversationId: selectedChat.conversationId, message: text, messageType: "text" }, (timeoutError, result) => {
            if (timeoutError) setChatError("Message send timed out. Please retry.");
            else if (result?.error) setChatError(result.error);
            else setDraft((current) => current === text ? "" : current);
        });
        socketRef.current?.emit("typing:stop", selectedChat.conversationId);
    };

    const sendAttachment = async (event) => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (!file || !selectedChat?.conversationId) return;
        if (!socketRef.current?.connected) {
            setChatError("You are offline. Reconnect before sending an attachment.");
            return;
        }
        const isImage = file.type.startsWith("image/");
        const isVideo = file.type.startsWith("video/");
        if (!isImage && !isVideo) {
            setChatError("Choose an image or video to send.");
            return;
        }
        if (file.size > (isImage ? 10 : 50) * 1024 * 1024) {
            setChatError(isImage ? "Images must be 10 MB or smaller." : "Videos must be 50 MB or smaller.");
            return;
        }
        setUploading(true);
        setChatError("");
        try {
            const body = new FormData();
            body.append("media", file);
            const response = await apiFetch("/api/media", { method: "POST", body });
            const data = await response.json();
            if (!response.ok) throw new Error(data.message || "Unable to upload attachment.");
            socketRef.current.timeout(10000).emit("message:send", {
                conversationId: selectedChat.conversationId,
                message: file.name,
                mediaUrl: data.url,
                messageType: isImage ? "image" : "video"
            }, (timeoutError, result) => {
                if (timeoutError) setChatError("Attachment send timed out. Please retry.");
                else if (result?.error) setChatError(result.error);
            });
        } catch (error) {
            setChatError(error.message || "Unable to send attachment.");
        } finally {
            setUploading(false);
        }
    };

    const markSeen = (message) => {
        if (message.sender === "them" && message.messageId) socketRef.current?.emit("message:seen", message.messageId);
    };

    const deleteMessage = (message) => {
        if (!message.messageId || !window.confirm("Delete this message?")) return;
        apiFetch(`/api/messages/messages/${message.messageId}`, {
            method: "DELETE"
        }).then(async (response) => {
            const data = await response.json();
            if (!response.ok) throw new Error(data.message || "Unable to delete this message.");
            updateMessage(message.messageId, { text: "Message deleted", mediaUrl: "", deleted: true });
            if (data.mediaCleanupWarning) setChatError("Message deleted, but its uploaded media could not be removed.");
        }).catch((error) => setChatError(error.message || "Unable to delete this message."));
    };

    return (
        <section className={`chat-workspace ${mobileChatOpen ? "mobile-chat-open" : ""}`}>
            <aside className="chat-list-panel">
                <div className="chat-list-heading"><div><p className="eyebrow">YOUR INBOX</p><h1>Messages {notifications > 0 && <sup className="notification-badge">{notifications}</sup>}</h1></div><button type="button" className="new-chat-button" aria-label="New message" onClick={startNewChat}>＋</button></div>
                <label className="chat-search"><span>⌕</span><input value={chatQuery} onChange={(event) => setChatQuery(event.target.value)} placeholder="Search conversations" /></label>
                <div className="chat-filters"><button type="button" className={chatFilter === "all" ? "active" : ""} onClick={() => setChatFilter("all")}>All</button><button type="button" className={chatFilter === "unread" ? "active" : ""} onClick={() => setChatFilter("unread")}>Unread</button><button type="button" className={chatFilter === "groups" ? "active" : ""} onClick={() => setChatFilter("groups")}>Groups</button></div>
                <div className="chat-list">{visibleChats.length ? visibleChats.map((chat) => <button className={`chat-preview ${selectedId === chat.id ? "active" : ""}`} key={chat.id} onClick={() => selectChat(chat.id)}><span className="avatar">{chat.avatar}{chat.online && <i className="online-dot" />}</span><span className="chat-preview-copy"><strong>{chat.name}</strong><small>{chat.preview}</small></span><span className="chat-preview-meta"><small>{chat.time}</small>{chat.unread > 0 && <b>{chat.unread}</b>}</span></button>) : <p className="empty-state">{chats.length ? "No conversations match this filter." : "No conversations yet."}</p>}</div>
            </aside>

            <section className="chat-panel">
                {chatError && <p className="chat-error" role="alert">{chatError}</p>}
                {selectedChat ? <>
                    <header className="chat-header"><button type="button" className="chat-back" onClick={() => setMobileChatOpen(false)} aria-label="Back to conversations">‹</button><span className="avatar">{selectedChat.avatar}</span><div><strong>{selectedChat.name}</strong><small>{selectedChat.online ? "Active now" : selectedChat.handle} · {connectionState === "online" ? "connected" : "offline"}</small></div><div className="chat-header-actions"><button type="button" aria-label="Voice calling unavailable" disabled title="Voice calls are not available yet">♧</button><button type="button" aria-label="Video calling unavailable" disabled title="Video calls are not available yet">◉</button><button type="button" aria-label="Conversation details" aria-expanded={detailsOpen} onClick={() => setDetailsOpen((open) => !open)}>•••</button></div></header>
                    {detailsOpen && <section className="conversation-details"><strong>{selectedChat.name}</strong><span>@{selectedChat.handle}</span><small>{selectedChat.type === "group" ? "Group conversation" : "Direct conversation"}</small><small>{selectedChat.online ? "Active now" : "Currently offline"}</small></section>}
                    <div className="message-stream" ref={streamRef}>{selectedMessages.length ? selectedMessages.map((message) => <div className={`message-row ${message.sender === "me" ? "mine" : "theirs"}`} key={message.id} onMouseEnter={() => markSeen(message)}><div className="message-bubble">{message.mediaUrl && (message.messageType === "image" ? <img className="message-media" src={message.mediaUrl} alt={message.text || "Image attachment"} /> : message.messageType === "video" ? <video className="message-media" src={message.mediaUrl} controls playsInline /> : null)}{message.text && <span>{message.text}</span>}{message.edited && <em> edited</em>}<small>{message.time}{message.sender === "me" && <span className="seen-mark"> {message.seen ? "✓✓ read" : message.delivered ? "✓✓ delivered" : "✓ sent"}</span>}</small>{message.sender === "me" && message.messageId && <button className="message-delete" onClick={() => deleteMessage(message)} aria-label="Delete message">⌫</button>}</div></div>) : <p className="empty-state">No messages yet. Send the first one.</p>}{typing && <div className="typing-indicator"><span /><span /><span /> typing</div>}</div>
                    <form className="message-composer" onSubmit={sendMessage}><input ref={attachmentRef} type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime" hidden onChange={sendAttachment} /><button type="button" aria-label="Attach image or video" disabled={uploading} onClick={() => attachmentRef.current?.click()}>{uploading ? "…" : "＋"}</button><input value={draft} onChange={handleDraftChange} placeholder={`Message ${selectedChat.name.split(" ")[0]}...`} /><button type="button" aria-label="Add emoji" onClick={() => setDraft((value) => `${value} 😊`)}>☺</button><button className="send-button" type="submit" aria-label="Send message">↗</button></form>
                </> : <div className="empty-state">Select a conversation to view messages.</div>}
            </section>
        </section>
    );
}

export default ChatWorkspace;
