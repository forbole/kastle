/** The hosted wallet service's terms, as ZKas settings and the consent sheet state them. */
export default function HostedDaemonTerms({
  className = "ml-6 list-disc space-y-1 text-xs text-daintree-300",
}: {
  className?: string;
}) {
  return (
    <ul aria-label="Hosted service terms" className={className}>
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
