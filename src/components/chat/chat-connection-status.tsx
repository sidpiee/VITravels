"use client";

import { SendHorizontal } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Message,
  MessageContent,
  MessageFooter,
  MessageHeader,
} from "@/components/ui/message";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/message-scroller";
import { useCurrentUser } from "@/hooks/use-current-user";

type ConnectionState =
  | "connecting"
  | "joining"
  | "joined"
  | "disconnected"
  | "error";

type ChatMessage = {
  id: string;
  rideId: string;
  senderId: string;
  senderName?: string;
  text: string;
  createdAt: string;
};

export default function ChatConnectionStatus({
  rideId,
  heading,
  routeLabel,
  onIncoming,
}: {
  rideId: string;
  heading?: string;
  routeLabel?: string;
  onIncoming?: (senderId: string) => void;
}) {
  const incoming = useRef(onIncoming);
  incoming.current = onIncoming;
  const user = useCurrentUser();
  const socketRef = useRef<Socket | null>(null);
  const [connection, setConnection] = useState<ConnectionState>("connecting");
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const currentUserId = user.data?.user._id;

  useEffect(() => {
    const backendUrl = process.env.NEXT_PUBLIC_BACKEND_API;
    const chatUrl = process.env.NEXT_PUBLIC_OUECHAT_URL;
    let stopped = false;
    let socket: Socket | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let refreshing = false;
    let retryMs = 1000;
    let expiresAt = 0;
    const controller = new AbortController();

    setMessages([]);
    setDraft("");
    setError(null);
    setIsLoadingHistory(false);
    setConnection("connecting");

    function closeSocket() {
      socket?.removeAllListeners();
      socket?.disconnect();
      socket = null;
      socketRef.current = null;
    }

    function stop(message?: string) {
      stopped = true;
      clearTimeout(timer);
      controller.abort();
      closeSocket();
      if (message) {
        setMessages([]);
        setDraft("");
        setConnection("error");
        setIsLoadingHistory(false);
        setError(message);
      }
    }

    function schedule(delay: number) {
      clearTimeout(timer);
      timer = setTimeout(connect, delay);
    }

    async function connect() {
      if (stopped || refreshing) return;
      if (!backendUrl || !chatUrl) {
        stop("Chat service is not configured.");
        return;
      }
      refreshing = true;
      try {
        // Leave the current socket active until a fresh session is available.
        const response = await fetch(`${backendUrl}/api/chat/session`, {
          method: "POST",
          credentials: "include",
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(15000),
          ]),
        });
        if (stopped) return;
        if (response.status === 401 || response.status === 403) {
          stop("Your session has ended. Sign in again to use chat.");
          return;
        }
        if (!response.ok) throw new Error("Chat session unavailable");
        const session = await response.json();
        if (stopped) return;
        const remaining = Date.parse(session.expiresAt) - Date.now();
        if (
          typeof session.chatToken !== "string" ||
          !Number.isFinite(remaining) ||
          remaining <= 0
        ) {
          throw new Error("Invalid chat session");
        }
        if (currentUserId && session.userId !== currentUserId) {
          stop("Your account changed. Reload to use chat.");
          return;
        }

        expiresAt = Date.now() + remaining;
        closeSocket();
        setConnection("connecting");
        const client = io(chatUrl, {
          autoConnect: false,
          auth: { chatToken: session.chatToken },
        });
        socket = client;
        socketRef.current = client;
        client.on("connect", () => {
          setConnection("joining");
          setError(null);
          client.emit("join_ride", { rideId });
        });
        client.on("joined_ride", (event: { rideId: string }) => {
          if (event.rideId !== rideId) return;
          setConnection("joined");
          setError(null);
          setIsLoadingHistory(true);
          client.emit("get_messages", { rideId });
        });
        client.on(
          "messages",
          (event: { rideId: string; messages: ChatMessage[] }) => {
            if (event.rideId !== rideId) return;
            setMessages((current) => mergeMessages(current, event.messages));
            setIsLoadingHistory(false);
          },
        );
        client.on("new_message", (message: ChatMessage) => {
          if (message.rideId !== rideId) return;
          incoming.current?.(message.senderId);
          setMessages((current) => mergeMessages(current, [message]));
        });
        client.on(
          "chat_access_revoked",
          (event: { rideId: string; message: string }) => {
            if (event.rideId === rideId) stop(event.message);
          },
        );
        client.on("chat_error", (event: { message: string }) => {
          if (event.message === "Chat token expired") {
            schedule(0);
            return;
          }
          setConnection((current) =>
            current === "joining" ? "error" : current,
          );
          setError(event.message);
          setIsLoadingHistory(false);
        });
        client.on("disconnect", (reason) => {
          setConnection("disconnected");
          setIsLoadingHistory(false);
          // Socket.IO won't automatically reconnect on a server disconnect.
          if (reason === "io server disconnect")
            schedule(Date.now() >= expiresAt ? 0 : 5000);
        });
        client.on("connect_error", (cause: Error) => {
          setConnection("error");
          setError(cause.message || "Could not connect to chat.");
          setIsLoadingHistory(false);
        });
        client.connect();
        retryMs = 1000;
        schedule(remaining - Math.min(30000, remaining / 5));
      } catch {
        if (stopped) return;
        if (!socket?.connected) {
          setConnection("disconnected");
          setError("Chat unavailable. Retrying…");
        }
        schedule(retryMs);
        retryMs = Math.min(retryMs * 2, 15000);
      } finally {
        refreshing = false;
      }
    }

    function resume() {
      if (
        document.visibilityState === "visible" &&
        Date.now() >= expiresAt - 30000
      )
        void connect();
    }
    document.addEventListener("visibilitychange", resume);
    void connect();
    return () => {
      document.removeEventListener("visibilitychange", resume);
      stop();
    };
  }, [rideId, currentUserId]);

  function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const text = draft.trim();
    const client = socketRef.current;
    if (!text || connection !== "joined" || !client?.connected) return;

    setError(null);
    client.emit("send_message", { rideId, text });
    setDraft("");
  }

  const statusText = {
    connecting: "Connecting to chat…",
    joining: "Connected. Joining this ride…",
    joined: "Joined ride chat.",
    disconnected: "Disconnected from chat.",
    error: "Could not connect to chat.",
  }[connection];

  return (
    <section
      className={`flex h-full min-h-0 w-full flex-1 flex-col ${routeLabel ? "min-w-0 gap-0" : "gap-4"}`}
    >
      {routeLabel && (
        <header className="flex shrink-0 items-center justify-between gap-1 border-b border-border px-3 py-4 lg:gap-3 lg:px-5">
          <div className="min-w-0">
            <h2 className="font-heading2 text-base font-semibold lg:text-xl">
              Ride Chat
            </h2>
            <p
              className="mt-0.5 truncate text-xs text-muted-foreground"
              title={routeLabel}
            >
              {routeLabel}
            </p>
          </div>
          <output className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
            <span
              className={`size-2 rounded-full ${connection === "joined" ? "bg-emerald-500" : "bg-muted-foreground"}`}
            />
            {connection === "joined"
              ? "Connected"
              : connection === "error"
                ? "Offline"
                : connection === "disconnected"
                  ? "Disconnected"
                  : "Connecting"}
          </output>
        </header>
      )}
      <div
        className={`flex-wrap items-center justify-between gap-2 ${routeLabel ? "hidden" : "flex"}`}
      >
        {heading ? (
          <h2 className="font-heading2 text-xl font-semibold">{heading}</h2>
        ) : (
          <p className="text-muted-foreground">Selected ride: {rideId}</p>
        )}
        <output className="text-sm text-muted-foreground">{statusText}</output>
      </div>

      {error && (
        <p
          role="alert"
          className={`text-sm text-destructive ${routeLabel ? "px-5 pt-3" : ""}`}
        >
          {error}
        </p>
      )}

      <MessageScrollerProvider autoScroll defaultScrollPosition="end">
        <MessageScroller
          className={`min-h-0 flex-1 ${routeLabel ? "rounded-none border-0 bg-transparent" : "rounded-2xl border border-border/60 bg-background/60"}`}
        >
          <MessageScrollerViewport aria-label="Live ride messages">
            <MessageScrollerContent
              className={routeLabel ? "gap-1 p-2 lg:p-5" : "gap-3 p-4"}
            >
              {messages.length === 0 ? (
                <MessageScrollerItem className="my-auto flex w-full justify-center">
                  <p className="max-w-sm text-center text-sm text-muted-foreground">
                    {isLoadingHistory
                      ? "Loading messages…"
                      : "No messages yet. Send the first one."}
                  </p>
                </MessageScrollerItem>
              ) : (
                messages.map((message, index) => {
                  const previousMessage = messages[index - 1];
                  const dateLabel = formatMessageDate(message.createdAt);
                  const showDateHeading =
                    !previousMessage ||
                    !isSameLocalDate(
                      new Date(previousMessage.createdAt),
                      new Date(message.createdAt),
                    );
                  const next = messages[index + 1];
                  const startsGroup =
                    showDateHeading || !sameGroup(previousMessage, message);
                  const endsGroup = !sameGroup(message, next);
                  const isOwnMessage = currentUserId === message.senderId;
                  const senderName =
                    (isOwnMessage ? "You" : undefined) ||
                    message.senderName?.trim() ||
                    (isOwnMessage ? user.data?.user.name : undefined);

                  return (
                    <MessageScrollerItem
                      key={message.id}
                      messageId={message.id}
                      className={
                        routeLabel && startsGroup && index > 0
                          ? "w-full pt-3"
                          : "w-full"
                      }
                    >
                      {showDateHeading && dateLabel && (
                        <p className="mb-3 text-center text-xs font-medium text-muted-foreground">
                          {dateLabel}
                        </p>
                      )}
                      <Message align={isOwnMessage ? "end" : "start"}>
                        {routeLabel && !isOwnMessage && (
                          <span
                            aria-hidden="true"
                            className={`size-7 lg:size-9 shrink-0 place-items-center rounded-full bg-violet-100 font-medium text-violet-900 grid dark:bg-violet-300/15 dark:text-violet-100 ${startsGroup ? "" : "invisible"}`}
                          >
                            {senderName?.charAt(0).toUpperCase() || "?"}
                          </span>
                        )}
                        <MessageContent
                          className={
                            routeLabel
                              ? `w-fit min-w-0 max-w-[min(70%,440px)] gap-1 bg-transparent p-0 text-foreground ${isOwnMessage ? "self-end" : "self-start"}`
                              : `w-fit max-w-[85%] gap-1 rounded-2xl px-4 py-2.5 ${isOwnMessage ? "self-end bg-linear-to-r from-purple-700 via-purple-800 to-violet-800 text-white dark:from-purple-600 dark:via-purple-700 dark:to-violet-700" : "self-start bg-muted text-foreground"}`
                          }
                        >
                          {senderName && (
                            <MessageHeader
                              className={`px-0 font-semibold ${routeLabel && (isOwnMessage || !startsGroup) ? "hidden" : ""} ${
                                isOwnMessage
                                  ? "text-white"
                                  : "text-muted-foreground"
                              }`}
                            >
                              {senderName}
                            </MessageHeader>
                          )}
                          <p
                            title={
                              routeLabel
                                ? formatMessageTime(message.createdAt)
                                : undefined
                            }
                            className={`whitespace-pre-wrap break-words text-sm ${routeLabel ? "max-w-full rounded-2xl px-4 py-2.5 wrap-anywhere" : ""} ${routeLabel && isOwnMessage ? "self-end rounded-br-md bg-purple-700 text-white dark:bg-purple-800" : routeLabel ? "self-start rounded-bl-md bg-muted" : ""}`}
                          >
                            {message.text}
                          </p>
                          <MessageFooter
                            className={`px-0 ${routeLabel ? "text-[11px] text-muted-foreground" : ""} ${routeLabel && !endsGroup ? "hidden" : ""} ${
                              isOwnMessage && !routeLabel
                                ? "text-white"
                                : "text-muted-foreground"
                            }`}
                          >
                            <time dateTime={message.createdAt}>
                              {formatMessageTime(message.createdAt)}
                            </time>
                          </MessageFooter>
                        </MessageContent>
                      </Message>
                    </MessageScrollerItem>
                  );
                })
              )}
            </MessageScrollerContent>
          </MessageScrollerViewport>
          <MessageScrollerButton />
        </MessageScroller>
      </MessageScrollerProvider>

      <form
        onSubmit={sendMessage}
        className={`flex items-center gap-2 ${routeLabel ? "mx-2 mb-2 lg:mx-5 lg:mb-5 w-auto rounded-2xl border border-border bg-muted/70 p-2 focus-within:ring-1 focus-within:ring-ride-accent" : "w-full"}`}
      >
        <Input
          aria-label="Message"
          autoComplete="off"
          className={`min-w-0 flex-1 ${routeLabel ? "border-none bg-transparent shadow-none focus-visible:ring-0 dark:bg-transparent" : ""}`}
          disabled={connection !== "joined"}
          maxLength={1000}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={
            connection === "joined"
              ? "Type a message..."
              : "Join the ride chat to message"
          }
          value={draft}
        />
        <Button
          type="submit"
          aria-label="Send"
          className={
            routeLabel
              ? "size-9 rounded-xl bg-linear-to-br from-ride-gradient-via to-ride-gradient-to p-0 text-ride-accent-foreground"
              : undefined
          }
          disabled={connection !== "joined" || !draft.trim()}
        >
          <span className={routeLabel ? "hidden" : undefined}>Send</span>
          {routeLabel && <SendHorizontal className="size-4" />}
        </Button>
      </form>
    </section>
  );
}

