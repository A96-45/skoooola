import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import { makeRedirectUri } from 'expo-auth-session';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as ExpoLinking from 'expo-linking';
import { router, type Href } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import type { User } from '@supabase/supabase-js';
import {
  activateSupabaseLocalAccount,
  clearLocalSession,
  LocalRole,
  LocalUser,
  validateSupabaseLocalAccount,
} from '../services/LocalDatabase';
import {
  createAuthTraceId,
  getAuthErrorDetails,
  logAuthStage,
  runAuthStage,
} from '../services/authDiagnostics';
import { getPostSignInRoutes } from '../services/authNavigation';
import { supabase } from '../services/supabaseClient';

WebBrowser.maybeCompleteAuthSession();

const AUTH_STAGE_TIMEOUT_MS = 30_000;
const AUTH_LOCAL_STAGE_TIMEOUT_MS = 15_000;
const AUTH_BROWSER_TIMEOUT_MS = 120_000;
const PENDING_ROLE_KEY = 'skola_pending_auth_role';
const LEGACY_PENDING_CODE_KEY = 'skola_pending_lecturer_code';
const VERIFICATION_ERROR =
  'Lecturer verification could not be completed. Check your code and try again.';

export type Role = LocalRole | null;
export type AuthSignInResult = 'lecturer-code-required' | 'signed-in';

type LecturerActivationResponse = {
  status: 'activated' | 'already_activated' | 'rejected';
  role?: string;
  message?: string;
};

