'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  messageLengthLimit, parentTeacherTemplates, replyHoursLabel, type ParentTeacherContact,
  type ParentTeacherInbox, type ParentTeacherMessage, type ParentTeacherThread,
} from '@/features/communications/lib/parent-teacher-messages';
import { createPrivateMessageTranslator,type PrivateMessageTranslator } from '@/features/communications/lib/private-message-translation';
import { DashIcon as Icon } from '@/shared/ui/dashboard-icons';
import { ParentTeacherMessageText } from './parent-teacher-message-text';
import { academicRequest, useAcademicResource } from '@/shared/hooks/use-academic-resource';
import './parent-teacher-messaging.css';
import { AppLoading } from '@/shared/ui/workspace-data';

type Viewer = { workspaceId: string; link?: never } | { link: string; workspaceId?: never };
type PanelProps = Viewer & { classId?: string };

const timestamp = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

function messageScope({ link, workspaceId }: Viewer) {
  const identity: Record<string, string> = link ? { link } : { workspaceId: workspaceId! };
  return { endpoint: link ? '/api/family/messages' : '/api/teacher/messages', identity };
}

function useVisibleMessageRefresh(reload: () => void) {
  useEffect(() => {
    let lastRefresh = performance.now();
    function refresh() {
      if (document.visibilityState !== 'visible' || performance.now() - lastRefresh < 1000) return;
      lastRefresh = performance.now();
      reload();
    }
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    const timer = window.setInterval(refresh, 45000);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [reload]);
}

function ReadCount({ count }: { count: number | undefined }) {
  return count === undefined ? null : <span className={'ptm-message-count'+(count ? ' has-unread' : '')}
    aria-live="polite">{count} unread</span>;
}

export function ParentTeacherMessageSummary({ workspaceId, children }: { workspaceId: string; children: ReactNode }) {
  const { endpoint, identity } = messageScope({ workspaceId });
  const inbox = useAcademicResource<ParentTeacherInbox>(endpoint+'?'+new URLSearchParams({ ...identity, summary: '1' }),true);
  useVisibleMessageRefresh(inbox.reload);
  return <section className="ptm-messages ptm-message-summary" aria-labelledby="parent-teacher-message-summary">
    <div>
      <h2 id="parent-teacher-message-summary">Parent messages</h2>
      <ReadCount count={inbox.data?.unread}/>
      {inbox.loading && !inbox.data && <span className="ptm-message-muted" role="status">Checking messages…</span>}
      {inbox.error && <button type="button" className="text-button" onClick={inbox.reload}>Retry unread count</button>}
    </div>
    {children}
  </section>;
}

export function ParentTeacherMessaging({ classId, ...viewer }: PanelProps) {
  const guardian = Boolean(viewer.link);
  const { endpoint, identity } = messageScope(viewer);
  const [search, setSearch] = useState('');
  const [draftSearch, setDraftSearch] = useState('');
  const [page, setPage] = useState(0);
  const [active, setActive] = useState<ParentTeacherContact>();
  const [status, setStatus] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const selectedButton = useRef<HTMLButtonElement>(null);
  const params = new URLSearchParams({ ...identity, page: String(page) });
  if (classId) params.set('classId',classId);
  if (search) params.set('search',search);
  const inbox = useAcademicResource<ParentTeacherInbox>(endpoint+'?'+params,true);
  useVisibleMessageRefresh(inbox.reload);

  function show(contact: ParentTeacherContact, button: HTMLButtonElement) {
    selectedButton.current = button;
    setStatus('');
    setActive(contact);
    requestAnimationFrame(() => heading.current?.focus());
  }

  function back() {
    setActive(undefined);
    requestAnimationFrame(() => {
      const target = selectedButton.current;
      if (target?.isConnected) target.focus();
      else document.getElementById('parent-teacher-messages-title')?.focus();
    });
  }

  function sendSucceeded() {
    inbox.reload();
    setStatus('Message sent.');
  }

  return <section className="ptm-messages" id="parent-teacher-messages" aria-labelledby="parent-teacher-messages-title">
    <header className="ptm-message-heading">
      <h2 id="parent-teacher-messages-title" tabIndex={-1}>{guardian?'Messages':classId?'Parent communication log':'Parent messages'}</h2>
      <ReadCount count={inbox.data?.unread}/>
    </header>
    <div className="ptm-message-layout" data-conversation={active ? 'open' : 'closed'}>
      <div className="ptm-message-inbox">
        {!guardian && <form className="ptm-message-search" onSubmit={event => {
          event.preventDefault();
          setSearch(draftSearch.trim());
          setPage(0);
        }}>
          <label>
            <span>Find a student or guardian</span>
            <input type="search" value={draftSearch} onChange={event => setDraftSearch(event.target.value)} maxLength={100} placeholder="Student name, guardian name or email"/>
          </label>
          <button type="submit" className="button">Search</button>
        </form>}
        {inbox.error && <p role="alert" className="error">{inbox.error}{' '}
          <button type="button" className="text-button" onClick={inbox.reload}>Try again</button>
        </p>}
        {inbox.loading && !inbox.data && <AppLoading label="Loading conversations…"/>}
        {inbox.data && <>{inbox.data.contacts.length ? <ul className="ptm-message-contacts" aria-label="Conversations">
          {inbox.data.contacts.map(contact => {
            const selected = active?.linkId===contact.linkId && active.classId===contact.classId;
            return <li key={contact.classId+'-'+contact.linkId}>
              <button type="button" className="ptm-message-contact" aria-current={selected || undefined}
                onClick={event => show(contact,event.currentTarget)}>
                <span>
                  <strong>{guardian ? contact.participant || 'Class teacher' : contact.studentName}</strong>
                  <span>{guardian ? contact.className : contact.participant}{!guardian && !classId ? ' · '+contact.className : ''}</span>
                  <small data-new={!contact.lastMessageAt || undefined}>{contact.lastMessageAt ? 'Last message '+timestamp.format(new Date(contact.lastMessageAt)) : 'No messages yet · Start a conversation'}</small>
                </span>
                {contact.unread>0 && <span className="ptm-message-count has-unread">{contact.unread} unread</span>}
              </button>
            </li>;
          })}
        </ul> : <p className="ptm-message-muted">{search ? 'No students or guardians match your search.' : guardian
          ? 'Your class teacher will appear here when your school links their account.'
          : 'Conversations become available when parents accept access to a student in your class.'}</p>}
        {(page>0 || inbox.data.hasMore) && <nav className="ptm-message-actions" aria-label="Conversation pages">
          <button type="button" className="button" disabled={page===0 || inbox.loading} onClick={() => setPage(page-1)}>Previous</button>
          <span>Page {page+1}</span>
          <button type="button" className="button" disabled={!inbox.data.hasMore || page>=10000 || inbox.loading} onClick={() => setPage(page+1)}>Next</button>
        </nav>}</>}
      </div>
      {active && <MessageConversation key={active.classId+'-'+active.linkId} guardian={guardian} contact={active}
        heading={heading} endpoint={endpoint} identity={identity} onClose={back} onRead={inbox.reload} onSent={sendSucceeded}/>}
    </div>
    <p className="ptm-message-status" role="status">{status}</p>
  </section>;
}

type ConversationProps = {
  guardian: boolean;
  contact: ParentTeacherContact;
  heading: React.RefObject<HTMLHeadingElement | null>;
  endpoint: string;
  identity: Record<string,string>;
  onClose: () => void;
  onRead: () => void;
  onSent: () => void;
};

function MessageConversation({ guardian, contact, heading, endpoint, identity, onClose, onRead, onSent }: ConversationProps) {
  const params = { ...identity, classId: contact.classId, contact: contact.linkId };
  const url = endpoint+'?'+new URLSearchParams(params);
  const thread = useAcademicResource<ParentTeacherThread>(url,true);
  const messageId = useId();
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [previousMessages, setPreviousMessages] = useState<ParentTeacherMessage[]>([]);
  const [olderAvailable, setOlderAvailable] = useState<boolean>();
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [readError, setReadError] = useState(false);
  const [readAttempt, setReadAttempt] = useState(0);
  const acknowledged = useRef(0);
  const appliedRequest = useRef<{ body: string; id: string }>(null);
  const messageList = useRef<HTMLDivElement>(null);
  const translator = useRef<PrivateMessageTranslator>(null);
  const followNewest = useRef(true);
  const olderScroll = useRef<{ offset: number; height: number }>(null);
  const latest = thread.data?.messages ?? [];
  const incoming = thread.data?.latestIncoming ?? 0;
  const lastSequence = latest.at(-1)?.sequence;
  const alreadyRead = thread.data?.readThrough ?? 0;
  const messages = [...previousMessages.filter(message => !latest.length || message.sequence < latest[0].sequence),...latest];
  useVisibleMessageRefresh(thread.reload);

  useEffect(() => () => {
    translator.current?.close();
    translator.current = null;
  }, []);

  function translateMessage(...args: Parameters<PrivateMessageTranslator['translate']>) {
    translator.current ??= createPrivateMessageTranslator();
    return translator.current.translate(...args);
  }

  useEffect(() => {
    if (!incoming || incoming <= alreadyRead || incoming <= acknowledged.current) return;
    const controller = new AbortController();
    acknowledged.current = incoming;
    academicRequest(endpoint,{
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...Object.fromEntries(new URL(url,window.location.origin).searchParams), action: 'read', through: incoming }),
      signal: AbortSignal.any([controller.signal,AbortSignal.timeout(12000)]),
    }).then(() => {
      if (!controller.signal.aborted) {
        setReadError(false);
        onRead();
      }
    }).catch(() => {
      if (!controller.signal.aborted) {
        acknowledged.current = Math.min(acknowledged.current,alreadyRead);
        setReadError(true);
      }
    });
    return () => {
      controller.abort();
      if (acknowledged.current === incoming) acknowledged.current = alreadyRead;
    };
  }, [alreadyRead, endpoint, incoming, onRead, readAttempt, url]);

  useEffect(() => {
    const newest = thread.data?.messages;
    if (!newest?.length) return;
    setPreviousMessages(previous => [...previous.filter(message => message.sequence < newest[0].sequence),...newest]);
  }, [thread.data]);

  useLayoutEffect(() => {
    const list = messageList.current;
    if (!list) return;
    if (olderScroll.current) {
      list.scrollTop = olderScroll.current.offset + list.scrollHeight - olderScroll.current.height;
      olderScroll.current = null;
    } else if (followNewest.current) list.scrollTop = list.scrollHeight;
  }, [lastSequence,previousMessages]);

  async function loadOlder() {
    if (!messages.length || loadingOlder) return;
    setError('');
    setLoadingOlder(true);
    try {
      const page = await academicRequest<ParentTeacherThread>(url+'&before='+messages[0].sequence,{
        signal: AbortSignal.timeout(12000),
      });
      if (messageList.current) olderScroll.current = { offset: messageList.current.scrollTop, height: messageList.current.scrollHeight };
      const lastOlder = page.messages.at(-1)?.sequence;
      if (lastOlder !== undefined) {
        setPreviousMessages(previous => [...page.messages,...previous.filter(message => message.sequence > lastOlder)]);
      }
      setOlderAvailable(page.hasOlder);
    } catch (caught) {
      setError(caught instanceof Error && caught.name!=='TimeoutError' ? caught.message : 'Older messages could not be loaded.');
    } finally {
      setLoadingOlder(false);
    }
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = body.trim();
    if (!text || sending) return;
    if (appliedRequest.current?.body !== text) appliedRequest.current = {body:text,id:crypto.randomUUID()};
    setSending(true);
    setError('');
    try {
      await academicRequest(endpoint,{
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(12000),
        body: JSON.stringify({ ...params, action:'send',requestId:appliedRequest.current.id,text }),
      });
      appliedRequest.current = null;
      setBody('');
      followNewest.current = true;
      thread.reload();
      onSent();
    } catch (caught) {
      setError(caught instanceof Error && caught.name!=='TimeoutError' ? caught.message : 'Sending timed out. Try again.');
    } finally {
      setSending(false);
    }
  }

  return <section className="ptm-message-conversation" aria-labelledby="ptm-message-conversation-title">
    <header className="ptm-message-heading">
      <div>
        <h3 id="ptm-message-conversation-title" ref={heading} tabIndex={-1}>
          {guardian ? contact.participant || 'Class teacher' : contact.studentName}
        </h3>
        <p>{guardian ? contact.studentName+' · '+contact.className : contact.participant+' · '+contact.className}</p>
      </div>
      <button type="button" className="button" onClick={onClose} disabled={sending}>Close conversation</button>
    </header>
    {thread.loading && !thread.data && <p role="status">Loading messages…</p>}
    {thread.error && <p className="error" role="alert">{thread.error}{' '}
      <button type="button" className="text-button" onClick={thread.reload}>Try again</button>
    </p>}
    {thread.data && <>
      {thread.data.replyHours && <div className="ptm-reply-hours">
        <Icon name="clock" size={16} aria-hidden="true"/>
        <div>
          <strong>Teacher reply hours</strong>
          <p>{replyHoursLabel(thread.data.replyHours)} ({thread.data.replyHours.timezone.replaceAll('_',' ')})</p>
          {guardian && <p>You can send messages anytime.</p>}
        </div>
      </div>}
      {messages.length > 0 ? <>
        {(olderAvailable ?? thread.data.hasOlder) && <button type="button" className="button ptm-message-older"
          disabled={loadingOlder} onClick={() => void loadOlder()}>{loadingOlder?'Loading…':'Load earlier messages'}</button>}
        <div ref={messageList} className="ptm-message-history" tabIndex={0} aria-label="Message history"
          onScroll={event => {
            const area = event.currentTarget;
            followNewest.current = area.scrollHeight-area.clientHeight-area.scrollTop < 48;
          }}>
          <ol>{messages.map(message => <li key={message.sequence} className={message.mine?'is-mine':undefined}>
            <div className="ptm-message-meta">
              <strong>{message.mine?'You':guardian?contact.participant || 'Class teacher':'Parent'}</strong>
              <time dateTime={message.sentAt}>{timestamp.format(new Date(message.sentAt))}</time>
            </div>
            <ParentTeacherMessageText text={message.text} translate={translateMessage}/>
          </li>)}</ol>
        </div>
      </> : <p className="ptm-message-muted">Write the first message in this conversation.</p>}
      {readError && <p role="alert">The unread count could not be updated.{' '}
        <button type="button" className="text-button" onClick={() => setReadAttempt(attempt => attempt+1)}>Try again</button>
      </p>}
      <form className="ptm-message-composer" onSubmit={send}>
        <label>
          <span>Use a template</span>
          <select value="" disabled={sending} onChange={event => {
            const template = parentTeacherTemplates[guardian?'guardian':'teacher'].find(item => item.label===event.target.value);
            if (!template) return;
            const next = (body.trim() ? body.trimEnd()+'\n\n' : '')+template.text;
            if (next.length > messageLengthLimit) { setError('The template would exceed the message limit.'); return; }
            setError('');
            setBody(next);
          }}>
            <option value="">Choose a template</option>
            {parentTeacherTemplates[guardian?'guardian':'teacher'].map(template => <option key={template.label}>{template.label}</option>)}
          </select>
        </label>
        <div className="ptm-message-field">
          <label htmlFor={messageId}>Message</label>
          <textarea id={messageId} rows={3} value={body} onChange={event => setBody(event.target.value)} maxLength={messageLengthLimit}
            disabled={sending} required/>
        </div>
        <div className="ptm-message-actions">
          <button className="button primary" type="submit" disabled={sending || !body.trim()}>
            <Icon name="chat" size={16}/>{sending?'Sending…':'Send message'}
          </button>
          <span className="ptm-message-muted">{body.length} / {messageLengthLimit}</span>
        </div>
      </form>
    </>}
    {error && <p className="error" role="alert">{error}</p>}
  </section>;
}
