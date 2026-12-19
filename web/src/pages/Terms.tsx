import { Link } from 'react-router-dom';
import LegalLayout, { ContactLink, type LegalSection } from '../components/LegalLayout';
import { OPERATOR } from '../legal';

const SECTIONS: LegalSection[] = [
  {
    id: 'agree',
    title: 'Agreeing to these terms',
    body: (
      <p>
        These terms are an agreement between you and {OPERATOR} about using Creators.app. By creating an account or using the service you
        agree to them and to our <Link to="/privacy">Privacy Policy</Link>. If you do not agree, please do not use Creators.app.
      </p>
    ),
  },
  {
    id: 'service',
    title: 'What Creators.app is',
    body: (
      <>
        <p>
          Creators.app lets you sign in, set up a profile and design a personal website. The service is new and still being built. Some
          parts are labelled &ldquo;Soon&rdquo; or &ldquo;Demo&rdquo; and may be unfinished, change, or be removed.
        </p>
        <p>
          <strong>Mobile number sign-in is a demonstration.</strong> No text message is sent. It works only for a fixed test number whose
          code is published on the sign-in page, so anyone can open that demo account. Never use a demo account for anything private or
          valuable.
        </p>
      </>
    ),
  },
  {
    id: 'account',
    title: 'Your account',
    body: (
      <ul>
        <li>You must be at least 13 years old (or older if your country sets a higher age for online services).</li>
        <li>Give accurate information and keep it up to date.</li>
        <li>One person, one account. Do not share your sign-in details, and keep your password and codes secret.</li>
        <li>You are responsible for what happens under your account. Tell us at once if you think someone else has got into it.</li>
      </ul>
    ),
  },
  {
    id: 'use',
    title: 'Acceptable use',
    body: (
      <>
        <p>Please do not:</p>
        <ul>
          <li>break the law or other people&apos;s rights, or post anything unlawful, hateful, harassing, or sexually explicit involving minors;</li>
          <li>impersonate another person or organisation, or mislead people about who you are;</li>
          <li>upload malware, or try to probe, overload, scrape, or break into the service or other people&apos;s accounts;</li>
          <li>get around limits and protections, such as rate limits or sign-in checks;</li>
          <li>use Creators.app to send spam.</li>
        </ul>
      </>
    ),
  },
  {
    id: 'content',
    title: 'Your content',
    body: (
      <>
        <p>
          Your name, photo and website settings remain yours. You give us permission to store them, process them (for example, resize a
          photo) and display them on your website and in your account, only so we can run the service for you. This permission ends when
          you delete your account, apart from short-lived backups.
        </p>
        <p>You promise that you have the right to use what you upload and that it does not break these terms.</p>
      </>
    ),
  },
  {
    id: 'google',
    title: 'Sign in with Google',
    body: (
      <p>
        If you sign in with Google, Google&apos;s own terms and privacy policy apply to your Google account. We use it only to confirm who
        you are, as described in our <Link to="/privacy">Privacy Policy</Link>.
      </p>
    ),
  },
  {
    id: 'ending',
    title: 'Ending your use',
    body: (
      <>
        <p>
          You can stop using Creators.app at any time and ask us to delete your account at <ContactLink />. We may suspend or close accounts
          that break these terms, put others at risk, or have been inactive for a long time. Where we reasonably can, we will tell you why.
        </p>
      </>
    ),
  },
  {
    id: 'warranty',
    title: 'No guarantees',
    body: (
      <p>
        We work hard to keep Creators.app running and safe, but it is provided &ldquo;as is&rdquo; and &ldquo;as available&rdquo;. We do not
        promise it will be uninterrupted, error-free, or fit for a particular purpose, or that nothing will be lost. Keep your own copy of
        anything important.
      </p>
    ),
  },
  {
    id: 'liability',
    title: 'Limits on our responsibility',
    body: (
      <p>
        To the extent the law allows, we are not liable for indirect or consequential losses, or for loss of profits, data or goodwill, arising
        from your use of Creators.app. Nothing here limits responsibility that cannot be limited by law, such as for fraud or for death or
        personal injury caused by negligence.
      </p>
    ),
  },
  {
    id: 'changes',
    title: 'Changes to these terms',
    body: (
      <p>
        We may update these terms as the service grows. We will change the date at the top and, for important changes, tell you by email or
        in the app before they apply. If you keep using Creators.app after a change takes effect, you accept the new terms.
      </p>
    ),
  },
  {
    id: 'law',
    title: 'Governing law',
    body: (
      <p>
        These terms are governed by the laws of the place where {OPERATOR} is established, and the courts there can settle disputes, unless
        local consumer law gives you the right to go elsewhere.
      </p>
    ),
  },
  {
    id: 'contact',
    title: 'Contact us',
    body: (
      <p>
        Questions about these terms: <ContactLink />.
      </p>
    ),
  },
];

export default function Terms() {
  return (
    <LegalLayout
      title="Terms of Service"
      intro="The simple rules for using Creators.app: what you can expect from us and what we expect from you."
      sections={SECTIONS}
    />
  );
}
