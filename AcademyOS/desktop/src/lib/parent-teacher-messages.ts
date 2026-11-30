export const messageLengthLimit = 2000;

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
