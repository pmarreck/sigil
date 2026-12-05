# Plan background and settled decisions

Moved verbatim from PLAN.md on 2026-10-14 so the plan holds only one-line work items. Each section names the PLAN.md heading it came from.

## Invariant (former preamble)

**The one invariant:** the signature covers the payload bytes *exactly* as
supplied. sigil never canonicalizes, re-orders, or re-serializes. Corollary:
**verify BEFORE parsing** — never interpret bytes you have not authenticated.

See `docs/DESIGN.md` for the envelope format, prior art, and reasoning.

## Self-update signing boundary (Einstein request, 2026-08-27 01:50)

Position sent same night (reply in `~/Code/inbox/`): **key separation IS the
purpose separation** — a dedicated update keypair plus one-embedded-key-per-
verifying-context makes license↔update replay fail signature verification by
construction, before parsing; no transcript change wanted or needed. Sequence/
expiry/platform/SHA checks are updater policy, same split as licensing.
Current sigil APIs suffice as-is.

## LEAD: all-build core licensing contract

Canonical release-gates record (closed evidence vs open items vs
revalidation): `docs/RELEASE_GATES.md` (created 2026-09-23 at Peter's
request; red-team results are pin- and platform-specific and never
transfer).
Update signing / anti-rollback contract (owned per Peter 2026-09-23):
`docs/UPDATE_SIGNING_CONTRACT_V1.md`; spec vectors
`examples/update_vectors/manifest.json`.

Sigil coordinates the shared contract for validate, validate_gui,
entropy_shield, mecha-commerce. Canonical directive: LICENSE_OPERATIONS.md
"Current directive" section (Obsidian vault). Negotiating text:
`docs/MECHA_LICENSE_CONTRACT_V1.md` (FROZEN / PROPOSED / OPEN markings).

## Founding Beta license path

Free 15-participant Mecha Validate beta, gated by signed licenses. sigil needs
**no code**: beta = `payment_provider:"beta"` + mandatory `expiry` (decided
2026-08-12), the transcript already binds algorithm/version inside the
signature, and validate_gui has verify-before-parse live against `8c44b19`
(their 2026-08-19 report). Full definition in the 2026-08-26 reply to Einstein
(`~/Code/inbox/`), including the time-behavior table (day-inclusive expiry;
malformed expiry = data error, never "NOT AUTHENTIC"; clock rollback accepted
for a free short beta).

**Dates: my Sept 1 / Sept 30 proposal was stale on arrival.** Einstein's
same-night reply carries Peter's later decision (2026-08-25, recorded in the
orchestrator plan): **Sept 15 launch, Oct 15 00:00 EDT expiry, licenses
expiring 60 days from issue** — and the last two clauses conflict, so
**DO NOT generate the beta key or mint anything** until Peter says which
reading wins:

## A. Identify the signing method

Peter chose **binding the algorithm inside the signed bytes**. sigil now signs
a transcript rather than the bare payload:

```
transcript = "sigil.transcript.v1" ‖ u8(alg_id) ‖ u64be(payload_len) ‖ payload
```

Full field table and the reasoning for each choice in `docs/DESIGN.md`, "The
signing transcript". Specified before it was implemented, per the rule this
entry used to carry.


**Nothing was owed to existing licenses**: zero had been issued, which is the
only reason this was free to do. It would not have been free a week later.

## A2. Key rotation: no kid

