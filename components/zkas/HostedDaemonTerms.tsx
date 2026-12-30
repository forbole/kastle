/** The hosted wallet service's terms in full, as ZKas settings states them. */
export default function HostedDaemonTerms() {
  return (
    <ul
      aria-label="Hosted service terms"
      className="ml-4 list-disc space-y-2 text-sm text-daintree-300"
    >
      <li>
        wallet.zkas.info keeps this wallet’s viewing key until you remove the
        wallet from Kastle.
      </li>
      <li>
        The service can see this wallet’s balance and history, but it cannot
        spend: the spending key never leaves Kastle.
      </li>
      <li>
        Service logs are kept for 5 days and contain no IP address, wallet
        address, amount or memo.
      </li>
      <li>
        Removing the wallet from Kastle deletes its viewing key from
        wallet.zkas.info.
      </li>
      <li>
        Wallet registrations and removals count against a limit of 6 per minute
        per IP address, shared by every wallet on that connection and by anyone
        else behind the same address. Over Tor the limit is 60 per minute,
        shared by all Tor users.
      </li>
    </ul>
  );
}

const CONSENT_TERMS = [
  ["What the service can see", "This wallet’s balance and history."],
  [
    "Can the service spend your money?",
    "No. The key that pays (your spending key) never leaves Kastle.",
  ],
  [
    "How long the viewing key is kept",
    "Until you remove the wallet from Kastle. Removing it deletes the viewing key from wallet.zkas.info.",
  ],
  [
    "Service logs",
    "Kept for 5 days. No IP address, wallet address, amount or memo in them.",
  ],
];

/**
 * The same terms in plainer words, for the consent sheet. The registration
 * limit is left to ZKas settings and to the notice shown when it is reached.
 * When the service changes, update both lists and the T&C on kastle.cc.
 */
export function HostedDaemonConsentTerms() {
  return (
    <ul aria-label="Hosted service terms" className="space-y-3">
      {CONSENT_TERMS.map(([label, value]) => (
        <li key={label}>
          <p className="font-semibold text-daintree-300">{label}</p>
          <p>{value}</p>
        </li>
      ))}
    </ul>
  );
}
