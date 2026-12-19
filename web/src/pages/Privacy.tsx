import { Link } from 'react-router-dom';
import LegalLayout, { ContactLink, type LegalSection } from '../components/LegalLayout';
import { OPERATOR } from '../legal';

const SECTIONS: LegalSection[] = [
  {
    id: 'who',
    title: 'Who we are',
    body: (
      <>
        <p>
          Creators.app helps creators set up a personal website. It is run by {OPERATOR} (&ldquo;we&rdquo;, &ldquo;us&rdquo;). We
          decide why and how your personal information is used, which makes us the &ldquo;controller&rdquo; of it.
        </p>
        <p>
          You can reach us about anything in this policy at <ContactLink />.
        </p>
      </>
    ),
  },
  {
    id: 'collect',
    title: 'What we collect',
    body: (
      <>
        <p>We only collect what the service needs to work.</p>
        <ul>
          <li>
            <strong>Account details.</strong> Your email address (once you have confirmed it), your name, and, if you add one, your profile
            photo. We re-save the photo as a 512&times;512 image and do not keep the original file.
          </li>
          <li>
            <strong>Your password, if you set one.</strong> We never store the password itself, only a salted one-way hash made with
            Argon2id. We cannot read it or send it to you.
          </li>
          <li>
            <strong>Sign in with Google.</strong> When you choose Google, Google tells us your email address, whether Google has verified
            it, your name, and a unique Google account identifier. We ask for nothing else. We do not receive your contacts, files, calendar,
            or any other Google data, and we do not call any other Google service on your behalf.
          </li>
          <li>
            <strong>Mobile number (demo only).</strong> In this version, phone sign-in runs in a demonstration mode. No text message is sent,
            and only approved numbers work, mainly a fixed test number. If you use one, that number is stored with a demo account. The sign-in code step is handled
            by Firebase Authentication (a Google service), which receives the number you type. Please do not enter a real number.
          </li>
          <li>
            <strong>Your website settings.</strong> The page address (such as <code>creators.app/your-name</code>), accent colour, light or
            dark theme and layout.
          </li>
          <li>
            <strong>Security information.</strong> Each sign-in session, and a security log of events such as &ldquo;signed in&rdquo; or
            &ldquo;wrong password&rdquo;, record your IP address and browser details (the user agent). We use these to spot and stop attacks.
          </li>
          <li>
            <strong>One-time codes.</strong> Email codes and password-reset links are stored only as hashes and stop working after 10 and 30
            minutes. Codes are deleted soon after they expire.
          </li>
        </ul>
        <p>We do not ask for payment details, government IDs, or your precise location.</p>
      </>
    ),
  },
  {
    id: 'use',
    title: 'How we use it',
    body: (
      <>
        <ul>
          <li>To create your account, sign you in and keep you signed in.</li>
          <li>To email you a verification code, a sign-in code, or a password-reset link when you ask for one, and to tell you when your password has changed.</li>
          <li>To show your name, photo and settings on your website.</li>
          <li>To protect accounts and the service, for example by limiting repeated guesses and investigating suspicious activity.</li>
        </ul>
        <p>
          We do not sell your information, we do not show advertising, and we do not use your information to build profiles about you.
          The emails we send are about your account only. They are not marketing.
        </p>
      </>
    ),
  },
  {
    id: 'google',
    title: 'Google user data',
    body: (
      <>
        <p>
          We use Google only for sign-in. We request the basic <code>openid</code>, <code>email</code> and <code>profile</code> information
          and use it to create or recognise your account. We do not share it with anyone else, use it for advertising, or let people read it
          other than as needed to run your account.
        </p>
        <p>
          Creators.app&apos;s use and transfer to any other app of information received from Google APIs will adhere to the{' '}
          <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">
            Google API Services User Data Policy
          </a>
          , including the Limited Use requirements.
        </p>
        <p>
          You can stop Google sign-in from working with your account at any time by removing Creators.app in your{' '}
          <a href="https://myaccount.google.com/connections" target="_blank" rel="noreferrer">
            Google account settings
          </a>
          .
        </p>
      </>
    ),
  },
  {
    id: 'cookies',
    title: 'Cookies',
    body: (
      <>
        <p>We use two small cookies, and both are essential to sign-in. We do not use advertising, analytics or tracking cookies.</p>
        <ul>
          <li>
            <strong>Session cookie.</strong> Keeps you signed in. It is hidden from page scripts (HttpOnly) and lasts until you sign out, 7
            days without use, or 30 days in total, whichever comes first.
          </li>
          <li>
            <strong>Google sign-in cookie.</strong> A random value that lives for 5 minutes and proves a Google sign-in was started on this
            device.
          </li>
        </ul>
        <p>
          When you use the Google button, Google&apos;s own sign-in script runs on the page and Google may set its own cookies, under
          Google&apos;s privacy policy.
        </p>
      </>
    ),
  },
  {
    id: 'sharing',
    title: 'Who we share it with',
    body: (
      <>
        <p>We share information only with the companies that help us run the service, and only what each one needs.</p>
        <ul>
          <li>
            <strong>Google</strong>, to confirm your sign-in when you choose Sign in with Google.
          </li>
          <li>
            <strong>Firebase Authentication (Google)</strong>, for the demo phone sign-in only. It receives the test number you type and
            uses Google reCAPTCHA to tell people from bots, under Google&apos;s privacy policy.
          </li>
          <li>
            <strong>Our email delivery provider</strong>, which receives your email address and the message when we send you a code or link.
          </li>
          <li>
            <strong>Our hosting and database providers</strong>, which store the information described above on our behalf.
          </li>
          <li>
            <strong>Have I Been Pwned</strong>, when the password breach check is on. We send only the first five characters of a one-way
            hash of a new password, never the password and never your email, so they cannot tell who you are or what you typed.
          </li>
        </ul>
        <p>
          We may also disclose information if the law requires it, or to protect people&apos;s safety or the security of the service. We do
          not otherwise share or sell it.
        </p>
      </>
    ),
  },
  {
    id: 'keep',
    title: 'How long we keep it',
    body: (
      <ul>
        <li>Account details and website settings stay until you ask us to delete your account.</li>
        <li>Sessions expire after 7 days without use or 30 days in total.</li>
        <li>Email codes and reset links expire within 10 and 30 minutes and are cleared soon after.</li>
        <li>Security log entries are kept for as long as we need them to protect the service and investigate abuse.</li>
      </ul>
    ),
  },
  {
    id: 'rights',
    title: 'Your choices and rights',
    body: (
      <>
        <p>
          You can change your name, photo and website settings yourself from your profile and dashboard. For anything else, write to us at{' '}
          <ContactLink />. You can ask us to:
        </p>
        <ul>
          <li>give you a copy of the information we hold about you,</li>
          <li>correct information that is wrong,</li>
          <li>delete your account and the information that goes with it. We will do this within 30 days of confirming the request is yours.</li>
        </ul>
        <p>
          Depending on where you live, you may have further rights under laws such as the GDPR or India&apos;s Digital Personal Data
          Protection Act, including the right to object to or restrict how we use your information and to complain to your local data
          protection authority. We will honour those rights.
        </p>
      </>
    ),
  },
  {
    id: 'security',
    title: 'How we protect it',
    body: (
      <p>
        Passwords are stored as Argon2id hashes. Sign-in codes are single-use, expire quickly and lock after five wrong tries. Sessions use
        HttpOnly cookies and are replaced on every sign-in. Repeated attempts are rate-limited, requests from other websites are rejected,
        and connections use HTTPS. No system is perfectly secure, so if we learn of a breach that affects you we will tell you and the
        authorities where the law requires it.
      </p>
    ),
  },
  {
    id: 'children',
    title: 'Children',
    body: (
      <p>
        Creators.app is not for children under 13 (or under 16 where the law sets a higher age). We do not knowingly collect their
        information. If you think a child has given us theirs, write to us and we will delete it.
      </p>
    ),
  },
  {
    id: 'changes',
    title: 'Changes to this policy',
    body: (
      <p>
        If we change this policy we will update the date at the top. If a change matters to you, such as using your information in a new way,
        we will tell you by email or in the app before it takes effect. Our <Link to="/terms">Terms of Service</Link> explain the rules for
        using Creators.app.
      </p>
    ),
  },
  {
    id: 'contact',
    title: 'Contact us',
    body: (
      <p>
        Questions, requests or complaints about privacy: <ContactLink />.
      </p>
    ),
  },
];

export default function Privacy() {
  return (
    <LegalLayout
      title="Privacy Policy"
      intro="This explains what Creators.app collects when you sign in and use it, why, who sees it, and the choices you have. We have kept it short and plain."
      sections={SECTIONS}
    />
  );
}
