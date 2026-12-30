# Experimental ZKas support

Kastle can manage ZKas shielded accounts alongside its existing Kaspa wallets. The feature is available on **ZKas Mainnet** only after **Experimental features** and its **ZKas Mainnet** toggle are on. ZKas has its own `zkas:` address format, balance, wallet daemon, and payment flow. Kaspa Mainnet and Testnet continue to use the existing Kaspa wallet flow.

## Choose a network and wallet

1. Unlock Kastle, open **Settings → Experimental features**, and turn on **Experimental features**, then **ZKas Mainnet**. The **Try ZKas** sheet explains the network. Choose **Switch now**, or **Cancel** to leave ZKas off. On first use the toggle turns on only after you accept the terms.
2. On first use, read and accept the hosted service terms, then choose **Continue** on **Allow Kastle to connect** and approve access to both hosts in the browser. Kastle shares the selected wallet's full viewing key, allowing the daemon to see its addresses, balance, and transaction history. The spending key remains inside Kastle. Custom origins and an optional private daemon credential are under **Settings → ZKas daemon → Advanced settings**.
3. Kastle then selects **ZKas Mainnet · Experimental**. Open the wallet switcher and select a recovery-phrase account or imported ZKas spending-seed wallet.
4. To return to Kaspa, select **Mainnet** or **Testnet T10** in the network picker. Turning off Experimental features returns the dashboard to Kaspa Mainnet and blocks ZKas requests.

The wallet switcher follows the selected network. Switching wallets does not silently change networks.

| Selected network             | Wallets in the switcher                                                                                        | Address shown                          |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| Kaspa Mainnet or Testnet T10 | Recovery phrase, imported Kaspa private key, and Ledger                                                        | Kaspa address for the selected network |
| ZKas Mainnet                 | Eligible recovery-phrase accounts, imported ZKas spending seeds, and legacy wallets with an attached ZKas seed | `zkas:` shielded address               |

### Wallets and backups

ZKas is a separate shielded network. For an ordinary Kastle recovery-phrase wallet, the ZKAS asset follows the selected account index and the Kastle backup phrase also recovers its ZKas spending account. An imported Kaspa private key does not automatically become a ZKas spending seed. A phrase with a BIP39 passphrase and a Ledger wallet remain unsupported.

If you have a 32-byte ZKas spending seed in 64-character hexadecimal form, enable **Experimental features**, connect the wallet daemon, open **Import Wallet**, and choose **ZKas spending seed**. Select **Show derived address** and compare the preview with the address from the wallet or CLI that generated the seed before choosing **Import this ZKas seed**. Kastle stores it as an independent encrypted ZKas wallet, registers its FVK with the configured daemon, and scans from genesis because an imported seed may have older activity. The full-page import ends at **Accounts Imported**; choose **Back to extension** to open the compact wallet dashboard. Your Kaspa recovery phrase does **not** recover this imported seed: use the password-gated **Back up ZKas spending seed** view and keep an offline copy. Removing the wallet without that backup can make its funds unrecoverable. Importing the same seed twice is refused, including one attached by an earlier Kastle build. Never paste a spending seed into the local test page or a website.

An ordinary recovery phrase derives a ZKas spending account at each supported account index; the same phrase backs up those accounts. An imported ZKas spending seed supports account 0 only. Importing a 32-byte value as a Kaspa private key while viewing ZKas switches back to Kaspa and does not create a ZKas wallet. Importing those same bytes as a ZKas seed derives a separate ZKas identity and switches to ZKas Mainnet; compare its previewed address before confirming. The address dropdown and receive screen derive the selected ZKas address locally without querying the daemon. Open the ZKAS asset screen to read its synced balance.

