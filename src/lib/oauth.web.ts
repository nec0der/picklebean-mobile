import {
  GoogleAuthProvider,
  signInWithPopup,
  User as FirebaseUser,
} from 'firebase/auth';
import { auth } from '@/config/firebase';

// No-op on web — native Google Sign-In SDK not needed
export const configureGoogleSignIn = (): void => {};

export interface OAuthUserInfo {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  providerId: string;
}

/**
 * Sign in with Google using Firebase popup flow (web)
 */
export const signInWithGoogle = async (): Promise<OAuthUserInfo> => {
  const provider = new GoogleAuthProvider();
  const result = await signInWithPopup(auth, provider);
  const user = result.user;

  return {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
    photoURL: user.photoURL,
    providerId: 'google.com',
  };
};

/**
 * Apple Sign-In not available on web
 */
export const signInWithApple = async (): Promise<OAuthUserInfo> => {
  throw new Error('Apple Sign-In is not available on web');
};

/**
 * No-op on web
 */
export const signOutFromGoogle = async (): Promise<void> => {};

/**
 * Apple Sign-In not available on web
 */
export const isAppleSignInAvailable = async (): Promise<boolean> => {
  return false;
};

/**
 * Check if user is OAuth user based on email domain
 */
export const isOAuthUser = (email: string | null | undefined): boolean => {
  if (!email) return false;
  return !email.endsWith('@picklebean.app');
};
