/**
 * Details shown on the Privacy Policy and Terms pages.
 *
 * Set these in the repo-root `.env` before you build for production. Only names that start with
 * VITE_ are ever sent to the browser, so secrets in the same file stay private.
 *
 *   VITE_CONTACT_EMAIL   where people can write about privacy or their account (required by Google)
 *   VITE_OPERATOR_NAME   the person or company running the site (defaults to "the Creators.app team")
 */
export const CONTACT_EMAIL: string = import.meta.env.VITE_CONTACT_EMAIL ?? '';
export const OPERATOR: string = import.meta.env.VITE_OPERATOR_NAME || 'the Creators.app team';

/** Bump this whenever the policy or the terms change in a way people should know about. */
export const POLICY_UPDATED = '18 December 2026';
