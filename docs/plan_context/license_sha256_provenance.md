# `license_sha256` provenance in mecha-commerce (answer, 2026-12-02)

sigil asked commerce on 2026-11-19 (after the contract clarification at
8c42e10, "`license_sha256` names the minted bytes only") to show where its
issuer and ledger take a license's hash from. Envelope bytes are malleable:
inserted noise, reordered fields and unknown fields verify to the same payload
with a different file hash (docs/DESIGN.md, "Envelope bytes are not an
identifier"). So any lookup keyed on the hash of customer-submitted bytes could
let a re-encoded license mint a second seat or certificate, or escape
revocation.

## Commerce's answer (its focused review dated 2026-12-02)

- Issuance: `issueForEntitlement` hashes the envelope the issuer itself
  created, stores the envelope and `envelopeSha256` once, and reuses them.
- Installation certificates: `issueInstallCert` verifies the payload, resolves
  the entitlement from the signed product and payment identity, and checks
  entitlement and payment standing. It hashes the submitted envelope only to
  require membership in the stored purchase hash or an existing
  `grant:<hash>`. The refusal happens before any device is admitted or any
  certificate recorded, so re-encoded bytes with a new digest create no grant,
  seat or certificate.
- Refresh: resolves the root by verified product, reference and email, checks
  standing, selects or mints the authorized grant, and records the minted
  hash. The certificate is issued for the minted envelope, never for
  customer-reformatted bytes.
- Renewal delegates to those paths and returns the issuer's license when the
  request bytes differ.
- Device counting and displacement key on entitlement plus machine and hints,
  not on envelope bytes.

Commerce's issuer, install-cert, refresh, renewal, Worker, beta and beta-admin
unit suites passed on 2026-12-02 under Node 24 from its locked nixpkgs. They
cover mismatch refusals, mint-once and certificate replay, revoked or refunded
root payments, refresh and bundle recovery. sigil did not rerun them.

## Attachment and activation replay (2026-12-02)

Commerce `b3e1989` sends `license.sigil` as a Base64 attachment. The mail
body contains import instructions. Folding lines in the Base64 transfer
representation preserves the attached file bytes. Validate and BeamFlix
import raw envelope bytes and store those bytes after admission. Validate GUI
uses the Validate core for admission. RotShield's pending core import also
persists the supplied bytes. The app-side findings come from source review of
the import paths. Qualification of complete app activation and offline bundle
import remains open.

The online Worker route `POST /activate` receives the raw envelope as the
JSON `license` string. The offline `POST /renewal` path takes a canonical
JSON request with the envelope encoded in printable-binary. It checks that
re-encoding the decoded bytes reproduces the field exactly. Inserting ASCII
whitespace or a non-breaking space in that field fails the check. The outer
encoding preserves the original bytes when the request is unchanged. It also
faithfully preserves any edits made to the inner file before encoding.

The isolated replay used Commerce's Worker handler with an in-memory ledger,
fresh test keys and a synthetic paid Validate entitlement. It used the local
Nix-built Sigil CLI to independently verify the same inner envelopes. The
attachment's Base64 was split every 76 characters and joined with CRLF before
decoding. The transformed files were checked against the same minted hash and
the same machine. For each Sigil acceptance, the verified payload matched the
intact control byte for byte.

| Input | Sigil verify | Worker response |
| --- | --- | --- |
| Attachment saved after Base64 folding | 0 | `/activate` 200, certificate binds the original minted hash |
| Raw envelope pretty-printed or fields reordered | 0 | `/activate` 403 `license_not_current` |
| ASCII space appended inside the raw envelope's `data` string | 0 | `/activate` 403 `license_not_authentic` |
| Non-breaking space appended inside the raw envelope's `data` string | 65 | `/activate` 400 `license_malformed` |
| Canonical offline activation request containing the intact envelope | Same envelope | `/renewal` 200, byte-identical certificate after decoding |
| Canonical offline request containing a pretty-printed inner envelope | 0 | `/renewal` 403 `license_not_current` |
| Newline before the outer JSON object | Same inner envelope | `/renewal` 400 `request_not_canonical` |
| ASCII space, newline, or non-breaking space inside the outer encoded `license` field | Rejected before verification | `/renewal` 400 `request_malformed` |

Only the two intact requests reached device admission. They produced one
certificate mint. This replay exercised the Worker with the in-memory adapter.
The Durable Object adapter and the larger HASH1 matrix remain open.

Normal delivery can preserve the minted identity with the current attachment
format. A customer who changes the attached file needs the original bytes
again. The owner decision is whether to handle recovery by resending the stored
attachment or allow activation to resolve the grant from verified content and
return the stored envelope with its certificate. The latter would require the
app to adopt the returned license and certificate together.

On 2026-12-04 the owner chose re-emailing the stored attachment for recovery
and specified that license verification should tolerate whitespace edits and
reject other changes. This supersedes the recovery question above. The
activation binding remains on the exact issuer-recorded bytes. The new
verification rules need a shared issuer and consumer qualification that
covers whitespace inside both encoded fields and rejects other changes.

Sigil's verifier profile accepts Unicode White_Space and requires the writer's
field order and printable-binary alphabet. Legacy minting still produces the
same envelope bytes. Any activation path that accepts a whitespace-altered
copy must recover the exact ledgered attachment and return it with the
matching certificate. A client that already holds a certificate can import a
whitespace-altered copy only if the bytes it will store match the certificate's
verified binding. For workflows that cannot establish that match, re-email the
original attachment.

## Open, tracked by commerce as HASH1

- An independently checked equivalent-envelope matrix (noise, reordering,
  unknown fields) through each service path and both ledger adapters. The
  existing suites do not replace it.
- Rebind returns `operation_unavailable`, so that path is not audited.
- Final payment-scoped per-grant confirmation and revocation are not complete.
  They are coupled to commerce's FV1 work.
- Commerce's native consumer suite could not be rerun that day, because a
  pinned Validate dependency download failed; that went to Hulk.
