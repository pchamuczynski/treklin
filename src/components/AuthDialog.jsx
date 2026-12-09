/**
 * Sign in / create account dialog: email + password, or Google.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useEscapeKey } from '../hooks/useEscapeKey';
import { googleLocale } from '../i18n/languages';
import { translateText } from '../i18n/translate';
import { useI18n } from '../i18n/useI18n';
import { resendConfirmation } from '../services/auth/authService';
import { renderGoogleButton } from '../services/auth/googleIdentity';
import { useAuth } from '../state/contexts';
import './AuthDialog.css';

const PASSWORD_MIN_LENGTH = 8;

const GoogleButton = ({ mode, onCredential, onError }) => {
  const { language } = useI18n();
  const containerRef = useRef(null);
  const handlerRef = useRef(onCredential);
  handlerRef.current = onCredential;
  const locale = googleLocale(language);

  useEffect(() => {
    let cancelled = false;
    renderGoogleButton(containerRef.current, {
      locale,
      text: mode === 'register' ? 'signup_with' : 'signin_with',
      onCredential: (credential) => handlerRef.current(credential),
    }).catch((error) => !cancelled && onError(error.message));
    return () => {
      cancelled = true;
    };
  }, [mode, onError, locale]);

  return <div ref={containerRef} className="google-button" />;
};

const AuthDialog = ({ onClose }) => {
  const { t } = useI18n();
  const { register, logIn, logInWithGoogle, googleSignInAvailable } = useAuth();
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [values, setValues] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [pendingEmail, setPendingEmail] = useState('');
  const [resent, setResent] = useState(false);
  const isRegister = mode === 'register';

  useEscapeKey(onClose);

  const run = async (action) => {
    setBusy(true);
    setError('');
    try {
      await action();
      onClose();
    } catch (err) {
      setError(err?.message || 'errors.wrong');
      setBusy(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isRegister && values.password.length < PASSWORD_MIN_LENGTH) {
      setError(`Password must be at least ${PASSWORD_MIN_LENGTH} characters`);
      return;
    }
    setBusy(true);
    setError('');
    try {
      if (isRegister) {
        const result = await register(values);
        if (result?.confirmationRequired) {
          setPendingEmail(result.email);
          setResent(false);
          setBusy(false);
          return;
        }
      } else {
        await logIn(values);
      }
      onClose();
    } catch (err) {
      setError(err?.message || 'errors.wrong');
      setBusy(false);
    }
  };

  const sendAgain = async () => {
    setBusy(true);
    setError('');
    try {
      await resendConfirmation(pendingEmail || values.email);
      setResent(true);
    } catch (err) {
      setError(err?.message || 'The confirmation email could not be sent.');
    } finally {
      setBusy(false);
    }
  };

  const switchMode = () => {
    setMode(isRegister ? 'login' : 'register');
    setError('');
  };

  const setField = (field) => (e) => setValues((prev) => ({ ...prev, [field]: e.target.value }));

  // Portal: opened from the header, whose stacking context would otherwise keep it below the map.
  return createPortal(
    <div className="dialog-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog auth-dialog" role="dialog" aria-modal="true" aria-labelledby="auth-title">
        <div className="dialog-header">
          <div>
            <h3 id="auth-title">{pendingEmail ? t('auth.confirmTitle') : isRegister ? t('auth.createTitle') : t('auth.signInTitle')}</h3>
            <p className="dialog-subtitle">
              {pendingEmail ? t('auth.sentTo', { email: pendingEmail }) : t('auth.subtitle')}
            </p>
          </div>
          <button type="button" className="close-btn" onClick={onClose} aria-label={t('common.close')}>
            ×
          </button>
        </div>

        {pendingEmail ? (
          <div className="auth-confirm">
            <p>{t('auth.openLink')}</p>
            {resent && <p className="field-hint">{t('auth.sentAgain')}</p>}
            {error && (
              <div className="alert alert-error" role="alert">
                {translateText(error)}
              </div>
            )}
            <button type="button" className="btn btn-secondary auth-submit" disabled={busy} onClick={sendAgain}>
              {busy ? t('common.pleaseWait') : t('auth.sendAgain')}
            </button>
            <p className="auth-switch">
              <button type="button" className="link-btn" onClick={() => setPendingEmail('')}>
                {t('common.back')}
              </button>
            </p>
          </div>
        ) : (
          <>
        {googleSignInAvailable && (
          <>
            <GoogleButton mode={mode} onCredential={(credential) => run(() => logInWithGoogle(credential))} onError={setError} />
            <div className="auth-divider">
              <span>{t('common.or')}</span>
            </div>
          </>
        )}

        <form onSubmit={handleSubmit} noValidate>
          {isRegister && (
            <div className="form-group">
              <label htmlFor="auth-name">{t('auth.nameOptional')}</label>
              <input id="auth-name" type="text" autoComplete="name" maxLength={60} value={values.name} onChange={setField('name')} />
            </div>
          )}
          <div className="form-group">
            <label htmlFor="auth-email">{t('common.email')}</label>
            <input
              id="auth-email"
              type="email"
              autoComplete="email"
              maxLength={254}
              value={values.email}
              onChange={setField('email')}
              required
              autoFocus
            />
          </div>
          <div className="form-group">
            <label htmlFor="auth-password">{t('common.password')}</label>
            <input
              id="auth-password"
              type="password"
              autoComplete={isRegister ? 'new-password' : 'current-password'}
              minLength={isRegister ? PASSWORD_MIN_LENGTH : undefined}
              maxLength={128}
              value={values.password}
              onChange={setField('password')}
              required
            />
            {isRegister && <p className="field-hint">{t('auth.passwordHint', { count: PASSWORD_MIN_LENGTH })}</p>}
          </div>

          {error && (
            <div className="alert alert-error" role="alert">
              {translateText(error)}
            </div>
          )}
          {error.includes('Confirm your email') && (
            <button type="button" className="btn btn-secondary auth-submit" disabled={busy} onClick={sendAgain}>
              {t('auth.sendAgain')}
            </button>
          )}

          <button type="submit" className="btn btn-primary auth-submit" disabled={busy}>
            {busy ? t('common.pleaseWait') : isRegister ? t('auth.create') : t('auth.signIn')}
          </button>
        </form>

        <p className="auth-switch">
          {isRegister ? t('auth.haveAccount') : t('auth.newHere')}{' '}
          <button type="button" className="link-btn" onClick={switchMode}>
            {isRegister ? t('auth.signIn') : t('auth.createLink')}
          </button>
        </p>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
};

export default AuthDialog;
