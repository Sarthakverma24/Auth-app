import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';

export interface FirebasePhoneClaims {
  /** The phone number Firebase verified, in E.164. */
  phone: string;
  /** Seconds since the epoch at which the person last proved the code. */
  authTime: number;
}

/** Kept behind an interface so tests can supply tokens without calling Google. */
export interface FirebaseVerifier {
  /** Throws unless the token is a genuine, unexpired Firebase phone sign-in for our project. */
  verify(idToken: string): Promise<FirebasePhoneClaims>;
}

const KEYS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

/**
 * Checks a Firebase ID token the way Google documents it: RS256 signature against Google's published
 * keys, issuer `https://securetoken.google.com/<project>`, audience `<project>`, and not expired.
 * Then it requires that the sign-in was by phone and carries a number.
 */
export function createFirebaseVerifier(projectId: string, keys: JWTVerifyGetKey = createRemoteJWKSet(new URL(KEYS_URL))): FirebaseVerifier {
  return {
    async verify(idToken) {
      const { payload } = await jwtVerify(idToken, keys, {
        algorithms: ['RS256'],
        issuer: `https://securetoken.google.com/${projectId}`,
        audience: projectId,
      });
      const firebase = payload.firebase as { sign_in_provider?: string } | undefined;
      const phone = payload.phone_number;
      const authTime = payload.auth_time;
      if (!payload.sub || firebase?.sign_in_provider !== 'phone') throw new Error('Not a phone sign-in');
      if (typeof phone !== 'string' || !phone) throw new Error('Token has no phone number');
      if (typeof authTime !== 'number') throw new Error('Token has no auth_time');
      return { phone, authTime };
    },
  };
}
