'use client';

import type { RefObject } from 'react';
import { Modal } from './ui';

export function WorkspaceActivityPopup({ activity, anchor, onClose }: {
  activity: { id: string; text: string }[];
  anchor: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
}) {
  return (
    <Modal title="Notifications" eyebrow="" dialogId="workspace-activity-popup"
      className="workspace-notification-panel workspace-floating-panel" anchor={anchor} returnFocus={anchor} workspaceMotion onClose={onClose}>
      <div className="modal-body">
        <p>Your latest school workspace updates</p>
        {activity.length ? (
          <ul className="workspace-notification-list">
            {activity.map((item, index) => (
              <li key={item.id}>
                <span>{item.text}</span><small>{index === 0 ? 'Latest workspace update' : 'School activity'}</small>
              </li>
            ))}
          </ul>
        ) : <p>No school activity yet.</p>}
      </div>
    </Modal>
  );
}
