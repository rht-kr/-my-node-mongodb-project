import React, { useEffect, useMemo, useRef, useState } from "react";
import { io } from "socket.io-client";
import API_URL, { apiFetch } from "../api";

const REACTION_EMOJIS = ["❤️", "👍", "😂", "😮", "😢", "🔥", "👏"];

const formatTime = (date) => new Date(date).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

function mapConversation(conversation, currentUserId) {
    const participants = conversation.participants || [];
    const other = participants.find((participant) => String(participant._id) !== String(currentUserId)) || participants[0];
    const isGroup = conversation.type === "group";
    const groupName = isGroup ? (conversation.group?.groupName || conversation.group?.name || "Group chat") : "";
    const displayName = groupName || other?.name || other?.username || "Yuwa member";
    return {
        id: conversation._id,
        conversationId: conversation._id,
        name: displayName,
        handle: isGroup ? `${participants.length} members` : (other?.username || "member"),
        avatar: displayName.slice(0, 2).toUpperCase(),
        preview: conversation.lastMessage?.message || (conversation.lastMessage?.messageType === "voice" ? "Voice note" : "Start a conversation"),
        time: conversation.lastMessage?.createdAt ? formatTime(conversation.lastMessage.createdAt) : "New",
        online: !isGroup && other?.status === "online",
        unread: 0,
        participantId: other?._id,
        participants,
        type: conversation.type || "direct",
        description: conversation.group?.description || "",
        groupAdmins: (conversation.group?.admins || []).map(String),
        muted: (conversation.mutedBy || []).some((id) => String(id) === String(currentUserId))
    };
}

function mapMessage(message, currentUserId) {
    return {
        id: message._id,
        sender: String(message.sender?._id || message.sender) === String(currentUserId) ? "me" : "them",
        senderName: message.sender?.name || message.sender?.username || "",
        text: message.deletedAt ? "Message deleted" : message.message,
        mediaUrl: message.deletedAt ? "" : message.mediaUrl || "",
        messageType: message.messageType || "text",
        time: formatTime(message.createdAt),
        delivered: message.delivered,
        seen: message.seen,
        edited: Boolean(message.editedAt),
        deleted: Boolean(message.deletedAt),
        replyTo: message.replyTo && typeof message.replyTo === "object"
            ? { id: String(message.replyTo._id || ""), text: message.replyTo.deletedAt ? "Message deleted" : (message.replyTo.message || "Attachment") }
            : null,
        reactions: Array.isArray(message.reactions) ? message.reactions : [],
        messageId: message._id
    };
}

