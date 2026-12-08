import { createContext, useCallback, useEffect, useState } from 'react';
import {
  changeOwnPasswordRequest,
  fetchCurrentUser,
  loginRequest,
  logoutRequest,
  registerRequest,
  updateOwnProfileRequest,
} from '../services/authApi.js';
import {
  connectAuthenticatedSocket,
  disconnectAuthenticatedSocket,
} from '../services/socketClient.js';

export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [socketStatus, setSocketStatus] = useState('disconnected');
  const [socketError, setSocketError] = useState(null);

  const refreshSession = useCallback(async () => {
    try {
      const currentUser = await fetchCurrentUser();
      setUser(currentUser);
      return currentUser;
    } catch {
      setUser(null);
      return null;
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const currentUser = await fetchCurrentUser();
        if (active) {
          setUser(currentUser);
        }
      } catch {
        if (active) {
          setUser(null);
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!user || user.status !== 'Active') {
      disconnectAuthenticatedSocket();
      setSocketStatus('disconnected');
      setSocketError(null);
      return undefined;
    }

    setSocketStatus('connecting');
    setSocketError(null);

    connectAuthenticatedSocket({
      onConnect() {
        setSocketStatus('connected');
        setSocketError(null);
      },
      onDisconnect(reason) {
        setSocketStatus('disconnected');
        if (reason === 'io server disconnect') {
          setSocketError('Disconnected by server.');
        }
      },
      onConnectError(err) {
        setSocketStatus('error');
        setSocketError(err?.data?.message || err?.message || 'Realtime connection unavailable.');
      },
    });

    return () => {
      disconnectAuthenticatedSocket();
    };
  }, [user?.id, user?.status]);

  const login = useCallback(async (credentials) => {
    const loggedInUser = await loginRequest(credentials);
    setUser(loggedInUser);
    return loggedInUser;
  }, []);

  const register = useCallback(async (payload) => {
    return registerRequest(payload);
  }, []);

  const updateOwnProfile = useCallback(async (payload) => {
    const updatedUser = await updateOwnProfileRequest(payload);
    setUser(updatedUser);
    return updatedUser;
  }, []);

  const changeOwnPassword = useCallback(async (payload) => {
    await changeOwnPasswordRequest(payload);
  }, []);

  const logout = useCallback(async () => {
    try {
      await logoutRequest();
    } finally {
      disconnectAuthenticatedSocket();
      setSocketStatus('disconnected');
      setSocketError(null);
      setUser(null);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: Boolean(user),
        isLoading,
        socketStatus,
        socketError,
        login,
        register,
        logout,
        refreshSession,
        updateOwnProfile,
        changeOwnPassword,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
