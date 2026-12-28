# Changelog

## [2.65.0](https://github.com/forbole/kastle/compare/v2.64.2...v2.65.0) (2026-12-28)


### Features

* **dotk:** freeze dotK writes and split dotK flag into read and write ([#533](https://github.com/forbole/kastle/issues/533)) ([6dd603e](https://github.com/forbole/kastle/commit/6dd603ea630431a249da439ea3695544c6636da1))
* UTXO combining screens in ui/ (pure UI) ([#523](https://github.com/forbole/kastle/issues/523)) ([c1d6a1c](https://github.com/forbole/kastle/commit/c1d6a1c1d1e6892419b42662fc3de11c8646fa31))
* **utxo:** wire UTXO combining to wallet logic and retire Optimize funds ([#531](https://github.com/forbole/kastle/issues/531)) ([5489d46](https://github.com/forbole/kastle/commit/5489d46524d1286da0b0f8194c2a63fdca59b662))


### Bug Fixes

* **dotk:** re-check the write gate at node submission and keep the frozen copy clean ([#534](https://github.com/forbole/kastle/issues/534)) ([e66e8fc](https://github.com/forbole/kastle/commit/e66e8fc65c84e69f4c21bc7d1806d08da32c38e5))
* **evm:** an unknown L2 balance is not shown or cached as 0 ([#532](https://github.com/forbole/kastle/issues/532)) ([7fffcd8](https://github.com/forbole/kastle/commit/7fffcd8e2c28041c7f65ee46c095f93b3af3f757))

## [2.64.2](https://github.com/forbole/kastle/compare/v2.64.1...v2.64.2) (2026-12-23)


### Bug Fixes

* **optimize:** a sweep submit the node never answers no longer freezes the round ([#526](https://github.com/forbole/kastle/issues/526)) ([4a15049](https://github.com/forbole/kastle/commit/4a15049c2f6249613eb21f082966401143df8f97))

## [2.64.1](https://github.com/forbole/kastle/compare/v2.64.0...v2.64.1) (2026-12-14)


### Bug Fixes

* **optimize:** a UTXO read with no answer is not an empty wallet ([#524](https://github.com/forbole/kastle/issues/524)) ([76f246d](https://github.com/forbole/kastle/commit/76f246d34eca7e944a5c945de7c8bc499df59b27))
* **price:** a full disk must not file a storage write as an app error (KASTLE-4Z) ([#521](https://github.com/forbole/kastle/issues/521)) ([2cf9038](https://github.com/forbole/kastle/commit/2cf9038cc7b5e2dc704bd562c5b5b16b6c48fe5f))

## [2.64.0](https://github.com/forbole/kastle/compare/v2.63.2...v2.64.0) (2026-12-02)


### Features

* **api:** Kasware-compatible signPskt for covenant spends ([#353](https://github.com/forbole/kastle/issues/353)) ([#491](https://github.com/forbole/kastle/issues/491)) ([881b95c](https://github.com/forbole/kastle/commit/881b95c4f4645197f0bf0758f6e0ef6447fd0077))
* **diagnostics:** Copy logs on every surface where signing can fail ([#478](https://github.com/forbole/kastle/issues/478)) ([ba8a693](https://github.com/forbole/kastle/commit/ba8a6930d170f9144d09ae9455d21a36ef3fb593))
* **kcc20:** guard covenant signing, and show what the window moves ([#475](https://github.com/forbole/kastle/issues/475)) ([afe6938](https://github.com/forbole/kastle/commit/afe6938b94f268982c9a3bb7e336c4d67277ab15))
* **optimize:** Copy logs on every failure surface, built from what the run saw ([#515](https://github.com/forbole/kastle/issues/515)) ([6939862](https://github.com/forbole/kastle/commit/69398621a1a534ba09e46576eb5fc76330ed640f))
* **swap:** every L1 provider carries its mark; the Braid tab says Braid ([#501](https://github.com/forbole/kastle/issues/501)) ([e0ddd0d](https://github.com/forbole/kastle/commit/e0ddd0dc99dbf4d2bf9bf3d18a80a3b54fe0ff43))
* **swap:** Kasseal and KaspaRocket as providers in the extension Swap UI ([#479](https://github.com/forbole/kastle/issues/479)) ([6ead844](https://github.com/forbole/kastle/commit/6ead84499aa1066bcac40ca262fa31b113d8dc3a))
* **swap:** Kasseal and KaspaRocket tabs filter the token picker by provider coverage ([#502](https://github.com/forbole/kastle/issues/502)) ([9686e85](https://github.com/forbole/kastle/commit/9686e85d919650de64930323e14519e10717d465))


### Bug Fixes

* **activity,swap:** fiat and fee figures match what the wallet actually did ([#500](https://github.com/forbole/kastle/issues/500)) ([580d6cb](https://github.com/forbole/kastle/commit/580d6cbeeabe191934b6a5e6c9250a63d2b118ea))
* **activity:** a Braid swap fills every field the sheet offers, and the list stops lying ([#507](https://github.com/forbole/kastle/issues/507)) ([2629195](https://github.com/forbole/kastle/commit/26291955a528d09ecaa83f649918df1caa3c8e0d))
* **activity:** header refresh uses the lucide icon, not the hn-refresh glyph ([#514](https://github.com/forbole/kastle/issues/514)) ([e303dd4](https://github.com/forbole/kastle/commit/e303dd4aec67cc5d4edde23d5777990b3e933ddc))
* **activity:** PR [#505](https://github.com/forbole/kastle/issues/505) review — token names, unread Braid checks, router-coin proof, pending sells ([#506](https://github.com/forbole/kastle/issues/506)) ([d9717d9](https://github.com/forbole/kastle/commit/d9717d92fa6c9f47bcfc2b13b9223d2a6b620461))
* **activity:** show Braid and KaspaRocket swaps instead of dropping them ([#505](https://github.com/forbole/kastle/issues/505)) ([806ee40](https://github.com/forbole/kastle/commit/806ee400e3ec589ebb9893cf5258819ed7de6e38))
* **evm:** say what the wallet is short of, instead of "Internal error" ([#474](https://github.com/forbole/kastle/issues/474)) ([a98ad56](https://github.com/forbole/kastle/commit/a98ad56c568fd02133211787be65bfb5c7c252df))
* **kasparocket:** a real buy plan now passes every pre-sign check ([#496](https://github.com/forbole/kastle/issues/496)) ([d68d429](https://github.com/forbole/kastle/commit/d68d42904df1617cbba7602be754621a21aac8b8))
* **kasparocket:** cap covenant inputs only; a buy may spend any number of KAS coins ([#503](https://github.com/forbole/kastle/issues/503)) ([711aaa9](https://github.com/forbole/kastle/commit/711aaa94915d75522166bfc5f28262e5e9f8d4ff))
* **kasparocket:** stop taking the server's word on fees, debit and the bought cell ([#497](https://github.com/forbole/kastle/issues/497)) ([e91afcb](https://github.com/forbole/kastle/commit/e91afcbe40f82902a9430060a148b322ae43f66a))
* **kasseal:** a curve buy may spend the curve's own supply cell ([#499](https://github.com/forbole/kastle/issues/499)) ([92623a5](https://github.com/forbole/kastle/commit/92623a55e682108e7680af094f9c6dd964c2f95f))
* **kasseal:** free the pair on every swap outcome and show Kasseal trades in Activity ([#510](https://github.com/forbole/kastle/issues/510)) ([316e01c](https://github.com/forbole/kastle/commit/316e01c93d20b1bcf23d773f9f18e02e9b130fce))
* **kasseal:** lift the P2PK mass placeholder before the wallet signs a buy ([#511](https://github.com/forbole/kastle/issues/511)) ([4683592](https://github.com/forbole/kastle/commit/4683592b76dbef876d657a1487c4a1f09940f602))
* **kasseal:** resolve a busy trade to a definite end, and one settling label for every provider ([#513](https://github.com/forbole/kastle/issues/513)) ([15ad7bd](https://github.com/forbole/kastle/commit/15ad7bdbd167dd1a73fa7be19915728b502e8d2c))
* **kcc20:** read kascov's display_decimals when no decimals are declared ([#504](https://github.com/forbole/kastle/issues/504)) ([7c09a8c](https://github.com/forbole/kastle/commit/7c09a8c7248447fa5cede4595c7135595ebe1f9c))
* **sentry:** do not initialise Sentry in an automated browser (KASTLE-4X, KASTLE-4W) ([#477](https://github.com/forbole/kastle/issues/477)) ([783eabb](https://github.com/forbole/kastle/commit/783eabb9775cf6b470cc4add4cb1b9cada31b06f))
* **swap:** list KaspaRocket's catalogue in the extension picker ([#509](https://github.com/forbole/kastle/issues/509)) ([3e64603](https://github.com/forbole/kastle/commit/3e6460396b423477bb3329fe2f397a5c2a29c24f))


### Performance Improvements

* **activity:** first row in 35 ms from storage, 26 requests cold, 8 per poll on Bridge ([#508](https://github.com/forbole/kastle/issues/508)) ([556f094](https://github.com/forbole/kastle/commit/556f0948501328ab9823327120e3bb0089ac3d82))

## [2.63.2](https://github.com/forbole/kastle/compare/v2.63.1...v2.63.2) (2026-11-19)


### Bug Fixes

* **signer:** sign with the derivation that owns the account address ([#472](https://github.com/forbole/kastle/issues/472)) ([7836cc0](https://github.com/forbole/kastle/commit/7836cc074754ae99cee89e64c6ff52b59bfc8f07))

## [2.63.1](https://github.com/forbole/kastle/compare/v2.63.0...v2.63.1) (2026-11-17)


### Bug Fixes

* **erc20-send:** exact balance check, stop reporting the exceeds-balance revert (KASTLE-4J) ([#467](https://github.com/forbole/kastle/issues/467)) ([94eca74](https://github.com/forbole/kastle/commit/94eca744aeaaffc63d9ccb05d079b6853134270a))
* **optimize:** prove the signer owns the planned address before a sweep ([#471](https://github.com/forbole/kastle/issues/471)) ([ef6f260](https://github.com/forbole/kastle/commit/ef6f2608f56461a72a91109eac5ba30e43f54710))
* **send:** refuse a recipient address from the wrong network (KASTLE-T) ([#465](https://github.com/forbole/kastle/issues/465)) ([2bf65bc](https://github.com/forbole/kastle/commit/2bf65bce0127d61a168f243cdfe79c88b4f8fbbf))
* **send:** stop reporting build-phase fragmentation and shortfall to Sentry (KASTLE-13, KASTLE-E) ([#466](https://github.com/forbole/kastle/issues/466)) ([4bfd1fa](https://github.com/forbole/kastle/commit/4bfd1fae9e118c9288c9fb6d7df416dc444eb225))
* **ui:** handle the openPopup rejection on the wallet-locked page (KASTLE-4T) ([#468](https://github.com/forbole/kastle/issues/468)) ([67dbac6](https://github.com/forbole/kastle/commit/67dbac648de58770579f368917d06f05a9361dca))

## [2.63.0](https://github.com/forbole/kastle/compare/v2.62.2...v2.63.0) (2026-11-16)


### Features

* KRC-20 to KCC-20 migration guide before KAT Bridge ([#459](https://github.com/forbole/kastle/issues/459)) ([2755e09](https://github.com/forbole/kastle/commit/2755e096cfe00ef234b6650d19c907bc02e04f69))


### Bug Fixes

* asset search screen per design ([#450](https://github.com/forbole/kastle/issues/450)) ([b644ada](https://github.com/forbole/kastle/commit/b644ada6f6d4f208319f1ae60a71de946faae0a5))
* **extension:** UAT v2 board items 4, 4b, 5, 12, 14, 16 (item 9 excluded) ([#457](https://github.com/forbole/kastle/issues/457)) ([2996577](https://github.com/forbole/kastle/commit/2996577d5ed875fb63ad74eae18e55da40528860))
* history detail sheet per mobile design ([#456](https://github.com/forbole/kastle/issues/456)) ([1aca1b2](https://github.com/forbole/kastle/commit/1aca1b23fe72a8970642cf2fa6ff94b491d4a8ce))
* **history:** USD value on every KCC-20, EVM KAS and ERC-20 row ([#463](https://github.com/forbole/kastle/issues/463)) ([09adbc9](https://github.com/forbole/kastle/commit/09adbc9890e92d9ce472ecc24367e3b2fd077462))
* **ins:** re-verify a resolved name before an EVM send signs ([#443](https://github.com/forbole/kastle/issues/443)) ([012e911](https://github.com/forbole/kastle/commit/012e9110f57fc17816daee1473343e9bb0e897ba))
* KCC-20 badge next to token name, verified tick in Security row only ([#455](https://github.com/forbole/kastle/issues/455)) ([a82b506](https://github.com/forbole/kastle/commit/a82b506988c4d83384a1d674c2eec3bf2c90d13f))
* KRC-20 badge, Migrate to KCC-20 button, KCC-20 Price and Value rows ([#460](https://github.com/forbole/kastle/issues/460)) ([e291ee7](https://github.com/forbole/kastle/commit/e291ee7915056552329623a2d4fbf22964581233))
* manage assets menu and page per design ([#451](https://github.com/forbole/kastle/issues/451)) ([c6d5afa](https://github.com/forbole/kastle/commit/c6d5afa7582dca81162dc3f7ff26a719c6fa75b7))
* migration guide copy covers ERC-20 ([#462](https://github.com/forbole/kastle/issues/462)) ([fe813ad](https://github.com/forbole/kastle/commit/fe813ad2d323d018ffdfe0cfaf4600eaec74a4a6))
* **optimize:** only sweep UTXOs the wallet can sign, and never submit an unsigned batch ([#453](https://github.com/forbole/kastle/issues/453)) ([ce9ce15](https://github.com/forbole/kastle/commit/ce9ce1581e5f5a67cf3e86eaf7836d292e7eed6f))
* show counterparty, date and unit on the token history row ([#458](https://github.com/forbole/kastle/issues/458)) ([1cac291](https://github.com/forbole/kastle/commit/1cac2912b0f6aac7bd7e21a446c3e5fe6d11e7e2))
* token history row per design ([#452](https://github.com/forbole/kastle/issues/452)) ([3df6c52](https://github.com/forbole/kastle/commit/3df6c5260802099ff0784f9c455515bbf21105d1))
* **ui:** holding values keep 8 decimals instead of reading $0.00 ([#464](https://github.com/forbole/kastle/issues/464)) ([643e3c7](https://github.com/forbole/kastle/commit/643e3c771298007d3e8c51898916eb05d8ffe453))

## [2.62.2](https://github.com/forbole/kastle/compare/v2.62.1...v2.62.2) (2026-11-11)


### Bug Fixes

* **kaspa:** decode covenant dApp requests instead of refusing them ([#447](https://github.com/forbole/kastle/issues/447)) ([16f7cf1](https://github.com/forbole/kastle/commit/16f7cf1370ffcccff21772c361cda8432f5e7f61))
* **optimize:** keep the node's reason, stop a dead round, and let the user copy a report ([#449](https://github.com/forbole/kastle/issues/449)) ([ca4795f](https://github.com/forbole/kastle/commit/ca4795fbaca08f69f93f2edffa99d0377475b9b1))

## [2.62.1](https://github.com/forbole/kastle/compare/v2.62.0...v2.62.1) (2026-11-10)


### Bug Fixes

* **asset-detail:** start the ERC-20 and EVM-KAS history lists below the tabs ([#444](https://github.com/forbole/kastle/issues/444)) ([5311892](https://github.com/forbole/kastle/commit/53118929b80a227c8077099d80ab6884867294df))

## [2.62.0](https://github.com/forbole/kastle/compare/v2.61.4...v2.62.0) (2026-11-10)


### Features

* allow KCC-20 tokens on testnet-10 (extension) ([#413](https://github.com/forbole/kastle/issues/413)) ([894aae2](https://github.com/forbole/kastle/commit/894aae2878c8b1b0f41f3fae154bc7acb66aac4d))
* **evm-history:** in-app EVM and ERC-20 token history ([#440](https://github.com/forbole/kastle/issues/440)) ([b152757](https://github.com/forbole/kastle/commit/b15275750c50bfd387b28bee341c36a91923db13))
* integrate the Kasseal launchpad ([#411](https://github.com/forbole/kastle/issues/411)) ([30c1add](https://github.com/forbole/kastle/commit/30c1addcb26dcb46b336566f3325ae2ec58a008f))
* **kcc20:** full KCC-20 parity with mobile in one branch ([#420](https://github.com/forbole/kastle/issues/420)) ([3105c5b](https://github.com/forbole/kastle/commit/3105c5b5f6bd318574b83f3ba54ec18f215e4f5d))
* **kcc20:** KCC-20 standard read path and transfer builder ([#406](https://github.com/forbole/kastle/issues/406)) ([2e554b1](https://github.com/forbole/kastle/commit/2e554b1587183caf26b7f3d3eefa65a6426564d4))
* **optimize:** consolidate small UTXOs so sends are cheap and Ledger works ([#424](https://github.com/forbole/kastle/issues/424)) ([259c0c5](https://github.com/forbole/kastle/commit/259c0c55fb2560982a0f863c8605b79a13464152))


### Bug Fixes

* **activity:** dismissible warning panel, and KCC-20 links to kascov ([#439](https://github.com/forbole/kastle/issues/439)) ([1a318b8](https://github.com/forbole/kastle/commit/1a318b85013a8c00952c7c5d73bef94aa3de22d0))
* **activity:** keep the warning panel's dismiss button inside its box ([#441](https://github.com/forbole/kastle/issues/441)) ([5042dbc](https://github.com/forbole/kastle/commit/5042dbc96f054deff7884a2f9e10ab6442f74084))
* **activity:** show the L1 Kaspa mark on the KAS leg of a KCC-20 swap ([#433](https://github.com/forbole/kastle/issues/433)) ([195572f](https://github.com/forbole/kastle/commit/195572fe209f7092dfd4803092075b019de3c07c))
* **activity:** show the Received leg's USD in the swap detail sheet ([#431](https://github.com/forbole/kastle/issues/431)) ([0e2db97](https://github.com/forbole/kastle/commit/0e2db9778ed8d56da299ae59b18ad44e69389896))
* **currency:** replace the dead exchange rates domain and cache rates for 10 min ([#429](https://github.com/forbole/kastle/issues/429)) ([40a558b](https://github.com/forbole/kastle/commit/40a558b3e7715d704ac566857c2ec45d32f4d3bd))
* **dashboard:** give every asset row the hide/show switch ([#432](https://github.com/forbole/kastle/issues/432)) ([9c32110](https://github.com/forbole/kastle/commit/9c32110bc4f3347122b35fedf254b5e00a0c95d0))
* **hidden-tokens:** land the hidden filter on main ([#436](https://github.com/forbole/kastle/issues/436) merged into a dead base) ([#438](https://github.com/forbole/kastle/issues/438)) ([9b2dbf7](https://github.com/forbole/kastle/commit/9b2dbf781ed96eafd8584539df121c08c8135dfc))
* **history:** one shared history shell for every token family ([#442](https://github.com/forbole/kastle/issues/442)) ([0aa680e](https://github.com/forbole/kastle/commit/0aa680e22a0050d5ba34e5aaa87ba3d11a914236))
* KCC-20 send reuses the shared send screen ([#414](https://github.com/forbole/kastle/issues/414)) ([1658137](https://github.com/forbole/kastle/commit/1658137df5ba0053c74ecb5d5d1f0755f6c000c7))
* **kcc20-send:** give the picker row the NACHO logo and drop the false Unverified chip ([#435](https://github.com/forbole/kastle/issues/435)) ([04dbb0b](https://github.com/forbole/kastle/commit/04dbb0b9978a463b7aaecbe41179ccb97fb4ebf1))
* **kcc20:** resume stored Braid deposits without waiting for a Braid pair ([#426](https://github.com/forbole/kastle/issues/426)) ([95cd39f](https://github.com/forbole/kastle/commit/95cd39f4083ea8abf9999dc7e553ebc8abfc1062))
* **qa:** 2.61.5 — six QA defects on the KCC-20 parity line ([#427](https://github.com/forbole/kastle/issues/427)) ([c2d115f](https://github.com/forbole/kastle/commit/c2d115fecb5e010f0b8911f01dfd53522a3002c6))
* **qa7:** received-leg USD, NACHO attribution, asset header with search ([#430](https://github.com/forbole/kastle/issues/430)) ([8c49bae](https://github.com/forbole/kastle/commit/8c49baed1e6a8c9d89cee3e03968de1fd12c9571))
* **send:** select UTXOs in the app and price Max against the real batch fee ([#422](https://github.com/forbole/kastle/issues/422)) ([08e1633](https://github.com/forbole/kastle/commit/08e163328ff6295107b32bdcf7136050dc5e9caf))
* **send:** stop the false 'cannot be sent' flash and the Max-amount crash ([#437](https://github.com/forbole/kastle/issues/437)) ([3366683](https://github.com/forbole/kastle/commit/3366683afce119cf1e93015554826fa0143d551d))
* **sign-broadcast:** keep covenant binding on rebuilt change output ([#434](https://github.com/forbole/kastle/issues/434)) ([87ae4bc](https://github.com/forbole/kastle/commit/87ae4bcd68dba0dc772caccdcab18af77f681fe6))

## [2.61.4](https://github.com/forbole/kastle/compare/v2.61.3...v2.61.4) (2026-10-22)


### Bug Fixes

* **analytics:** rotate the PostHog project key ([#403](https://github.com/forbole/kastle/issues/403)) ([fbeb652](https://github.com/forbole/kastle/commit/fbeb652e1af69402fbeb809b46485680a326ccd1))

## [2.61.3](https://github.com/forbole/kastle/compare/v2.61.2...v2.61.3) (2026-10-21)


### Bug Fixes

* **ci:** read CWS upload result — upgrade submit to v2 API ([#401](https://github.com/forbole/kastle/issues/401)) ([8ff052a](https://github.com/forbole/kastle/commit/8ff052a4a3c320ae0798813e3eda96aafddb5c7b))

## [2.61.2](https://github.com/forbole/kastle/compare/v2.61.1...v2.61.2) (2026-10-21)


### Bug Fixes

* validate watched addresses, harden typed-data JSON parsing ([#397](https://github.com/forbole/kastle/issues/397)) ([ba69b27](https://github.com/forbole/kastle/commit/ba69b272625bcb28e4e8c459167c81e848221a8a))

## [2.61.1](https://github.com/forbole/kastle/compare/v2.61.0...v2.61.1) (2026-10-14)


### Features

* dotK integration (read-only + transfer) ([#381](https://github.com/forbole/kastle/issues/381)) ([28abb23](https://github.com/forbole/kastle/commit/28abb2395ab13fe122882451b791c7e0636e5223))

### Bug Fixes

* bridge + swap activity feed ([#394](https://github.com/forbole/kastle/issues/394)) ([8b1d070](https://github.com/forbole/kastle/commit/8b1d070a77e8fcf22f674fc907e69e4462f750ff))
* **send:** mention dotK and KNS in the send-address caption ([#395](https://github.com/forbole/kastle/issues/395)) ([1e0816e](https://github.com/forbole/kastle/commit/1e0816e029a7e68fad5dda4fb1645c247709a8c2))

## [2.61.0](https://github.com/forbole/kastle/compare/v2.60.1...v2.61.0) (2026-10-05)


### Features

* **activity:** Activity page for swap + bridge (mobile parity) ([#363](https://github.com/forbole/kastle/issues/363)) ([66b17f9](https://github.com/forbole/kastle/commit/66b17f96cc66c27e28741572980b835854e01aaf))
* **analytics:** register swap/bridge PostHog events (mobile parity) ([#361](https://github.com/forbole/kastle/issues/361)) ([027ae51](https://github.com/forbole/kastle/commit/027ae51d6c29e47114f2b03775a2c7e87a117e61))
* **extension:** PostHog feature flags to disable swap and bridge ([#358](https://github.com/forbole/kastle/issues/358)) ([23ba870](https://github.com/forbole/kastle/commit/23ba870d65a8545fc224889736b293835b8a3281))
* gate Swap and Bridge for Ledger accounts ([#383](https://github.com/forbole/kastle/issues/383)) ([9c86b74](https://github.com/forbole/kastle/commit/9c86b74e034ff6aecb041ef450be28915672e2a8))
* **swap-bridge:** swap + bridge (mobile parity) ([#354](https://github.com/forbole/kastle/issues/354)) ([755cae5](https://github.com/forbole/kastle/commit/755cae5ccdd0392933e0a069416b9dcb5009c5a4))


### Bug Fixes

* **activity:** UAT logic fixes — status, precision, year, usd, eta caption ([#373](https://github.com/forbole/kastle/issues/373)) ([a5fa1ac](https://github.com/forbole/kastle/commit/a5fa1ac30a5fbfa9ffb1464794019b701e50e1b1))
* **bridge/send:** UAT logic fixes — max, min-amount, fee usd, fee tiers, igra fee, token filter, output pill ([#375](https://github.com/forbole/kastle/issues/375)) ([64ee5d1](https://github.com/forbole/kastle/commit/64ee5d12bfc90db4cda25aa3559042d9fd6c8f5f))
* **flags:** document kill-switch usage + handle string values ([#365](https://github.com/forbole/kastle/issues/365)) ([c74ef20](https://github.com/forbole/kastle/commit/c74ef20885a3941faa69b430fa905804743a9972))
* **ins:** align INS asset screen wording/UI to mobile ([#362](https://github.com/forbole/kastle/issues/362)) ([d31a710](https://github.com/forbole/kastle/commit/d31a710b1350c4c31d3415c11d575ed37da3fb20))
* **krc721:** render KSPR, keep failed cards, gate Transfer on listing, testnet indexer host ([#347](https://github.com/forbole/kastle/issues/347)) ([2e98d70](https://github.com/forbole/kastle/commit/2e98d70413a9073a6da16e6f9e1bc5e0f58c0835))
* **nav:** remove Activity tab from bottom navigation ([#368](https://github.com/forbole/kastle/issues/368)) ([66755cc](https://github.com/forbole/kastle/commit/66755cc7cbbf1c697a8b05fde8c24fb5c497614d))
* send and import visual fixes ([#371](https://github.com/forbole/kastle/issues/371)) ([344b48e](https://github.com/forbole/kastle/commit/344b48ec2276517522feb5003eda36bd3aa3fefa))
* **signtx:** correct Single sighash handling (reject out-of-range + preserve through fallback) ([#364](https://github.com/forbole/kastle/issues/364)) ([c785b29](https://github.com/forbole/kastle/commit/c785b291250ce9b257e50b2da7077ff9cf5c3635))
* small USD precision + unify WiKAS logo ([#382](https://github.com/forbole/kastle/issues/382)) ([8e827df](https://github.com/forbole/kastle/commit/8e827dfb0ae9142f264f97a2b678ac237e9b6c03))
* **swap-bridge:** cap token-list balances to 8 decimals ([#360](https://github.com/forbole/kastle/issues/360)) ([3094052](https://github.com/forbole/kastle/commit/30940524f5ae649e9eca095bed62cacaf3e7b5ce))
* swap, bridge, activity visual fixes from 2.61 UAT ([#370](https://github.com/forbole/kastle/issues/370)) ([e9b7a5f](https://github.com/forbole/kastle/commit/e9b7a5f92b012e2c1737b9e33bfffa351e8134f0))
* **swap:** UAT logic fixes — custom slippage, kastle fee, usd precision, max ([#374](https://github.com/forbole/kastle/issues/374)) ([cfa5257](https://github.com/forbole/kastle/commit/cfa5257815535b9419946d7437a8790e9bae8719))
* **test:** stub isProduction in feature-flags unit test ([#367](https://github.com/forbole/kastle/issues/367)) ([774c3ed](https://github.com/forbole/kastle/commit/774c3ed5605fc3db41fbc9fff35b316a48217e5c))
* UAT logic errors (swap defaults, wrap/unwrap, fee USD, Kurve, switch-to-mainnet) ([#380](https://github.com/forbole/kastle/issues/380)) ([1b90029](https://github.com/forbole/kastle/commit/1b90029e5c33e5c6af69c33314ec837e326247ce))

## [2.60.1](https://github.com/forbole/kastle/compare/v2.60.0...v2.60.1) (2026-09-10)


### Bug Fixes

* **commit-reveal:** broadcast the whole reveal batch and pre-flight it before the commit ([#340](https://github.com/forbole/kastle/issues/340)) ([eb254ad](https://github.com/forbole/kastle/commit/eb254ad774b1b5fa28c0d58a3a9d010c3cc6ff8b))
* **commit-reveal:** forget spends the mempool dropped, refcount shared subscriptions, cleanup pass ([#342](https://github.com/forbole/kastle/issues/342)) ([5458724](https://github.com/forbole/kastle/commit/54587246516176a859e0cb0fdea822fe19f6e4ff))
* **send:** pass the priority fee, fail closed on dApp batches, surface fragmentation ([#339](https://github.com/forbole/kastle/issues/339)) ([4a47878](https://github.com/forbole/kastle/commit/4a47878f165c9ca1ce2219009ca892c3c5b5b87b))

## [2.60.0](https://github.com/forbole/kastle/compare/v2.59.8...v2.60.0) (2026-09-03)


### Features

* **ins:** verify .igra names on-chain and transfer them without stranding the routing target ([#334](https://github.com/forbole/kastle/issues/334)) ([cc9b5e4](https://github.com/forbole/kastle/commit/cc9b5e41435ff288aeb7f2cd489ce1eb7800920f))
* **names:** render KNS and INS names as design-spec cards ([#332](https://github.com/forbole/kastle/issues/332)) ([63dbc49](https://github.com/forbole/kastle/commit/63dbc49a6716d6e24a672b4b174f571f13e5fbac))

## [2.59.8](https://github.com/forbole/kastle/compare/v2.59.7...v2.59.8) (2026-08-28)


### Bug Fixes

* getAccount() returns stale address after switchNetwork ([#328](https://github.com/forbole/kastle/issues/328)) ([cd0a433](https://github.com/forbole/kastle/commit/cd0a433a54b82bbda253ca293754fd0a98324f0e))
* Legacy toggle race during Ledger account list load ([#330](https://github.com/forbole/kastle/issues/330)) ([344e63f](https://github.com/forbole/kastle/commit/344e63ff6d26f343e938e4394a792fc8d69d39a1))
* **send:** broadcast every transaction the Generator returns ([#331](https://github.com/forbole/kastle/issues/331)) ([3a828d8](https://github.com/forbole/kastle/commit/3a828d8ccc2eae67d581388bc21380f299cf7ed7))

## [2.59.7](https://github.com/forbole/kastle/compare/v2.59.6...v2.59.7) (2026-08-27)


### Bug Fixes

* scrub secret material from Sentry events and breadcrumbs ([#326](https://github.com/forbole/kastle/issues/326)) ([674ad2c](https://github.com/forbole/kastle/commit/674ad2c2b5f40e18fa137b9a26cd9fc419b52142))

## [2.59.6](https://github.com/forbole/kastle/compare/v2.59.5...v2.59.6) (2026-08-26)


### Bug Fixes

* free WASM secret objects at last use ([#324](https://github.com/forbole/kastle/issues/324)) ([6637ad9](https://github.com/forbole/kastle/commit/6637ad92bdb5099d5334ab80a0ace7210a4b21a9))

## [2.59.5](https://github.com/forbole/kastle/compare/v2.59.4...v2.59.5) (2026-08-26)


### Bug Fixes

* **ledger:** unify the derivation path so non-legacy accounts can spend ([#312](https://github.com/forbole/kastle/issues/312)) ([6c66e88](https://github.com/forbole/kastle/commit/6c66e888f58738417096a3c4d09bb01315323b2b))

## [2.59.4](https://github.com/forbole/kastle/compare/v2.59.3...v2.59.4) (2026-08-25)


### Bug Fixes

* refuse Ledger transactions carrying fields the device cannot sign over ([#310](https://github.com/forbole/kastle/issues/310)) ([8b597b9](https://github.com/forbole/kastle/commit/8b597b919c9e3d53643012cdeedd5b6b605d9dad))

## [2.59.3](https://github.com/forbole/kastle/compare/v2.59.2...v2.59.3) (2026-08-25)


### Bug Fixes

* allow script-free dApp signing on Ledger; refuse sign-only requests upfront with an accurate reason ([#308](https://github.com/forbole/kastle/issues/308)) ([b11b9d3](https://github.com/forbole/kastle/commit/b11b9d33dd6c8395d1324b8859e9046f1a236908))

## [2.59.2](https://github.com/forbole/kastle/compare/v2.59.1...v2.59.2) (2026-08-25)


### Bug Fixes

* **sign:** refuse sighash types that commit no outputs, warn on partial ones; derive the legacy Ledger signer from the selected account index ([#306](https://github.com/forbole/kastle/issues/306)) ([6920e1c](https://github.com/forbole/kastle/commit/6920e1cf0a44116f4f6fdd4469b9d8d2e8d829ee))

## [2.59.1](https://github.com/forbole/kastle/compare/v2.59.0...v2.59.1) (2026-08-13)


### Bug Fixes

* sign covenant P2SH inputs with large redeem scripts in signTx ([#301](https://github.com/forbole/kastle/issues/301)) ([6ce725f](https://github.com/forbole/kastle/commit/6ce725fb93bbf13c43ae662d8d52b804fd5e247d))

## [2.59.0](https://github.com/forbole/kastle/compare/v2.58.1...v2.59.0) (2026-07-10)


### Features

* implement IPFS caching and update NFT image retrieval logic ([#295](https://github.com/forbole/kastle/issues/295)) ([e61f9e0](https://github.com/forbole/kastle/commit/e61f9e00c3167c81a71f7225c9da1025cc754812))
* integrate ins ([#297](https://github.com/forbole/kastle/issues/297)) ([7524a7e](https://github.com/forbole/kastle/commit/7524a7e5cdb6f813410aca14a8ca1e3bf839392f))


### Bug Fixes

* update value type in AttributesProps to unknown ([f9ea674](https://github.com/forbole/kastle/commit/f9ea67455d4b7e4c230e36ece62526dfa0d129fc))

## [2.58.1](https://github.com/forbole/kastle/compare/v2.58.0...v2.58.1) (2026-07-07)


### Bug Fixes

* migrate krc721 backend provider ([fbd3da2](https://github.com/forbole/kastle/commit/fbd3da20d8c4a2f332a322eb87677db9e193aa4f))

## [2.58.0](https://github.com/forbole/kastle/compare/v2.57.0...v2.58.0) (2026-07-03)


### Features

* passphrase support ([#292](https://github.com/forbole/kastle/issues/292)) ([ab9b50a](https://github.com/forbole/kastle/commit/ab9b50a905b8c3ff0b709aa57b8c98615835c522))
* refresh illustration assets to v2 ([#291](https://github.com/forbole/kastle/issues/291)) ([4aba3e4](https://github.com/forbole/kastle/commit/4aba3e478bf167479b2818401317bf562450aeab))


### Bug Fixes

* fix find max on kas send ([0d78571](https://github.com/forbole/kastle/commit/0d785712c67fad192302e05ac71c8ca747634bb3))

## [2.57.0](https://github.com/forbole/kastle/compare/v2.56.0...v2.57.0) (2026-06-18)


### Features

* remove all legacy ([8c57eec](https://github.com/forbole/kastle/commit/8c57eec545f1e06f288ee95ffddb89379b1c6c1e))


### Bug Fixes

* dynamic fee estimation for commit-reveal transactions ([822451a](https://github.com/forbole/kastle/commit/822451a7284dadc52dd0db31366fb707b664f228))

## [2.56.0](https://github.com/forbole/kastle/compare/v2.55.0...v2.56.0) (2026-06-15)


### Features

* improve scrolling for kns and add retry for commit reveal ([ca18bbf](https://github.com/forbole/kastle/commit/ca18bbfcb43543d799c054b22b56ea12b591e54c))
* integrate toccata to testnet ([#287](https://github.com/forbole/kastle/issues/287)) ([2c84efc](https://github.com/forbole/kastle/commit/2c84efc528cb608cb8b59f847c170d4ad64bfb44))

## [2.55.0](https://github.com/forbole/kastle/compare/v2.54.2...v2.55.0) (2026-06-05)


### Features

* add more mainnet rpc urls as fallback ([6485b78](https://github.com/forbole/kastle/commit/6485b781c1ed198d4dca34555e9a5d3bb1c51afd))
* enhance PostHog analytics tracking ([018bd07](https://github.com/forbole/kastle/commit/018bd07fc31937bced378b477c479b74e519ae12))
* **posthog:** add unlock event ([273d9f0](https://github.com/forbole/kastle/commit/273d9f01679d8b43ebb91e7a2c27b9d4d936f80c))


### Bug Fixes

* update rpcs ([39291bb](https://github.com/forbole/kastle/commit/39291bbad8b647037401bffb61486fb4383b491a))

## [2.54.2](https://github.com/forbole/kastle/compare/v2.54.1...v2.54.2) (2026-05-29)


### Bug Fixes

* add RPC fallback URLs for testnet-10 ([8e7f44e](https://github.com/forbole/kastle/commit/8e7f44eb98f0e61e36946af9906532d55542ff27))

## [2.54.1](https://github.com/forbole/kastle/compare/v2.54.0...v2.54.1) (2026-05-20)


### Bug Fixes

* add nft list empty check ([466deb9](https://github.com/forbole/kastle/commit/466deb94d9a02b3f9951a772e97bb37835a3aa92))

## [2.54.0](https://github.com/forbole/kastle/compare/v2.53.0...v2.54.0) (2026-05-06)


### Features

* add origin parameter to transaction handlers and analytics tracking ([c206d36](https://github.com/forbole/kastle/commit/c206d3617b21bd4ac42ece8744343ee32fa03228))
* implement caching for Evm KAS, ERC20 and KRC20 token balances and prices ([5fd36d7](https://github.com/forbole/kastle/commit/5fd36d7725f529a25a8d3feac0db16bd0f6da054))


### Bug Fixes

* lint ([8a1efac](https://github.com/forbole/kastle/commit/8a1efac9ccfdd0f4e73c421281ac8f5d03a473a5))

## [2.53.0](https://github.com/forbole/kastle/compare/v2.52.0...v2.53.0) (2026-04-23)


### Features

* refactor legacy features handling ([ae1e859](https://github.com/forbole/kastle/commit/ae1e8591baed2c48de9105a9061934ac773c67f3))

## [2.52.0](https://github.com/forbole/kastle/compare/v2.51.0...v2.52.0) (2026-04-20)


### Features

* add compound UTXOs functionality and update API documentation ([4ea7ae2](https://github.com/forbole/kastle/commit/4ea7ae2e9aba8075d0a827d5feaf7242872f85db))
* add igra erc20 price support and improve codes ([9ce03f6](https://github.com/forbole/kastle/commit/9ce03f609b5a01a658da86968727e5416dea5cf5))

## [2.51.0](https://github.com/forbole/kastle/compare/v2.50.0...v2.51.0) (2026-04-17)


### Features

* update analytics settings UI for clarity and improved user experience ([92c7ac1](https://github.com/forbole/kastle/commit/92c7ac19a7a00f387c8fbc444c90d8b2a778d070))

## [2.50.0](https://github.com/forbole/kastle/compare/v2.49.0...v2.50.0) (2026-04-16)


### Features

* integrate PostHog analytics with toggle option in settings ([c447b47](https://github.com/forbole/kastle/commit/c447b47a2a5fcac63f10feb1b00d2a05a9dc330b))
* mask Analytics ID for improved privacy in settings ([f69303d](https://github.com/forbole/kastle/commit/f69303d6d1c5ae35018eb590ff1f64001209eacc))

## [2.49.0](https://github.com/forbole/kastle/compare/v2.48.0...v2.49.0) (2026-04-14)


### Features

* enhance analytics tracking for onboarding and asset transfers ([#277](https://github.com/forbole/kastle/issues/277)) ([1d5c796](https://github.com/forbole/kastle/commit/1d5c79689d9729fa02f55139176c9602f5e84926))
* migrate rpcs to new endpoints ([#275](https://github.com/forbole/kastle/issues/275)) ([dca7297](https://github.com/forbole/kastle/commit/dca7297a0e50866b7a2c335b2220aabdce238884))
* remove duplicated posthog events ([3a274a7](https://github.com/forbole/kastle/commit/3a274a7a955da8fe56a4d0adc345d9bb8022043d))

## [2.48.0](https://github.com/forbole/kastle/compare/v2.47.0...v2.48.0) (2026-04-08)


### Features

* add getVersion handler ([73a9bd0](https://github.com/forbole/kastle/commit/73a9bd0dcc00a54d67cf391f6d6c90a1a97ceabe))
* add proper error for buildTransaction api ([a8eae7d](https://github.com/forbole/kastle/commit/a8eae7dee40528f1f470fc47f4fa0cef736de6de))
* inject window.ethereum ([664a0c3](https://github.com/forbole/kastle/commit/664a0c333cc01b9318346ba3d586e782432a65eb))


### Bug Fixes

* add payload validation to sendSompi ([337a2e6](https://github.com/forbole/kastle/commit/337a2e6b975001e9cd9ffae946778e6d61119fc7))
* align legacy EVM address in useEvmAddress with background API ([b05e32a](https://github.com/forbole/kastle/commit/b05e32ad15f02f96d490f9721cb3afe7ef57819d))

## [2.47.0](https://github.com/forbole/kastle/compare/v2.46.0...v2.47.0) (2026-03-30)


### Features

* add handlers for getBalance, getUtxoEntries, and buildTransaction actions ([b4a7dd4](https://github.com/forbole/kastle/commit/b4a7dd45ede4793b5d1e8c4766b39a7c1bde9d59))
* add kas:connect action and implement getNetwork and commitReveal methods ([61fab2c](https://github.com/forbole/kastle/commit/61fab2c8b9707af76585addd1a67d47e4238127d))

## [2.46.0](https://github.com/forbole/kastle/compare/v2.45.0...v2.46.0) (2026-03-27)


### Features

* add getChainTokenSymbol function and update components to use dynamic token symbol ([5e37a64](https://github.com/forbole/kastle/commit/5e37a6400b224c1a11b3737a70d6a75bb50e45fa))


### Bug Fixes

* modify kasplex kas symbol to kas ([1a9a18d](https://github.com/forbole/kastle/commit/1a9a18d2e967990c161d392a5d0e99c45b2baae2))

## [2.45.0](https://github.com/forbole/kastle/compare/v2.44.0...v2.45.0) (2026-03-06)


### Features

* update igra mainnet config ([f80fe48](https://github.com/forbole/kastle/commit/f80fe48ad1780c5beaa2b99a08999b6a267567bc))

## [2.44.0](https://github.com/forbole/kastle/compare/v2.43.2...v2.44.0) (2026-03-02)


### Features

* force to use non legacy addresses ([#268](https://github.com/forbole/kastle/issues/268)) ([02ab360](https://github.com/forbole/kastle/commit/02ab360d53a8672b9794e3026c9f05cdb81f6ab1))
* implement wallet settings migration for versioning ([#270](https://github.com/forbole/kastle/issues/270)) ([7d81fdc](https://github.com/forbole/kastle/commit/7d81fdca8b98ae671f63b5605bd370f94c6bcda7))

## [2.43.2](https://github.com/forbole/kastle/compare/v2.43.1...v2.43.2) (2026-02-26)


### Bug Fixes

* use kaspa price for currency formatting and format amount correctly ([#266](https://github.com/forbole/kastle/issues/266)) ([1e52a41](https://github.com/forbole/kastle/commit/1e52a410a93c18461ed4973550f6b01b5204aee9))

## [2.43.1](https://github.com/forbole/kastle/compare/v2.43.0...v2.43.1) (2026-02-10)


### Bug Fixes

* igra timeout issue and qr code ui ([#264](https://github.com/forbole/kastle/issues/264)) ([ccbf860](https://github.com/forbole/kastle/commit/ccbf8600639605b3081d1a76814807a285b31a83))

## [2.43.0](https://github.com/forbole/kastle/compare/v2.42.0...v2.43.0) (2026-02-09)


### Features

* add igra support ([#260](https://github.com/forbole/kastle/issues/260)) ([f2356ab](https://github.com/forbole/kastle/commit/f2356abc6a057fcd746cbe0e9702859b0914a2d1))

## [2.42.0](https://github.com/forbole/kastle/compare/v2.41.2...v2.42.0) (2025-12-30)


### Features

* include layer2 balances ([#255](https://github.com/forbole/kastle/issues/255)) ([3926175](https://github.com/forbole/kastle/commit/3926175f39fcd8ad0d399db9ec2e7b9aabc97e03))

## [2.41.2](https://github.com/forbole/kastle/compare/v2.41.1...v2.41.2) (2025-12-24)


### Bug Fixes

* show krc20 in usd ([#253](https://github.com/forbole/kastle/issues/253)) ([09ca8e8](https://github.com/forbole/kastle/commit/09ca8e8e5b20bf90c1cb561f8c5bad6691b5db2d))

## [2.41.1](https://github.com/forbole/kastle/compare/v2.41.0...v2.41.1) (2025-12-24)


### Bug Fixes

* show floor price for krc20 ([#251](https://github.com/forbole/kastle/issues/251)) ([2aa69a2](https://github.com/forbole/kastle/commit/2aa69a265bde0494e149c0552a55ba7e28f7c2b2))

## [2.41.0](https://github.com/forbole/kastle/compare/v2.40.1...v2.41.0) (2025-12-17)


### Features

* update explorer links for transaction and addresses ([#246](https://github.com/forbole/kastle/issues/246)) ([b47db5d](https://github.com/forbole/kastle/commit/b47db5d696039bade5480f464bbb619be2c83ba7))
* update krc20 metadata apis ([#248](https://github.com/forbole/kastle/issues/248)) ([b41ae3c](https://github.com/forbole/kastle/commit/b41ae3cb191d8009d9dcefe1e7a3a22673c9bf93))

## [2.40.1](https://github.com/forbole/kastle/compare/v2.40.0...v2.40.1) (2025-11-17)


### Bug Fixes

* correct word for status in history page ([#241](https://github.com/forbole/kastle/issues/241)) ([df50750](https://github.com/forbole/kastle/commit/df5075047fdd378abb570e770acd12aa0f89b5c1))

## [2.40.0](https://github.com/forbole/kastle/compare/v2.39.2...v2.40.0) (2025-11-14)


### Features

* implement kas tx history ([#238](https://github.com/forbole/kastle/issues/238)) ([c45b8ef](https://github.com/forbole/kastle/commit/c45b8ef8496dccc19ac7a3596c2827fa8dbda22c))

## [2.39.2](https://github.com/forbole/kastle/compare/v2.39.1...v2.39.2) (2025-11-12)


### Bug Fixes

* legacy evm address in popup inconsistent with manage accounts page ([#236](https://github.com/forbole/kastle/issues/236)) ([1f9d492](https://github.com/forbole/kastle/commit/1f9d4925d61602bb29b1bcd700941d58e8a603a9))

## [2.39.1](https://github.com/forbole/kastle/compare/v2.39.0...v2.39.1) (2025-11-10)


### Bug Fixes

* add error message for erc721 sending ([#235](https://github.com/forbole/kastle/issues/235)) ([82b0f74](https://github.com/forbole/kastle/commit/82b0f743798018da1e46bfea426a4128a98469a1))
* correct text ellipsis ([#233](https://github.com/forbole/kastle/issues/233)) ([9cb7835](https://github.com/forbole/kastle/commit/9cb78357e5c053c74c8355eda645c2575f838573))

## [2.39.0](https://github.com/forbole/kastle/compare/v2.38.0...v2.39.0) (2025-11-06)


### Features

* add refresh for erc721 assets ([#232](https://github.com/forbole/kastle/issues/232)) ([86498bc](https://github.com/forbole/kastle/commit/86498bc30fe6ef0736ab1ade6fa8f7423dc4e42c))
* erc721 support ([#230](https://github.com/forbole/kastle/issues/230)) ([e5c2c4b](https://github.com/forbole/kastle/commit/e5c2c4b6dd382fcdbcd68eaf1476cf21e2b6c32b))

## [2.38.0](https://github.com/forbole/kastle/compare/v2.37.0...v2.38.0) (2025-10-27)


### Features

* split kaspa balance from wallet settings to avoid race condition ([#228](https://github.com/forbole/kastle/issues/228)) ([0f93636](https://github.com/forbole/kastle/commit/0f93636438afbc0fbcad99c5806d40dd5f9bdbe2))

## [2.37.0](https://github.com/forbole/kastle/compare/v2.36.2...v2.37.0) (2025-10-21)


### Features

* new connected apps scheme ([#223](https://github.com/forbole/kastle/issues/223)) ([94973fe](https://github.com/forbole/kastle/commit/94973fe687c4026bc23f077ee43640751d9cbf50))

## [2.36.2](https://github.com/forbole/kastle/compare/v2.36.1...v2.36.2) (2025-10-13)


### Bug Fixes

* handle lock and keyring error ([#221](https://github.com/forbole/kastle/issues/221)) ([805d4ef](https://github.com/forbole/kastle/commit/805d4ef7292fb4ccc3f58e7db052e73b8553433b))

## [2.36.1](https://github.com/forbole/kastle/compare/v2.36.0...v2.36.1) (2025-10-09)


### Bug Fixes

* fix sign typed data ([#219](https://github.com/forbole/kastle/issues/219)) ([cf75de4](https://github.com/forbole/kastle/commit/cf75de4206882657a710f082562e5499e0bf34c3))

## [2.36.0](https://github.com/forbole/kastle/compare/v2.35.1...v2.36.0) (2025-10-02)


### Features

* add sendKaspa api ([#217](https://github.com/forbole/kastle/issues/217)) ([be230ec](https://github.com/forbole/kastle/commit/be230ecf7703459598fb7717f965d9a5f8a510c8))

## [2.35.1](https://github.com/forbole/kastle/compare/v2.35.0...v2.35.1) (2025-09-30)


### Bug Fixes

* update kasplex explorer api ([#215](https://github.com/forbole/kastle/issues/215)) ([5b01b2e](https://github.com/forbole/kastle/commit/5b01b2e707873f754e2ee69653e2b73d5e4157f2))

## [2.35.0](https://github.com/forbole/kastle/compare/v2.34.0...v2.35.0) (2025-09-27)


### Features

* add kasplex mainnet support ([#213](https://github.com/forbole/kastle/issues/213)) ([a7b82a3](https://github.com/forbole/kastle/commit/a7b82a344f01a2ba070f2181e6b76ad7c279afec))

## [2.34.0](https://github.com/forbole/kastle/compare/v2.33.1...v2.34.0) (2025-09-26)


### Features

* integrate explorer api for erc20 ([#211](https://github.com/forbole/kastle/issues/211)) ([6b76383](https://github.com/forbole/kastle/commit/6b7638314b231ed30f3c996f79d99ea74eaa7258))

## [2.33.1](https://github.com/forbole/kastle/compare/v2.33.0...v2.33.1) (2025-09-25)


### Bug Fixes

* ledger api ([#207](https://github.com/forbole/kastle/issues/207)) ([2aba140](https://github.com/forbole/kastle/commit/2aba1405cf90c1bcd3fe71691b7473cf48d79da3))

## [2.33.0](https://github.com/forbole/kastle/compare/v2.32.0...v2.33.0) (2025-08-29)


### Features

* new derivation path to align other wallets and move signer to background to improve security ([#193](https://github.com/forbole/kastle/issues/193)) ([d952da2](https://github.com/forbole/kastle/commit/d952da261e79a9b46ccede5a25c2728c38e0611a))

## [2.32.0](https://github.com/forbole/kastle/compare/v2.31.0...v2.32.0) (2025-08-28)


### Features

* update policies urls ([4c2b1d1](https://github.com/forbole/kastle/commit/4c2b1d17a1c49fb2c325f4692d74a230454dd6b2))

## [2.31.0](https://github.com/forbole/kastle/compare/v2.30.0...v2.31.0) (2025-08-13)


### Features

* update AccountItem to use total balance for currency value calc… ([#200](https://github.com/forbole/kastle/issues/200)) ([d05fc15](https://github.com/forbole/kastle/commit/d05fc1563a5772b8b8a957b438f056633d65d601))

## [2.30.0](https://github.com/forbole/kastle/compare/v2.29.1...v2.30.0) (2025-08-05)


### Features

* show website logo when connecting by `eth_requestAccounts` ([#198](https://github.com/forbole/kastle/issues/198)) ([756db36](https://github.com/forbole/kastle/commit/756db3658bb73fee9153ecc5c4458a7455deede5))

## [2.29.1](https://github.com/forbole/kastle/compare/v2.29.0...v2.29.1) (2025-07-29)


### Bug Fixes

* close popup when the operation is successful to avoid from tab d… ([#195](https://github.com/forbole/kastle/issues/195)) ([56fe02e](https://github.com/forbole/kastle/commit/56fe02e6e12b398f360e2005026e181cac51ba6f))
* fix uat and kns pagination issue ([#192](https://github.com/forbole/kastle/issues/192)) ([8d24191](https://github.com/forbole/kastle/commit/8d241910e523e59d4def7af7780494c5da2bdb77))

## [2.29.0](https://github.com/forbole/kastle/compare/v2.28.1...v2.29.0) (2025-07-23)


### Features

* add rename wallet name feature ([#189](https://github.com/forbole/kastle/issues/189)) ([6072620](https://github.com/forbole/kastle/commit/607262000d5bf79374e7d0d46081db7ff035aafa))
* full page side bar ([#191](https://github.com/forbole/kastle/issues/191)) ([af8030b](https://github.com/forbole/kastle/commit/af8030b6f0e924ba8ec640306badcb4d9c21d0a5))

## [2.28.1](https://github.com/forbole/kastle/compare/v2.28.0...v2.28.1) (2025-07-21)


### Bug Fixes

* **api:** fix evm sign message api ([#187](https://github.com/forbole/kastle/issues/187)) ([650672c](https://github.com/forbole/kastle/commit/650672c667d6daf47e5191f913e094040a703fbb))

## [2.28.0](https://github.com/forbole/kastle/compare/v2.27.1...v2.28.0) (2025-07-18)


### Features

* add evm address to connect ([#184](https://github.com/forbole/kastle/issues/184)) ([746ec4e](https://github.com/forbole/kastle/commit/746ec4e40a685f1cc2e0ecb0ca5e769c5475cf12))
* **add:** add commit reveal api ([#183](https://github.com/forbole/kastle/issues/183)) ([dd0b04c](https://github.com/forbole/kastle/commit/dd0b04c3c435c1e130c460c3c49844d3e0deb88a))

## [2.27.1](https://github.com/forbole/kastle/compare/v2.27.0...v2.27.1) (2025-07-14)


### Bug Fixes

* hotfix eth_requestAccounts when the public key is not migrated ([#181](https://github.com/forbole/kastle/issues/181)) ([66030a7](https://github.com/forbole/kastle/commit/66030a79cc391859a8641fecfca2bd8b381cbfb6))

## [2.27.0](https://github.com/forbole/kastle/compare/v2.26.0...v2.27.0) (2025-07-11)


### Features

* align EVM address derivation with MetaMask ([#180](https://github.com/forbole/kastle/issues/180)) ([f3b4f3a](https://github.com/forbole/kastle/commit/f3b4f3ad962aab52bd6aa8f60e872c2f0b84fd10))


### Bug Fixes

* **ui:** fix select asset image ([#178](https://github.com/forbole/kastle/issues/178)) ([69bf525](https://github.com/forbole/kastle/commit/69bf52547d569da3c785f99282c8dc47576889cb))

## [2.26.0](https://github.com/forbole/kastle/compare/v2.25.1...v2.26.0) (2025-07-08)


### Features

* improve send ux ([#174](https://github.com/forbole/kastle/issues/174)) ([9e24f76](https://github.com/forbole/kastle/commit/9e24f76a1f8ed69611156fe0a869721f5bb9632e))

## [2.25.1](https://github.com/forbole/kastle/compare/v2.25.0...v2.25.1) (2025-07-04)


### Bug Fixes

* **ui:** fix mint krc20 ui ([#175](https://github.com/forbole/kastle/issues/175)) ([03d2309](https://github.com/forbole/kastle/commit/03d230943efac19507672a2490356272d99c69f1))

## [2.25.0](https://github.com/forbole/kastle/compare/v2.24.0...v2.25.0) (2025-07-02)


### Features

* remove kairos testnet ([#167](https://github.com/forbole/kastle/issues/167)) ([24d07be](https://github.com/forbole/kastle/commit/24d07be2fa98d8bf9ead55c43eea197136cfb024))

## [2.24.0](https://github.com/forbole/kastle/compare/v2.23.3...v2.24.0) (2025-07-02)


### Features

* add network information for assets ([#166](https://github.com/forbole/kastle/issues/166)) ([46a9c3a](https://github.com/forbole/kastle/commit/46a9c3a21ff5e50776d29bea71f2052def0682bd))
* evm L2 tokens sending ([#151](https://github.com/forbole/kastle/issues/151)) ([988558c](https://github.com/forbole/kastle/commit/988558cf3529b6c9b457e5fc950be0c5d5e9f0d1))
* **ui:** add empty content for nft without attributes ([#168](https://github.com/forbole/kastle/issues/168)) ([ef5759c](https://github.com/forbole/kastle/commit/ef5759c44eb9575621a24677525d1a8a8fd7e1cd))
* **ui:** evm receive address ([#164](https://github.com/forbole/kastle/issues/164)) ([bdfc681](https://github.com/forbole/kastle/commit/bdfc681567e7a65c23afab6fa79e6be4b2f2a3b2))
* **ui:** improve UI for sign message and connect api ([#169](https://github.com/forbole/kastle/issues/169)) ([024eaa6](https://github.com/forbole/kastle/commit/024eaa6e33eb14f08f6481190d8aca7c82e1b03a))

## [2.23.3](https://github.com/forbole/kastle/compare/v2.23.2...v2.23.3) (2025-06-27)


### Bug Fixes

* **api:** encode signed message to a valid URI ([#162](https://github.com/forbole/kastle/issues/162)) ([efe4254](https://github.com/forbole/kastle/commit/efe42542ff6106a43c74cdab675cfee1bbcedc03))

## [2.23.2](https://github.com/forbole/kastle/compare/v2.23.1...v2.23.2) (2025-06-25)


### Bug Fixes

* **ui:** make sign message ui scrollable ([#160](https://github.com/forbole/kastle/issues/160)) ([62b2488](https://github.com/forbole/kastle/commit/62b24883dc4e1a0ba2829b262e807a53206ee20e))

## [2.23.1](https://github.com/forbole/kastle/compare/v2.23.0...v2.23.1) (2025-06-25)


### Bug Fixes

* **api:** fix sign message api ([#158](https://github.com/forbole/kastle/issues/158)) ([4da50e7](https://github.com/forbole/kastle/commit/4da50e76b3f06b720a2bd828734c985b0a75cac5))

## [2.23.0](https://github.com/forbole/kastle/compare/v2.22.0...v2.23.0) (2025-06-18)


### Features

* **evm-api:** implement chain selection for public client ([#150](https://github.com/forbole/kastle/issues/150)) ([d85749e](https://github.com/forbole/kastle/commit/d85749e4551326cb23e191bdafc80b9182882675))
* improve content script ([#154](https://github.com/forbole/kastle/issues/154)) ([9281639](https://github.com/forbole/kastle/commit/9281639dbc9d1b5e8eab80cc55174e8475f1feca))
* improve content script injection performance for injected script ([#156](https://github.com/forbole/kastle/issues/156)) ([a7cb73c](https://github.com/forbole/kastle/commit/a7cb73ca0ad03537d3b61f6e93ba5040cc41baf1))
* migrate key derivation to Argon2id for improved security and performance ([#145](https://github.com/forbole/kastle/issues/145)) ([d96f808](https://github.com/forbole/kastle/commit/d96f8087720f307859d6e730dc5b1e60f3cf4164))


### Bug Fixes

* **api:** ensure sending user denied message when close the popup window ([#155](https://github.com/forbole/kastle/issues/155)) ([187c4bf](https://github.com/forbole/kastle/commit/187c4bf78f7cb265863d769ba6f4a7be5a7d98a8))

## [2.22.0](https://github.com/forbole/kastle/compare/v2.21.0...v2.22.0) (2025-06-16)


### Features

* **api:** support object parameters for evm `wallet_watchAsset` api ([#147](https://github.com/forbole/kastle/issues/147)) ([1f696f3](https://github.com/forbole/kastle/commit/1f696f39042d1adb73373eb68ad5a1e479118b82))

## [2.21.0](https://github.com/forbole/kastle/compare/v2.20.0...v2.21.0) (2025-06-13)


### Features

* improve switch layer2 network ([#142](https://github.com/forbole/kastle/issues/142)) ([f38a5fd](https://github.com/forbole/kastle/commit/f38a5fdc06611f458066d99bbb4c3052701a9c1b))
* improve viem error response ([#140](https://github.com/forbole/kastle/issues/140)) ([8bdc960](https://github.com/forbole/kastle/commit/8bdc96039cc6bb7b992f57362e4c030590500337))
* layer 2 evm kas, erc20 tokens display ([#131](https://github.com/forbole/kastle/issues/131)) ([fe8a804](https://github.com/forbole/kastle/commit/fe8a80481db595ee675020becfac4d788ecdc900))
* support eip-6963 ([#144](https://github.com/forbole/kastle/issues/144)) ([42743ec](https://github.com/forbole/kastle/commit/42743ecc02f009c6f66c4935b10189730b706f90))


### Bug Fixes

* put selections into relative div ([#146](https://github.com/forbole/kastle/issues/146)) ([a107a92](https://github.com/forbole/kastle/commit/a107a92923e8a79da43bcdc00646d4169691985c))
* update base URL in useTokenMetadata handler ([#143](https://github.com/forbole/kastle/issues/143)) ([d3d3a12](https://github.com/forbole/kastle/commit/d3d3a12387de96b3c8a647f3c09d6c8f9587f4c4))

## [2.20.0](https://github.com/forbole/kastle/compare/v2.19.3...v2.20.0) (2025-06-04)


### Features

* **browser-api:** add switch ethereum network ([#107](https://github.com/forbole/kastle/issues/107)) ([46a4c45](https://github.com/forbole/kastle/commit/46a4c45d12d5b8e276a1696b3df5087f57540c2b))
* support kasplex l2 ([#137](https://github.com/forbole/kastle/issues/137)) ([020951e](https://github.com/forbole/kastle/commit/020951eeaf8fef20a206533418095f651c60e8ef))

## [2.19.3](https://github.com/forbole/kastle/compare/v2.19.2...v2.19.3) (2025-06-03)


### Bug Fixes

* fix ledger manage account process ([#134](https://github.com/forbole/kastle/issues/134)) ([e2e54b8](https://github.com/forbole/kastle/commit/e2e54b8c95a5d8a7c2ec242bb598b2a63c734688))


### Miscellaneous Chores

* release 2.19.2 ([ca0232e](https://github.com/forbole/kastle/commit/ca0232e3a409ed2dadf8f3764ee9b05f963f7455))
* release 2.19.3 ([a495a0a](https://github.com/forbole/kastle/commit/a495a0a3adbed3401c5606d69edb5972b042103d))

## [2.19.2](https://github.com/forbole/kastle/compare/v2.19.1...v2.19.2) (2025-05-26)


### Bug Fixes

* **api:** update message handling to check for undefined response ([#129](https://github.com/forbole/kastle/issues/129)) ([5af106f](https://github.com/forbole/kastle/commit/5af106fa40e992c850d5e0a1a5bd40646ef52cc8))

## [2.19.1](https://github.com/forbole/kastle/compare/v2.19.0...v2.19.1) (2025-05-23)


### Bug Fixes

* **api:** ensure address comparison is case-insensitive and remove unlock check for eth_accounts ([#127](https://github.com/forbole/kastle/issues/127)) ([2011852](https://github.com/forbole/kastle/commit/20118522bc20e2bc035edd406fbd6e0e4a22d682))

## [2.19.0](https://github.com/forbole/kastle/compare/v2.18.0...v2.19.0) (2025-05-22)


### Features

* add issue mode krc20 support ([#124](https://github.com/forbole/kastle/issues/124)) ([0ecd8c9](https://github.com/forbole/kastle/commit/0ecd8c9535b4248232120fc1333663725d30afda))


### Bug Fixes

* **ethereum-api:** fix wallet account methods ([#125](https://github.com/forbole/kastle/issues/125)) ([7620c96](https://github.com/forbole/kastle/commit/7620c960d2081cf5a0faf79b165d5ccccb1ac2a5))

## [2.18.0](https://github.com/forbole/kastle/compare/v2.17.0...v2.18.0) (2025-05-16)


### Features

* **api:** support ethereum public client methods ([#122](https://github.com/forbole/kastle/issues/122)) ([c80f2ad](https://github.com/forbole/kastle/commit/c80f2ad5c81d6d3284f049c627a37a349c40e101))

## [2.17.0](https://github.com/forbole/kastle/compare/v2.16.0...v2.17.0) (2025-05-14)


### Features

* support for KNS text inscription ([#120](https://github.com/forbole/kastle/issues/120)) ([86452dd](https://github.com/forbole/kastle/commit/86452dd6b6c831e4d4f6256f65c80bbd90c6d1b5))

## [2.16.0](https://github.com/forbole/kastle/compare/v2.15.0...v2.16.0) (2025-05-13)


### Features

* **api:** add eth sign typed data v4 method ([#117](https://github.com/forbole/kastle/issues/117)) ([2170e69](https://github.com/forbole/kastle/commit/2170e696f246eb26893912081da4ceb3135d900a))
* **api:** make `getAccount` api convinience ([#116](https://github.com/forbole/kastle/issues/116)) ([5fa1641](https://github.com/forbole/kastle/commit/5fa1641310d18e0a99029170aa337acc2f936791))


### Bug Fixes

* fix non selectable items ([#119](https://github.com/forbole/kastle/issues/119)) ([0a738b1](https://github.com/forbole/kastle/commit/0a738b1a46485c8b4736bdd2903c4da16745e3b5))

## [2.15.0](https://github.com/forbole/kastle/compare/v2.14.2...v2.15.0) (2025-05-09)


### Features

* **browser-api:** add host connected event ([#114](https://github.com/forbole/kastle/issues/114)) ([431bbf8](https://github.com/forbole/kastle/commit/431bbf871a2b50c97118d02c6071f6ebdc03121e))


### Bug Fixes

* **api:** return address for account changed event ([#108](https://github.com/forbole/kastle/issues/108)) ([f3a6802](https://github.com/forbole/kastle/commit/f3a680203e24e541d2174e876fe015b8c3db0394))

## [2.14.2](https://github.com/forbole/kastle/compare/v2.14.1...v2.14.2) (2025-04-30)


### Bug Fixes

* visual improvements ([#111](https://github.com/forbole/kastle/issues/111)) ([7541933](https://github.com/forbole/kastle/commit/75419338cd9346358263fcbd7b732cfc0998546b))

## [2.14.1](https://github.com/forbole/kastle/compare/v2.14.0...v2.14.1) (2025-04-25)


### Miscellaneous Chores

* release 2.14.1 ([e637820](https://github.com/forbole/kastle/commit/e63782036356fab1bd130d7bd4acd3d133d858a5))

## [2.14.0](https://github.com/forbole/kastle/compare/v2.13.0...v2.14.0) (2025-04-17)


### Features

* **api:** add switch network and enhance connect flow ([#97](https://github.com/forbole/kastle/issues/97)) ([c1f02d8](https://github.com/forbole/kastle/commit/c1f02d8195594757fe1f0c6d80230ed5facea268))

## [2.13.0](https://github.com/forbole/kastle/compare/v2.12.0...v2.13.0) (2025-04-17)


### Features

* krc721-transfer ([#101](https://github.com/forbole/kastle/issues/101)) ([5c55802](https://github.com/forbole/kastle/commit/5c558029c6d4090eb9b4f48d249bde7836a5146a))


### Bug Fixes

* misc bugs ([#102](https://github.com/forbole/kastle/issues/102)) ([6a0a6d1](https://github.com/forbole/kastle/commit/6a0a6d1f34c20f9bc9e7faa7e5bbeaac35008a3a))

## [2.12.0](https://github.com/forbole/kastle/compare/v2.11.0...v2.12.0) (2025-04-16)


### Features

* **broswer-api:** sign message ([#76](https://github.com/forbole/kastle/issues/76)) ([067baae](https://github.com/forbole/kastle/commit/067baae5fe33034404ff8bf558b3ba0edb18c367))
* currency-selection ([#89](https://github.com/forbole/kastle/issues/89)) ([b969c8f](https://github.com/forbole/kastle/commit/b969c8f8f1319e781dc2b6546ed4f8b117bc2039))
* implement-kip-12 ([#93](https://github.com/forbole/kastle/issues/93)) ([55fd07d](https://github.com/forbole/kastle/commit/55fd07dd2830cc44d6e365e9e1d8f677603b9208))
* kns-transfer ([#96](https://github.com/forbole/kastle/issues/96)) ([0ab6fa6](https://github.com/forbole/kastle/commit/0ab6fa6f1160e9147b5d677d4162b0fb78202a54))

## [2.11.0](https://github.com/forbole/kastle/compare/v2.10.2...v2.11.0) (2025-04-11)


### Features

* **browser-api:** evm compatible ([#90](https://github.com/forbole/kastle/issues/90)) ([62a208f](https://github.com/forbole/kastle/commit/62a208f4b211bcbfded5e06ae777a4a7dcbacb1d))

## [2.10.2](https://github.com/forbole/kastle/compare/v2.10.1...v2.10.2) (2025-04-07)


### Bug Fixes

* **KRC721:** add scroll for KRC721 details page ([#86](https://github.com/forbole/kastle/issues/86)) ([e3a90e1](https://github.com/forbole/kastle/commit/e3a90e168fa187fb5eed0f8fc2b098ead4a92ed1))

## [2.10.1](https://github.com/forbole/kastle/compare/v2.10.0...v2.10.1) (2025-04-03)


### Miscellaneous Chores

* release 2.10.1 ([ef7b6db](https://github.com/forbole/kastle/commit/ef7b6db579bc427ea3b0d42d6fbe6c3b17fefad2))

## [2.10.0](https://github.com/forbole/kastle/compare/v2.9.0...v2.10.0) (2025-04-02)


### Features

* **keyring:** change password ([#77](https://github.com/forbole/kastle/issues/77)) ([ae910cc](https://github.com/forbole/kastle/commit/ae910cc2d16f72a802d30c77832c6803c252454e))
* priority fee selection ([#75](https://github.com/forbole/kastle/issues/75)) ([9fd5ae3](https://github.com/forbole/kastle/commit/9fd5ae32d22521d035bcefa2c59b9e0298a99891))


### Bug Fixes

* **ui:** prevent layout from scrolling ([#78](https://github.com/forbole/kastle/issues/78)) ([aaeb471](https://github.com/forbole/kastle/commit/aaeb4714dddb97b8a03c0e8362f4a121815c9899))

## [2.9.0](https://github.com/forbole/kastle/compare/v2.8.1...v2.9.0) (2025-03-26)


### Features

* improve ledger sign flow ([#72](https://github.com/forbole/kastle/issues/72)) ([adc2f9b](https://github.com/forbole/kastle/commit/adc2f9bd81df0f13295324e1f6eaedeb4c0b0b96))
* krc721 display UI ([#65](https://github.com/forbole/kastle/issues/65)) ([3956d5f](https://github.com/forbole/kastle/commit/3956d5ff21c6c792942a533e5f9df394af39e3d4))
* onboarding-rework ([#73](https://github.com/forbole/kastle/issues/73)) ([f5b4d5e](https://github.com/forbole/kastle/commit/f5b4d5e93767e16ff0b831218637a61d3327a39d))


### Bug Fixes

* include tokens in total balance ([#64](https://github.com/forbole/kastle/issues/64)) ([838469b](https://github.com/forbole/kastle/commit/838469bfab27d476af6542e9f813333d89705da2))
* support emoji in account names ([b0ac19b](https://github.com/forbole/kastle/commit/b0ac19b3a99c8fcd28086539aafbebef8acc31b0))
* sync full page keyring status ([#66](https://github.com/forbole/kastle/issues/66)) ([15f22cb](https://github.com/forbole/kastle/commit/15f22cbe939a37e691dd525e4a0ae26ef8018424))

## [2.8.1](https://github.com/forbole/kastle/compare/v2.8.0...v2.8.1) (2025-03-21)


### Bug Fixes

* ensure service worker stays alive until auto-lock completes ([#63](https://github.com/forbole/kastle/issues/63)) ([52f4023](https://github.com/forbole/kastle/commit/52f4023388c17ff06e0a27fb030a71735bcfe68d))
* include account index in ledger transaction signing ([#68](https://github.com/forbole/kastle/issues/68)) ([d5ebfe7](https://github.com/forbole/kastle/commit/d5ebfe7f75d5571412bf03461d80ffffc04bad44))

## [2.8.0](https://github.com/forbole/kastle/compare/v2.7.1...v2.8.0) (2025-03-19)


### Features

* browser api signing flow ([#54](https://github.com/forbole/kastle/issues/54)) ([ade8b68](https://github.com/forbole/kastle/commit/ade8b68fd1e2fca08b6de184a6cbf2d605e2c28b))
* kns display UI ([#58](https://github.com/forbole/kastle/issues/58)) ([c304566](https://github.com/forbole/kastle/commit/c304566c1ab6a68f72c30ca9de9f48a33031b95f))
* update UI to indicate small percentage minted ([#59](https://github.com/forbole/kastle/issues/59)) ([1f566d4](https://github.com/forbole/kastle/commit/1f566d40237acd7eb335fd20f41e6c60830f4647))


### Bug Fixes

* **account-management:** update header title for account import ([#55](https://github.com/forbole/kastle/issues/55)) ([c7a60fd](https://github.com/forbole/kastle/commit/c7a60fdc546a85ddf45f08c2f67402329f3d20b7))

## [2.7.1](https://github.com/forbole/kastle/compare/v2.7.0...v2.7.1) (2025-03-11)


### Bug Fixes

* **ledger:** initialize ledger last number ([#52](https://github.com/forbole/kastle/issues/52)) ([47884da](https://github.com/forbole/kastle/commit/47884daac0379b93f8a8e7b35cb3ca40514b5588))

## [2.7.0](https://github.com/forbole/kastle/compare/v2.6.0...v2.7.0) (2025-03-07)


### Features

* address warning tooltip ([f9f8d38](https://github.com/forbole/kastle/commit/f9f8d389c6a7b67c0258f9b43a3c6499833ed5ed))
* delay RPC connection ([#46](https://github.com/forbole/kastle/issues/46)) ([1eaf743](https://github.com/forbole/kastle/commit/1eaf7435b006b91d7ac99652c90307cdc49188a8))
* **krc20:** update-mint-process ([#42](https://github.com/forbole/kastle/issues/42)) ([6dab957](https://github.com/forbole/kastle/commit/6dab957c0acb307cab490551751bb8066a2da8b6))
* **ledger:** enable ledger for production ([#51](https://github.com/forbole/kastle/issues/51)) ([92cf721](https://github.com/forbole/kastle/commit/92cf7212a0b73098da9e601f646901e8fd69a025))
* **ledger:** improve ledger connect flow ([#44](https://github.com/forbole/kastle/issues/44)) ([f5dde20](https://github.com/forbole/kastle/commit/f5dde205dd01557fefae7c8982a56a537565b8b8))


### Bug Fixes

* avoid zero division ([ece655d](https://github.com/forbole/kastle/commit/ece655d99b93e7d73b9bae4ca35f9e504944d2bb))
* prevent user from typing long tickers ([7aba9b9](https://github.com/forbole/kastle/commit/7aba9b93639a3059348e7462cbc146f33163a7a1))
* typo ([86aa8dc](https://github.com/forbole/kastle/commit/86aa8dcd3260b3faac78f998484ae8812be29529))

## [2.6.0](https://github.com/forbole/kastle/compare/v2.5.0...v2.6.0) (2025-03-04)


### Features

* ledger UI integration ([#41](https://github.com/forbole/kastle/issues/41)) ([b8e27cd](https://github.com/forbole/kastle/commit/b8e27cdb509261e31c4010db2bcd27ef044d5380))

## [2.5.0](https://github.com/forbole/kastle/compare/v2.4.0...v2.5.0) (2025-02-28)


### Features

* hide KRC20 operation ([a1e1870](https://github.com/forbole/kastle/commit/a1e1870d69f41b190825951778c8a46036db7a9e))
* kns-lookup-and-recent-recipient ([#40](https://github.com/forbole/kastle/issues/40)) ([a248af4](https://github.com/forbole/kastle/commit/a248af4207cac35b7c65d6e6b9bc6bab2654d355))
* krc20-transfer ([#34](https://github.com/forbole/kastle/issues/34)) ([480610a](https://github.com/forbole/kastle/commit/480610af39a210271d51dd49105c61a168027b1a))
* **krc20:** krc-20-forbole-fee ([#39](https://github.com/forbole/kastle/issues/39)) ([f69433e](https://github.com/forbole/kastle/commit/f69433ebb1084d3bc30e1650b6bcc7f2de2056a2))
* **style:** improve styles in recovery phrase components ([#36](https://github.com/forbole/kastle/issues/36)) ([28623c9](https://github.com/forbole/kastle/commit/28623c9ffddf7142a952b9f96b5400e8b773228c))
* **style:** shrink address in manage accounts page ([#38](https://github.com/forbole/kastle/issues/38)) ([2990a87](https://github.com/forbole/kastle/commit/2990a872acb8208e0e7768487868f6d6efd9fa6a))


### Bug Fixes

* error upon invalid seed phrase ([a2026c1](https://github.com/forbole/kastle/commit/a2026c1555d16ef1aab3c74b6211188ba9b759ed))
* fix back for token operation ([b0d5c9d](https://github.com/forbole/kastle/commit/b0d5c9d18955387bef762a1c4c9c098f2522ca47))
* history item data ([1253181](https://github.com/forbole/kastle/commit/12531814613d191822ac82c94a299ceac844bd22))
* KRC20 market average pricing ([f0fe47d](https://github.com/forbole/kastle/commit/f0fe47d4f959ea155ac2b0a656f1ec6674471d2d))
* privacy policy link ([bdaff7a](https://github.com/forbole/kastle/commit/bdaff7a6f9fa930828b444afbe21d20516bfa5c3))
* temporary updating fees ([d81b07c](https://github.com/forbole/kastle/commit/d81b07c87c69c0a93a27747fc3e0a2ddb832d0fb))
* token price formatting ([4b4dc8b](https://github.com/forbole/kastle/commit/4b4dc8be38de601c793966439a12225af206b78e))
* typos ([259c437](https://github.com/forbole/kastle/commit/259c4372b5d970743932893221bdc0b319d94fe2))

## [2.4.0](https://github.com/forbole/kastle/compare/v2.3.0...v2.4.0) (2025-02-13)


### Features

* notify upon incoming UTXOs ([#33](https://github.com/forbole/kastle/issues/33)) ([97e6344](https://github.com/forbole/kastle/commit/97e63448244439488c78ca9fd3598feed0bc7951))


### Bug Fixes

* group posthog events per person ([8765863](https://github.com/forbole/kastle/commit/87658638a00df43adf23ddca6c916f2d3ad68fda))
* replace `posthog-js` with `posthog-js-lite` to pass review ([1cf1bcc](https://github.com/forbole/kastle/commit/1cf1bccac6bbf6a5dc369b163b8fd380ff9b3361))

## [2.3.0](https://github.com/forbole/kastle/compare/v2.2.0...v2.3.0) (2025-02-11)


### Features

* add `signTx` method for KRC20 swap ([#22](https://github.com/forbole/kastle/issues/22)) ([082cdd4](https://github.com/forbole/kastle/commit/082cdd47ea84b07099bd2b15ed4ddbab936f326c))
* delay password validation ([#29](https://github.com/forbole/kastle/issues/29)) ([f1a6727](https://github.com/forbole/kastle/commit/f1a67276678d032167f3fbe8b9c0aba34b7031b1))
* improve manage accounts page ([#24](https://github.com/forbole/kastle/issues/24)) ([4f3800e](https://github.com/forbole/kastle/commit/4f3800e99cd9cbbe9e433c9af892c2463f8f9655))


### Bug Fixes

* **account-management:** ensure public keys are retrieved correctly ([#26](https://github.com/forbole/kastle/issues/26)) ([2a00bc4](https://github.com/forbole/kastle/commit/2a00bc498058b31ec03b987d214d77b5c85a396a))

## [2.2.0](https://github.com/forbole/kastle/compare/v2.1.0...v2.2.0) (2025-02-07)


### Features

* posthog integration ([#21](https://github.com/forbole/kastle/issues/21)) ([b030c5c](https://github.com/forbole/kastle/commit/b030c5cb36b2cd88729e1bfe976a61ef65c63158))

## [2.1.0](https://github.com/forbole/kastle/compare/v2.0.3...v2.1.0) (2025-02-05)


### Features

* add preview mode setting ([#14](https://github.com/forbole/kastle/issues/14)) ([efec1de](https://github.com/forbole/kastle/commit/efec1def4bd156b62067e59e11da0ccba47917f0))
* KRC20 deploy ([#1](https://github.com/forbole/kastle/issues/1)) ([b804490](https://github.com/forbole/kastle/commit/b8044905c5dcc2c9481811696d561b051f9f1bff))


### Bug Fixes

* fix empty lock timeout by migration ([#20](https://github.com/forbole/kastle/issues/20)) ([ec55a3c](https://github.com/forbole/kastle/commit/ec55a3c39c4e2ec56b570e8dacada57d5c6aa71e))

## [2.0.3](https://github.com/forbole/kastle/compare/v2.0.2...v2.0.3) (2025-02-04)


### Bug Fixes

* handle missing public keys ([#16](https://github.com/forbole/kastle/issues/16)) ([0a9db87](https://github.com/forbole/kastle/commit/0a9db87e993d083cc6d21b7261300b552262ec80))

## [2.0.2](https://github.com/forbole/kastle/compare/v2.0.1...v2.0.2) (2025-02-04)


### Bug Fixes

* **api:** fix getCurrentAccount logic ([#9](https://github.com/forbole/kastle/issues/9)) ([55783b3](https://github.com/forbole/kastle/commit/55783b3161d4620fa766a253e44fcc07ad5701e2))
* capitalize extension name ([7925262](https://github.com/forbole/kastle/commit/79252620417c76f085a6c51885ce81e9915d7e14))
* hotfix missing public keys handling ([#10](https://github.com/forbole/kastle/issues/10)) ([7f8a065](https://github.com/forbole/kastle/commit/7f8a0656a16d3cca05df673d830dd711be559608))

## [2.0.1](https://github.com/forbole/kastle/compare/v2.0.0...v2.0.1) (2025-02-03)


### Bug Fixes

* hotfix public keys handling in wallet manager ([#7](https://github.com/forbole/kastle/issues/7)) ([b387090](https://github.com/forbole/kastle/commit/b38709002ad953dc8f3c215bbbf05ed1f086969b))

## 2.0.0 (2025-02-03)


### Features

* initial commit ([49d8887](https://github.com/forbole/kastle/commit/49d8887d497fb8c242f2d43749e6bbef00edfc11))


### Bug Fixes

* workflows branch ([#2](https://github.com/forbole/kastle/issues/2)) ([16674a4](https://github.com/forbole/kastle/commit/16674a4239f2c42b0fa67320d073e1a4f83eab3b))


### Miscellaneous Chores

* release 2.0.0 ([dac804b](https://github.com/forbole/kastle/commit/dac804be8ec5eca04392584d1bc8e8a88b5a0d4f))

## [1.3.5](https://github.com/forbole/kastle/compare/v1.3.4...v1.3.5) (2025-01-21)

### Bug Fixes

- force RPC URLs update ([78c8a3b](https://github.com/forbole/kastle/commit/78c8a3b2df193d74ebfa988f5046b06ebcc9fc55))

## [1.3.4](https://github.com/forbole/kastle/compare/v1.3.3...v1.3.4) (2025-01-21)

### Bug Fixes

- trigger release ([28d3c17](https://github.com/forbole/kastle/commit/28d3c17ff6dffbc7c5b3de88da503636eef29216))

## [1.3.3](https://github.com/forbole/kastle/compare/v1.3.2...v1.3.3) (2025-01-21)

### Bug Fixes

- force updating the RPC URLs ([6a89c28](https://github.com/forbole/kastle/commit/6a89c289306b72b374301ec57e0c3e864116bbaa))

## [1.3.2](https://github.com/forbole/kastle/compare/v1.3.1...v1.3.2) (2025-01-21)

### Bug Fixes

- trigger release ([08f870d](https://github.com/forbole/kastle/commit/08f870d62faeb61cedcca4bcb3eedccca605a6e3))

## [1.3.1](https://github.com/forbole/kastle/compare/v1.3.0...v1.3.1) (2025-01-21)

### Bug Fixes

- back navigation connected app screen ([59ff817](https://github.com/forbole/kastle/commit/59ff817411d402143a06867a84305bec7159e11e))
- limit number of decimal places for KAS amount ([739dd44](https://github.com/forbole/kastle/commit/739dd44277ee0d1c8264c1242b7f2b6d67da8f03))
- max amount edge case ([d5bbb56](https://github.com/forbole/kastle/commit/d5bbb5640caf159959f1852f5c5ad3f0f8e6600e))

## [1.3.0](https://github.com/forbole/kastle/compare/v1.2.3...v1.3.0) (2025-01-21)

### Features

- add settings footer details ([47c58c0](https://github.com/forbole/kastle/commit/47c58c0ba1bee6b134cd6073141af5be84935fdc))

## [1.2.3](https://github.com/forbole/kastle/compare/v1.2.2...v1.2.3) (2025-01-21)

### Bug Fixes

- fullscreen layout scroll ([30a0f17](https://github.com/forbole/kastle/commit/30a0f172ec4e32e14d95d1a427506ba18c6e984e))

## [1.2.2](https://github.com/forbole/kastle/compare/v1.2.1...v1.2.2) (2025-01-20)

### Bug Fixes

- pasting word length ([0231392](https://github.com/forbole/kastle/commit/0231392d79d3c6172a7005676925c4fcab46c35e))
- remove cross from outcome page ([a2ef798](https://github.com/forbole/kastle/commit/a2ef79866b98eff9da3b0e8b04c80ef573c37863))
- wording ([11dbdbf](https://github.com/forbole/kastle/commit/11dbdbfdc0af6ecae7a4424146141b609ac4e1e3))

## [1.2.1](https://github.com/forbole/kastle/compare/v1.2.0...v1.2.1) (2025-01-20)

### Bug Fixes

- trigger release ([1e4ced7](https://github.com/forbole/kastle/commit/1e4ced70a2c4261a8dba41df9670876c8b73c7b9))

## [1.2.0](https://github.com/forbole/kastle/compare/v1.1.0...v1.2.0) (2025-01-20)

### Features

- improve error message ([f2e8f25](https://github.com/forbole/kastle/commit/f2e8f25d2766eeca4b953773d23a8104fd4f1120))

### Bug Fixes

- disable confirm if no amount ([a052b18](https://github.com/forbole/kastle/commit/a052b18813eac6506919ca4f0b26ef34ca38e083))
- estimate rerender ([661c67a](https://github.com/forbole/kastle/commit/661c67a55dab3e0723157212238e800c2b9dc885))
- fix closing cross behavior ([b2f3260](https://github.com/forbole/kastle/commit/b2f3260a606da8b600e8acf7dfaa8daa73f03e0b))
- fix duplicated addresses showing in manage accounts page in dev mode ([#12](https://github.com/forbole/kastle/issues/12)) ([031600b](https://github.com/forbole/kastle/commit/031600be9bcd08b0d35b36a81c03399049aed1a0))
- import seed behavior ([b3c5942](https://github.com/forbole/kastle/commit/b3c59427e87a3a292de9fe4355fd95642c0e2928))
- KAS amount decimal places ([c99d548](https://github.com/forbole/kastle/commit/c99d5482eb8a7e5a7b61ed087f49cf285aaaba94))
- mark imported wallets as backed-up ([c3abb0e](https://github.com/forbole/kastle/commit/c3abb0ec93377c7800398a81362f98000ec3bb30))
- password setup tabindex ([47b5445](https://github.com/forbole/kastle/commit/47b544555a49c7e20961ced95be53986870f1d23))
- prevent first seed to be marked as backed up ([f7027fb](https://github.com/forbole/kastle/commit/f7027fb6ea98f56e28d5acf338096af966904d6d))
- sending funnel behaviors ([4c4ae8a](https://github.com/forbole/kastle/commit/4c4ae8acde838485a49e162f07fd0737474855c8))
- sync KAS and USD inputs ([4f88089](https://github.com/forbole/kastle/commit/4f880898f7ef34385d76a078a61497e2d01a8bee))
- wording ([0c9f49d](https://github.com/forbole/kastle/commit/0c9f49d3e9dd6129cbcbd874ec97d39b47e54693))

## [1.1.0](https://github.com/forbole/kastle/compare/v1.0.2...v1.1.0) (2025-01-15)

### Features

- account indexes ([5d535d5](https://github.com/forbole/kastle/commit/5d535d5198e988146ea6902ffd9b6d451be1f610))
- support 24 words recovery phrase ([7f701cb](https://github.com/forbole/kastle/commit/7f701cbccc2b7cef326a335b8a82b847faa6394b))

### Bug Fixes

- make priority fee optional ([21a63ec](https://github.com/forbole/kastle/commit/21a63ec9c7e1a4e20f397a4222b6d8c60de984d5))
- resolve rebase conflicts ([9dff62e](https://github.com/forbole/kastle/commit/9dff62e36fd15b50966720442624418185521453))

## [1.0.2](https://github.com/forbole/kastle/compare/v1.0.1...v1.0.2) (2025-01-14)

### Bug Fixes

- amount validation ([5a9439b](https://github.com/forbole/kastle/commit/5a9439b5fbb244d95c08caa6c9b40333eff6d2da))
- properly handle max amount for sending ([9a565f5](https://github.com/forbole/kastle/commit/9a565f556df34b5f1d3fa9fd234d536911f7cb11))

## [1.0.1](https://github.com/forbole/kastle/compare/v1.0.0...v1.0.1) (2025-01-13)

### Features

- enforce minimum sending amount of 0.2 KAS as per KIP-0009 standard ([ed51b86](https://github.com/forbole/kastle/commit/ed51b8689c2d7cf282d150d23f4567dc72e37151))

### Miscellaneous Chores

- release 1.0.1 ([bcaaf82](https://github.com/forbole/kastle/commit/bcaaf82eb6bb8f9a2c2099f60fdeee12ec87614f))

## 1.0.0 (2025-01-13)

### Features

- account rename workflow ([d63deca](https://github.com/forbole/kastle/commit/d63decacb2d20fd0eb470efdfc0ac5be7e9a45ba))
- account selection ([cf3d4b9](https://github.com/forbole/kastle/commit/cf3d4b95b89b47d576f7c6475bf46e5633f58c9a))
- add account dropdown ([3c8ce4b](https://github.com/forbole/kastle/commit/3c8ce4bebcd7a0c589cf202ec0f870040f39c652))
- add accounts imported page ([e0140e6](https://github.com/forbole/kastle/commit/e0140e6b2444a7ef3c14f6824baaa87fffb37414))
- add copy button feedback ([3ee3131](https://github.com/forbole/kastle/commit/3ee31311ca468f3b57dc3a340b8625f187e2064b))
- add debounce to avoid from blinking on loading ([5e15262](https://github.com/forbole/kastle/commit/5e152622c73e22426f36f601ea7f6b1e30ad0b85))
- add demo page ([d0101c3](https://github.com/forbole/kastle/commit/d0101c3ae067159ef82ec5e384cb4e28374671b2))
- add draft KastleAPI for communicating with website ([9daf08a](https://github.com/forbole/kastle/commit/9daf08a232e205de21a0077bdff33b259bf96aa9))
- add error toast for managing accounts ([ca4b084](https://github.com/forbole/kastle/commit/ca4b0846b0319a62bf1ae835e89da736c946423d))
- add favicon to connected apps ([590587f](https://github.com/forbole/kastle/commit/590587f972f0f35ed800100a2c33858907c510d9))
- add get address button to demo ([1937ccc](https://github.com/forbole/kastle/commit/1937cccb95c5a2e1f5b2764c4440bef4f9920faf))
- add getAddress API ([b1992b1](https://github.com/forbole/kastle/commit/b1992b105e779a3a3b4a33ba7b3691b12abb93db))
- add link to telegram ([1139458](https://github.com/forbole/kastle/commit/113945858655d747169e9fc86af815bbc8891b16))
- add logo to receive qr code ([af92833](https://github.com/forbole/kastle/commit/af928331e9e5c7186af744b0cb714ea8afd6db4b))
- add publish GH action ([eab78db](https://github.com/forbole/kastle/commit/eab78db4875d98df7cb481bf06f7822c74a8df39))
- add toast ([9393d08](https://github.com/forbole/kastle/commit/9393d088e4f4edc7efe800a6a3c03041b4dae545))
- add unlock keyguard for api pages ([c1a6383](https://github.com/forbole/kastle/commit/c1a6383f603e8d04ba365a50ffb90be611dd5b78))
- add wallet dropdown ([f8404cf](https://github.com/forbole/kastle/commit/f8404cf7f620ddb473298fab79b8794d0078c4d0))
- add wallet implementation ([283eca0](https://github.com/forbole/kastle/commit/283eca0ec9f595cdae6febc72d893bd810f7c024))
- add wallet interface ([267abee](https://github.com/forbole/kastle/commit/267abee06d9363a94708ef5d1e9024ddc0dba3d2))
- add wallet interface ([cf4a26f](https://github.com/forbole/kastle/commit/cf4a26fd2d4592ce3fbb561e024b4312f57c71d1))
- add warning temporary dismiss ([c837952](https://github.com/forbole/kastle/commit/c837952aceac912ff846400909f9280935ed5fdb))
- adding show more button ([0518743](https://github.com/forbole/kastle/commit/0518743062a30cf584213a1f17f92dfc2d3aa9ba))
- allow pasting whole phrase into one input ([cdd5eec](https://github.com/forbole/kastle/commit/cdd5eecf409f9598bed36fa1df996d4287cfc594))
- auto refresh ([b1c628d](https://github.com/forbole/kastle/commit/b1c628d6ee34f956044e1e46e55e8aae907cf36b))
- balance ([6fd4949](https://github.com/forbole/kastle/commit/6fd4949e8163bcfb1c61985238a31cc12f5e71f5))
- balance account list ([2a98a04](https://github.com/forbole/kastle/commit/2a98a04dc3aa28002895c22bfbb1e25bcd5f3dec))
- build backup unlock page ([929053d](https://github.com/forbole/kastle/commit/929053d5a50e69c741b679a7d80666b16c6572c3))
- build create password page UI ([20d9239](https://github.com/forbole/kastle/commit/20d9239d230aec290b7ce2f8841cfcc0b0e6ec68))
- build initial connect ui ([f853e48](https://github.com/forbole/kastle/commit/f853e48e542e5bb61bc3f596651f006710608dc8))
- build onboarding page UI ([48d91cb](https://github.com/forbole/kastle/commit/48d91cba93e7cc62c555cba102a93186732a7b91))
- build PoC of the communication between extension ui and browser api ([c4e1936](https://github.com/forbole/kastle/commit/c4e19363a2e554a8ba8de37ce68c11a46513cfc9))
- build signAndBroadcastTx API ([fa049de](https://github.com/forbole/kastle/commit/fa049de863ecad31868029a09c5b4ef3ad64c199))
- build splash ui and set loading page to it ([7c4c0b2](https://github.com/forbole/kastle/commit/7c4c0b24a0b2237e95fd81d6f83e53932fc54842))
- build welcome page UI ([c706391](https://github.com/forbole/kastle/commit/c70639108d799296eb1673531f3522b200a00463))
- change network ([d827868](https://github.com/forbole/kastle/commit/d827868083e43c5af059b20b0bd481bc5e067939))
- confirm api for sending and receiving message between extension and browser ([6b40bab](https://github.com/forbole/kastle/commit/6b40baba0418608f2d9fd1ec41c4d7af007a35c5))
- connect sidemenu wip ([e9970d1](https://github.com/forbole/kastle/commit/e9970d13c732137c5c3988d9b0af81974a1c3587))
- connect wallet manager ([4d43b86](https://github.com/forbole/kastle/commit/4d43b86c37054f360bea301467b227c9f9d029de))
- disable backup warning ([adb2e98](https://github.com/forbole/kastle/commit/adb2e985309a6c55a7f80dab7318b5bd829450a4))
- enable browser api get current account address ([25b7476](https://github.com/forbole/kastle/commit/25b747629966eacabcdd2fce0304c26f989f6b45))
- encryption ([f504750](https://github.com/forbole/kastle/commit/f5047502546d20fdec9142ab2b1742fb8c5e149e))
- handle reading words from clipboard ([1742e4f](https://github.com/forbole/kastle/commit/1742e4f2c3780c4e8f6dd6f0f6266b063f3ead4b))
- hide balances in side menu ([e82d47a](https://github.com/forbole/kastle/commit/e82d47abcc32523b25cb9fcb0b44985d5c5fb6d7))
- implement alert banner by toast ([51beb2e](https://github.com/forbole/kastle/commit/51beb2e935cb097cf40510dc55a09846e788b7a1))
- implement confirm connect process ([4e198c7](https://github.com/forbole/kastle/commit/4e198c7dabbd82d7e683f5762991dd34268818e1))
- implement forgot password button ([9ba4f1f](https://github.com/forbole/kastle/commit/9ba4f1f154f67cdb48acb350df4109596db44bbc))
- implement hide/unhide balance ([47cd7f4](https://github.com/forbole/kastle/commit/47cd7f4a646e7ce73579c76c432c7e8276ff32ee))
- implement lock after option changes ([957a9b2](https://github.com/forbole/kastle/commit/957a9b2094078cbc29d2214b850b5257a1e3d636))
- implement private key account refresh ([c8eb84f](https://github.com/forbole/kastle/commit/c8eb84f66f6af110abcd8ff449abe79a29f366bc))
- implement reset wallet ([37f1e42](https://github.com/forbole/kastle/commit/37f1e42423853cdc22bc90d9a6cf56f1e9c178c2))
- implement show recovery phrase ([2d0a757](https://github.com/forbole/kastle/commit/2d0a75712df4d90a74a5a4bf68f1336069cb0a59))
- implement the add mnemonic flow ([5148c45](https://github.com/forbole/kastle/commit/5148c45b32043f4803348eef8bbae669b1ba60cf))
- implement the import mnemonic flow ([a39be01](https://github.com/forbole/kastle/commit/a39be015b912ab730c4f016609bac9828d17eaf4))
- import private key wip ([941b54d](https://github.com/forbole/kastle/commit/941b54dcea20d2f149ce6d3fbd472ca1b1182d71))
- improve backup wallet alert ([5f55c29](https://github.com/forbole/kastle/commit/5f55c29e473bfa6db893f9b1e697335585371ed9))
- improve clipboard UX ([b1b6029](https://github.com/forbole/kastle/commit/b1b6029e423fa457f002860430a9a1cdb26de2ed))
- improve sign and broadcast transaction process ([7304a2b](https://github.com/forbole/kastle/commit/7304a2b483a31700c720cdef3986bcf404ef5f6f))
- init connected apps ([4f1ae32](https://github.com/forbole/kastle/commit/4f1ae327d2579325aa2c0cfeb6de2572c8fca351))
- list accounts ([e3e528f](https://github.com/forbole/kastle/commit/e3e528fc0e0866d7b7ee0a679405cedfed4d3d5a))
- lock ([0bb4813](https://github.com/forbole/kastle/commit/0bb4813227b8dd8dc769f61e363c58aa103773a1))
- lost password ui ([2c2c668](https://github.com/forbole/kastle/commit/2c2c668b38ba8c9839b0aa57358bb1941cf96194))
- make show private key and recovery phrase be full page ([789e9a3](https://github.com/forbole/kastle/commit/789e9a35820702dd5a7892fc1cc5ba691a46f152))
- manage account page ([b8971c4](https://github.com/forbole/kastle/commit/b8971c4268285988e4422f591fdcdba3534d3265))
- manage account page ([61a49ea](https://github.com/forbole/kastle/commit/61a49ea47f0e0339d5726c137cc4186e78219af9))
- more ui ([1c21111](https://github.com/forbole/kastle/commit/1c21111e98c3dc7c3e8536f06fb358573cd363bd))
- more ui ([7d831cf](https://github.com/forbole/kastle/commit/7d831cf890557e6aa98dc7e84bd1bc99ff356be9))
- more wireframe ([3d4e72f](https://github.com/forbole/kastle/commit/3d4e72f23d556de34c893693ec52e8c9123ec6af))
- onboarding screen ([1392a6f](https://github.com/forbole/kastle/commit/1392a6f74931fd7ff95aa0334a1b277eaaab4240))
- persist hidden/shown balances ([b962626](https://github.com/forbole/kastle/commit/b96262620abcaed09614b4a0ce7d796fa9d6c3c4))
- refactor add-account ([4ea301e](https://github.com/forbole/kastle/commit/4ea301e795df01e40ff0693e817c425554e6fa69))
- refactor add-mnemonic ([f3166f8](https://github.com/forbole/kastle/commit/f3166f8bc44a30245e1aa9d67c97fb3316b9699a))
- remove password strenth restriction ([3db795f](https://github.com/forbole/kastle/commit/3db795f32243688b33c30c42e357be274640b20a))
- remove wallet ([3ad37e2](https://github.com/forbole/kastle/commit/3ad37e2661bd9079d94fa9953c393e27abc86e50))
- rename account UI ([743eee6](https://github.com/forbole/kastle/commit/743eee607545e803166e548f9838664dead697c0))
- rename import screen ([a8f5f8e](https://github.com/forbole/kastle/commit/a8f5f8eccadb6ea94bc1c7a6f8a775317cc9cd0a))
- reopen extension after import ([058700b](https://github.com/forbole/kastle/commit/058700bfb0a3341ebedea8537ea41c1c84a0c206))
- reset wallet if no more wallet exists after removing ([5da4578](https://github.com/forbole/kastle/commit/5da457876f23586d31875f4ce32a3d27d56d1101))
- rough seed phrase view ([83bc543](https://github.com/forbole/kastle/commit/83bc54361824e1059298b87974e53b3530cb83eb))
- secure mnemonic ([c33a002](https://github.com/forbole/kastle/commit/c33a002e6d3b22efd240d3a31fa131d4636d601a))
- send ([8426049](https://github.com/forbole/kastle/commit/8426049f93fcd1156f4e9852fb4ff1fe716407a2))
- send & receive wireframe ([0451437](https://github.com/forbole/kastle/commit/0451437a2da157923985f80966ac555173382804))
- send flow ([c9739f6](https://github.com/forbole/kastle/commit/c9739f6505e4f7b132dfdb98a828421d357017e0))
- session timeout ([abb0633](https://github.com/forbole/kastle/commit/abb063336f32969d2607863c9587eddf7b0a5cf1))
- session timeout wip ([a17d350](https://github.com/forbole/kastle/commit/a17d3508851b3e5ee0ae8e922db0bf43c96e95aa))
- session timeout wip ([04e5ede](https://github.com/forbole/kastle/commit/04e5ede452e04ddbccabcbf87d1bf5d03e7dffc7))
- setup pixel-icon-library ([b2424b9](https://github.com/forbole/kastle/commit/b2424b91b61ced2701eb50e423bfa40f546337fa))
- setup preline ([d2154b3](https://github.com/forbole/kastle/commit/d2154b3fdf07f5b0b0a9fa824fd4ff37424b525a))
- show private key ([20c3687](https://github.com/forbole/kastle/commit/20c3687b0662ff00576e9077a7d45153148dc5c3))
- show warning when seed not backed up ([e731483](https://github.com/forbole/kastle/commit/e731483b2d3227e7a7210f3aeb39f52b62115337))
- testing rpc ([7e87651](https://github.com/forbole/kastle/commit/7e87651d871b3d8f9dd8a1c73ad8aafe706e4b96))
- transaction estimation ([3a0dd9f](https://github.com/forbole/kastle/commit/3a0dd9fcef203ded1596150c585c6732abdedf52))
- UI skeleton ([45717a8](https://github.com/forbole/kastle/commit/45717a894102e47e29496080ffe4508c1aa7e2c0))
- using react router dom ([848d8fe](https://github.com/forbole/kastle/commit/848d8fedf5250a9c7e87041537776661809681ad))
- wallet actions ([87585e0](https://github.com/forbole/kastle/commit/87585e0410f2e94837ab7fa6eb4f77442426084d))
- wasm ([2f70f6c](https://github.com/forbole/kastle/commit/2f70f6c8f86b19d7aa71e38b0ac713695a7c7f34))
- welcome screen ([b747ce4](https://github.com/forbole/kastle/commit/b747ce4faaab2310937a9cdabe59ec71d57f1e81))
- wireframe wip ([a976e52](https://github.com/forbole/kastle/commit/a976e527675ebeb7a672387257f32efb4b958bf3))

### Bug Fixes

- account management address length ([81f945a](https://github.com/forbole/kastle/commit/81f945aedb0d5b9fb2fab3417a2802aadb4101f7))
- add missing hide balances to initial settings ([811beb2](https://github.com/forbole/kastle/commit/811beb260e3ecc4bc5aea594d43fbde33518843d))
- add missing key for accounts elements ([11c990a](https://github.com/forbole/kastle/commit/11c990af495c0876c500f3cc6756a2f526855ade))
- add missing listener for receiving extension message ([eb8c18b](https://github.com/forbole/kastle/commit/eb8c18b30f901d9d8a2ccf1729e55a7187b140d0))
- add missing selected wallet id back to settings ([6ad9b1e](https://github.com/forbole/kastle/commit/6ad9b1e187e2e18cc37dc6dc3a666dee415ba771))
- adjust account naming to start from 1 index ([5966be8](https://github.com/forbole/kastle/commit/5966be8a2d3e4697e36207ac697551e30e82561d))
- adjust account naming to start from zero index ([c5c9854](https://github.com/forbole/kastle/commit/c5c9854e0ab0f881862a6f9b7d82ab9bd5c26ae2))
- adjust decimal places ([9b60695](https://github.com/forbole/kastle/commit/9b60695e44ae0e9a60fa414efd060cb2e0df2bb7))
- amount form handling ([49ee9b0](https://github.com/forbole/kastle/commit/49ee9b07fa72f90531016074b0a22fc9f0f608b3))
- avoid from async await in main.tsx to be possible to build the library ([0dfeb8f](https://github.com/forbole/kastle/commit/0dfeb8f78202f2d2476c2844b5103482ac51376e))
- avoid from modifying host name to connect unexpected sites ([fbf5ddb](https://github.com/forbole/kastle/commit/fbf5ddb2523669217c6de409fbeccc9901e37457))
- change the name of action ([e65e79b](https://github.com/forbole/kastle/commit/e65e79bced44f352cfb4c07bf08c79a567c9f182))
- CI config ([02b7a9a](https://github.com/forbole/kastle/commit/02b7a9a38ce99a6e11968bf8c9e692743f790eb7))
- CI config ([a1f232e](https://github.com/forbole/kastle/commit/a1f232ed6d0cae6842b9fd582b542a0844c10640))
- dashboard rework ([86ca4c2](https://github.com/forbole/kastle/commit/86ca4c2348622fd3e5d07c83d78803a8ea09be77))
- decimal places ([3feeeb0](https://github.com/forbole/kastle/commit/3feeeb01b03c647c18001b8ed1a89da932d84c48))
- disable minification for now ([9351f16](https://github.com/forbole/kastle/commit/9351f16497bf6cfd27c7e4528dc1eb11d2116018))
- don't show error until fields dirty ([b12d94b](https://github.com/forbole/kastle/commit/b12d94b40eb5fd46178bc4ce8f9edfb865b0a152))
- fix address end substring range ([74b4238](https://github.com/forbole/kastle/commit/74b4238627061e581aea0767c80b2e6a500ccfa3))
- fix api isHostConnected method ([bcb9ed1](https://github.com/forbole/kastle/commit/bcb9ed18fab6134190e8b599ec7000ab365abaa2))
- fix default account name incosistency after managing ([a5a548a](https://github.com/forbole/kastle/commit/a5a548a2dc67ab38d2c3060630c9bdbf0e0d1d53))
- fix default account name to 0 ([66c5971](https://github.com/forbole/kastle/commit/66c59712521f5c151cce84318d3ec59d4c750028))
- fix empty address issue by adding get current address handler ([3b7f605](https://github.com/forbole/kastle/commit/3b7f605083757eff765addcd89b87cd4e633285d))
- fix get current account inside connect confirm page ([703141f](https://github.com/forbole/kastle/commit/703141f78ed85d93d52790cf5d819aa91466c98e))
- fix get current account inside hooks ([dafa64b](https://github.com/forbole/kastle/commit/dafa64b50735a42ee249f0b9f9b09abf1d2a5f9a))
- fix get current account method ([7ce8dd8](https://github.com/forbole/kastle/commit/7ce8dd87f580ce8eef95d6078a5ed5c697dd2280))
- fix import accounts index ordering after managing ([8aa7f30](https://github.com/forbole/kastle/commit/8aa7f30b8038d562ed4f214d2a47f5fb01ac68a2))
- fix password strength algorithm ([b14b4a7](https://github.com/forbole/kastle/commit/b14b4a7b7bd8ef3c634a39501d1afda427398528))
- fix rpc url with /borsh ([6775359](https://github.com/forbole/kastle/commit/6775359a29bba9829d8f6a17031c8180f84817d0))
- fix unlink connected apps ([75e2425](https://github.com/forbole/kastle/commit/75e2425cfd249d9f2543824faeb324d5e8ac82a8))
- handle network switch ([cd8cca5](https://github.com/forbole/kastle/commit/cd8cca56a01cabcd5537d3cef9614f3814a69830))
- handle privatekey balance ([3a2a28d](https://github.com/forbole/kastle/commit/3a2a28d58f2f7bf6c80bcf00c04e8e0327a9ab3b))
- header ([fb6be1e](https://github.com/forbole/kastle/commit/fb6be1eeaddc6b3fa18cf106c791802ce6bfd2ba))
- improve update selected accounts to be sorted by index and prevent 0 accounts in wallet ([96fd3fa](https://github.com/forbole/kastle/commit/96fd3fa46cb9786d371fc0d1301f2f12b3ca1f89))
- initialize wasm in background script to allow it to access wallet ([20a535a](https://github.com/forbole/kastle/commit/20a535add1c1d55ab575f939eedf1ee967a6d2b2))
- lowercase package name ([45b43c6](https://github.com/forbole/kastle/commit/45b43c6b1ed7520928e476dcf59dce21db17195f))
- make account start from 0 ([3359c39](https://github.com/forbole/kastle/commit/3359c39e535520c49383fb9223b14c4d22775882))
- missing refactor ([3c03705](https://github.com/forbole/kastle/commit/3c03705b1f42d38ff9acb4b093df97b66cfda604))
- naming ([62862ee](https://github.com/forbole/kastle/commit/62862ee92724e2506bd836552a02eeb46f918134))
- package.json description ([589c67e](https://github.com/forbole/kastle/commit/589c67e33d9229388a239ecaf1dab66f9ead2c98))
- preline init script ([7044385](https://github.com/forbole/kastle/commit/70443850ce9d60b20ea7176f4bd9aadc6350a3b3))
- preline init script ([3cec6ee](https://github.com/forbole/kastle/commit/3cec6ee046621489ba4cffe39207ac2d9fb9833e))
- proper explorer links ([2cd2d4b](https://github.com/forbole/kastle/commit/2cd2d4b116aa0ff02b95c9e9e97cfcf42f5a9dc0))
- publish GH action ([245cbfc](https://github.com/forbole/kastle/commit/245cbfcebc5be188bf273be0719dff19e0f9fd86))
- publish GH action ([208dbd2](https://github.com/forbole/kastle/commit/208dbd2f5881be4a9ee8bd8d530930446b7e26fd))
- publish GH action ([43bba3c](https://github.com/forbole/kastle/commit/43bba3cec986d2de993ef71ca2d781599c10ee52))
- publish GH action ([1f2f683](https://github.com/forbole/kastle/commit/1f2f6833445b786694bb997ce36f5a75e089f0e4))
- publish GH action ([337143e](https://github.com/forbole/kastle/commit/337143ec5dce9fdd7d72700faf56ae8676698200))
- re introduce the add button ([7ce789e](https://github.com/forbole/kastle/commit/7ce789e8f5222db1f0020b5edc0497ef6a5301d4))
- recovery phrase and private key default numbering ([3f91cf7](https://github.com/forbole/kastle/commit/3f91cf74874a0e3a7afb24cf26ddd8ef95ad648c))
- release-please.yml ([0e0e333](https://github.com/forbole/kastle/commit/0e0e333446edd3f0ba6f7bc19d76f4eea684bfa0))
- remove backup private key button ([531d78e](https://github.com/forbole/kastle/commit/531d78e3cdda822aabd59e86d0e531d91c8980c8))
- remove coma from balance ([c79b30b](https://github.com/forbole/kastle/commit/c79b30bf03dd192864a74059644f9b7431ba9f36))
- remove log ([c150c27](https://github.com/forbole/kastle/commit/c150c273022e27c42bb1f84ea05636f790b8e6c8))
- remove selected wallet id from settings and update connect confirm page ([baf8e2f](https://github.com/forbole/kastle/commit/baf8e2f477a3aa8b8d76b5cf6f2dde4534fcbeb3))
- remove unnecessary auto-lock alarm reset in initialization phase ([06b961c](https://github.com/forbole/kastle/commit/06b961ca56a19a433d6a6c0d6bea9799fa0490b3))
- revert browser api and make it works properly ([65ad5f0](https://github.com/forbole/kastle/commit/65ad5f05714f53a3908db514699969c6122f4ff5))
- select the first account of the first wallet when the selected wallet removed ([f952a96](https://github.com/forbole/kastle/commit/f952a969547932bfc184feea252f48b9b72574f6))
- send amount behavior ([c836918](https://github.com/forbole/kastle/commit/c8369186ac79de1c872921e115761320ed954f7f))
- solve wasm loading issue ([51250f5](https://github.com/forbole/kastle/commit/51250f515a30baf861ed0922358af69ea474bce7))
- types ([90fefbb](https://github.com/forbole/kastle/commit/90fefbb339f6d299fd6bb4619f27acc49724ef70))
- typo ([0017e9e](https://github.com/forbole/kastle/commit/0017e9e7000eb0a01f18f24d95aaa6cbfe96865b))
- unlock redirection ([25ecd51](https://github.com/forbole/kastle/commit/25ecd518e2e5e4adeec01bafddc3a10d97d786a8))
- update import path ([19ec8c1](https://github.com/forbole/kastle/commit/19ec8c1efa2e5ffd1f8374a4fc6e82800549898d))
- use USD in sidebar ([002a297](https://github.com/forbole/kastle/commit/002a297c2dcbf539ff8479c15d93409a472e6a0b))
- wrong import ([59c8944](https://github.com/forbole/kastle/commit/59c8944e85592b3cef3e8a9fac3de0f780ab385f))
