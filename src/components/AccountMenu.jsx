import { useEffect, useRef, useState } from 'react';
import { LANGUAGES, languageById } from '../i18n/languages';
import { translateText } from '../i18n/translate';
import { useI18n } from '../i18n/useI18n';
import { placeMenuFlyout } from '../lib/placement';
import { connectUrl, enabledIntegrations, listConnections } from '../services/integrations';
import { useAuth } from '../state/contexts';
import AccountDialog from './AccountDialog';
import AuthDialog from './AuthDialog';
import './AccountMenu.css';

const initials = (name) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');

const narrowScreen = () => window.matchMedia('(max-width: 760px)').matches;

/** Keeps the language list inside the window. On a phone it stays in the scrolling menu instead. */
const placeLanguageList = (row) => {
  requestAnimationFrame(() => {
    const flyout = row?.querySelector(':scope > .menu-flyout');
    const panel = flyout?.querySelector('.account-dropdown-panel');
    if (!flyout || !panel) return;
    if (narrowScreen()) {
      flyout.style.position = '';
      flyout.style.top = '';
      flyout.style.left = '';
      flyout.style.right = '';
      flyout.style.bottom = '';
      panel.style.maxHeight = '';
      return;
    }
    if (getComputedStyle(flyout).display === 'none') return;
    const placed = placeMenuFlyout(row.getBoundingClientRect(), { width: panel.offsetWidth, height: panel.scrollHeight }, {
      width: window.innerWidth,
      height: window.innerHeight,
    });
    flyout.style.position = 'fixed';
    flyout.style.top = `${placed.top}px`;
    flyout.style.left = `${placed.left}px`;
    flyout.style.right = 'auto';
    flyout.style.bottom = 'auto';
    panel.style.maxHeight = `${placed.maxHeight}px`;
  });
};

const LanguageChoices = ({ onPick }) => {
  const { language, setLanguage } = useI18n();
  return LANGUAGES.map((item) => (
    <button
      key={item.id}
      type="button"
      className={`menu-item${item.id === language ? ' is-current' : ''}`}
      role="menuitemradio"
      aria-checked={item.id === language}
      onClick={() => {
        setLanguage(item.id);
        onPick?.();
      }}
    >
      {item.label}
    </button>
  ));
};