function sameGroup(a: ChatMessage | undefined, b: ChatMessage | undefined) {
  if (!a || !b || a.senderId !== b.senderId) return false;
  const first = new Date(a.createdAt);
  const last = new Date(b.createdAt);
  return (
    isSameLocalDate(first, last) && last.getTime() - first.getTime() < 5 * 60000
  );
}

function formatMessageTime(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  return new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function formatMessageDate(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);

  if (isSameLocalDate(date, today)) return "Today";
  if (isSameLocalDate(date, yesterday)) return "Yesterday";

  return new Intl.DateTimeFormat(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: date.getFullYear() === today.getFullYear() ? undefined : "numeric",
  }).format(date);
}

function isSameLocalDate(first: Date, second: Date) {
  if (Number.isNaN(first.getTime()) || Number.isNaN(second.getTime())) {
    return false;
  }

  return (
    first.getFullYear() === second.getFullYear() &&
    first.getMonth() === second.getMonth() &&
    first.getDate() === second.getDate()
  );
}

function mergeMessages(
  current: ChatMessage[],
  incoming: ChatMessage[],
): ChatMessage[] {
  const messagesById = new Map<string, ChatMessage>();

  for (const message of [...current, ...incoming]) {
    messagesById.set(message.id, message);
  }

  return [...messagesById.values()].sort(
    (first, second) =>
      new Date(first.createdAt).getTime() -
      new Date(second.createdAt).getTime(),
  );
}
