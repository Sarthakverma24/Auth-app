/** Shown wherever the fake SMS provider is in play, so nobody mistakes it for real phone sign-in. */
export default function DemoBanner({ bar = false }: { bar?: boolean }) {
  return (
    <div className={bar ? 'demo-banner demo-bar' : 'demo-banner'} role="note">
      {bar ? (
        <>
          <strong>Demo account.</strong> It signed in with a test phone number, so no real text message was involved. A real SMS
          provider (a paid service) is needed for real numbers.
        </>
      ) : (
        <>
          <strong>Demo mode.</strong> No text message is sent and any 6-digit code works. A real SMS provider (a paid service)
          is needed before launch.
        </>
      )}
    </div>
  );
}