/** Header area: "Sign in" for guests, a menu for signed-in users. Language is chosen in that menu. */
const AccountMenu = ({ onManageIntegration, connectionVersion = 0 }) => {
  const { user, status, accountsAvailable, logOut } = useAuth();
  const { language, t } = useI18n();
  const menuRef = useRef(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [appsOpen, setAppsOpen] = useState(false);
  const [connectOpen, setConnectOpen] = useState(false);
  const [languageOpen, setLanguageOpen] = useState(false);
  const [error, setError] = useState('');
  const [connected, setConnected] = useState([]);

  useEffect(() => {
    if (!accountsAvailable || status !== 'ready' || user.isGuest) return undefined;
    let cancelled = false;
    listConnections()
      .then((ids) => !cancelled && setConnected(ids))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [accountsAvailable, status, user, connectionVersion]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const closeMenu = () => {
      setMenuOpen(false);
      setLanguageOpen(false);
      setAppsOpen(false);
      setConnectOpen(false);
    };
    const onPointerDown = (event) => {
      if (!menuRef.current?.contains(event.target)) closeMenu();
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') closeMenu();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!languageOpen) return undefined;
    const place = () => {
      const row = menuRef.current?.querySelector('.language-row');
      if (row) placeLanguageList(row);
    };
    place();
    const onPointerDown = (event) => {
      if (!menuRef.current?.contains(event.target)) setLanguageOpen(false);
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setLanguageOpen(false);
    };
    window.addEventListener('resize', place);
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('resize', place);
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [languageOpen]);

  if (!accountsAvailable || status !== 'ready') return null;

  if (user.isGuest) {
    return (
      <div className="account-menu" ref={menuRef}>
        <div className={`account-user language-menu${languageOpen ? ' is-open' : ''}`}>
          <button
            type="button"
            className="account-language"
            aria-expanded={languageOpen}
            aria-haspopup="menu"
            onClick={() => {
              const narrow = window.matchMedia('(max-width: 760px)').matches;
              const canHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
              if (narrow || !canHover) setLanguageOpen((open) => !open);
            }}
          >
            {languageById(language).label}
          </button>
          <div className="account-dropdown">
            <div className="account-dropdown-panel" role="menu" aria-label={t('menu.language')}>
              <LanguageChoices onPick={() => setLanguageOpen(false)} />
            </div>
          </div>
        </div>
        <button type="button" className="btn btn-primary account-sign-in" onClick={() => setDialogOpen(true)}>
          {t('menu.signIn')}
        </button>
        {dialogOpen && <AuthDialog onClose={() => setDialogOpen(false)} />}
      </div>
    );
  }

  const offered = enabledIntegrations();
  const connectedApps = offered.filter((app) => connected.includes(app.id));
  const availableApps = offered.filter((app) => !connected.includes(app.id));

  const handleLogOut = async () => {
    setError('');
    try {
      await logOut();
    } catch {
      setError('menu.logOutFailed');
    }
  };

  return (
    <div className="account-menu" ref={menuRef}>
      <div className={`account-user${menuOpen ? ' is-open' : ''}`}>
        <button
          type="button"
          className="account-trigger"
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          onClick={() => {
            setMenuOpen((open) => !open);
            setLanguageOpen(false);
          }}
        >
          {user.avatarUrl ? (
            <img className="account-avatar" src={user.avatarUrl} alt="" referrerPolicy="no-referrer" width={32} height={32} />
          ) : (
            <span className="account-avatar account-initials" aria-hidden="true">
              {initials(user.name) || '?'}
            </span>
          )}
          <span className="account-name" title={user.email}>
            {user.name}
          </span>
        </button>
        <div className="account-dropdown">
          <div className="account-dropdown-panel" role="menu">
            <div className={`menu-row${appsOpen ? ' is-open' : ''}`}>
              <button
                type="button"
                className="menu-item"
                role="menuitem"
                aria-expanded={appsOpen}
                aria-haspopup="true"
                onClick={() => setAppsOpen((open) => !open)}
              >
                {t('menu.connectedApps')}
                <span aria-hidden="true">›</span>
              </button>
              <div className="menu-flyout">
                <div className="account-dropdown-panel" role="menu">
                  {connectedApps.length === 0 && <p className="menu-empty">{t('menu.noApps')}</p>}
                  {connectedApps.map((app) => (
                    <button
                      key={app.id}
                      type="button"
                      className="menu-item"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onManageIntegration(app.id);
                      }}
                    >
                      {app.label}
                    </button>
                  ))}
                  <div className={`menu-row${connectOpen ? ' is-open' : ''}`}>
                    <button
                      type="button"
                      className="menu-item"
                      role="menuitem"
                      aria-expanded={connectOpen}
                      aria-haspopup="true"
                      onClick={() => setConnectOpen((open) => !open)}
                    >
                      {t('menu.connectApp')}
                      <span aria-hidden="true">›</span>
                    </button>
                    <div className="menu-flyout">
                      <div className="account-dropdown-panel" role="menu">
                        {availableApps.length === 0 ? (
                          <p className="menu-empty">{t('menu.allConnected')}</p>
                        ) : (
                          availableApps.map((app) => (
                            <button
                              key={app.id}
                              type="button"
                              className="menu-item"
                              role="menuitem"
                              onClick={() => {
                                window.location.assign(connectUrl(app.id));
                              }}
                            >
                              {app.label}
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <button
              type="button"
              className="menu-item"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                setAccountOpen(true);
              }}
            >
              {t('menu.account')}
            </button>
            {user.isAdmin && (
              <a className="menu-item" role="menuitem" href="/admin">
                {t('menu.admin')}
              </a>
            )}
            <div
              className={`menu-row language-row${languageOpen ? ' is-open' : ''}`}
              onPointerEnter={(event) => placeLanguageList(event.currentTarget)}
              onFocus={(event) => placeLanguageList(event.currentTarget)}
            >
              <button
                type="button"
                className="menu-item"
                role="menuitem"
                aria-expanded={languageOpen}
                aria-haspopup="menu"
                onClick={(event) => {
                  setLanguageOpen((open) => !open);
                  placeLanguageList(event.currentTarget.parentElement);
                }}
              >
                {languageById(language).label}
                <span aria-hidden="true">›</span>
              </button>
              <div className="menu-flyout">
                <div className="account-dropdown-panel" role="menu" aria-label={t('menu.language')}>
                  <LanguageChoices
                    onPick={() => {
                      setLanguageOpen(false);
                      setMenuOpen(false);
                    }}
                  />
                </div>
              </div>
            </div>
            <button type="button" className="menu-item" role="menuitem" onClick={handleLogOut}>
              {t('menu.logOut')}
            </button>
          </div>
        </div>
      </div>
      {error && (
        <span className="account-error" role="alert">
          {translateText(error)}
        </span>
      )}
      {accountOpen && <AccountDialog onClose={() => setAccountOpen(false)} />}
    </div>
  );
};

export default AccountMenu;
