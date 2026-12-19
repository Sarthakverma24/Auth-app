import type { Mail } from './mailer.js';

type Body = Omit<Mail, 'to'>;

// Only server-made values go into these templates (digits, our own URL, a random token),
// never anything the user typed, so there is nothing to escape or inject.

export const verificationEmail = (code: string, minutes: number): Body => ({
  subject: `${code} is your Creators.app verification code`,
  text: `Your Creators.app verification code is ${code}.\n\nIt expires in ${minutes} minutes. If you did not try to sign up, you can ignore this email: no account is active until the code is entered.`,
  html: `<p>Your Creators.app verification code is</p><p style="font-size:28px;font-weight:700;letter-spacing:6px">${code}</p><p>It expires in ${minutes} minutes. If you did not try to sign up, you can ignore this email: no account is active until the code is entered.</p>`,
});

export const loginCodeEmail = (code: string, minutes: number): Body => ({
  subject: `${code} is your Creators.app sign-in code`,
  text: `Your Creators.app sign-in code is ${code}.\n\nIt works once and expires in ${minutes} minutes. If you did not ask to sign in, ignore this email and do not share the code with anyone: nobody can sign in without it.`,
  html: `<p>Your Creators.app sign-in code is</p><p style="font-size:28px;font-weight:700;letter-spacing:6px">${code}</p><p>It works once and expires in ${minutes} minutes. If you did not ask to sign in, ignore this email and do not share the code with anyone: nobody can sign in without it.</p>`,
});

export const resetEmail =(link: string, minutes: number): Body => ({
  subject: 'Reset your Creators.app password',
  text: `Someone asked to reset the password for this Creators.app account.\n\nSet a new password here (the link works once and expires in ${minutes} minutes):\n${link}\n\nIf this was not you, ignore this email. Your password has not changed.`,
  html: `<p>Someone asked to reset the password for this Creators.app account.</p><p><a href="${link}">Set a new password</a><br>The link works once and expires in ${minutes} minutes.</p><p>If this was not you, ignore this email. Your password has not changed.</p>`,
});

export const passwordChangedEmail = (): Body => ({
  subject: 'Your Creators.app password was changed',
  text: 'The password for your Creators.app account was just changed, and you were signed out everywhere.\n\nIf this was you, there is nothing to do. If it was not, reset your password straight away from the sign-in page.',
  html: '<p>The password for your Creators.app account was just changed, and you were signed out everywhere.</p><p>If this was you, there is nothing to do. If it was not, reset your password straight away from the sign-in page.</p>',
});