interface AuthContextType {
  user: LocalUser | null;
  role: Role;
  loading: boolean;
  lecturerActivationRequired: boolean;
  callbackError: string | null;
  signInWithGoogle: (role: LocalRole, traceId?: string) => Promise<AuthSignInResult>;
  activateLecturerCode: (lecturerCode: string) => Promise<void>;
  signOut: () => Promise<void>;
  clearCallbackError: () => void;
  pin: string | null;
  savePin: (pin: string) => Promise<void>;
  clearPin: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function getRole(value: unknown): LocalRole | null {
  if (value === 'student' || value === 'lecturer') return value;
  if (value === null) return null;
  throw new Error('The server returned an invalid account role.');
}

function getUserName(metadata: Record<string, unknown>, email: string): string {
  const name = metadata.full_name ?? metadata.name;
  return typeof name === 'string' && name.trim()
    ? name.trim()
    : email.split('@')[0];
}

function isAuthCallbackUrl(url: string): boolean {
  return url.startsWith('skoooola://auth/callback');
}

function parseActivationResponse(value: unknown): LecturerActivationResponse | null {
  if (!value || typeof value !== 'object') return null;
  const response = value as Record<string, unknown>;
  if (
    response.status !== 'activated' &&
    response.status !== 'already_activated' &&
    response.status !== 'rejected'
  ) {
    return null;
  }
  return {
    status: response.status,
    role: typeof response.role === 'string' ? response.role : undefined,
    message: typeof response.message === 'string' ? response.message : undefined,
  };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<LocalUser | null>(null);
  const [role, setRole] = useState<Role>(null);
  const [loading, setLoading] = useState(true);
  const [lecturerActivationRequired, setLecturerActivationRequired] = useState(false);
  const [callbackError, setCallbackError] = useState<string | null>(null);
  const [pin, setPin] = useState<string | null>(null);
  const signInInProgress = useRef(false);
  const callbackResults = useRef(new Map<string, Promise<AuthSignInResult>>());

  const clearPendingAuthentication = useCallback(async () => {
    await AsyncStorage.multiRemove([PENDING_ROLE_KEY, LEGACY_PENDING_CODE_KEY]);
  }, []);

  const getServerRole = useCallback(async (userId: string, traceId: string) => {
    const { data: sessionData, error: sessionError } = await runAuthStage(
      traceId,
      'role_session_validation',
      () => supabase.auth.getSession(),
      AUTH_LOCAL_STAGE_TIMEOUT_MS,
    );
    if (sessionError) throw sessionError;
    if (sessionData.session?.user.id !== userId) {
      throw new Error('The role request is not using the expected authenticated account.');
    }

    const { data, error } = await runAuthStage(
      traceId,
      'get_my_app_role',
      () => supabase.rpc('get_my_app_role'),
      AUTH_STAGE_TIMEOUT_MS,
    );
    if (error) throw error;
    return getRole(data);
  }, []);

  const completeAuthenticatedUser = useCallback(async (
    authUser: User,
    requestedRole: LocalRole | undefined,
    traceId: string,
    previouslyVerifiedRole?: LocalRole | null,
  ): Promise<AuthSignInResult> => {
    const assignedRole = previouslyVerifiedRole === undefined
      ? await getServerRole(authUser.id, traceId)
      : previouslyVerifiedRole;
    const selectedRole = requestedRole ?? assignedRole;

    if (assignedRole && requestedRole && assignedRole !== requestedRole) {
      await supabase.auth.signOut({ scope: 'local' });
      await clearPendingAuthentication();
      setLecturerActivationRequired(false);
      setUser(null);
      setRole(null);
      throw new Error(
        `This Google account is already registered as a ${assignedRole}. Please choose another Google account.`
      );
    }

    if (!selectedRole) {
      throw new Error('Choose Student or Lecturer and continue with Google again.');
    }

    if (!assignedRole && selectedRole === 'lecturer') {
      setUser(null);
      setRole(null);
      setLecturerActivationRequired(true);
      await AsyncStorage.setItem(PENDING_ROLE_KEY, 'lecturer');
      return 'lecturer-code-required';
    }

    const email = authUser.email;
    if (!email) throw new Error('Your Google account did not provide an email address.');

    if (!assignedRole) {
      await runAuthStage(
        traceId,
        'validate_local_identity',
        () =>
          validateSupabaseLocalAccount({
            supabaseUserId: authUser.id,
            email,
            role: selectedRole,
          }),
        AUTH_LOCAL_STAGE_TIMEOUT_MS,
      );

      const { error: claimError } = await runAuthStage(
        traceId,
        'claim_student_role',
        () => supabase.rpc('claim_student_role'),
        AUTH_STAGE_TIMEOUT_MS,
      );
      if (claimError) throw claimError;

      const confirmedRole = await getServerRole(authUser.id, traceId);
      if (confirmedRole !== 'student') {
        throw new Error('The server did not confirm the student account role.');
      }
    }

    const localUser = await runAuthStage(
      traceId,
      'link_local_identity',
      () =>
        activateSupabaseLocalAccount({
          supabaseUserId: authUser.id,
          email,
          name: getUserName(authUser.user_metadata, email),
          role: selectedRole,
        }),
      AUTH_LOCAL_STAGE_TIMEOUT_MS,
    );

    setUser(localUser);
    setRole(selectedRole);
    setLecturerActivationRequired(false);
    setCallbackError(null);
    await clearPendingAuthentication();

    const { initialRoute } = getPostSignInRoutes(
      selectedRole,
      assignedRole === null,
    );
    if (initialRoute === '/auth/welcome') {
      router.replace(
        `/auth/welcome?role=${selectedRole}&traceId=${encodeURIComponent(traceId)}` as Href
      );
    } else {
      router.replace(initialRoute as Href);
    }
    return 'signed-in';
  }, [clearPendingAuthentication, getServerRole]);

  const processOAuthCallbackOnce = useCallback(async (
    url: string,
    traceId: string,
  ): Promise<AuthSignInResult> => {
    const parsed = ExpoLinking.parse(url);
    const queryParams = parsed.queryParams ?? {};
    const fragment = url.includes('#') ? url.split('#')[1] : '';
    const fragmentParams = new URLSearchParams(fragment);
    const oauthError =
      (typeof queryParams.error_description === 'string' && queryParams.error_description) ||
      fragmentParams.get('error_description') ||
      (typeof queryParams.error === 'string' && queryParams.error) ||
      fragmentParams.get('error');
    if (oauthError) throw new Error('Google sign-in was not completed. Please try again.');

    const authorizationCode =
      (typeof queryParams.code === 'string' && queryParams.code) ||
      fragmentParams.get('code');
    const accessToken =
      (typeof queryParams.access_token === 'string' && queryParams.access_token) ||
      fragmentParams.get('access_token');
    const refreshToken =
      (typeof queryParams.refresh_token === 'string' && queryParams.refresh_token) ||
      fragmentParams.get('refresh_token');

    let returnedUserId: string | undefined;
    if (authorizationCode) {
      const { data, error } = await runAuthStage(
        traceId,
        'authorization_code_exchange',
        () => supabase.auth.exchangeCodeForSession(authorizationCode),
      );
      if (error) throw error;
      returnedUserId = data.session?.user.id;
    } else if (accessToken && refreshToken) {
      const { data, error } = await runAuthStage(
        traceId,
        'set_session_from_callback',
        () => supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        }),
      );
      if (error) throw error;
      returnedUserId = data.session?.user.id;
    } else {
      throw new Error('Google sign-in did not return an authorization code.');
    }

    const { data: persisted, error: persistedError } = await runAuthStage(
      traceId,
      'session_persistence_verification',
      () => supabase.auth.getSession(),
      AUTH_LOCAL_STAGE_TIMEOUT_MS,
    );
    if (persistedError) throw persistedError;
    const authUser = persisted.session?.user;
    if (!authUser || authUser.id !== returnedUserId) {
      throw new Error('The authenticated session was not persisted for the expected account.');
    }

    const storedRole = await AsyncStorage.getItem(PENDING_ROLE_KEY);
    const requestedRole =
      storedRole === 'student' || storedRole === 'lecturer'
        ? storedRole
        : undefined;
    if (!requestedRole) {
      const assignedRole = await getServerRole(authUser.id, traceId);
      if (!assignedRole) {
        await clearPendingAuthentication();
        await clearLocalSession();
        setUser(null);
        setRole(null);
        setLecturerActivationRequired(false);
        router.replace('/welcome');
        return 'signed-in';
      }
      return completeAuthenticatedUser(authUser, assignedRole, traceId, assignedRole);
    }
    const result = await completeAuthenticatedUser(authUser, requestedRole, traceId);
    if (result === 'lecturer-code-required') {
      router.replace('/auth/lecturer-activate' as Href);
    }
    return result;
  }, [clearPendingAuthentication, completeAuthenticatedUser, getServerRole]);

  const processOAuthCallback = useCallback(async (
    url: string,
    traceId = createAuthTraceId(),
  ): Promise<AuthSignInResult> => {
    const fingerprint = await Crypto.digestStringAsync(
      Crypto.CryptoDigestAlgorithm.SHA256,
      url,
    );
    const existing = callbackResults.current.get(fingerprint);
    if (existing) return existing;

    const processing = processOAuthCallbackOnce(url, traceId);
    callbackResults.current.set(fingerprint, processing);
    while (callbackResults.current.size > 8) {
      const oldest = callbackResults.current.keys().next().value;
      if (!oldest) break;
      callbackResults.current.delete(oldest);
    }
    return processing;
  }, [processOAuthCallbackOnce]);

  useEffect(() => {
    let active = true;

    const restoreSession = async () => {
      const traceId = createAuthTraceId();
      try {
        const initialUrl = await ExpoLinking.getInitialURL();
        if (initialUrl && isAuthCallbackUrl(initialUrl)) {
          await processOAuthCallback(initialUrl, traceId);
          return;
        }

        const { data, error } = await runAuthStage(
          traceId,
          'session_restore',
          () => supabase.auth.getSession(),
          AUTH_LOCAL_STAGE_TIMEOUT_MS,
        );
        if (error) throw error;
        const authUser = data.session?.user;
        if (!authUser) {
          await clearLocalSession();
          await clearPendingAuthentication();
          if (active) {
            setUser(null);
            setRole(null);
            setLecturerActivationRequired(false);
          }
          return;
        }

        const pendingRoleValue = await AsyncStorage.getItem(PENDING_ROLE_KEY);
        const pendingRole =
          pendingRoleValue === 'student' || pendingRoleValue === 'lecturer'
            ? pendingRoleValue
            : undefined;
        let previouslyVerifiedRole: LocalRole | null | undefined;
        if (!pendingRole) {
          previouslyVerifiedRole = await getServerRole(authUser.id, traceId);
          if (!previouslyVerifiedRole) {
            await clearLocalSession();
            await clearPendingAuthentication();
            if (active) {
              setUser(null);
              setRole(null);
              setLecturerActivationRequired(false);
              router.replace('/welcome');
            }
            return;
          }
        }
        const result = await completeAuthenticatedUser(
          authUser,
          pendingRole,
          traceId,
          previouslyVerifiedRole,
        );
        if (result === 'lecturer-code-required' && active) {
          router.replace('/auth/lecturer-activate' as Href);
        }
      } catch (error) {
        const details = getAuthErrorDetails(error);
        logAuthStage(traceId, 'session_restore', 'failed', details);
        await clearLocalSession();
        await clearPendingAuthentication();
        if (active) {
          setUser(null);
          setRole(null);
          setLecturerActivationRequired(false);
          setCallbackError(String(details.errorMessage));
          router.replace('/auth/callback' as Href);
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    const subscription = ExpoLinking.addEventListener('url', ({ url }) => {
      if (!isAuthCallbackUrl(url) || signInInProgress.current) return;
      const traceId = createAuthTraceId();
      void processOAuthCallback(url, traceId).catch((error: unknown) => {
        const details = getAuthErrorDetails(error);
        setCallbackError(String(details.errorMessage));
        router.replace('/auth/callback' as Href);
      });
    });

    void restoreSession();
    return () => {
      active = false;
      subscription.remove();
    };
  }, [
    clearPendingAuthentication,
    completeAuthenticatedUser,
    getServerRole,
    processOAuthCallback,
  ]);

  const signInWithGoogle = useCallback(async (
    selectedRole: LocalRole,
    suppliedTraceId?: string,
  ): Promise<AuthSignInResult> => {
    const traceId = suppliedTraceId ?? createAuthTraceId();
    signInInProgress.current = true;
    setCallbackError(null);

    try {
      await AsyncStorage.setItem(PENDING_ROLE_KEY, selectedRole);
      const { data: sessionData, error: sessionError } = await runAuthStage(
        traceId,
        'session_lookup',
        () => supabase.auth.getSession(),
        AUTH_LOCAL_STAGE_TIMEOUT_MS,
      );
      if (sessionError) throw sessionError;

      if (sessionData.session?.user) {
        return await completeAuthenticatedUser(
          sessionData.session.user,
          selectedRole,
          traceId,
        );
      }

      if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) {
        throw new Error(
          'Google sign-in needs the Skola development build. Expo Go cannot receive the configured Skola callback.'
        );
      }

      const redirectTo = makeRedirectUri({
        scheme: 'skoooola',
        path: 'auth/callback',
        native: 'skoooola://auth/callback',
      });
      const { data: oauthData, error: oauthError } = await runAuthStage(
        traceId,
        'oauth_start',
        () =>
          supabase.auth.signInWithOAuth({
            provider: 'google',
            options: { redirectTo, skipBrowserRedirect: true },
          }),
      );
      if (oauthError) throw oauthError;
      if (!oauthData.url) throw new Error('Supabase did not return a Google sign-in URL.');

      const browserResult = await runAuthStage(
        traceId,
        'oauth_browser',
        () => WebBrowser.openAuthSessionAsync(oauthData.url, redirectTo),
        AUTH_BROWSER_TIMEOUT_MS,
      );
      if (browserResult.type !== 'success') {
        throw new Error('Google sign-in was cancelled. No lecturer code was used.');
      }

      const result = await processOAuthCallback(browserResult.url, traceId);
      return result;
    } catch (error) {
      logAuthStage(traceId, 'sign_in', 'failed', getAuthErrorDetails(error));
      await clearPendingAuthentication();
      setLecturerActivationRequired(false);
      setUser(null);
      setRole(null);
      throw error;
    } finally {
      signInInProgress.current = false;
    }
  }, [clearPendingAuthentication, completeAuthenticatedUser, processOAuthCallback]);

  const activateLecturerCode = useCallback(async (lecturerCode: string): Promise<void> => {
    const normalizedCode = lecturerCode.trim();
    if (!normalizedCode) throw new Error('Enter your lecturer access code.');

    const traceId = createAuthTraceId();
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user) {
      throw new Error('Your Google session expired. Please sign in with Google again.');
    }

    const email = authData.user.email;
    if (!email) throw new Error('Your Google account did not provide an email address.');

    const { data, error } = await runAuthStage(
      traceId,
      'redeem_lecturer_access_code',
      () =>
        supabase.rpc('redeem_lecturer_access_code', {
          p_code: normalizedCode,
        }),
      AUTH_STAGE_TIMEOUT_MS,
    );
    if (error) {
      await clearPendingAuthentication();
      throw new Error(VERIFICATION_ERROR);
    }

    const response = parseActivationResponse(data);
    const legacyProductionSuccess = data === 'lecturer';
    if (!legacyProductionSuccess && (
      !response ||
      (response.status !== 'activated' && response.status !== 'already_activated') ||
      response.role !== 'lecturer'
    )) {
      await clearPendingAuthentication();
      throw new Error(response?.message ?? VERIFICATION_ERROR);
    }

    const assignedRole = await getServerRole(authData.user.id, traceId);
    if (assignedRole !== 'lecturer') {
      throw new Error('The server did not confirm lecturer authorization.');
    }

    const localUser = await runAuthStage(
      traceId,
      'link_local_identity',
      () =>
        activateSupabaseLocalAccount({
          supabaseUserId: authData.user.id,
          email,
          name: getUserName(authData.user.user_metadata, email),
          role: 'lecturer',
          allowRoleMismatch: true,
        }),
      AUTH_LOCAL_STAGE_TIMEOUT_MS,
    );

    setUser(localUser);
    setRole('lecturer');
    setLecturerActivationRequired(false);
    setCallbackError(null);
    await clearPendingAuthentication();
  }, [clearPendingAuthentication, getServerRole]);

  const signOut = useCallback(async () => {
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      await clearLocalSession();
      setUser(null);
      setRole(null);
      setLecturerActivationRequired(false);
      setCallbackError(null);
      await clearPendingAuthentication();
      router.replace('/welcome');
    } catch (error) {
      console.error('Error signing out:', error);
      Alert.alert('Error', 'Failed to sign out. Please try again.');
    }
  }, [clearPendingAuthentication]);

  const savePin = async (newPin: string) => setPin(newPin);
  const clearPin = async () => setPin(null);
  const clearCallbackError = () => setCallbackError(null);

  return (
    <AuthContext.Provider
      value={{
        user,
        role,
        loading,
        lecturerActivationRequired,
        callbackError,
        signInWithGoogle,
        activateLecturerCode,
        signOut,
        clearCallbackError,
        pin,
        savePin,
        clearPin,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
