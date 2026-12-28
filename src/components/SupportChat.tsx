import { supportCopy } from "@/lib/supportCopy";
import { useLanguage } from "@/contexts/LanguageContext";
import { FUNCTIONS_URL } from "@/lib/functionsApi";
import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import ChatThread, { type ChatMessage } from "@/components/messages/ChatThread";
import { supportUnreadKey } from "@/hooks/useSupportUnread";
import { sessionCreds } from "@/lib/sessionApi";
import { uploadChatVideo, type ChatAttachment, type ChatAttachmentKind } from "@/lib/chatUpload";

interface Message {
  id: string;
  sender: "user" | "moderator";
  text: string;
  created_at: string;
  read_at?: string | null;
  attachments?: ChatAttachment[];
}

interface Props {
  userType: "creator" | "teacher" | "student";
  userRef: string;
  displayName: string;
  asModerator?: boolean;
  threadId?: string;
  moderatorToken?: string;
  /** "embedded" drops the card chrome and title bar so the chat fills a messenger pane. */
  variant?: "card" | "embedded";
}

/** Signed links live an hour; reusing one for 45 minutes leaves plenty of margin. */
const LINK_REUSE_MS = 45 * 60 * 1000;

const SupportChat = ({ userType, userRef, displayName, asModerator, threadId: initialThreadId, moderatorToken, variant = "card" }: Props) => {
  const { language, t } = useLanguage();
  const queryClient = useQueryClient();
  const [messages, setMessages] = useState<Message[]>([]);
  const [threadId, setThreadId] = useState<string | undefined>(initialThreadId);
  const [loading, setLoading] = useState(true);
  // Each refresh signs the files again; keeping the first link stops photos and videos re-downloading.
  const replyTimer = useRef<number>();
  const links = useRef(new Map<string, { url: string; at: number }>());

  const withStableLinks = useCallback((rows: Message[]) => {
    const now = Date.now();
    return rows.map((m) => ({
      ...m,
      attachments: m.attachments?.map((a) => {
        if (!a.url) return a;
        const known = links.current.get(a.path);
        if (known && now - known.at < LINK_REUSE_MS) return { ...a, url: known.url };
        links.current.set(a.path, { url: a.url, at: now });
        return a;
      }),
    }));
  }, []);

  const anonKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;
  const headers = useMemo(() => ({ apikey: anonKey, Authorization: `Bearer ${anonKey}` }), [anonKey]);

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    if (asModerator && initialThreadId) {
      const resp = await fetch(`${FUNCTIONS_URL}/moderator-api`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ action: "support_get_messages", token: moderatorToken, thread_id: initialThreadId, mark_read: true }),
      });
      const data = await resp.json();
      if (data?.success) setMessages(withStableLinks(data.messages));
    } else {
      const resp = await fetch(`${FUNCTIONS_URL}/support-api`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ action: "get_thread", ...sessionCreds(), user_type: userType, user_ref: userRef, display_name: displayName }),
      });
      const data = await resp.json();
      if (data?.success) {
        setThreadId(data.thread.id);
        setMessages(withStableLinks(data.messages));
        // Opening the thread marks the replies as read: the header badge goes out right away.
        queryClient.setQueryData(supportUnreadKey(userType, userRef), 0);
      }
    }
    if (!quiet) setLoading(false);
  }, [asModerator, initialThreadId, moderatorToken, userType, userRef, displayName, headers, withStableLinks, queryClient]);

  // The support tables send no realtime events to the browser, so new replies are picked up every few seconds.
  useEffect(() => {
    void load().catch(() => setLoading(false));
    const timer = window.setInterval(() => {
      // A missed refresh is simply retried on the next tick.
      if (document.visibilityState === "visible") void load(true).catch(() => undefined);
    }, 5000);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(replyTimer.current);
      replyTimer.current = undefined;
    };
  }, [load]);

  const who: Record<string, string | undefined> = asModerator
    ? { moderatorToken, thread_id: initialThreadId }
    : { ...sessionCreds(), user_type: userType, user_ref: userRef, display_name: displayName };

  const uploadFile = async (file: File, kind: ChatAttachmentKind, signal: AbortSignal): Promise<ChatAttachment> => {
    if (kind === "video") {
      return uploadChatVideo(
        file,
        async (meta) => {
          const resp = await fetch(`${FUNCTIONS_URL}/support-upload`, {
            method: "POST",
            headers: { "Content-Type": "application/json", ...headers },
            body: JSON.stringify({ action: "presign_video", ...who, ...meta }),
            signal,
          });
          const data = await resp.json();
          if (!resp.ok || !data?.uploadUrl) throw new Error(data?.error || "Upload failed");
          return data;
        },
        signal,
      );
    }
    const form = new FormData();
    form.append("file", file);
    for (const [key, value] of Object.entries(who)) if (value) form.append(key, value);
    const resp = await fetch(`${FUNCTIONS_URL}/support-upload`, {
      method: "POST",
      headers,
      body: form,
      signal,
    });
    const data = await resp.json();
    if (!resp.ok || !data?.attachment) throw new Error(data?.error || "Upload failed");
    return data.attachment;
  };

  const send = async (text: string, attachments: ChatAttachment[]) => {
    const endpoint = asModerator ? "moderator-api" : "support-api";
    const body = asModerator
      ? { action: "support_send_message", token: moderatorToken, thread_id: threadId, text, attachments }
      : { action: "send_message", ...who, text, attachments };
    const resp = await fetch(`${FUNCTIONS_URL}/${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
    if (!resp.ok || !(await resp.json()).success) throw new Error("Send failed");
    void load(true).catch(() => undefined);
    // Обновляем открытый чат в момент ответа, не дожидаясь следующего опроса.
    if (!asModerator && !replyTimer.current) {
      replyTimer.current = window.setTimeout(() => {
        replyTimer.current = undefined;
        if (document.visibilityState === "visible") void load(true).catch(() => undefined);
      }, 25_000);
    }
  };

  const chatMessages: ChatMessage[] = messages.map((m) => ({
    id: m.id,
    mine: asModerator ? m.sender === "moderator" : m.sender === "user",
    text: m.sender === "moderator" ? supportCopy(m.text, language) : m.text,
    created_at: m.created_at,
    attachments: m.attachments,
    read: !!m.read_at,
  }));

  return (
    <ChatThread
      messages={chatMessages}
      loading={loading}
      variant={variant}
      title={asModerator ? displayName : t("messagesSupportSubtitle")}
      canAttach
      uploadFile={uploadFile}
      send={send}
      emptyIcon={null}
    />
  );
};

export default SupportChat;