The [current upstream CLI guide](https://github.com/firecash/zkas-rusty/blob/main/docs/CLI-WALLET.md) describes `shielded-pay` as a testing tool and does not document a `new` command. Check the version you installed and confirm that its output is a real 32-byte spending seed and that Kastle derives the expected address. Do not use a CLI test seed to hold funds.

## Set up a wallet daemon

Kastle prefills `https://zkwd.mooncake.space` as the mainnet wallet daemon and `https://matjam.mooncake.space` as the separate history index. You can replace either with a compatible origin. A compatible [`zkas-walletd`](https://github.com/firecash/zkas-rusty/blob/main/docs/WALLETD.md) connects to a ZKas full node over its configured node RPC, scans shielded notes, maintains witnesses, prepares proofs, and submits signed payments to the network. Kastle talks to walletd over its wallet API; the extension does not directly contact the full node for shielded transactions.

1. Run a compatible `zkas-walletd` with complete shielded history and point its `--rpc-server` setting to a ZKas full node. A mining-only or history-pruned node cannot establish a final balance. See [upstream walletd documentation](https://github.com/firecash/zkas-rusty/blob/main/docs/WALLETD.md).
2. Unlock Kastle, open **Settings → Experimental features**, and turn on **Experimental features**, then **ZKas Mainnet**. First-time setup from this page offers the hosted service, which receives the selected wallet's viewing key once you accept its terms and continue. To use your own service, choose **Use my own service** on the terms sheet: it opens **Settings → ZKas daemon** before anything is shared.
3. Review the prefilled walletd and history-index origins, or edit either under **Advanced settings**. Review the viewing-key disclosure and approve the browser's prompt for both hosts. Use HTTPS for a remote daemon, or `http://localhost` / `http://127.0.0.1` for a local one. Kastle verifies the daemon network and current DAA score when you connect; merely having default URLs does not grant host access or share a viewing key.
4. Choose **Share viewing key and connect**. If the selected wallet supports ZKas, Kastle immediately registers its FVK and requests recoverable history. A newly generated recovery-phrase wallet uses the daemon's current DAA score only for that first registration. Kastle does not store that daemon-provided score. A restored recovery phrase, imported ZKas seed, registration retry, or later daemon change registers with birthday `0` and scans from genesis so a daemon cannot persistently suppress older notes with a false birthday.
5. Reopen the ZKAS asset screen to refresh its status while walletd syncs; it does not poll automatically. Continue only when **Shielded balance synced** appears. A syncing or incomplete-history warning means the balance is not final and sending stays disabled. Receive uses the ZKas address shown there or its QR code.

For a public walletd behind a token-requiring proxy, Kastle's setup and import connectivity probe sends `GET /api/status` with a fresh random 32-character lowercase hexadecimal `X-Wallet-Token`. The probe does not register a wallet or send its FVK. Once an account is available, wallet requests use that account's separate, locally derived token. The proxy must accept a previously unseen token for status and watch registration; token syntax alone does not limit the number of wallets a public service can register, so the operator also needs admission and resource limits.

The minimum non-custodial proxy routes used by Kastle are `GET /api/status`, `GET /api/wallet/balance`, `GET /api/wallet/history`, and `POST /api/wallet/watch`, `POST /api/wallet/prepare`, and `POST /api/wallet/submit`. A proxy that blocks `prepare` or `submit` permits balance viewing but prevents Kastle from sending. Under walletd's `--no-custodial` mode, `prepare` constructs a proof without a spending key; Kastle verifies the prepared payment and signs locally; `submit` relays the signed bundle. Walletd's submit endpoint identifies a pending payment by its random session and checks the supplied spend signatures; a proxy's token-format check alone does not authorize that session. The operator must independently review and constrain these public routes before enabling payments. Custodial seed, reveal, and send routes are not part of Kastle's contract.

The daemon receives the full viewing key, scan birthday, and a wallet-scoped token. It can identify the wallet's addresses and observe its balance, incoming and outgoing activity, recipients recoverable through the outgoing viewing key, and plaintext memos submitted for sending. It does not receive the phrase, spending seed, or signing key. Kastle binds registration to the exact daemon URL approved at the start of setup and serializes settings writes across extension windows so a concurrent network change cannot silently restore an older daemon. Kastle uses walletd's watch-only `prepare` and `submit` path, not its custodial seed-import or send endpoints. Kastle's pinned signer checks the recipient, amount, memo, and actual fee encoded in the prepared bundle before returning signatures. The daemon's fee number shown after a send is its report; the signer verifies the maximum fee ceiling.

## Receive and send

**Receive** shows the selected `zkas:` address and QR code even before the daemon has synced. Verify the selected network and wallet before sharing it. A daemon is required for balance and recent activity.

For a payment, open **ZKAS → Send**, enter a mainnet ZKas recipient, an amount in ZKAS, the maximum fee you approve, and optionally a memo of at most **512 UTF-8 bytes**. The form counts bytes, so some characters use more than one byte. An empty memo is omitted; other whitespace is preserved. Review the source address, recipient, amount, fee ceiling, and exact memo text before choosing **Confirm and send**. Keep the Kastle window open while walletd prepares the proof. Kastle requires a synced daemon with complete history and enough reported balance. It refuses a partial prepared payment. After local verification and signing, walletd submits the signed transaction through its node connection. The result shows a transaction ID and the daemon-reported fee.

**Memo trust boundary:** Kastle sends your memo to the connected wallet daemon's non-custodial `/prepare` endpoint, so that daemon can read the plaintext. Walletd constructs the encrypted recipient note. Kastle's local signer reconstructs the Orchard v2 recipient ciphertext from the disclosed note, verifies that it contains the exact UTF-8 memo with zero padding, and checks the recipient, amount, and fee in the prepared bundle before signing. A daemon that omits or changes the memo cannot obtain Kastle's payment signature for that bundle. This check does not prove the daemon will successfully broadcast or that the recipient has credited a deposit; verify the resulting transaction with the recipient where needed. Website payment requests can include a memo, which Kastle shows on the separate approval screen before signing.

**Maximum fee** is your spending limit, not the actual fee charged or a network-wide maximum. Kastle pre-fills 0.03 ZKAS in its send form and local test page; you can edit it before approval. Websites requesting a payment supply their own maximum. During preparation, Kastle asks walletd to calculate the byte-priced relay minimum after selecting the input notes and determining the shielded action count. Kastle then checks the exact prepared fee against your maximum before signing or submitting. [Upstream walletd documentation](https://github.com/firecash/zkas-rusty/blob/main/docs/WALLETD.md#fees-are-per-byte-so-per-action) currently lists a minimum relay fee of 1,855,400 sompi (0.018554 ZKAS) for one or two actions; payments using more actions can cost more. For example, a 0.0001 ZKAS ceiling is below that documented minimum. If walletd proposes a fee above your ceiling, Kastle shows the exact proposed fee and stops before signing or submitting. Review that **daemon-proposed** figure before changing your limit and retrying. The signer also verifies the fee encoded in the bundle against your new ceiling; walletd's proposal is not itself proof of the actual fee. An interrupted or uncertain submission is different: check recent activity before retrying.

If a submit response is lost, the payment may already have been broadcast. Open **ZKAS → Recent activity** and reconcile the transaction ID and pending sends before trying again. Kastle keeps a recovery warning across popup and browser restarts and blocks another send for that account until you explicitly select **I checked history; clear warning**. An interrupted preparation can also leave a conservative warning; active requests must finish or time out before the warning can be cleared. Earlier activity may be absent if the daemon has recoverable history disabled.

**Transaction details:** When the connected daemon provides `/api/wallet/history`, expand an entry under **ZKAS → Recent activity** to see its transaction ID, time, DAA score, reported recipient (when recovered), memo (when recovered), and fee (when known). Sent entries distinguish total paid from net outflow, which can include the fee. In a transaction with multiple outputs, walletd may report only the first recipient and memo alongside the aggregate amount. Kastle uses exact decimal sompi values from walletd and never guesses an amount from an imprecise JSON number. Pending shielded spends show input note values, which may differ from the amount sent. These details are reported by the connected daemon; a missing recipient, memo, fee, or earlier transaction is shown as unavailable instead of reconstructed. An older daemon without history support shows an unavailable message.

Kastle requests walletd's _recoverable history_ setting when it first registers an FVK. Historical outgoing recipients and memos may still be unavailable on an older daemon, an existing registration that lacks complete retained history, or a node without the required chain history. Enabling it later does not automatically restore missing details without a complete rescan. The daemon can observe shielded activity and retained history, so choose and configure one you trust. See the [walletd history documentation](https://github.com/firecash/zkas-rusty/blob/main/docs/WALLETD.md) for its privacy and rescan options.

## Network and release limits

- The network picker exposes ZKas Mainnet only while Experimental features is enabled and requires a configured daemon before switching to it. Turning the toggle off returns the dashboard to Kaspa Mainnet and blocks ZKas account, balance, and payment requests, including if another open extension window later saves older settings. Selecting a Kaspa network also leaves ZKas. ZKas testnet is not selectable in this version because the pinned signer cannot authorize its payments.
- The first send flow authorizes one full payment transaction. A fragmented payment that requires partial delivery is refused before signing.
- Automated tests cover derivation, selection, keyring boundaries, daemon response validation, website grants, payment recovery with a fake daemon, and memo ciphertext checks on a synthetic bundle. A compatible live walletd, a valid funded prepared mainnet bundle, a funded payment, and an independent upstream signer audit remain release checks. No funded transaction is exercised by the automated suite.
- Initialized-wallet browser checks remain for import and backup, website approval and denial, account switching, and existing Kaspa send regression. See the [test plan](ai/testing/2026-09-19-feature-zkas-support.md) for the exact recorded evidence.
- The upstream signer WASM and JS glue are pinned by SHA-256 and checked at build and packaging time. Verify upstream redistribution licensing before publishing an extension build that contains them.

Technical provenance and security tests are tracked in [the feature design](ai/design/2026-09-19-feature-zkas-support.md) and [test plan](ai/testing/2026-09-19-feature-zkas-support.md).

## Local website test

Build the extension from the repository root:

```sh
npm run build
```

In a separate Chrome test profile, open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked**, and select this repository's `.output/chrome-mv3` directory. After subsequent builds, use **Reload** on the extension card and refresh the test page. Use a disposable wallet for payment experiments.

Serve the test page from the repository root:

```sh
python3 -m http.server 4173 --directory devtools/zkas-test
```

Open `http://localhost:4173` in the same Chrome profile. A `file:` URL is not a supported website origin for this flow. The page detects the installed Kastle provider and **Probe installed extension** calls the existing Kaspa version API. Enable Experimental features and select ZKas Mainnet in the extension before choosing **Connect ZKas**, **Get ZKas account**, or **Get shielded balance and sync state**. After approval, the page reads the selected public address and shielded balance/sync status. It never receives the recovery phrase, full viewing key, or daemon token.

The grant is specific to the website origin, selected Kastle wallet/account, and ZKas network. A website's `zkas:connect` request identifies the ZKas API but does not switch Kastle from Kaspa to ZKas. Experimental features must be enabled and **ZKas Mainnet · Experimental** selected under **Settings → Network** before connecting. Disconnect a site under **ZKAS → Configure ZKas daemon → Connected websites**. Only HTTPS sites and HTTP loopback development sites can request ZKas access. A payment request always opens a separate review screen and requires a fresh approval.

The browser provider uses `window.kastle.request(method, args)`:

| Method             | Result or action                                                                 |
| ------------------ | -------------------------------------------------------------------------------- |
| `zkas:connect`     | Request an origin-scoped connection to the selected ZKas account.                |
| `zkas:get_account` | Read the connected public account.                                               |
| `zkas:get_balance` | Read shielded balance and sync status from the selected daemon.                  |
| `zkas:send`        | Request a fresh payment approval with `{ to, amountSompi, maxFeeSompi, memo? }`. |

Both payment amounts are positive decimal integer strings in sompi (100,000,000 sompi per ZKAS). The optional `memo` is an exact UTF-8 string of at most 512 bytes; an empty string is omitted and whitespace is preserved. Kastle displays it on the payment approval screen and verifies it in the prepared bundle before signing. The connected wallet daemon can read it in plaintext. A successful send resolves after the separate payment window submits with `{ txid, daemonReportedFeeSompi }`. If the window closes or the outcome is uncertain, the page receives an error and the user should reconcile Kastle activity before retrying. The local test page converts its ZKAS decimal inputs exactly to sompi and counts memo bytes. **Request payment approval** is optional; the page sends nothing on load, but approval can broadcast a real mainnet payment.
