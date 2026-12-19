import { OAuth2Client } from 'google-auth-library';

export interface GoogleClaims {
  sub: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  nonce?: string;
}

/** Kept behind an interface so tests can supply tokens without calling Google. */
export interface GoogleVerifier {
  /** Throws unless the token is genuine, unexpired, and issued for our client id. */
  verify(idToken: string): Promise<GoogleClaims>;
}

export function createGoogleVerifier(clientId: string): GoogleVerifier {
  const client = new OAuth2Client();
  return {
    async verify(idToken) {
      // Checks signature (Google's published keys), issuer, expiry and audience.
      const ticket = await client.verifyIdToken({ idToken, audience: clientId });
      const p = ticket.getPayload();
      if (!p?.sub) throw new Error('Token has no subject');
      return {
        sub: p.sub,
        email: p.email,
        email_verified: p.email_verified,
        name: p.name,
        nonce: (p as { nonce?: string }).nonce,
      };
    },
  };
}
