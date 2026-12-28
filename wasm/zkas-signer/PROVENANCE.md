# ZKas signer provenance

The JavaScript glue and WASM in this directory were built together from
[`firecash/zkas-signer` commit `cb03295928bd3dec8fd69da21aa2025f1d0d97af`](https://github.com/firecash/zkas-signer/tree/cb03295928bd3dec8fd69da21aa2025f1d0d97af),
with [`memo-verifier.patch`](memo-verifier.patch) applied. The source's sibling
`../rusty-kaspa` path dependencies were taken from
[`firecash/zkas-rusty` commit `d7fdf78ce05a7731460b72a8e94513fb807a8cb4`](https://github.com/firecash/zkas-rusty/tree/d7fdf78ce05a7731460b72a8e94513fb807a8cb4)
and extracted into a sibling directory named `rusty-kaspa`. The included
[`Cargo.lock`](Cargo.lock) locks the registry dependencies generated for this
build.

This build is the `cb03295` pin with the memo export. It replaces the earlier
`44209c7` build (sibling `f16b8cd`), whose patch was rebased onto `cb03295`.
Account and address derivation is unchanged; the seed-to-address vectors in
`tests/zkas-signer-unit.spec.ts` pass against both builds. Only the export set
differs.

The patch adds an export that reconstructs Orchard v2 recipient encryption
from the disclosed note and checks the exact 512-byte zero-padded UTF-8 memo,
ephemeral key, recipient, amount, and fee before returning any signatures.
Kastle always calls this export, including with an empty memo. It retains the
old export for compatibility with other consumers but does not use it.

Rebuild in an isolated directory using the pinned source archives or checkouts:

```sh
# Layout: ./zkas-signer and ./rusty-kaspa at the pinned revisions above.
cd zkas-signer
git apply /path/to/kastle/wasm/zkas-signer/memo-verifier.patch
cp /path/to/kastle/wasm/zkas-signer/Cargo.lock .
wasm-pack build --target web --release --out-dir pkg-memo --locked
# Compare all four pkg-memo/firecash_signer* outputs with this directory.
```

This build used `rustc 1.97.1` and `wasm-pack 0.13.0`, with wasm-bindgen
`0.2.100` (`wasm-opt` `version_117`, fetched by wasm-pack). The local native
`cargo test --offline --locked memo_` passed the memo verifier tests. A
synthetic bundle test exercises the generated WASM export with a spend
authorization request; its absent proof and synthetic action cannot validate
funded mainnet signing or broadcast.

The patch is a `git format-patch` export with normal context and applies to a
pristine `cb03295` with a plain `git apply` (or `git am`). Applying it there
reproduces the patched source exactly. Check the exact pinned source revisions
and inspect the resulting source before building.

SHA-256:

| File | Digest |
| --- | --- |
| `firecash_signer_bg.wasm` | `6baadb174563d6b0161148eae3e6f58f9fc5b0ece9357f150d10fa0237bad91e` |
| `firecash_signer.js` | `c7db87c59702a66d2154f965d5ab39c62b7e5393d6af2eeca0dbdcac16a750b6` |
| `memo-verifier.patch` | `2ec7af70d094d33a1ce82a3312ce318879ae466fa1e8e025167409d124dea3c3` |
| `Cargo.lock` | `31fb97946dc98b01091f8912167eb1b0fbbafcd8b63a21a7881f3c4cb186529e` |

The previous binary copied from `firecash/zkas-wallet` commit
`ae576a86a47df0e52ab0fdf7f1103ba818b09609` had WASM SHA-256
`ea0ec55a2cef0bb7f3cd6ce80b0e5c218693e0e97be49c80a73587b1eefcd409`.
An unmodified local rebuild of `44209c7` using the sibling revision `f16b8cd`,
inferred from its proximity to that signer commit, produced a different hash. Thus this source reconstruction has matching account/address
vectors but **not byte-identical provenance for the previous artifact**. An
independent source/dependency review and a funded walletd integration test
remain release checks. The upstream signer declares `MIT OR Apache-2.0` in
`Cargo.toml` but has no license text file; verify redistribution terms before
publishing.

`npm run check:zkas-signer` checks the executable hashes, embedded mainnet
genesis, memo export, and WASM imports. The runtime also hashes the WASM before
initialization. Never replace the WASM and glue independently.
