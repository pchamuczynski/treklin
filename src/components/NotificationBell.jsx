import { useEffect, useId, useRef, useState } from 'react';
import { getLocale, translate, translateText } from '../i18n/translate';
import { useI18n } from '../i18n/useI18n';
import {
  COMMUNITY_CHANGED,
  acceptFriend,
  dismissEvent,
  dismissEvents,
  listEvents,
  listFriendships,
  notifyCommunityChanged,
  rejectFriend,
} from '../services/community/communityService';
import { useAuth } from '../state/contexts';
import './NotificationBell.css';

const initials = (name) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');

const eventCopy = (event) => {
  if (event.type === 'friend_accepted') {
    return { title: translate('notifications.acceptedTitle'), body: translate('notifications.acceptedBody', { name: event.actor.name }) };
  }
  return { title: translate('notifications.followerTitle'), body: translate('notifications.followerBody', { name: event.actor.name }) };
};

const seenKey = (userId) => `mapRunner:v2:${userId}:notifications-seen-at`;

const formatWhen = (iso) => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(getLocale(), {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
};

const NotificationBell = () => {
  const { t } = useI18n();
  const { user, status, accountsAvailable } = useAuth();
  const [events, setEvents] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [open, setOpen] = useState(false);
  const [seenAt, setSeenAt] = useState('');
  const [error, setError] = useState('');
  const [pendingId, setPendingId] = useState(null);
  const rootRef = useRef(null);
  const panelId = useId();

  const signedIn = accountsAvailable && status === 'ready' && user && !user.isGuest;

  useEffect(() => {
    if (!signedIn) return;
    setSeenAt(localStorage.getItem(seenKey(user.id)) || '');
  }, [signedIn, user.id]);

  useEffect(() => {
    if (!signedIn) return undefined;
    const controller = new AbortController();
    const load = () => {
      Promise.all([listEvents({ signal: controller.signal }), listFriendships({ signal: controller.signal })])
        .then(([eventData, friendData]) => {
          if (controller.signal.aborted) return;
          setEvents(eventData.events);
          setInvitations(friendData.received);
        })
        .catch((err) => {
          if (controller.signal.aborted || err?.name === 'AbortError') return;
          setError(err?.message || 'notifications.loadFailed');
        });
    };
    load();
    window.addEventListener(COMMUNITY_CHANGED, load);
    return () => {
      controller.abort();
      window.removeEventListener(COMMUNITY_CHANGED, load);
    };
  }, [signedIn]);

  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    const onKey = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!signedIn) return null;

  const markSeen = () => {
    const stamp = new Date().toISOString();
    localStorage.setItem(seenKey(user.id), stamp);
    setSeenAt(stamp);
  };

  const unseenCount = [...events, ...invitations].filter((item) => item.createdAt > seenAt).length;

  const decide = async (id, action) => {
    setPendingId(id);
    setError('');
    try {
      await action(id);
      notifyCommunityChanged();
    } catch (err) {
      setError(err?.message || 'notifications.inviteFailed');
    } finally {
      setPendingId(null);
    }
  };

  const toggle = () => {
    if (!open) markSeen();
    setOpen((current) => !current);
  };

  const closeOne = async (id) => {
    const previous = events;
    setEvents((current) => current.filter((event) => event.id !== id));
    setError('');
    try {
      await dismissEvent(id);
    } catch (err) {
      setEvents(previous);
      setError(err?.message || 'notifications.dismissFailed');
    }
  };

  const closeAll = async () => {
    const previous = events;
    setEvents([]);
    setError('');
    try {
      await dismissEvents();
    } catch (err) {
      setEvents(previous);
      setError(err?.message || 'notifications.closeFailed');
    }
  };

  return (
    <div className="notification-bell" ref={rootRef}>
      <button
        type="button"
        className={`notification-bell-button${unseenCount > 0 ? ' has-unseen' : ''}`}
        aria-label={unseenCount > 0 ? t('notifications.new', { count: unseenCount }) : t('notifications.label')}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={toggle}
      >
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
          <path
            d="M12 3.2a5.2 5.2 0 0 0-5.2 5.2v2.7c0 .7-.2 1.4-.7 2L4.4 15.2A1.2 1.2 0 0 0 5.4 17h13.2a1.2 1.2 0 0 0 1-1.8l-1.7-2.1c-.5-.6-.7-1.3-.7-2V8.4A5.2 5.2 0 0 0 12 3.2Z"
            fill="currentColor"
          />
          <path d="M9.4 17.6a2.6 2.6 0 0 0 5.2 0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </button>
      {open && (
        <div className="notification-panel" id={panelId} role="region" aria-label={t('notifications.label')}>
          {events.length === 0 && invitations.length === 0 && !error && <p className="notification-empty">{t('notifications.empty')}</p>}
          {error && <p className="notification-error">{translateText(error)}</p>}
          {invitations.length > 0 && (
            <ul className="notification-list">
              {invitations.map((invitation) => (
                <li key={invitation.id} className="notification-item">
                  {invitation.avatarUrl ? (
                    <img className="notification-avatar" src={invitation.avatarUrl} alt="" width={36} height={36} />
                  ) : (
                    <span className="notification-avatar notification-initials" aria-hidden="true">
                      {initials(invitation.name) || '?'}
                    </span>
                  )}
                  <span className="notification-copy">
                    <span className="notification-title">{t('notifications.friendTitle')}</span>
                    <span className="notification-body">{t('notifications.friendBody', { name: invitation.name })}</span>
                    <span className="notification-time">{formatWhen(invitation.createdAt)}</span>
                    <span className="notification-actions">
                      <button
                        type="button"
                        className="btn btn-primary btn-small"
                        disabled={pendingId === invitation.id}
                        onClick={() => decide(invitation.id, acceptFriend)}
                      >
                        {t('community.accept')}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-small"
                        disabled={pendingId === invitation.id}
                        onClick={() => decide(invitation.id, rejectFriend)}
                      >
                        {t('community.reject')}
                      </button>
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
          {events.length > 0 && (
            <ul className="notification-list">
              {events.map((event) => {
                const copy = eventCopy(event);
                return (
                  <li key={event.id} className="notification-item">
                    {event.actor.avatarUrl ? (
                      <img className="notification-avatar" src={event.actor.avatarUrl} alt="" width={36} height={36} />
                    ) : (
                      <span className="notification-avatar notification-initials" aria-hidden="true">
                        {initials(event.actor.name) || '?'}
                      </span>
                    )}
                    <span className="notification-copy">
                      <span className="notification-title">{copy.title}</span>
                      <span className="notification-body">{copy.body}</span>
                      <span className="notification-time">{formatWhen(event.createdAt)}</span>
                    </span>
                    <button type="button" className="close-btn" onClick={() => closeOne(event.id)} aria-label={t('notifications.dismiss', { body: copy.body })}>
                      ×
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {events.length > 1 && (
            <button type="button" className="btn btn-secondary btn-small notification-close-all" onClick={closeAll}>
              {t('common.closeAll')}
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export default NotificationBell;
