import { useEffect, useRef, useState } from 'react';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import {
  COMMUNITY_CHANGED,
  acceptFriend,
  followUser,
  inviteFriend,
  listFollowers,
  listFollowing,
  listFriendships,
  notifyCommunityChanged,
  rejectFriend,
  removeFriend,
  searchUsers,
  unfollowUser,
} from '../services/community/communityService';
import AuthDialog from './AuthDialog';
import { mergeFollows } from './communityFollows';
import './CommunityPanel.css';

const initials = (name) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');

const PersonIdentity = ({ person }) => (
  <>
    {person.avatarUrl ? (
      <img className="community-avatar" src={person.avatarUrl} alt="" width={32} height={32} />
    ) : (
      <span className="community-avatar community-initials" aria-hidden="true">
        {initials(person.name) || '?'}
      </span>
    )}
    <span className="community-identity-text">
      <span className="community-name">{person.name}</span>
      {person.direction && <span className="community-direction">{person.direction}</span>}
    </span>
  </>
);

const FriendButtons = ({ person, pending, onInvite, onAccept, onReject, onCancel, onUnfriend }) => {
  if (person.friendship === 'friends') {
    return (
      <button type="button" className="btn btn-secondary btn-small" disabled={pending} onClick={() => onUnfriend(person)}>
        Unfriend
      </button>
    );
  }
  if (person.friendship === 'sent') {
    return (
      <button type="button" className="btn btn-secondary btn-small" disabled={pending} onClick={() => onCancel(person)}>
        Cancel
      </button>
    );
  }
  if (person.friendship === 'received') {
    return (
      <>
        <button type="button" className="btn btn-primary btn-small" disabled={pending} onClick={() => onAccept(person)}>
          Accept
        </button>
        <button type="button" className="btn btn-secondary btn-small" disabled={pending} onClick={() => onReject(person)}>
          Reject
        </button>
      </>
    );
  }
  return (
    <button type="button" className="btn btn-secondary btn-small" disabled={pending} onClick={() => onInvite(person)}>
      Invite
    </button>
  );
};

const PersonRow = ({ person, pending, error, onToggle, onOpen, friendActions }) => (
  <li>
    {person.canView && onOpen ? (
      <button type="button" className="community-open" onClick={() => onOpen(person)} aria-label={`View ${person.name}'s routes`}>
        <PersonIdentity person={person} />
      </button>
    ) : (
      <div className="community-open">
        <PersonIdentity person={person} />
      </div>
    )}
    <div className="community-actions">
      {(person.following || person.canFollow) && (
        <button
          type="button"
          className={`btn btn-small ${person.following ? 'btn-secondary' : 'btn-primary'}`}
          disabled={pending}
          onClick={() => onToggle(person)}
        >
          {person.following ? 'Unfollow' : 'Follow'}
        </button>
      )}
      {friendActions}
    </div>
    {error && <p className="community-row-error">{error}</p>}
  </li>
);

const PeopleList = ({ people, empty, pendingId, actionError, onToggle, onOpen, friendActionsFor }) =>
  people.length === 0 ? (
    <p className="sidebar-empty">{empty}</p>
  ) : (
    <ul className="community-results">
      {people.map((person) => (
        <PersonRow
          key={person.id}
          person={person}
          pending={pendingId === person.id}
          error={actionError?.id === person.id ? actionError.message : ''}
          onToggle={onToggle}
          onOpen={onOpen}
          friendActions={friendActionsFor(person)}
        />
      ))}
    </ul>
  );