The envelope carries **no key identifier**. Each app embeds exactly one public
key for its own product, per the release plan ("Signed by per-app private key;
public key embedded in app").

Rejected alternative: mecha-license v1's `kid`, which lets a verifier pick a key
without shipping a build. It was declined because choosing a key by an
identifier read out of the document means **parsing before verifying** — the one
thing this codebase's types exist to prevent. The danger is not that a wrong
`kid` would be accepted (it would fail verification); it is that adding one
legitimate reason to read unauthenticated bytes makes the next one easier to
justify.

A compromised key is handled by shipping an app update, which the revocation
design already requires on any version change.

## B. Custody flexibility

Peter wants the private key *provider* configurable — YubiKey or offline
air-gapped secret — not two finished drivers. The July 28 passphrase-encrypted
keyfile decision is not reversed; it becomes the first provider.

## Explicitly deferred (agreed over-engineering)

- A typed schema layer for the payload (`integer`/`decimal`/typed values with validation regexes). Payload v1 is: keys `[a-z0-9_]+`, values UTF-8 strings, the application interprets them. Add via `v=2` when a second consumer actually needs it — it will be additive, not a rewrite.

## Post-review remediation (2026-07-28)

Full findings: `CODE_REVIEW.md`. Every item below was reproduced by building,
linking, running or disassembling — none are speculative.

## Feature: envelope normalization

Make verification survive transport mangling — email wrapping, `>` quote
prefixes, arbitrary injected junk.

Proven safe by exhaustion: encoding all 256 byte values yields exactly 256
distinct code points, and **none** is ASCII whitespace; `>`, `<`, `\` and `"`
are all remapped to lookalikes too. So stripping is a filter over an allowlist
*derived from the codec*, not a hand-written denylist.

Security argument: normalization runs BEFORE verification and the signature
covers the *decoded* bytes, so a normalization bug can only cause a false
rejection, never a false acceptance. Availability risk, not authenticity risk.

## Cryptographic migration review (2026-12-04)

The October fixed-width SAT result gives a subexponential algorithm. Boolean
P versus NP remains open. The November lattice research is a separate result.
NIST and the UK NCSC assessed it and continue to support the deployed
post-quantum standards. The December 2 U.S. joint statement urges faster
migration and assesses that recent advances pose no immediate widespread
threat to deployed cryptography. None of the cited public results demonstrates
a practical Ed25519 forgery.

- [Clay Mathematics Institute](https://www.claymath.org/millennium/p-vs-np/)
- [OpenAI ETH preprint and artifacts](https://github.com/openai/math/tree/main/preprints/The-Exponential-Time-Hypothesis-is-False-October-25-2026)
- [December 2 U.S. joint statement](https://www.nsa.gov/Press-Room/Press-Releases-Statements/Press-Release-View/Article/4662453/joint-statement-from-oncd-nsa-and-cisa-on-recent-advances-in-cryptographic-and/)
- [NIST assessment](https://www.nist.gov/pqc/nist-statement-implications-recent-research-cryptographic-security)
- [UK NCSC assessment](https://www.ncsc.gov.uk/news/ncsc-statement-on-recent-post-quantum-cryptography-research)

Proposed pre-release posture: qualify a way to replace the embedded trust
profile before committing to long-lived offline licenses or a production
update root. Rehearse how an offline client installs an authenticated
replacement if its Ed25519 update key is already untrustworthy. Use synthetic
keys to prove that profile selection is pinned by the verifier, old-only
signatures fail after cutover, and valid entitlements can be reissued with
their matching installation certificates. Evaluate standardized ML-DSA and
an AND hybrid. Check artifact size, printable-binary transport, signer
custody, and cold restore against actual product targets. Keep the founding
beta's separate, short-lived trust decision with its existing owner approvals.

- [FIPS 204](https://csrc.nist.gov/pubs/fips/204/final)
- [Composite ML-DSA security analysis](https://www.rfc-editor.org/rfc/rfc10073.html#section-9.2)

### Pre-issuance candidate and implementation assurance (2026-12-05)

The owner confirmed that no production keys or certificates have been
issued. A pre-issuance cutover can start with a single production
signature profile. Existing test vectors and consumers still need a
coordinated update. A future compromise recovery path is a separate design
question from this initial cutover.

ML-DSA-87 and SLH-DSA-SHAKE-256s are both NIST Category 5. Their standards
were published on the same date. SLH-DSA uses hash-based assumptions and
provides a useful comparison to lattice-based ML-DSA. With a synthetic beta
payload and the existing Commerce encoders, the isolated probe measured:

| Signature | Raw signature | License envelope | Online activation body | Offline renewal request |
| --- | ---: | ---: | ---: | ---: |
| ML-DSA-87 | 4,627 B | 8,986 B | 9,089 B | 16,859 B |
| SLH-DSA-SHAKE-256s | 29,792 B | 55,726 B | 55,829 B | 104,640 B |

Both signatures verified in OpenSSL 3.6.3 and failed after a one-byte
message edit. Commerce's offline parser accepted the ML-DSA-87 request and
refused the SLH-DSA request at its 65,536-byte limit. These are sample
sizes, and the probe exercised the transport parser only. Production
qualification must cover the maximum signed payload and activation plus
certificate handling through each consumer.

Two additional interoperability checks used synthetic keys. Pinned Zig
0.16.0 on Linux amd64 musl derived the same ML-DSA-87 public key and
deterministic test signature as OpenSSL, accepted OpenSSL's randomized
signature, and refused an edited message. Node 24.18.1 Web Crypto imported
OpenSSL's seed-only PKCS#8 (54 bytes) and SPKI and verified signatures in both
directions. Node labels its API experimental. Cloudflare documents
ML-DSA-87 under `webcrypto_modern_algorithms`. The Commerce pin predates
that feature and real Worker import, signing, and verification remain open.

Initial qualification target: ML-DSA-87 with an explicit production
provider and OpenSSL as an interoperability oracle. A smoke test gives
initial Zig compatibility evidence. It gives no measurement of timing
leakage and covers one native target. Qualify the portable
`mldsa-native` backend alongside Zig. Its maintainers publish the scope
of the C safety checks and assembly proofs. Verify the specific build
configuration, including compiler behavior and whether a verifier-only
archive excludes all signing code. Keep real private keys with an
independently reviewed provider until the signing code and compiled
targets have side-channel evidence.

Drive acceptance with published ACVP and Wycheproof vectors, independent
differentials, native target execution, wrong-profile and wrong-key
refusals, and a test-key-only ceremony and restore. Retain compact
seed-only custody if its format and the actual Worker interoperate.
Verify repeated issuance returns the stored envelope even when signature
generation uses fresh randomness.

- [NIST FIPS 204](https://csrc.nist.gov/pubs/fips/204/final)
- [NIST FIPS 205](https://csrc.nist.gov/pubs/fips/205/final)
- [RFC 9881 key formats](https://www.rfc-editor.org/rfc/rfc9881.html#section-6)
- [Cloudflare Workers Web Crypto](https://developers.cloudflare.com/workers/runtime-apis/web-crypto/#modern-algorithms)
- [mldsa-native proof scope](https://github.com/pq-code-package/mldsa-native/blob/main/SOUNDNESS.md)
- [NIST ACVP vectors](https://github.com/usnistgov/ACVP-Server/tree/master/gen-val/json-files)
- [Wycheproof ML-DSA vectors](https://github.com/C2SP/wycheproof/blob/main/doc/mldsa.md)

