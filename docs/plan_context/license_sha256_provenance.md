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

## Open, tracked by commerce as HASH1

- An independently checked equivalent-envelope matrix (noise, reordering,
  unknown fields) through each service path and both ledger adapters. The
  existing suites do not replace it.
- Rebind returns `operation_unavailable`, so that path is not audited.
- Final payment-scoped per-grant confirmation and revocation are not complete.
  They are coupled to commerce's FV1 work.
- Commerce's native consumer suite could not be rerun that day, because a
  pinned Validate dependency download failed; that went to Hulk.
