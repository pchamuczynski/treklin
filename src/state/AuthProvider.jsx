import { useCallback, useEffect, useMemo, useState } from 'react';
import { onUnauthorized } from '../services/api/apiClient';
import * as authService from '../services/auth/authService';
import { disableGoogleAutoSelect } from '../services/auth/googleIdentity';
import { createApiRouteRepository, createLocalRouteRepository, importGuestRoutes } from '../services/storage/routeRepository';
import { AuthContext } from './contexts';

const { GUEST_USER } = authService;

const importedMessage = (count) =>
  count > 0 ? `${count} route${count === 1 ? '' : 's'} from this browser ${count === 1 ? 'was' : 'were'} added to your account.` : null;

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(GUEST_USER);
  const [status, setStatus] = useState(authService.areAccountsAvailable() ? 'loading' : 'ready');
  const [notice, setNotice] = useState(null);

  const completeSignIn = useCallback(async ({ user: signedIn, notice: serverNotice }) => {
    let importNotice = null;
    try {
      const count = await importGuestRoutes({
        guest: createLocalRouteRepository(GUEST_USER.id),
        account: createApiRouteRepository(),
      });
      importNotice = importedMessage(count);
    } catch {
      importNotice = 'Routes from this browser could not be added to your account yet. They are kept here and will be added next time you sign in.';
    }
    setNotice([serverNotice, importNotice].filter(Boolean).join(' ') || null);
    setUser(signedIn);
    return signedIn;
  }, []);

  // A request found the session gone (expired, or signed out elsewhere).
  useEffect(
    () =>
      onUnauthorized(() => {
        setUser((current) => {
          if (!current.isGuest) setNotice('Your session has ended. Please sign in again.');
          return GUEST_USER;
        });
      }),
    [],
  );

  useEffect(() => {
    if (!authService.areAccountsAvailable()) return undefined;
    const params = new URLSearchParams(window.location.search);
    const token = params.get('email-confirm');
    if (token) {
      params.delete('email-confirm');
      const query = params.toString();
      window.history.replaceState({}, '', `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`);
    }
    const controller = new AbortController();
    const load = async () => {
      if (token) {
        try {
          await completeSignIn(await authService.confirmEmail(token));
          return;
        } catch (error) {
          setNotice(error?.message || 'That confirmation link is no longer valid.');
        }
      }
      try {
        setUser(await authService.getCurrentUser({ signal: controller.signal }));
      } catch {
        if (!controller.signal.aborted) setUser(GUEST_USER);
      }
    };
    load().finally(() => {
      if (!controller.signal.aborted) setStatus('ready');
    });
    return () => controller.abort();
  }, [completeSignIn]);

  const register = useCallback(
    async (input) => {
      const result = await authService.register(input);
      if (result.confirmationRequired) return result;
      await completeSignIn(result);
      return result;
    },
    [completeSignIn],
  );
  const logIn = useCallback(async (input) => completeSignIn(await authService.logIn(input)), [completeSignIn]);
  const logInWithGoogle = useCallback(
    async (credential) => completeSignIn(await authService.logInWithGoogle(credential)),
    [completeSignIn],
  );

  const logOut = useCallback(async () => {
    await authService.logOut();
    disableGoogleAutoSelect();
    setNotice(null);
    setUser(GUEST_USER);
  }, []);

  const updateAccount = useCallback(async (input) => {
    const next = await authService.updateAccount(input);
    setUser(next);
    return next;
  }, []);

  const deleteAccount = useCallback(async (input) => {
    await authService.deleteAccount(input);
    disableGoogleAutoSelect();
    setNotice(null);
    setUser(GUEST_USER);
  }, []);

  const dismissNotice = useCallback(() => setNotice(null), []);

  const value = useMemo(
    () => ({
      user,
      status,
      notice,
      accountsAvailable: authService.areAccountsAvailable(),
      googleSignInAvailable: authService.isGoogleSignInAvailable(),
      register,
      logIn,
      logInWithGoogle,
      logOut,
      updateAccount,
      deleteAccount,
      dismissNotice,
    }),
    [user, status, notice, register, logIn, logInWithGoogle, logOut, updateAccount, deleteAccount, dismissNotice],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