const CommunityPanel = ({ signedIn, onOpenPerson }) => {
  const [query, setQuery] = useState('');
  const [users, setUsers] = useState([]);
  const [followers, setFollowers] = useState([]);
  const [following, setFollowing] = useState([]);
  const [received, setReceived] = useState([]);
  const [sent, setSent] = useState([]);
  const [friends, setFriends] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState(null);
  const [pendingId, setPendingId] = useState(null);
  const [signInOpen, setSignInOpen] = useState(false);
  const debounced = useDebouncedValue(query, 300);
  const loadSeq = useRef(0);

  useEffect(() => {
    if (!signedIn) return undefined;
    const controller = new AbortController();
    const load = () => {
      const seq = ++loadSeq.current;
      const term = debounced.trim();
      const requests = [
        listFollowers({ signal: controller.signal }),
        listFollowing({ signal: controller.signal }),
        listFriendships({ signal: controller.signal }),
      ];
      if (term) {
        setLoading(true);
        requests.push(searchUsers(term, { signal: controller.signal }));
      } else {
        setUsers([]);
        setLoading(false);
      }
      Promise.all(requests)
        .then(([followerData, followingData, friendData, searchData]) => {
          if (controller.signal.aborted || seq !== loadSeq.current) return;
          setFollowers(followerData.users);
          setFollowing(followingData.users);
          setReceived(friendData.received);
          setSent(friendData.sent);
          setFriends(friendData.friends);
          if (searchData) setUsers(searchData.users);
          setError('');
        })
        .catch((err) => {
          if (controller.signal.aborted || seq !== loadSeq.current || err?.name === 'AbortError') return;
          setError(err?.message || 'Could not load community.');
        })
        .finally(() => {
          if (!controller.signal.aborted && seq === loadSeq.current) setLoading(false);
        });
    };
    load();
    window.addEventListener(COMMUNITY_CHANGED, load);
    return () => {
      controller.abort();
      window.removeEventListener(COMMUNITY_CHANGED, load);
    };
  }, [signedIn, debounced]);

  const toggleFollow = async (person) => {
    setPendingId(person.id);
    setActionError(null);
    const nextFollowing = !person.following;
    try {
      if (person.following) await unfollowUser(person.id);
      else await followUser(person.id);
      const update = (item) => (item.id === person.id ? { ...item, following: nextFollowing } : item);
      setUsers((current) => current.map(update));
      setFollowers((current) => current.map(update));
      setFollowing((current) => {
        if (person.following) return current.filter((item) => item.id !== person.id);
        if (current.some((item) => item.id === person.id)) return current.map(update);
        return [{ ...person, following: true, canView: true }, ...current];
      });
      notifyCommunityChanged();
    } catch (err) {
      setActionError({ id: person.id, message: err?.message || 'Could not update this follow.' });
    } finally {
      setPendingId(null);
    }
  };

  const changeFriend = async (person, action, message) => {
    setPendingId(person.id);
    setActionError(null);
    try {
      await action(person.id);
      notifyCommunityChanged();
    } catch (err) {
      setActionError({ id: person.id, message: err?.message || message });
    } finally {
      setPendingId(null);
    }
  };

  const friendActionsFor = (person) => (
    <FriendButtons
      person={person}
      pending={pendingId === person.id}
      onInvite={(item) => changeFriend(item, inviteFriend, 'Could not send this invitation.')}
      onAccept={(item) => changeFriend(item, acceptFriend, 'Could not accept this invitation.')}
      onReject={(item) => changeFriend(item, rejectFriend, 'Could not reject this invitation.')}
      onCancel={(item) => changeFriend(item, removeFriend, 'Could not cancel this invitation.')}
      onUnfriend={(item) => changeFriend(item, removeFriend, 'Could not end this friendship.')}
    />
  );

  if (!signedIn) {
    return (
      <div className="community-panel">
        <p className="sidebar-empty">Sign in to find people, follow them, and invite friends.</p>
        <button type="button" className="btn btn-primary community-sign-in" onClick={() => setSignInOpen(true)}>
          Sign in
        </button>
        {signInOpen && <AuthDialog onClose={() => setSignInOpen(false)} />}
      </div>
    );
  }

  const typed = query.trim();
  const term = debounced.trim();
  const waiting = Boolean(typed) && (loading || typed !== term);
  const receivedPeople = received.map((person) => ({ ...person, friendship: 'received', canView: false }));
  const sentPeople = sent.map((person) => ({ ...person, friendship: 'sent', canView: false }));
  const friendPeople = friends.map((person) => ({ ...person, friendship: 'friends', canView: true }));
  const follows = mergeFollows(following, followers, friends);

  return (
    <div className="community-panel">
      <section className="community-followers">
        <h3>Friend invitations</h3>
        <PeopleList
          people={receivedPeople}
          empty="No friend invitations."
          pendingId={pendingId}
          actionError={actionError}
          onOpen={onOpenPerson}
          friendActionsFor={friendActionsFor}
        />
      </section>
      <section className="community-followers">
        <h3>Sent invitations</h3>
        <PeopleList
          people={sentPeople}
          empty="You have not sent an invitation."
          pendingId={pendingId}
          actionError={actionError}
          onOpen={onOpenPerson}
          friendActionsFor={friendActionsFor}
        />
      </section>
      <section className="community-followers">
        <h3>Friends</h3>
        <PeopleList
          people={friendPeople}
          empty="No friends yet."
          pendingId={pendingId}
          actionError={actionError}
          onOpen={onOpenPerson}
          friendActionsFor={friendActionsFor}
        />
      </section>
      <section className="community-followers">
        <h3>Follows</h3>
        <PeopleList
          people={follows}
          empty={friends.length > 0 ? 'Friends are listed above.' : 'No follows yet.'}
          pendingId={pendingId}
          actionError={actionError}
          onToggle={toggleFollow}
          onOpen={onOpenPerson}
          friendActionsFor={friendActionsFor}
        />
      </section>
      <label className="community-search">
        <span className="visually-hidden">Search people by name</span>
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search by name"
          maxLength={60}
        />
      </label>
      {waiting && <p className="sidebar-empty">Searching…</p>}
      {error && <p className="alert alert-error">{error}</p>}
      {!waiting && !error && !typed && <p className="sidebar-empty">Type a name to find someone.</p>}
      {!waiting && !error && term && users.length === 0 && <p className="sidebar-empty">No one with that name was found.</p>}
      {users.length > 0 && (
        <ul className="community-results">
          {users.map((person) => (
            <PersonRow
              key={person.id}
              person={person}
              pending={pendingId === person.id}
              error={actionError?.id === person.id ? actionError.message : ''}
              onToggle={toggleFollow}
              onOpen={onOpenPerson}
              friendActions={friendActionsFor(person)}
            />
          ))}
        </ul>
      )}
    </div>
  );
};

export default CommunityPanel;
