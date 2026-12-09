import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { VISIBILITY_CHOICES, normalizeVisibility, visibilityLabel } from '../domain/visibility';
import { translateText } from '../i18n/translate';
import { useI18n } from '../i18n/useI18n';
import { useEscapeKey } from '../hooks/useEscapeKey';
import { useAuth } from '../state/contexts';
import './AccountDialog.css';

const PASSWORD_MIN_LENGTH = 8;

/** Account settings over the map, so closing it leaves the route you were looking at. */
const AccountDialog = ({ onClose }) => {
  const { t } = useI18n();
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
      setNameMessage('account.nameSaved');
    } catch (error) {
      setNameError(error?.message || 'account.nameFailed');
    } finally {
      setBusy(false);
    }
  };

  const savePassword = async (event) => {
    event.preventDefault();
    setPasswordMessage('');
    setPasswordError('');
    if (nextPassword.length < PASSWORD_MIN_LENGTH) {
      setPasswordError(t('account.passwordShort', { count: PASSWORD_MIN_LENGTH }));
      return;
    }
    if (nextPassword !== confirmPassword) {
      setPasswordError('account.passwordMismatch');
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
      setPasswordMessage(user.hasPassword ? 'account.passwordSaved' : 'account.passwordSet');
    } catch (error) {
      setPasswordError(error?.message || 'account.passwordFailed');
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
      setPrivacyMessage('common.saved');
    } catch (error) {
      setField(previous);
      setPrivacyError(error?.message || 'account.saveFailed');
    }
  };

  const changeDefaultVisibility = async (next) => {
    const previous = defaultVisibility;
    setDefaultVisibility(next);
    setPrivacyMessage('');
    setPrivacyError('');
    try {
      await updateAccount({ defaultRouteVisibility: next });
      setPrivacyMessage('common.saved');
    } catch (error) {
      setDefaultVisibility(previous);
      setPrivacyError(error?.message || 'account.saveFailed');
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
      setDeleteError(error?.message || 'account.deleteFailed');
      setBusy(false);
    }
  };

  return createPortal(
      <div className="dialog-overlay" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="dialog account-dialog" role="dialog" aria-modal="true" aria-labelledby="account-title">
        <div className="dialog-header">
          <div>
            <h3 id="account-title">{t('account.title')}</h3>
            <p className="dialog-subtitle">{user.email}</p>
          </div>
          <button type="button" className="close-btn" onClick={onClose} aria-label={t('common.close')}>
            ×
          </button>
        </div>

        <form onSubmit={saveName}>
          <h2>{t('account.nameHeading')}</h2>
          <div className="form-group">
            <label htmlFor="account-name">{t('common.name')}</label>
            <input id="account-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={60} autoComplete="name" />
          </div>
          {nameError && <p className="alert alert-error">{translateText(nameError)}</p>}
          {nameMessage && <p className="alert alert-success">{translateText(nameMessage)}</p>}
          <div className="form-actions">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {t('account.saveName')}
            </button>
          </div>
        </form>

        <form onSubmit={savePassword}>
          <h2>{user.hasPassword ? t('account.password') : t('account.setPasswordHeading')}</h2>
          {!user.hasPassword && <p>{t('account.passwordHint')}</p>}
          {user.hasPassword && (
            <div className="form-group">
              <label htmlFor="current-password">{t('account.currentPassword')}</label>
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
            <label htmlFor="new-password">{t('account.newPassword')}</label>
            <input
              id="new-password"
              type="password"
              value={nextPassword}
              onChange={(event) => setNextPassword(event.target.value)}
              autoComplete="new-password"
              minLength={PASSWORD_MIN_LENGTH}
            />
            <p className="field-hint">{t('account.passwordLength', { count: PASSWORD_MIN_LENGTH })}</p>
          </div>
          <div className="form-group">
            <label htmlFor="confirm-password">{t('account.confirmPassword')}</label>
            <input
              id="confirm-password"
              type="password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              autoComplete="new-password"
            />
          </div>
          {passwordError && <p className="alert alert-error">{translateText(passwordError)}</p>}
          {passwordMessage && <p className="alert alert-success">{translateText(passwordMessage)}</p>}
          <div className="form-actions">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {user.hasPassword ? t('account.savePassword') : t('account.setPasswordButton')}
            </button>
          </div>
        </form>

        <section className="account-privacy">
          <h2>{t('account.privacy')}</h2>
          <label className="privacy-choice">
            <input type="checkbox" checked={discoverable} onChange={(event) => changePrivacy('discoverable', event.target.checked)} />
            <span>
              {t('account.visible')}
              <span className="field-hint">{t('account.visibleHint')}</span>
            </span>
          </label>
          <label className="privacy-choice">
            <input type="checkbox" checked={allowFollow} onChange={(event) => changePrivacy('allowFollow', event.target.checked)} />
            <span>
              {t('account.allowFollow')}
              <span className="field-hint">{t('account.allowFollowHint')}</span>
            </span>
          </label>
          <label className="privacy-choice">
            <input
              type="checkbox"
              checked={allowFriendInvites}
              onChange={(event) => changePrivacy('allowFriendInvites', event.target.checked)}
            />
            <span>
              {t('account.allowFriends')}
              <span className="field-hint">{t('account.allowFriendsHint')}</span>
            </span>
          </label>
          <div className="form-group">
            <label htmlFor="default-visibility">{t('visibility.accountLabel')}</label>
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
            <p className="field-hint">{t('visibility.hint')}</p>
          </div>
          {privacyError && <p className="alert alert-error">{translateText(privacyError)}</p>}
          {privacyMessage && <p className="alert alert-success">{translateText(privacyMessage)}</p>}
        </section>

        <form className="account-delete" onSubmit={removeAccount}>
          <h2>{t('account.delete')}</h2>
          <p>{t('account.deleteHint')}</p>
          <div className="form-group">
            <label htmlFor="delete-confirm">{user.hasPassword ? t('account.deletePassword') : t('account.deleteEmail')}</label>
            <input
              id="delete-confirm"
              type={user.hasPassword ? 'password' : 'email'}
              value={deleteConfirm}
              onChange={(event) => setDeleteConfirm(event.target.value)}
              autoComplete={user.hasPassword ? 'current-password' : 'email'}
            />
          </div>
          {deleteError && <p className="alert alert-error">{translateText(deleteError)}</p>}
          <div className="form-actions">
            <button type="submit" className="btn btn-danger" disabled={busy}>
              {t('account.deleteButton')}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
};

export default AccountDialog;
