"use client";

import { useRef, useState, type FormEvent } from "react";
import Markdown from "react-markdown";
import { History as HistoryIcon, MessageCircle, Plus, Send } from "lucide-react";
import { Badge, Button, Dialog, EmptyState, FormField, Notice, fieldClass } from "@/components/ui/primitives";
import {
  generationErrors, tutorActions, type ContextChoice, type Conversation, type ConversationList,
  type GenerationErrorCode, type History, type TutorAction, type TutorContext, type TutorMessage,
} from "./model";

const endpoint = "/api/ai-tutor/conversations";
const activeElements = ["h1", "h2", "h3", "h4", "h5", "h6", "p", "strong", "em", "ul", "ol", "li", "blockquote", "pre", "code", "hr", "br"];
const formatter = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });

class TutorRequestError extends Error {
  constructor(message: string, readonly code: string) { super(message); }
}

async function api<T>(path: string, method = "GET", body?: unknown) {
  const response = await fetch(path, {
    method, cache: "no-store", credentials: "same-origin",
    ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  if (response.status === 204) return undefined as T;
  const result = await response.json();
  if (!response.ok) throw new TutorRequestError(
    result.error?.message ?? "The Tutor could not complete the request.", result.error?.code ?? "tutor_unavailable",
  );
  return result.data as T;
}

function Message({ message }: { message: TutorMessage }) {
  const code = message.errorCode as GenerationErrorCode | null;
  return <li className={"min-w-0 rounded-xl border border-line px-4 py-3 " + (message.role === "user" ? "bg-subtle" : "bg-surface")}>
    <div className="mb-2 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
      <span className="font-semibold">{message.role === "user" ? "You" : "AI Tutor"}</span>
      <time className="text-xs text-muted" dateTime={message.createdAt}>{formatter.format(new Date(message.createdAt))}</time>
      {message.role === "assistant" && <Badge tone="info">
        {message.contextUsed === "weak" ? "Subject and revision guidance" : message.contextUsed === "subject" ? "Registered subject" : "General"}
      </Badge>}
    </div>
    {message.content && (message.role === "user"
      ? <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{message.content}</p>
      : <div className="space-y-3 leading-relaxed [overflow-wrap:anywhere] [&_blockquote]:border-s-2 [&_blockquote]:border-line [&_blockquote]:ps-3 [&_code]:rounded [&_code]:bg-subtle [&_code]:px-1 [&_h1]:text-lg [&_h2]:text-lg [&_h3]:font-semibold [&_h4]:font-semibold [&_h5]:font-semibold [&_h6]:font-semibold [&_ol]:list-decimal [&_ol]:ps-5 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:bg-subtle [&_pre]:p-3 [&_ul]:list-disc [&_ul]:ps-5">
        <Markdown skipHtml allowedElements={activeElements} unwrapDisallowed
          components={{ h1: "h3", h2: "h3", h3: "h4" }}>{message.content}</Markdown>
      </div>)}
    {message.status === "pending" && <p className="text-sm text-muted">Waiting for Gemini.</p>}
    {(message.status === "failed" || message.status === "blocked") && <p className="text-sm text-muted">
      {code && Object.hasOwn(generationErrors, code) ? generationErrors[code][1] : "The Tutor could not complete this request."}
    </p>}
  </li>;
}

export function StudentTutor({ initialList, context, inputCharacters }: {
  initialList: ConversationList; context: TutorContext; inputCharacters: number;
}) {
  const [list, setList] = useState(initialList);
  const [chat, setChat] = useState<History | null>(null);
  const [question, setQuestion] = useState("");
  const [action, setAction] = useState<TutorAction>("ask");
  const [subjectId, setSubjectId] = useState("");
  const [includeWeakArea, setIncludeWeakArea] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const running = useRef(false);
  const composer = useRef<HTMLTextAreaElement>(null);
  const historyDialog = useRef<HTMLDialogElement>(null);
  const managementDialog = useRef<HTMLDialogElement>(null);
  const [management, setManagement] = useState<"rename" | "delete">("rename");
  const [title, setTitle] = useState("");
  const retryId = useRef<{ snapshot: string; id: string } | null>(null);
  const createId = useRef<string | null>(null);
  const selectedSubject = context.subjects.find((item) => item.registrationId === subjectId);
  const pending = chat?.messages.some(({ status }) => status === "pending");
  const canSend = !busy && !pending && !!question.trim() && [...question].length <= inputCharacters;

  async function perform(label: string, task: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setBusy(label);
    setError("");
    setNotice("");
    try {
      await task();
    } catch (failure) {
      setError(failure instanceof TutorRequestError ? failure.message : "The Tutor connection was interrupted. Check the conversation and try again.");
    } finally {
      setBusy("");
      running.current = false;
    }
  }

  async function openConversation(id: string) {
    await perform("Loading conversation…", async () => {
      setChat(await api<History>(endpoint + "/" + id));
      setQuestion("");
      setAction("ask");
      setSubjectId("");
      setIncludeWeakArea(false);
      retryId.current = null;
      historyDialog.current?.close();
      composer.current?.focus();
    });
  }

  async function newConversation() {
    await perform("Creating conversation…", async () => {
      createId.current ??= crypto.randomUUID();
      const conversation = await api<Conversation>(endpoint, "POST", { requestId: createId.current });
      createId.current = null;
      setChat({ conversation, messages: [], nextCursor: null });
      setQuestion("");
      setAction("ask");
      setSubjectId("");
      setIncludeWeakArea(false);
      retryId.current = null;
      historyDialog.current?.close();
      composer.current?.focus();
      setList(await api<ConversationList>(endpoint));
    });
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSend) return;
    await perform("Waiting for Gemini…", async () => {
      let id = chat?.conversation.id;
      if (!id) {
        createId.current ??= crypto.randomUUID();
        const conversation = await api<Conversation>(endpoint, "POST", { requestId: createId.current });
        createId.current = null;
        id = conversation.id;
        setChat({ conversation, messages: [], nextCursor: null });
      }
      const choice: ContextChoice = selectedSubject
        ? { mode: "subject", registrationId: selectedSubject.registrationId, includeWeakArea }
        : { mode: "general" };
      setSubjectId("");
      setIncludeWeakArea(false);
      const payload = { text: question, action, context: choice };
      const snapshot = JSON.stringify({ id, payload });
      const requestId = retryId.current?.snapshot === snapshot ? retryId.current.id : crypto.randomUUID();
      retryId.current = { snapshot, id: requestId };
      try {
        await api(endpoint + "/" + id + "/messages", "POST", { ...payload, requestId });
        retryId.current = null;
        setQuestion("");
        setNotice("Conversation updated.");
      } catch (failure) {
        if (failure instanceof TutorRequestError && failure.code !== "tutor_unavailable") retryId.current = null;
        throw failure;
      } finally {
        // Preserve the original generation result if an immediate history refresh also fails.
        try {
          setChat(await api<History>(endpoint + "/" + id));
          setList(await api<ConversationList>(endpoint));
        } catch {
          setNotice("Use Check status to refresh this conversation.");
        }
      }
    });
  }

  function openManagement(kind: "rename" | "delete") {
    if (!chat) return;
    setManagement(kind);
    setTitle(chat.conversation.title);
    managementDialog.current?.showModal();
  }

  async function manage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!chat) return;
    await perform(management === "delete" ? "Deleting conversation…" : "Renaming conversation…", async () => {
      const path = endpoint + "/" + chat.conversation.id;
      if (management === "delete") {
        await api(path, "DELETE");
        setChat(null);
        setQuestion("");
        setSubjectId("");
        setIncludeWeakArea(false);
        retryId.current = null;
        setNotice("Conversation deleted.");
      } else {
        const conversation = await api<Conversation>(path, "PATCH", { title });
        setChat({ ...chat, conversation });
        setNotice("Conversation renamed.");
      }
      managementDialog.current?.close();
      setList(await api<ConversationList>(endpoint));
      composer.current?.focus();
    });
  }

  function conversationList() {
    return <>
      <Button className="w-full justify-center" onClick={newConversation} disabled={!!busy}><Plus size={16} aria-hidden="true" />New conversation</Button>
      {list.items.length ? (
        <ul className="space-y-1" aria-label="Saved conversations">
          {list.items.map((item) => <li key={item.id}>
            <button type="button" onClick={() => openConversation(item.id)} disabled={!!busy}
              aria-current={item.id === chat?.conversation.id ? "true" : undefined}
              className={"w-full rounded-lg px-3 py-2 text-start text-sm [overflow-wrap:anywhere] hover:bg-subtle " +
                (item.id === chat?.conversation.id ? "bg-selected font-semibold text-link" : "text-ink")}>{item.title}</button>
          </li>)}
        </ul>
      ) : <p className="text-sm text-muted">Your saved conversations will appear here.</p>}
      {list.nextCursor && <Button onClick={() => perform("Loading conversations…", async () => {
        const older = await api<ConversationList>(endpoint + "?cursor=" + list.nextCursor);
        setList({ items: [...list.items, ...older.items.filter((item) => !list.items.some(({ id }) => id === item.id))], nextCursor: older.nextCursor });
      })} disabled={!!busy}>More conversations</Button>}
    </>;
  }

  return <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(12rem,16rem)_minmax(0,1fr)]">
    <aside aria-label="Conversation history" className="ui-card hidden min-w-0 space-y-3 self-start lg:block">{conversationList()}</aside>
    <section aria-label="Tutor conversation" className="ui-card min-w-0 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
        <h2 className="flex min-w-0 items-center gap-2 text-lg font-semibold [overflow-wrap:anywhere]">
          <MessageCircle aria-hidden="true" size={19} className="shrink-0 text-link" />{chat?.conversation.title ?? "New conversation"}
        </h2>
        <div className="flex flex-wrap gap-2">
          <Button className="lg:hidden" onClick={() => historyDialog.current?.showModal()}><HistoryIcon size={16} aria-hidden="true" />History</Button>
          {chat && <>
            <Button variant="quiet" disabled={!!busy} onClick={() => openManagement("rename")}>Rename</Button>
            <Button variant="quiet" disabled={!!busy} onClick={() => openManagement("delete")}>Delete</Button>
          </>}
        </div>
      </div>
      {chat?.nextCursor && <Button disabled={!!busy} onClick={() => perform("Loading older messages…", async () => {
        const older = await api<History>(endpoint + "/" + chat.conversation.id + "?cursor=" + chat.nextCursor);
        setChat({ ...older, messages: [...older.messages, ...chat.messages] });
      })}>Older messages</Button>}
      {chat?.messages.length ? <ol aria-label="Messages" className="space-y-3">{chat.messages.map((message) => <Message key={message.id} message={message} />)}</ol>
        : <EmptyState>Choose an academic action or ask a question to get started.</EmptyState>}
      <p role="status" className="min-h-5 text-sm text-muted">{busy || notice}</p>
      {error && <Notice tone="danger">{error}</Notice>}
      {chat && (pending || error || notice === "Use Check status to refresh this conversation.") &&
        <Button disabled={!!busy} onClick={() => perform("Checking conversation…", async () => {
          setChat(await api<History>(endpoint + "/" + chat.conversation.id));
        })}>Check status</Button>}
      <form onSubmit={send} className="space-y-3 border-t border-line pt-4">
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Academic action</legend>
          <div className="flex flex-wrap gap-2">
            {(Object.entries(tutorActions) as [TutorAction, string][]).map(([key, label]) =>
              <Button key={key} variant={action === key ? "primary" : "secondary"} aria-pressed={action === key}
                onClick={() => { setAction(key); composer.current?.focus(); }} disabled={!!busy}>{label}</Button>)}
          </div>
        </fieldset>
        <FormField label="Academic question">
          <textarea ref={composer} className={fieldClass + " min-h-28 w-full resize-y"}
            value={question} onChange={(event) => setQuestion(event.target.value)} rows={4}
            readOnly={!!busy} aria-describedby="tutor-privacy" required />
        </FormField>
        {context.enabled && context.subjects.length > 0 && <fieldset className="space-y-2 rounded-lg border border-line p-3" disabled={!!busy}>
          <legend className="px-1 text-sm font-medium">Academic context for this send</legend>
          <FormField label="Context">
            <select className={fieldClass + " w-full"} value={subjectId} onChange={(event) => {
              setSubjectId(event.target.value);
              setIncludeWeakArea(false);
            }}>
              <option value="">General tutoring</option>
              {context.subjects.map((item) => <option key={item.registrationId} value={item.registrationId}>
                {item.subject} (semester {item.semester})
              </option>)}
            </select>
          </FormField>
          {selectedSubject && <label className="flex items-start gap-2 text-sm">
            <input className="mt-1" type="checkbox" checked={includeWeakArea} onChange={(event) => setIncludeWeakArea(event.target.checked)} />
            Include weak-area guidance when available
          </label>}
          {selectedSubject && <p className="text-sm text-muted">
            {includeWeakArea && selectedSubject.guidance === "unavailable" ? "Weak-area evidence is unavailable. This request will use General tutoring."
              : "Gemini will receive the selected subject and semester." +
              (includeWeakArea && selectedSubject.guidance === "weak" ? " A foundational revision hint will also be included." : "")}
          </p>}
        </fieldset>}
        <p id="tutor-privacy" className="text-xs leading-relaxed text-muted">
          Google Gemini processes your question and eligible recent messages. Use non-personal academic prompts and leave out names, contact details and private records.
        </p>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-muted">{[...question].length} of {inputCharacters.toLocaleString("en-IN")} characters</span>
          <Button type="submit" variant="primary" disabled={!canSend}><Send size={16} aria-hidden="true" />Send</Button>
        </div>
      </form>
    </section>
    <Dialog ref={historyDialog} aria-labelledby="tutor-history-title">
      <div className="space-y-3 p-5">
        <h2 id="tutor-history-title" className="text-lg font-semibold">Conversation history</h2>
        {conversationList()}
        {error && <Notice tone="danger">{error}</Notice>}
        <Button onClick={() => historyDialog.current?.close()}>Close history</Button>
      </div>
    </Dialog>
    <Dialog ref={managementDialog} aria-labelledby="tutor-manage-title">
      <form onSubmit={manage} className="space-y-3 p-5">
        <h2 id="tutor-manage-title" className="text-lg font-semibold">{management === "delete" ? "Delete conversation" : "Rename conversation"}</h2>
        {management === "delete" ? <p className="text-sm text-muted">This permanently removes the local conversation and its messages.</p>
          : <FormField label="Conversation title"><input className={fieldClass + " w-full"} value={title}
            onChange={(event) => setTitle(event.target.value)} maxLength={80} required /></FormField>}
        {error && <Notice tone="danger">{error}</Notice>}
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => managementDialog.current?.close()}>Cancel</Button>
          <Button type="submit" variant={management === "delete" ? "danger" : "primary"} disabled={!!busy}>
            {management === "delete" ? "Delete conversation" : "Save title"}
          </Button>
        </div>
      </form>
    </Dialog>
  </div>;
}
