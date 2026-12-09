import { useEffect, useState } from 'react';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { followUser, listFollowers, listFollowing, searchUsers, unfollowUser } from '../services/community/communityService';
import AuthDialog from './AuthDialog';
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
    <span className="community-name">{person.name}</span>
  </>
);

const PersonRow = ({ person, pending, error, onToggle, onOpen }) => (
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
    {error && <p className="community-row-error">{error}</p>}
  </li>
);

const CommunityPanel = ({ signedIn, onOpenPerson }) => {
  const [query, setQuery] = useState('');
  const [users, setUsers] = useState([]);
  const [followers, setFollowers] = useState([]);
  const [following, setFollowing] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState(null);
  const [pendingId, setPendingId] = useState(null);
  const [signInOpen, setSignInOpen] = useState(false);
  const debounced = useDebouncedValue(query, 300);

  useEffect(() => {
    const term = debounced.trim();
    if (!signedIn || !term) {
      setUsers([]);
      setLoading(false);
      setError('');
      return undefined;
    }
    const controller = new AbortController();
    setLoading(true);
    setError('');
    searchUsers(term, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setUsers(data.users);
      })
      .catch((err) => {
        if (controller.signal.aborted || err?.name === 'AbortError') return;
        setError(err?.message || 'Could not search.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [debounced, signedIn]);

  useEffect(() => {
    if (!signedIn) return undefined;
    const controller = new AbortController();
    Promise.all([listFollowers({ signal: controller.signal }), listFollowing({ signal: controller.signal })])
      .then(([followerData, followingData]) => {
        if (controller.signal.aborted) return;
        setFollowers(followerData.users);
        setFollowing(followingData.users);
      })
      .catch((err) => {
        if (controller.signal.aborted || err?.name === 'AbortError') return;
        setError(err?.message || 'Could not load community.');
      });
    return () => controller.abort();
  }, [signedIn]);

  const toggleFollow = async (person) => {
    setPendingId(person.id);
    setActionError(null);
    const following = !person.following;
    try {
      if (person.following) await unfollowUser(person.id);
      else await followUser(person.id);
      const update = (item) => (item.id === person.id ? { ...item, following } : item);
      setUsers((current) => current.map(update));
      setFollowers((current) => current.map(update));
      setFollowing((current) => {
        if (person.following) return current.filter((item) => item.id !== person.id);
        if (current.some((item) => item.id === person.id)) return current.map(update);
        return [{ ...person, following: true, canView: true }, ...current];
      });
    } catch (err) {
      setActionError({ id: person.id, message: err?.message || 'Could not update this follow.' });
    } finally {
      setPendingId(null);
    }
  };

  if (!signedIn) {
    return (
      <div className="community-panel">
        <p className="sidebar-empty">Sign in to find people and follow them.</p>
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

  return (
    <div className="community-panel">
      <section className="community-followers">
        <h3>Following</h3>
        {following.length === 0 ? (
          <p className="sidebar-empty">You are not following anyone yet.</p>
        ) : (
          <ul className="community-results">
            {following.map((person) => (
              <PersonRow
                key={person.id}
                person={person}
                pending={pendingId === person.id}
                error={actionError?.id === person.id ? actionError.message : ''}
                onToggle={toggleFollow}
                onOpen={onOpenPerson}
              />
            ))}
          </ul>
        )}
      </section>
      <section className="community-followers">
        <h3>Followers</h3>
        {followers.length === 0 ? (
          <p className="sidebar-empty">No one follows you yet.</p>
        ) : (
          <ul className="community-results">
            {followers.map((person) => (
              <PersonRow
                key={person.id}
                person={person}
                pending={pendingId === person.id}
                error={actionError?.id === person.id ? actionError.message : ''}
                onToggle={toggleFollow}
                onOpen={onOpenPerson}
              />
            ))}
          </ul>
        )}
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
            />
          ))}
        </ul>
      )}
    </div>
  );
};

export default CommunityPanel;
