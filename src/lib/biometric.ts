/**
 * Lightweight biometric/device unlock using WebAuthn (works on iOS/Android
 * Safari/Chrome PWAs and inside Capacitor WebView). No native plugin
 * required. Falls back gracefully when unsupported.
 *
 * Strategy: register a platform authenticator credential keyed to the user's
 * device. On unlock, prompt the OS biometric (Face ID / Touch ID /
 * fingerprint) to satisfy the credential. We don't verify the assertion
 * server-side — this is purely a local app-lock gate.
 */

const ENABLED_KEY = "grim_biometric_enabled";
const CRED_KEY = "grim_biometric_cred_id";
const SESSION_KEY = "grim_biometric_unlocked";
/** Legacy key: used to hold the password (base64). Never written any more. */
const LEGACY_LOGIN_CREDS_KEY = "grim_biometric_login_creds";
/**
 * Parked Supabase refresh token. When biometrics are on and the user signs
 * out, we sign out locally only and park the refresh token here so a
 * fingerprint can resume the session. The password is never stored.
 * A refresh token is revocable server-side (global sign-out / password
 * change) and is the same kind of secret Supabase already keeps for a
 * signed-in session.
 */
const PARKED_SESSION_KEY = "grim_biometric_parked_session";

interface ParkedSession {
  refresh_token: string;
  nickname?: string;
}

/** Remove any password stored by older app versions. Safe to call often. */
export const purgeLegacyBiometricPassword = () => {
  try {
    if (typeof localStorage !== "undefined") localStorage.removeItem(LEGACY_LOGIN_CREDS_KEY);
  } catch {
    /* ignore */
  }
};
purgeLegacyBiometricPassword();

/** Park a refresh token behind the biometric gate (called before a local sign-out). */
export const parkBiometricSession = (refreshToken: string, nickname?: string) => {
  if (!refreshToken) return;
  try {
    const payload: ParkedSession = { refresh_token: refreshToken, nickname };
    localStorage.setItem(PARKED_SESSION_KEY, JSON.stringify(payload));
  } catch {
    /* ignore */
  }
};

export const hasBiometricLogin = () =>
  typeof localStorage !== "undefined" && !!localStorage.getItem(PARKED_SESSION_KEY);

export const clearBiometricLogin = () => {
  try {
    localStorage.removeItem(PARKED_SESSION_KEY);
    localStorage.removeItem(LEGACY_LOGIN_CREDS_KEY);
  } catch {
    /* ignore */
  }
};

/** Prompt biometric, then return the parked session on success. */
export const getBiometricLogin = async (): Promise<ParkedSession | null> => {
  if (!hasBiometricLogin()) return null;
  const ok = await verifyBiometric();
  if (!ok) return null;
  try {
    const raw = localStorage.getItem(PARKED_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ParkedSession;
    return parsed?.refresh_token ? parsed : null;
  } catch {
    return null;
  }
};

const isSupported = () =>
  typeof window !== "undefined" &&
  typeof (window as any).PublicKeyCredential !== "undefined" &&
  typeof navigator !== "undefined" &&
  !!navigator.credentials;

export const isBiometricSupported = async (): Promise<boolean> => {
  if (!isSupported()) return false;
  try {
    return await (window as any).PublicKeyCredential
      .isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
};

export const isBiometricEnabled = () =>
  typeof localStorage !== "undefined" && localStorage.getItem(ENABLED_KEY) === "1";

const randBytes = (n: number) => {
  const a = new Uint8Array(n);
  crypto.getRandomValues(a);
  return a;
};

/** Register a platform authenticator and store the credential id locally. */
export const enableBiometric = async (userId: string, displayName: string): Promise<boolean> => {
  if (!(await isBiometricSupported())) return false;
  try {
    const cred = (await navigator.credentials.create({
      publicKey: {
        challenge: randBytes(32),
        rp: { name: "Grim", id: window.location.hostname },
        user: {
          id: new TextEncoder().encode(userId),
          name: displayName || "grim-user",
          displayName: displayName || "Grim",
        },
        pubKeyCredParams: [
          { type: "public-key", alg: -7 },   // ES256
          { type: "public-key", alg: -257 }, // RS256
        ],
        authenticatorSelection: {
          authenticatorAttachment: "platform",
          userVerification: "required",
          residentKey: "preferred",
        },
        timeout: 60000,
        attestation: "none",
      },
    })) as PublicKeyCredential | null;
    if (!cred) return false;
    const id = btoa(String.fromCharCode(...new Uint8Array(cred.rawId)));
    localStorage.setItem(CRED_KEY, id);
    localStorage.setItem(ENABLED_KEY, "1");
    sessionStorage.setItem(SESSION_KEY, "1");
    return true;
  } catch (e) {
    console.warn("[biometric] enroll failed", e);
    return false;
  }
};

export const disableBiometric = () => {
  localStorage.removeItem(ENABLED_KEY);
  localStorage.removeItem(CRED_KEY);
  clearBiometricLogin();
  sessionStorage.removeItem(SESSION_KEY);
};

const b64ToBytes = (b64: string) => {
  const bin = atob(b64);
  const a = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
  return a;
};

/** Prompt biometric to unlock. Returns true on success. */
export const verifyBiometric = async (): Promise<boolean> => {
  if (!isSupported()) return false;
  const credId = localStorage.getItem(CRED_KEY);
  try {
    await navigator.credentials.get({
      publicKey: {
        challenge: randBytes(32),
        timeout: 60000,
        userVerification: "required",
        ...(credId
          ? { allowCredentials: [{ id: b64ToBytes(credId), type: "public-key" }] }
          : {}),
      },
    });
    sessionStorage.setItem(SESSION_KEY, "1");
    return true;
  } catch (e) {
    console.warn("[biometric] verify failed", e);
    return false;
  }
};

/** Gate the app at startup. Resolves once unlocked (or skipped). */
export const ensureUnlocked = async (): Promise<boolean> => {
  if (!isBiometricEnabled()) return true;
  if (sessionStorage.getItem(SESSION_KEY) === "1") return true;
  return await verifyBiometric();
};