function summarizeReactions(reactions, currentUserId) {
    const counts = new Map();
    (reactions || []).forEach((item) => {
        const emoji = item?.emoji;
        if (!emoji) return;
        const entry = counts.get(emoji) || { emoji, count: 0, reactedByMe: false };
        entry.count += 1;
        if (String(item.user?._id || item.user) === String(currentUserId)) entry.reactedByMe = true;
        counts.set(emoji, entry);
    });
    return [...counts.values()];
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
    const [recording, setRecording] = useState(false);
    const [reactionPickerId, setReactionPickerId] = useState(null);
    const [replyToMessage, setReplyToMessage] = useState(null);
    const [editingMessage, setEditingMessage] = useState(null);
    const [groupModalOpen, setGroupModalOpen] = useState(false);
    const [groupName, setGroupName] = useState("");
    const [groupDesc, setGroupDesc] = useState("");
    const [groupMemberQuery, setGroupMemberQuery] = useState("");
    const [groupMemberResults, setGroupMemberResults] = useState([]);
    const [groupSelectedMembers, setGroupSelectedMembers] = useState([]);
    const [groupBusy, setGroupBusy] = useState(false);
    const attachmentRef = useRef(null);
    const mediaRecorderRef = useRef(null);
    const voiceChunksRef = useRef([]);
    const socketRef = useRef(null);
    const typingTimerRef = useRef(null);
    const streamRef = useRef(null);
    const chatsRef = useRef(chats);
    const selectedIdRef = useRef(selectedId);
    const selectedChat = useMemo(() => chats.find((chat) => chat.id === selectedId) || null, [chats, selectedId]);
    const selectedMessages = messages[selectedId] || [];
    const isGroupAdmin = selectedChat?.type === "group" && selectedChat.groupAdmins.includes(String(user.id));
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
            setMessages((current) => {
                const existing = current[chatId] || [];
                if (existing.some((item) => item.id === mapped.id)) return current;
                return { ...current, [chatId]: [...existing, mapped] };
            });
            const previewText = mapped.text || (mapped.messageType === "voice" ? "Voice note" : "Attachment");
            setChats((current) => current.map((chat) => chat.id === chatId ? { ...chat, preview: previewText, time: mapped.time, unread: chat.id === selectedIdRef.current ? 0 : chat.unread + 1 } : chat));
            if (chatId !== selectedIdRef.current && mapped.sender === "them") setNotifications((count) => count + 1);
        });
        socket.on("message:reaction", ({ messageId, reactions }) => {
            updateMessage(messageId, { reactions: Array.isArray(reactions) ? reactions : [] });
        });
        socket.on("message:edited", ({ messageId, message: nextText }) => {
            updateMessage(messageId, { text: nextText, edited: true });
        });
        socket.on("message:notification", (message) => {
            const conversationId = String(message.conversation);
            const chatId = chatsRef.current.find((chat) => chat.conversationId === conversationId)?.id;
            if (chatId && chatId !== selectedIdRef.current) {
                setNotifications((count) => count + 1);
                setChats((current) => current.map((chat) => chat.id === chatId ? { ...chat, unread: chat.unread + 1, preview: message.message || (message.messageType === "voice" ? "Voice note" : "Attachment"), time: formatTime(message.createdAt) } : chat));
            }
        });
        socket.on("message:delivered", ({ messageId }) => updateMessage(messageId, { delivered: true }));
        socket.on("message:seen", ({ messageId }) => updateMessage(messageId, { seen: true, delivered: true }));
        socket.on("conversation:new", (conversation) => {
            const mapped = mapConversation(conversation, user.id);
            setChats((current) => [mapped, ...current.filter((item) => item.id !== mapped.id)]);
        });
        socket.on("conversation:updated", (conversation) => {
            const mapped = mapConversation(conversation, user.id);
            setChats((current) => current.map((item) => item.id === mapped.id ? { ...mapped, unread: item.unread } : item));
        });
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
            if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
                mediaRecorderRef.current.stop();
            }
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
        setReactionPickerId(null);
        setReplyToMessage(null);
        setEditingMessage(null);
        setDetailsOpen(false);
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

    const searchGroupMembers = async (value) => {
        setGroupMemberQuery(value);
        const query = value.trim().replace(/^@/, "");
        if (query.length < 2) {
            setGroupMemberResults([]);
            return;
        }
        try {
            const response = await apiFetch(`/api/users/search?q=${encodeURIComponent(query)}`);
            const users = await response.json();
            if (response.ok && Array.isArray(users)) {
                setGroupMemberResults(users.filter((candidate) => (
                    String(candidate._id) !== String(user.id)
                    && !groupSelectedMembers.some((item) => String(item._id) === String(candidate._id))
                )));
            }
        } catch {
            setGroupMemberResults([]);
        }
    };

    const createGroupChat = async (event) => {
        event.preventDefault();
        if (!groupName.trim() || !groupSelectedMembers.length) {
            setChatError("Enter a group name and select at least one member.");
            return;
        }
        setGroupBusy(true);
        setChatError("");
        try {
            const response = await apiFetch("/api/messages/conversations/group", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    groupName: groupName.trim(),
                    description: groupDesc.trim(),
                    participantIds: groupSelectedMembers.map((member) => member._id)
                })
            });
            const conversation = await response.json();
            if (!response.ok) throw new Error(conversation.message || "Unable to create group.");
            const mapped = mapConversation(conversation, user.id);
            setChats((current) => [mapped, ...current.filter((item) => item.id !== mapped.id)]);
            setGroupModalOpen(false);
            setGroupName("");
            setGroupDesc("");
            setGroupMemberQuery("");
            setGroupMemberResults([]);
            setGroupSelectedMembers([]);
            selectChat(mapped.id);
        } catch (error) {
            setChatError(error.message || "Unable to create group.");
        } finally {
            setGroupBusy(false);
        }
    };

    const addGroupMember = async () => {
        if (!selectedChat?.conversationId) return;
        const username = window.prompt("Enter username to add to this group")?.trim().replace(/^@/, "");
        if (!username) return;
        try {
            const searchResponse = await apiFetch(`/api/users/search?q=${encodeURIComponent(username)}`);
            const users = await searchResponse.json();
            const match = Array.isArray(users) ? users.find((item) => item.username?.toLowerCase() === username.toLowerCase()) : null;
            if (!match) throw new Error("No matching user found.");
            const response = await apiFetch(`/api/messages/conversations/${selectedChat.conversationId}/members`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ memberId: match._id })
            });
            const updated = await response.json();
            if (!response.ok) throw new Error(updated.message || "Unable to add member.");
            const mapped = mapConversation(updated, user.id);
            setChats((current) => current.map((item) => item.id === mapped.id ? mapped : item));
        } catch (error) {
            setChatError(error.message || "Unable to add member.");
        }
    };

    const removeGroupMember = async (memberId) => {
        if (!selectedChat?.conversationId) return;
        const isSelf = String(memberId) === String(user.id);
        if (!window.confirm(isSelf ? "Leave this group?" : "Remove this member from the group?")) return;
        try {
            const response = await apiFetch(`/api/messages/conversations/${selectedChat.conversationId}/members/${memberId}`, {
                method: "DELETE"
            });
            const updated = await response.json();
            if (!response.ok) throw new Error(updated.message || "Unable to update group members.");
            if (isSelf) {
                setChats((current) => current.filter((item) => item.id !== selectedChat.id));
                setSelectedId(null);
                setDetailsOpen(false);
            } else {
                const mapped = mapConversation(updated, user.id);
                setChats((current) => current.map((item) => item.id === mapped.id ? mapped : item));
            }
        } catch (error) {
            setChatError(error.message || "Unable to update group members.");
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

    const toggleMuteConversation = async () => {
        if (!selectedChat?.conversationId) return;
        try {
            const response = await apiFetch(`/api/messages/conversations/${selectedChat.conversationId}/mute`, { method: "PATCH" });
            const data = await response.json();
            if (!response.ok) throw new Error(data.message || "Unable to update mute setting.");
            setChats((current) => current.map((item) => item.id === selectedChat.id ? { ...item, muted: Boolean(data.muted) } : item));
        } catch (error) {
            setChatError(error.message || "Unable to update mute setting.");
        }
    };

    const sendMessage = (event) => {
        event.preventDefault();
        const text = draft.trim();
        if (!text) return;
        if (!selectedChat?.conversationId) return;
        if (editingMessage) {
            apiFetch(`/api/messages/messages/${editingMessage.messageId}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ message: text })
            }).then(async (response) => {
                const data = await response.json();
                if (!response.ok) throw new Error(data.message || "Unable to edit message.");
                updateMessage(editingMessage.messageId, { text: data.message, edited: true });
                setEditingMessage(null);
                setDraft("");
            }).catch((error) => setChatError(error.message || "Unable to edit message."));
            return;
        }
        if (!socketRef.current?.connected) {
            setChatError("You are offline. Reconnect before sending this message.");
            return;
        }
        socketRef.current.timeout(10000).emit("message:send", {
            conversationId: selectedChat.conversationId,
            message: text,
            messageType: "text",
            replyTo: replyToMessage?.messageId || null
        }, (timeoutError, result) => {
            if (timeoutError) setChatError("Message send timed out. Please retry.");
            else if (result?.error) setChatError(result.error);
            else {
                setDraft((current) => current === text ? "" : current);
                setReplyToMessage(null);
            }
        });
        socketRef.current?.emit("typing:stop", selectedChat.conversationId);
    };

    const uploadAndSendMedia = async (file, messageType, labelText) => {
        if (!file || !selectedChat?.conversationId) return;
        if (!socketRef.current?.connected) {
            setChatError("You are offline. Reconnect before sending media.");
            return;
        }
        setUploading(true);
        setChatError("");
        try {
            const body = new FormData();
            body.append("media", file);
            const response = await apiFetch("/api/media", { method: "POST", body });
            const data = await response.json();
            if (!response.ok) throw new Error(data.message || "Unable to upload media.");
            socketRef.current.timeout(10000).emit("message:send", {
                conversationId: selectedChat.conversationId,
                message: labelText,
                mediaUrl: data.url,
                messageType
            }, (timeoutError, result) => {
                if (timeoutError) setChatError("Media send timed out. Please retry.");
                else if (result?.error) setChatError(result.error);
            });
        } catch (error) {
            setChatError(error.message || "Unable to send media.");
        } finally {
            setUploading(false);
        }
    };

    const sendAttachment = async (event) => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (!file || !selectedChat?.conversationId) return;
        const isImage = file.type.startsWith("image/");
        const isVideo = file.type.startsWith("video/");
        const isAudio = file.type.startsWith("audio/");
        if (!isImage && !isVideo && !isAudio) {
            setChatError("Choose an image, video, or audio file to send.");
            return;
        }
        const limitMb = isVideo ? 50 : 10;
        if (file.size > limitMb * 1024 * 1024) {
            setChatError(`Files must be ${limitMb} MB or smaller.`);
            return;
        }
        await uploadAndSendMedia(file, isImage ? "image" : isVideo ? "video" : "voice", file.name);
    };

    const toggleVoiceRecording = async () => {
        if (!selectedChat?.conversationId) return;
        if (recording && mediaRecorderRef.current) {
            mediaRecorderRef.current.stop();
            setRecording(false);
            return;
        }
        if (!navigator.mediaDevices?.getUserMedia || typeof window.MediaRecorder === "undefined") {
            setChatError("Voice recording is not supported in this browser. Attach an audio file instead.");
            return;
        }
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            const preferredMime = window.MediaRecorder.isTypeSupported("audio/webm")
                ? "audio/webm"
                : window.MediaRecorder.isTypeSupported("audio/ogg")
                    ? "audio/ogg"
                    : "";
            const recorder = preferredMime
                ? new window.MediaRecorder(stream, { mimeType: preferredMime })
                : new window.MediaRecorder(stream);
            voiceChunksRef.current = [];
            recorder.ondataavailable = (event) => {
                if (event.data && event.data.size > 0) voiceChunksRef.current.push(event.data);
            };
            recorder.onstop = async () => {
                stream.getTracks().forEach((track) => track.stop());
                const mimeType = recorder.mimeType || preferredMime || "audio/webm";
                const ext = mimeType.includes("ogg") ? "ogg" : mimeType.includes("mp4") ? "m4a" : "webm";
                const blob = new Blob(voiceChunksRef.current, { type: mimeType });
                voiceChunksRef.current = [];
                if (!blob.size) return;
                const file = new File([blob], `voice-note-${Date.now()}.${ext}`, { type: mimeType.split(";")[0] });
                await uploadAndSendMedia(file, "voice", "Voice note");
            };
            mediaRecorderRef.current = recorder;
            recorder.start();
            setRecording(true);
            setChatError("");
        } catch {
            setChatError("Microphone access denied or unavailable.");
        }
    };

    const reactToMessage = async (message, emoji) => {
        if (!message?.messageId) return;
        setReactionPickerId(null);
        try {
            const response = await apiFetch(`/api/messages/messages/${message.messageId}/react`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ emoji })
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.message || "Unable to react to message.");
            updateMessage(message.messageId, { reactions: data.reactions || [] });
        } catch (error) {
            setChatError(error.message || "Unable to react to message.");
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
            updateMessage(message.messageId, { text: "Message deleted", mediaUrl: "", deleted: true, reactions: [] });
            if (data.mediaCleanupWarning) setChatError("Message deleted, but its uploaded media could not be removed.");
        }).catch((error) => setChatError(error.message || "Unable to delete this message."));
    };

    return (
        <section className={`chat-workspace ${mobileChatOpen ? "mobile-chat-open" : ""}`}>
            <aside className="chat-list-panel">
                <div className="chat-list-heading">
                    <div><p className="eyebrow">YOUR INBOX</p><h1>Messages {notifications > 0 && <sup className="notification-badge">{notifications}</sup>}</h1></div>
                    <div className="chat-heading-actions">
                        <button type="button" className="new-chat-button" title="New group chat" aria-label="New group chat" onClick={() => setGroupModalOpen(true)}>👥</button>
                        <button type="button" className="new-chat-button" title="New direct message" aria-label="New message" onClick={startNewChat}>＋</button>
                    </div>
                </div>
                <label className="chat-search"><span>⌕</span><input value={chatQuery} onChange={(event) => setChatQuery(event.target.value)} placeholder="Search conversations" /></label>
                <div className="chat-filters"><button type="button" className={chatFilter === "all" ? "active" : ""} onClick={() => setChatFilter("all")}>All</button><button type="button" className={chatFilter === "unread" ? "active" : ""} onClick={() => setChatFilter("unread")}>Unread</button><button type="button" className={chatFilter === "groups" ? "active" : ""} onClick={() => setChatFilter("groups")}>Groups</button></div>
                <div className="chat-list">{visibleChats.length ? visibleChats.map((chat) => <button className={`chat-preview ${selectedId === chat.id ? "active" : ""}`} key={chat.id} onClick={() => selectChat(chat.id)}><span className="avatar">{chat.avatar}{chat.online && <i className="online-dot" />}</span><span className="chat-preview-copy"><strong>{chat.name}</strong><small>{chat.preview}</small></span><span className="chat-preview-meta"><small>{chat.time}</small>{chat.unread > 0 && <b>{chat.unread}</b>}</span></button>) : <p className="empty-state">{chats.length ? "No conversations match this filter." : "No conversations yet."}</p>}</div>
            </aside>

            <section className="chat-panel">
                {chatError && <p className="chat-error" role="alert">{chatError}</p>}
                {selectedChat ? <>
                    <header className="chat-header"><button type="button" className="chat-back" onClick={() => setMobileChatOpen(false)} aria-label="Back to conversations">‹</button><span className="avatar">{selectedChat.avatar}</span><div><strong>{selectedChat.name}</strong><small>{selectedChat.online ? "Active now" : selectedChat.handle} · {connectionState === "online" ? "connected" : "offline"}</small></div><div className="chat-header-actions"><button type="button" aria-label={selectedChat.muted ? "Unmute conversation" : "Mute conversation"} title={selectedChat.muted ? "Unmute notifications" : "Mute notifications"} onClick={toggleMuteConversation}>{selectedChat.muted ? "🔕" : "🔔"}</button><button type="button" aria-label="Voice calling unavailable" disabled title="Voice calls are not available yet">♧</button><button type="button" aria-label="Video calling unavailable" disabled title="Video calls are not available yet">◉</button><button type="button" aria-label="Conversation details" aria-expanded={detailsOpen} onClick={() => setDetailsOpen((open) => !open)}>•••</button></div></header>
                    {detailsOpen && <section className="conversation-details">
                        <strong>{selectedChat.name}</strong>
                        <span>{selectedChat.type === "group" ? selectedChat.handle : `@${selectedChat.handle}`}</span>
                        {selectedChat.description && <small>{selectedChat.description}</small>}
                        <small>{selectedChat.type === "group" ? "Group conversation" : "Direct conversation"}</small>
                        {selectedChat.type === "group" && <div className="group-members-panel">
                            <div className="group-members-head">
                                <small>Members</small>
                                {isGroupAdmin && <button type="button" className="group-inline-btn" onClick={addGroupMember}>＋ Add</button>}
                            </div>
                            {(selectedChat.participants || []).map((member) => {
                                const memberId = String(member._id || member);
                                const isMemberAdmin = selectedChat.groupAdmins.includes(memberId);
                                return <div className="group-member-row" key={memberId}>
                                    <span>@{member.username || member.name || "member"}{isMemberAdmin ? " (Admin)" : ""}</span>
                                    {(isGroupAdmin || memberId === String(user.id)) && (
                                        <button type="button" className="group-inline-btn danger" onClick={() => removeGroupMember(memberId)}>
                                            {memberId === String(user.id) ? "Leave" : "Remove"}
                                        </button>
                                    )}
                                </div>;
                            })}
                        </div>}
                    </section>}
                    <div className="message-stream" ref={streamRef}>{selectedMessages.length ? selectedMessages.map((message) => {
                        const reactionSummary = summarizeReactions(message.reactions, user.id);
                        return <div className={`message-row ${message.sender === "me" ? "mine" : "theirs"}`} key={message.id} onMouseEnter={() => markSeen(message)}>
                            <div className="message-bubble">
                                {selectedChat.type === "group" && message.sender === "them" && message.senderName && <small className="message-sender-label">{message.senderName}</small>}
                                {message.replyTo && <div className="message-reply-quote">↩ {message.replyTo.text}</div>}
                                {message.mediaUrl && (
                                    message.messageType === "image"
                                        ? <img className="message-media" src={message.mediaUrl} alt={message.text || "Image attachment"} />
                                        : message.messageType === "video"
                                            ? <video className="message-media" src={message.mediaUrl} controls playsInline />
                                            : message.messageType === "voice"
                                                ? <audio className="message-audio" src={message.mediaUrl} controls preload="metadata" />
                                                : null
                                )}
                                {message.text && <span>{message.text}</span>}
                                {message.edited && <em> edited</em>}
                                <small>{message.time}{message.sender === "me" && <span className="seen-mark"> {message.seen ? "✓✓ read" : message.delivered ? "✓✓ delivered" : "✓ sent"}</span>}</small>
                                {!message.deleted && message.messageId && (
                                    <div className="message-hover-actions">
                                        <button type="button" className="message-react-toggle" onClick={() => { setEditingMessage(null); setReplyToMessage(message); }} aria-label="Reply to message" title="Reply">↩</button>
                                        <button type="button" className="message-react-toggle" onClick={() => setReactionPickerId((current) => current === message.messageId ? null : message.messageId)} aria-label="React to message" title="React">☺</button>
                                        {message.sender === "me" && message.messageType === "text" && <button type="button" className="message-react-toggle" onClick={() => { setReplyToMessage(null); setEditingMessage(message); setDraft(message.text || ""); }} aria-label="Edit message" title="Edit">✎</button>}
                                        {message.sender === "me" && <button type="button" className="message-delete" onClick={() => deleteMessage(message)} aria-label="Delete message" title="Delete">⌫</button>}
                                    </div>
                                )}
                                {reactionPickerId === message.messageId && (
                                    <div className="message-reaction-picker">
                                        {REACTION_EMOJIS.map((emoji) => (
                                            <button type="button" key={emoji} onClick={() => reactToMessage(message, emoji)}>{emoji}</button>
                                        ))}
                                    </div>
                                )}
                                {reactionSummary.length > 0 && (
                                    <div className="message-reactions">
                                        {reactionSummary.map((item) => (
                                            <button type="button" key={item.emoji} className={`reaction-pill ${item.reactedByMe ? "active" : ""}`} onClick={() => reactToMessage(message, item.emoji)}>
                                                {item.emoji} {item.count}
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>;
                    }) : <p className="empty-state">No messages yet. Send the first one.</p>}{typing && <div className="typing-indicator"><span /><span /><span /> typing</div>}</div>
                    {(replyToMessage || editingMessage) && (
                        <div className="composer-context-bar">
                            <span>{editingMessage ? `Editing: ${editingMessage.text}` : `Replying to: ${replyToMessage.text || "Attachment"}`}</span>
                            <button type="button" onClick={() => { setReplyToMessage(null); setEditingMessage(null); if (editingMessage) setDraft(""); }} aria-label="Cancel">×</button>
                        </div>
                    )}
                    <form className="message-composer" onSubmit={sendMessage}>
                        <input ref={attachmentRef} type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime,audio/webm,audio/ogg,audio/mpeg,audio/mp4,audio/wav" hidden onChange={sendAttachment} />
                        <button type="button" aria-label="Attach image, video, or audio" disabled={uploading} onClick={() => attachmentRef.current?.click()}>{uploading ? "…" : "＋"}</button>
                        <button type="button" className={recording ? "voice-recording" : ""} aria-label={recording ? "Stop voice recording" : "Record voice note"} title={recording ? "Stop and send voice note" : "Record voice note"} disabled={uploading} onClick={toggleVoiceRecording}>{recording ? "⏹" : "🎙"}</button>
                        <input value={draft} onChange={handleDraftChange} placeholder={recording ? "Recording voice note…" : `Message ${selectedChat.name.split(" ")[0]}...`} />
                        <button type="button" aria-label="Add emoji" onClick={() => setDraft((value) => `${value} 😊`)}>☺</button>
                        <button className="send-button" type="submit" aria-label="Send message">↗</button>
                    </form>
                </> : <div className="empty-state">Select a conversation to view messages.</div>}
            </section>

            {groupModalOpen && (
                <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Create group chat" onClick={() => setGroupModalOpen(false)}>
                    <form className="composer group-modal" onSubmit={createGroupChat} onClick={(event) => event.stopPropagation()}>
                        <div className="modal-heading">
                            <h2>New Group Chat</h2>
                            <button type="button" className="close-button" onClick={() => setGroupModalOpen(false)}>×</button>
                        </div>
                        <label>Group name
                            <input value={groupName} onChange={(event) => setGroupName(event.target.value)} maxLength={80} placeholder="Weekend Creators" required />
                        </label>
                        <label>Description (optional)
                            <input value={groupDesc} onChange={(event) => setGroupDesc(event.target.value)} maxLength={300} placeholder="What is this group about?" />
                        </label>
                        <label>Add members
                            <input value={groupMemberQuery} onChange={(event) => searchGroupMembers(event.target.value)} placeholder="Search by username or name" />
                        </label>
                        {groupSelectedMembers.length > 0 && (
                            <div className="group-selected-chips">
                                {groupSelectedMembers.map((member) => (
                                    <button type="button" key={member._id} onClick={() => setGroupSelectedMembers((current) => current.filter((item) => item._id !== member._id))}>
                                        @{member.username} ×
                                    </button>
                                ))}
                            </div>
                        )}
                        {groupMemberResults.length > 0 && (
                            <div className="group-search-results">
                                {groupMemberResults.map((candidate) => (
                                    <button type="button" key={candidate._id} onClick={() => {
                                        setGroupSelectedMembers((current) => [...current, candidate]);
                                        setGroupMemberResults((current) => current.filter((item) => item._id !== candidate._id));
                                        setGroupMemberQuery("");
                                    }}>
                                        <strong>{candidate.name}</strong> <span>@{candidate.username}</span>
                                    </button>
                                ))}
                            </div>
                        )}
                        <button type="submit" className="primary-button" disabled={groupBusy}>
                            {groupBusy ? "Creating…" : "Create Group"}
                        </button>
                    </form>
                </div>
            )}
        </section>
    );
}

export default ChatWorkspace;
