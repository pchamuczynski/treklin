import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { VISIBILITY_CHOICES, normalizeVisibility, visibilityLabel } from '../domain/visibility';
import { useEscapeKey } from '../hooks/useEscapeKey';
import { useAuth } from '../state/contexts';
import './AccountDialog.css';

const PASSWORD_MIN_LENGTH = 8;

/** Account settings over the map, so closing it leaves the route you were looking at. */
const AccountDialog = ({ onClose }) => {
  const { user, updateAccount, deleteAccount } = useAuth();
  const [name, setName] = useState(user.name ?? '');
  const [nameMessage, setNameMessage] = useState('');
  const [nameError, setNameError] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [nextPassword, setNextPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordMessage, setPasswordMessage] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [discoverable, setDiscoverable] = useState(user.discoverable !== false);
  const [allowFollow, setAllowFollow] = useState(user.allowFollow !== false);
  const [allowFriendInvites, setAllowFriendInvites] = useState(user.allowFriendInvites !== false);
  const [defaultVisibility, setDefaultVisibility] = useState(normalizeVisibility(user.defaultRouteVisibility));
  const [privacyMessage, setPrivacyMessage] = useState('');
  const [privacyError, setPrivacyError] = useState('');
  const [busy, setBusy] = useState(false);

  useEscapeKey(onClose);

  useEffect(() => {
    if (user && !user.isGuest) {
      setName(user.name);
      setDiscoverable(user.discoverable !== false);
      setAllowFollow(user.allowFollow !== false);
      setAllowFriendInvites(user.allowFriendInvites !== false);
      setDefaultVisibility(normalizeVisibility(user.defaultRouteVisibility));
    }
  }, [user]);

  if (!user || user.isGuest) return null;

  const saveName = async (event) => {
    event.preventDefault();
    setNameMessage('');
    setNameError('');
    setBusy(true);
    try {
      const saved = await updateAccount({ name });
      setName(saved.name);
      setNameMessage('Name saved.');
    } catch (error) {
      setNameError(error?.message || 'Could not save your name.');
    } finally {
      setBusy(false);
    }
  };

  const savePassword = async (event) => {
    event.preventDefault();
    setPasswordMessage('');
    setPasswordError('');
    if (nextPassword.length < PASSWORD_MIN_LENGTH) {
      setPasswordError(`Password must be at least ${PASSWORD_MIN_LENGTH} characters`);
      return;
    }
    if (nextPassword !== confirmPassword) {
      setPasswordError('Enter the same password twice.');
      return;
    }
    setBusy(true);
    try {
      await updateAccount({
        password: nextPassword,
        ...(user.hasPassword ? { currentPassword } : {}),
      });
      setCurrentPassword('');
      setNextPassword('');
      setConfirmPassword('');
      setPasswordMessage(user.hasPassword ? 'Password saved.' : 'Password saved. You can sign in with it.');
    } catch (error) {
      setPasswordError(error?.message || 'Could not save your password.');
    } finally {
      setBusy(false);
    }
  };

  const changePrivacy = async (field, next) => {
    const fields = {
      discoverable: [discoverable, setDiscoverable],
      allowFollow: [allowFollow, setAllowFollow],
      allowFriendInvites: [allowFriendInvites, setAllowFriendInvites],
    };
    const [previous, setField] = fields[field];
    setField(next);
    setPrivacyMessage('');
    setPrivacyError('');
    try {
      await updateAccount({ [field]: next });
      setPrivacyMessage('Saved.');
    } catch (error) {
      setField(previous);
      setPrivacyError(error?.message || 'Could not save this setting.');
    }
  };

  const changeDefaultVisibility = async (next) => {
    const previous = defaultVisibility;
    setDefaultVisibility(next);
    setPrivacyMessage('');
    setPrivacyError('');
    try {
      await updateAccount({ defaultRouteVisibility: next });
      setPrivacyMessage('Saved.');
    } catch (error) {
      setDefaultVisibility(previous);
      setPrivacyError(error?.message || 'Could not save this setting.');
    }
  };

  const removeAccount = async (event) => {
    event.preventDefault();
    setDeleteError('');
    setBusy(true);
    try {
      await deleteAccount(user.hasPassword ? { currentPassword: deleteConfirm } : { email: deleteConfirm });
      onClose();
    } catch (error) {
      setDeleteError(error?.message || 'Could not delete your account.');
      setBusy(false);
    }
  };

  return createPortal(
      <div className="dialog-overlay" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="dialog account-dialog" role="dialog" aria-modal="true" aria-labelledby="account-title">
        <div className="dialog-header">
          <div>
            <h3 id="account-title">Account</h3>
            <p className="dialog-subtitle">{user.email}</p>
          </div>
          <button type="button" className="close-btn" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        <form onSubmit={saveName}>
          <h2>Name</h2>
          <div className="form-group">
            <label htmlFor="account-name">Name</label>
            <input id="account-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={60} autoComplete="name" />
          </div>
          {nameError && <p className="alert alert-error">{nameError}</p>}
          {nameMessage && <p className="alert alert-success">{nameMessage}</p>}
          <div className="form-actions">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              Save name
            </button>
          </div>
        </form>

        <form onSubmit={savePassword}>
          <h2>{user.hasPassword ? 'Password' : 'Set a password'}</h2>
          {!user.hasPassword && <p>You can then sign in with this password as well as Google.</p>}
          {user.hasPassword && (
            <div className="form-group">
              <label htmlFor="current-password">Current password</label>
              <input
                id="current-password"
                type="password"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                autoComplete="current-password"
              />
            </div>
          )}
          <div className="form-group">
            <label htmlFor="new-password">New password</label>
            <input
              id="new-password"
              type="password"
              value={nextPassword}
              onChange={(event) => setNextPassword(event.target.value)}
              autoComplete="new-password"
              minLength={PASSWORD_MIN_LENGTH}
            />
            <p className="field-hint">At least {PASSWORD_MIN_LENGTH} characters.</p>
          </div>
          <div className="form-group">
            <label htmlFor="confirm-password">Confirm new password</label>
            <input
              id="confirm-password"
              type="password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              autoComplete="new-password"
            />
          </div>
          {passwordError && <p className="alert alert-error">{passwordError}</p>}
          {passwordMessage && <p className="alert alert-success">{passwordMessage}</p>}
          <div className="form-actions">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {user.hasPassword ? 'Save password' : 'Set password'}
            </button>
          </div>
        </form>

        <section className="account-privacy">
          <h2>Privacy</h2>
          <label className="privacy-choice">
            <input type="checkbox" checked={discoverable} onChange={(event) => changePrivacy('discoverable', event.target.checked)} />
            <span>
              Visible to other users
              <span className="field-hint">Other people can find you by name.</span>
            </span>
          </label>
          <label className="privacy-choice">
            <input type="checkbox" checked={allowFollow} onChange={(event) => changePrivacy('allowFollow', event.target.checked)} />
            <span>
              Allow others to follow you
              <span className="field-hint">Other people can follow you.</span>
            </span>
          </label>
          <label className="privacy-choice">
            <input
              type="checkbox"
              checked={allowFriendInvites}
              onChange={(event) => changePrivacy('allowFriendInvites', event.target.checked)}
            />
            <span>
              Accept friend invitations
              <span className="field-hint">Other people can invite you to be friends.</span>
            </span>
          </label>
          <div className="form-group">
            <label htmlFor="default-visibility">New routes are visible to</label>
            <select
              id="default-visibility"
              value={defaultVisibility}
              onChange={(event) => changeDefaultVisibility(event.target.value)}
            >
              {VISIBILITY_CHOICES.map((choice) => (
                <option key={choice} value={choice}>
                  {visibilityLabel(choice)}
                </option>
              ))}
            </select>
            <p className="field-hint">You can change this on the route.</p>
          </div>
          {privacyError && <p className="alert alert-error">{privacyError}</p>}
          {privacyMessage && <p className="alert alert-success">{privacyMessage}</p>}
        </section>

        <form className="account-delete" onSubmit={removeAccount}>
          <h2>Delete account</h2>
          <p>This removes your account, your routes, and any connected apps.</p>
          <div className="form-group">
            <label htmlFor="delete-confirm">{user.hasPassword ? 'Current password' : 'Email address'}</label>
            <input
              id="delete-confirm"
              type={user.hasPassword ? 'password' : 'email'}
              value={deleteConfirm}
              onChange={(event) => setDeleteConfirm(event.target.value)}
              autoComplete={user.hasPassword ? 'current-password' : 'email'}
            />
          </div>
          {deleteError && <p className="alert alert-error">{deleteError}</p>}
          <div className="form-actions">
            <button type="submit" className="btn btn-danger" disabled={busy}>
              Delete account
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
};

export default AccountDialog;
