export const messageLengthLimit = 2000;

export const replyDays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
export type ReplyDay = (typeof replyDays)[number];

export type ParentTeacherReplyHours = {
  days: ReplyDay[];
  startsAt: string;
  endsAt: string;
};

export type ParentTeacherReplySchedule = ParentTeacherReplyHours & { timezone: string };

const replyTime = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

export function readParentTeacherReplyHours(value: unknown): ParentTeacherReplyHours | null {
  if (!value || typeof value !== 'object' || Object.keys(value).length !== 3) return null;
  const { days, startsAt, endsAt } = value as Record<string, unknown>;
  if (!Array.isArray(days) || !days.length || days.length > replyDays.length ||
      typeof startsAt !== 'string' || typeof endsAt !== 'string' ||
      !replyTime.test(startsAt) || !replyTime.test(endsAt) || startsAt >= endsAt) return null;
  const orderedDays = replyDays.filter(day => days.includes(day));
  return orderedDays.length === days.length ? { days: orderedDays, startsAt, endsAt } : null;
}

export function replyHoursLabel({ days, startsAt, endsAt }: ParentTeacherReplyHours) {
  const first = replyDays.indexOf(days[0]);
  const last = replyDays.indexOf(days[days.length-1]);
  const dayLabel = days.length > 2 && last-first+1 === days.length ? days[0]+'–'+days[days.length-1] : days.join(', ');
  return dayLabel+', '+startsAt+'–'+endsAt;
}

export type ParentTeacherContact = {
  classId: string;
  className: string;
  studentName: string;
  linkId: string;
  participant: string;
  hasThread: boolean;
  lastMessageAt: string | null;
  unread: number;
};

export type ParentTeacherInbox = {
  unread: number;
  contacts: ParentTeacherContact[];
  hasMore: boolean;
};

export type ParentTeacherMessage = {
  sequence: number;
  mine: boolean;
  text: string;
  sentAt: string;
};

export type ParentTeacherThread = {
  messages: ParentTeacherMessage[];
  hasOlder: boolean;
  readThrough: number;
  latestIncoming: number;
  replyHours?: ParentTeacherReplySchedule | null;
};

export const parentTeacherTemplates = {
  teacher: [
    { label: 'Attendance follow-up', text: 'I wanted to check in about your child’s recent attendance. Is there anything the school can do to help?' },
    { label: 'Learning update', text: 'I’d like to share an update on your child’s progress in class.' },
    { label: 'Request a meeting', text: 'Could we arrange a time to discuss your child’s progress? Please let me know what works for you.' },
  ],
  guardian: [
    { label: 'Attendance update', text: 'I’m writing to let you know about my child’s attendance.' },
    { label: 'Ask about progress', text: 'Could you share how my child is doing in class and how we can support their learning at home?' },
    { label: 'Request a meeting', text: 'I’d like to arrange a time to talk about my child. Could you share your availability?' },
  ],
} as const;
