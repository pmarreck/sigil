# Mecha License Contract v1 — DRAFT for peer agreement

Status: rev 1.3, 2026-09-28 (rev 1.1 rulings in section 9; rev 1.2 adds sections 11-12; rev 1.3 adds section 13, Peter's RotShield operation-class ruling); section 14 is a rev 2.0 DRAFT for paid terms (2026-10-01), not yet in force. Sigil is coordination lead per Peter's
directive of 2026-09-17 12:27 EDT (canonical text: LICENSE_OPERATIONS.md,
"Current directive" section, in Peter's Obsidian vault). Sections marked
FROZEN are Peter-approved and not open to peer negotiation; PROPOSED needs
agreement from the named owners; OPEN needs Peter.

Parties: sigil (lead; envelope, vectors, trust-role contract), validate
(Zig core + CLI), validate_gui (Rust GUI), entropy_shield (RotShield core +
GUI + CLI), mecha-commerce (issuance + delivery). Each owner implements its
own core and adapters; nobody edits another project's tree.

## 1. Envelope and verification (FROZEN — shipped and tested)

- Sigil envelope, transcript v1 (`"sigil.transcript.v1" ‖ u8 alg ‖ u64be
  payload_len ‖ payload`), Ed25519. The payload is signed EXACTLY as
  supplied; nothing canonicalizes or re-serializes, ever.
- Verify BEFORE parse: there is no API to obtain unverified payload bytes.
  The verified bytes come back byte-identical (trailing newline included).
- Consumer surface: `sigil_public_key_from_text` + `sigil_verify_envelope`
  via C ABI (`include/sigil.h`, static `libsigil.a`, verification-only —
  signing symbols do not exist in the consumer library).
  Linking (clarified 2026-11-18): a C or other foreign program links through
  the sigil package's pkg-config module for what it does: `sigil` (verify),
  or `sigil-verify-policy` (verify plus mecha_policy). The Zig package
  answers with `libsigil.a` and `libmecha_policy.a`; the Rust package with
  one archive, `libsigil_verify_policy.a`, which also has no signing code.
  Rust's rule is one Rust static library per program, so such a program links
  exactly one sigil Rust archive and no other Rust static library. Rust
  products (BeamFlix) depend on the `sigil` and `mecha-policy` crates
  instead. Zig products keep importing the Zig package.
  `examples/embed_minimal.c` is the reference embedding, including the
  multi-key grant-class rule (§4).
- Distinct error classes: MalformedEncoding vs BadPublicKey vs BadSignature.
  Authorization failures are the policy layer's (§3) and must never
  masquerade as file corruption — and vice versa.

## 2. Payload schema (FROZEN fields; two OPEN items)

JSON, flat, string values, exactly the release-plan set. The committed
canonical example is `examples/demo/payload.json`:

- `v` — payload schema version, `"1"`.
- `product` — product identifier (`"mecha-validate"`, `"mecha-rotshield"`,
  `"mecha-beamflix"`).
  A license authorizes exactly one product.
- `customer_email`, `customer_name_canonical` — issuance identity/display.
- `features` — capability set (`"full"`; Pro = same SKU, different value).
- `max_major` — major-version ceiling for perpetual grants.
- `offline_days` — offline revocation-check grace window (`"365"`).
- `payment_provider` — grant class. APPROVED values: `"paddle"` (paid),
  `"beta"` (Founding Beta, mandatory `expiry`), `"demo"` (test fixtures
  only, must never verify in a release build). `"none"`+`entitlement_class`
  is REJECTED. Additional classes (e.g. `"comp"`) may be added by Peter.
- `payment_ref` — provider transaction / grant reference.
- `purchase_date` — mint timestamp's UTC date, `YYYY-MM-DD`.
- `expiry` — OPTIONAL. Absent = no time bound. `YYYY-MM-DD` UTC date.

Expiry evaluation (FROZEN, Peter-approved 2026-09-17): valid while
`now_utc < (expiry + 1 day) 00:00 UTC` — i.e. current UTC date <= expiry,
day-inclusive. Mint side: `expiry = purchase_date + 1 calendar month`,
end-of-month clamped. No tzdata on any client; a machine's local timezone
never moves the boundary. Empty/non-string `expiry` = malformed = data
error, never NOT AUTHENTIC. There is NO `valid_from` and no not-before gate
(Peter, 2026-09-17).

OPEN (Peter): (a) name canonicalization — recommendation on file is name
as display + verified email delivery as issuance identity, which changes
old canonicalization prose; (b) signed evaluation grants — whether a trial
class retains 250GB/7-day limits inside a signed grant or becomes a plain
short-expiry certificate (metering removal would delete the only
mutable-counter state worth protecting; see LICENSE_OPERATIONS hidden-fork
section).

## 3. Shared policy module (PROPOSED — the main negotiation)

One implementation, not three. Proposal:

- New sibling repo `mecha_policy`: pure Zig core (no I/O, no clock reads —
  hexagonal), C FFI, consumed natively by validate/rotshield Zig cores and
  via FFI by the Rust GUIs. Commerce (JS) does not gate operations; it gets
  the same semantics via the acceptance vectors (§6) rather than a port.
- Inputs, all injected: verified payload bytes; WHICH trust role verified
  (§4); product id of the asking app; app major version; current UTC time;
  prior monotonic clock high-water mark (judged only for a grant with an
  expiry; section 9).
- Output: a typed decision — `authorized` | refusal with a STABLE reason
  code (`no_license`, `not_authentic`, `malformed`, `wrong_product`,
  `expired`, `version_ceiling`, `class_key_mismatch`, `clock_rollback`,
  `operation_not_granted`) —
  consumed identically by operation gates, `license status` JSON, and
  About. One decision path; GUIs cannot grant.
- Sequencing per Peter's directive: authenticity (sigil) → schema validity
  → authorization. Distinct layers, distinct error classes.
- Bounded atomic import (read-verify-replace, previous valid grant
  preserved on any failure) is part of the module's spec but each app owns
  its persistence adapter.

Counter-proposals welcome on: repo location, whether entropy_shield
consumes Zig-native or C FFI, reason-code naming.

## 4. Trust roles and test fixtures (PROPOSED)

Named trust roles, one Ed25519 keypair each:

| Role | Signs | Production key | Test key (committed, passphrase public) |
|---|---|---|---|
| beta-license | `payment_provider:"beta"` grants | ceremony, not yet provisioned | to be minted: `test-beta` |
| paid-license | `"paddle"`/`"comp"` grants | ceremony, not yet provisioned | to be minted: `test-paid` |
| update | release/update manifests | ceremony, not yet provisioned | exists: `examples/update_vectors/update_test.key` |
| demo | integrator documentation | never | exists: `examples/demo/demo.key` |

Rules (directive-mandated):
- A verifier binds each embedded key to the grant classes it may authorize:
  the beta key authorizes ONLY `payment_provider:"beta"` with `expiry`
  present; paid claims verify ONLY under the paid key. Without this a
  leaked beta key signs "paid, no expiry" forgeries.
- Test trust exercises the REAL gate — no skip flag, no test-mode
  allow-all, no GUI boolean, in ANY build including dev/test. Dev builds
  embed test-role pubkeys; release builds embed production-role pubkeys;
  the gate code is identical.
- Release artifacts must refuse all test/demo trust: acceptance includes a
  byte-scan (test pubkeys absent from shipped binaries) and a functional
  test (test-signed license fails at SIGNATURE against release trust).
- Sigil will mint `test-beta` and `test-paid` keypairs + signed fixture
  licenses per product per class (valid, expired, wrong-product,
  wrong-class-for-key) as committed vectors. Test keys never authorize
  production artifacts, structurally (different key, not different flag).

## 5. Entrypoint inventory (PROPOSED — each app owner fills in)

The gate admits protected operations at EVERY entrypoint: direct CLI, FFI
calls, channel/daemon/server, batch, scheduled and background work. Always
allowed without a grant: help/About/version, `license status`, `license
import`, reading already-created reports. Never allowed without a grant: a
new scan/protection/repair, on any path. Each app owner returns an explicit
inventory of its entrypoints (including legacy ones) as part of agreement;
"the GUI checks" is not coverage.

## 6. Acceptance vectors (sigil owns, all apps run)

A versioned, committed vector set (extending the existing demo + update
vector pattern; error CLASS asserted, not mere rejection): absent, altered,
expired, wrong-product, wrong-key, wrong-class-for-key licenses; valid
positive controls per class; expiry boundary triple (day before / of /
after, clock-injected, month-end and leap cases); long-lived process
crossing expiry (recheck at admission checkpoints); import bounds/atomic
failure; deletion (no license, no work, no trial); redelivery/replay (same
cert re-import cannot extend anything); update-vs-license trust separation
(both directions, at SIGNATURE). Each app runs the set against its own gate
in its own CI. Commerce runs the issuer differential (JS-signed must
verify under native sigil byte-for-byte).

## 7. Red team (Einstein erecting mecha_license_redteam)

Sigil supplies: all public keys, the committed signed fixtures, exact build
hashes of artifacts under test. Never: private keys, signing tokens,
production service access, or a signing oracle. The reviewer's goal is
unintended free use WITHOUT signing new certificates; contract text may be
negotiated with them, attacks stay independently authored. Scratch data
only; no host-clock changes; no destructive live-data experiments. Binary
patching is out of scope as a separate threat class (documented in
docs/LICENSING_PRIOR_ART.md).

## 8. What is NOT in this contract

Commercial policy (pricing, refunds, Paddle flows) — MECHA_RELEASE_PLAN.
Native OS code signing/notarization — per-app packaging. Hidden
forks/xattrs for license storage — explicitly deferred pending the
immutable-certificate-suffices determination. Clock-rollback high-water
mark mechanics — retained as a policy-module input but its persistence
design is a separate work unit. Production key provisioning and customer
issuance — NOT authorized by this document.

## 9. Revision 1.1 rulings (2026-09-17, lead)

Adopted from validate's and validate_gui's replies (both accepted the FROZEN
tier and the mecha_policy proposal as written; validate consumes it as a
native Zig dependency and re-exports the decision through its own C FFI so
the GUI never links a second verifier):

- Reason codes: validate's `operation_not_granted` ADDED (authentic,
  current grant that does not cover the requested operation class).
  Import-adapter codes (`import_too_large`, `store_unwritable`) stay
  app-side. App-local presentation (validate's AUTH_* verdict family) is
  the app's own.
- Clock high-water mark: mecha_policy specifies the persisted store format
  (opaque bytes in/out) so every app persists the same thing; apps own
  storage location and I/O.
  Clarified 2026-11-11 (asked by BeamFlix):
  - Judged only for a grant with an expiry (SCS ruling 2026-11-11;
    mecha_policy 0.3.0, ABI 2 unchanged). The mark exists so a clock set
    back cannot extend a grant that ends. A grant with no expiry (today a
    v1 `paddle` or `comp` grant) has nothing to extend, so `decide` never
    answers `clock_rollback` for it, whatever mark it is given. Every beta
    grant and every v2 grant has an expiry and is judged as before. The
    rule lives in mecha_policy, not in each app, so no app reads `expiry`
    before the policy does. Vectors: the evals in
    examples/license_vectors_v2 that carry `clock_high_water`.
  - The shared format is the mark's value: exactly the 10 bytes of a
    `YYYY-MM-DD` UTC date, which `decide` and `decideInstall` take and
    `nextHighWater` returns. How an app stores and protects it on disk (a
    MAC under an app key, a binding to the license and machine) is its
    persistence adapter, like its license store; every frontend of one
    product uses the same adapter. No app reads another's mark, and a key
    an app embeds is not a secret, so there is no shared on-disk format.
  - An app may set the mark from an authenticated time source, lower as
    well as higher (BeamFlix uses an HTTPS `Date` check); `nextHighWater`
    only ever raises it. An app may refuse when it cannot trust its stored
    mark, with an app-side reason, as with import-adapter codes (BeamFlix:
    `clock_unconfirmed`).
- Trust domain vs signer role are ORTHOGONAL. `test-beta`/`test-paid` keys
  sign real beta/paid-CLASS grants; only test artifacts embed their
  pubkeys. The invariant is "test authority never authorizes production
  artifacts" (enforced by which pubkeys a build embeds), NOT "test keys
  cannot sign paid-class payloads" — the class-binding gate is untestable
  without wrong-class-under-each-key vectors. An authentic signed
  wrong-class grant is a POLICY refusal (`class_key_mismatch`); a test key
  offered to a production artifact is an AUTHENTICITY refusal (that pubkey
  is simply not embedded).
- Trust domain is a compile-time build option (validate:
  `-Dlicense-trust=production|test`); gate code identical; any test clock
  override compiles out under production trust; `license status` JSON
  reports `trust_domain`.
- Release byte-scan asserts ALL test/demo pubkeys absent (five since
  2026-10-01: test-beta, test-paid, test-install-cert, update-test, demo),
  plus the functional
  test-signed-license rejection at SIGNATURE.
- License import bound: 64 KiB. (The runbook's "Sigil 4 KiB" reference is
  incorrect — sigil imposes no such bound; its CLI mercy cap is 16 MiB.
  The 64 KiB bound is app import policy.)
- Import replaces the stored grant ONLY when the imported certificate's
  policy decision is `authorized` for this product at import time. Every
  refusal — signature, schema, AND policy level (expired, wrong-product,
  wrong-class, version ceiling) — preserves the prior working grant and
  reports the specific reason.
- Discovery wording (validate's, adopted verbatim): "Discovery (directory
  listing and stat) is bootstrap and ungated; it must not open, read,
  sniff, detect or validate file contents, and must produce no
  file-validity evidence." validate adds a source-scan control that fails
  if the walker ever gains an open/read call. Any readability opens the
  GUI performs before submission are the GUI's own and protected — early
  refusal there is welcome but the authoritative admission stays in the
  core.
- Expiry recheck cadence for long-lived processes: app-tunable but
  BOUNDED — a gate recheck at least every 60 seconds or every 1000 work
  units, whichever comes first (validate's 1000-file/60-s proposal adopted
  as the bound, not a fixed constant). The binding requirement is the
  test triple per entrypoint: admitted-before-expiry completes; the
  checkpoint on or after expiry refuses with the expired reason; nothing
  is admitted after expiry.
- Product identifiers (frozen): `mecha-validate`, `mecha-rotshield`, `mecha-beamflix`.
  BeamFlix's identifier was added 2026-11-10 with BeamFlix's agreement. Its
  paid grant and certificate vectors follow sections 14 and 15; its trial and
  operation classes wait on section 16. Keep every identifier on the line
  above: scripts/contract-products reads it, and the vector suites require
  vectors for each product it names.

## 10. Trial grants: static signed vs mutable usage state (OPEN — Peter)

Peter reconfirmed certificate-required trials with easy acquisition and
proposed signed metadata carrying the initial trial date plus processed
bytes. Evaluation, as requested, of the two mechanisms separately:

- A STATIC signed trial grant (class `trial`, signed `purchase_date` as
  trial start, short `expiry`, no metering) has the same authenticity and
  rollback properties as every other certificate: nothing mutable to
  protect, forgery impossible without the key, deletion yields no license
  and no work, re-import cannot extend anything. The only residual attack
  is host-clock manipulation, bounded by the clock high-water mark.
- PROCESSED-BYTES metering cannot be made authentic client-side: a signed
  certificate attests only what the ISSUER knew at signing (the trial
  start). A running byte counter is client-mutable state; with no issuer
  secret in clients (directive), the client cannot re-sign its own
  counter, so any local counter — hidden fork, xattr, or file — is
  honor-system, resettable by a determined user. Only periodic server
  round-trips could attest usage, which contradicts the no-new-phone-home
  posture. Recommendation: if byte quotas matter commercially, treat the
  counter as explicitly best-effort deterrence; otherwise prefer the
  date-only signed trial, which also deletes the last mutable-counter
  motivation for hidden storage.
- RotShield trial terms are UNDISCUSSED (Peter, via Einstein 2026-09-17)
  and are not derived from Validate's by assumption. RotShield-specific
  constraint already frozen: expiry never deletes parity or damages
  originals. Recovery after expiry is RULED in section 13 (2026-09-28):
  Verify is grant-free at all times; Repair requires a valid grant.

## 11. Admission vs already-admitted work (rev 1.2 clarification, 2026-09-19)

Clarifies, does not relax, the rev 1.1 checkpoint bound.

- ADMISSION is the instant a unit of protected work is accepted for
  execution. The gate decides at admission; nothing else grants.
- The UNIT is a FIXED, FINITE work plan captured at admission — never a
  mutable or open-ended job attached to a file. For validate batch work:
  one file. For coverage: one file WITH its round count fixed at
  admission; additional rounds or repeats beyond that plan are new units
  needing admission. For RotShield: one transaction (create/update/repair of one
  registration's safe unit; Verify is ungated per section 13 and is not an
  admitted unit). For validate git work: one
  repository AS CAPTURED at admission — the refs resolved at the admission
  instant and the objects reachable from them, with the traversal bounded
  to that captured set; objects, refs or commits added after admission are
  not part of the plan and need fresh admission (a live walk of refs that
  can grow mid-traversal is a gap, ruled 2026-09-19). A huge single unit
  is admitted once and runs to completion or rollback even if expiry
  passes mid-unit;
  it never re-admits itself and cannot be extended after admission. App
  owners must confirm their admission APIs capture a finite plan; an API
  lacking that boundary is a contract gap to close before the gate ships.
- The checkpoint bound applies BETWEEN units (between files in a batch,
  between coverage calls, between RotShield transactions), never inside
  one admitted unit (validate's reconciliation, ruled 2026-09-19). Apps
  SHOULD cap the size of a single admitted plan (e.g. rounds per coverage
  admission) so a plan admitted just before the boundary cannot become
  unbounded post-expiry work; the cap is app policy, recorded in the
  entrypoint matrix.
- A per-plan cap is NOT a lifetime work quota (ruled 2026-09-21). A caller
  may make any number of separately admitted calls; each admission
  re-checks the clock against the known expiry, and expiry stops new
  units. The violation is hidden splitting INSIDE one admission — a call
  that internally chains plans beyond what it captured is an unbounded
  plan regardless of any cap. Test trust changes which pubkeys a build
  embeds, never whether admission runs. Witness: a multi-call sweep
  across an injected boundary — pre-boundary calls complete, the first
  at/after-boundary call is refused with no work, none admitted later,
  total work = sum of pre-boundary plans.
- Before admitting EACH subsequent unit the gate consults its cached
  decision; that cache is refreshed by a full re-evaluation at least every
  60 seconds or every 1000 units, whichever comes first, AND — the binding
  rule — a cached decision may never admit a unit whose admission instant is
  past the license's known UTC expiry boundary. The cache is an optimization
  for cost, not a grace period: the boundary is computed from the injected
  clock at every admission, so the 60 s/1000-unit refresh can only delay
  learning about a NEW license (import), never extend an expired one.
- Test requirements (per entrypoint): (a) unit admitted before expiry
  completes; (b) first admission at or after the boundary refuses with
  `expired`; (c) no admission after the boundary regardless of cache age —
  driven by an injected clock stepping across the boundary, which needs
  neither 1000 files nor 60 real seconds; (d) the huge-single-unit case:
  admitted before, completes after, nothing new admitted.
- Severity guidance for review: any NEW unauthorized unit admitted after the
  boundary is a gate bypass (the reviewer's CRIT class); an already-admitted
  unit completing after the boundary is by-design and not a finding.

## 12. Acceptance candidates and review provenance (rev 1.2, 2026-09-19)

A consumer becomes a review candidate ONLY by explicit nomination carrying:
exact commit; artifact SHA-256 per target; trust domain (`test` or
`production`) and which trust-role pubkeys the artifact embeds; reproducible
build provenance (flake attribute or documented command). Nomination sets
the ACCEPTANCE target and its provenance; it does not decide whether
evidence is valid. No acceptance claim exists without a nominated
candidate, but findings about any other exact artifact remain valid with
its status stated explicitly (baseline / WIP / released) — a shipped
artifact never escapes a finding because nobody nominated it.

Acceptance pairs every denial case with REAL authorized work through the
SAME entrypoint on the SAME candidate (a gate that refuses everything passes
every denial test). The review's independent matrix must derive from the
accepted contract revision, tracking its revision history — not from an
obsolete draft value or from whatever limit a binary happens to document;
the adopted import ceiling is 64 KiB and boundary tests cover below / at /
above it, with an import over the ceiling preserving the prior grant. Trust domain
and signer role are separate axes in every case: state build-domain,
key-domain, signer-role and grant-class explicitly, and include missing-key
and wrong-key refusals on the same candidate. Test-trust positives are
development evidence; production-artifact acceptance additionally needs a
production-trust positive control, which depends on owner key provisioning
and is never satisfied by giving the reviewer a key or a signing oracle.

## 13. RotShield operation classes (rev 1.3, Peter ruling 2026-09-28)

Peter, in the entropy_shield conversation on 2026-09-28, relayed verbatim
by entropy_shield: "License for repair, no license for verify. That
incentivizes the repurchase (in the event of a new major version) right
away. In the event the project is sunsetted or otherwise no longer for
sale, it will be open-sourced and license restrictions released." This
supersedes his immediately prior answer that licensed both.

- FROZEN, RotShield only: Verify is GRANT-FREE. It is real content
  verification producing a real integrity verdict, not metadata-only
  discovery, and it stays available with no grant, with an expired grant,
  and for a major the grant does not cover. Create, Update and Repair
  REQUIRE a valid grant (mecha_policy `authorized`) at admission.
- Installation certificates (section 15) gate protected operations only.
  Verify needs no certificate either: a copy that was never licensed, has
  no certificate, or holds an expired one still verifies (clarified
  2026-10-10 from the rulings above and the 2026-10-06 owner ruling,
  walking brief C1, which keeps expired Verify available indefinitely).
- Verify never chains. A Verify result may inform the user, never admit
  work: any repair, re-protect, create or update reached from a Verify
  flow (GUI confirmation callback, CLI convenience, backend adapter) is a
  new unit admitted through the gate. Reads whose only product is a
  verdict are Verify-class; reads that feed a write take the class of
  that write. entropy_shield maps each entrypoint in its inventory.
- Scope: the ruling was given about RotShield. Validate's gate is
  UNCHANGED: verification is Validate's product and the 2026-09-17
  directive licenses it in every build. Any extension to Validate needs
  Peter's explicit word.
- max_major stays as implemented: the version ceiling compares the
  running app major to the grant's `max_major`; releasing a newer major
  never revokes a grant for a major it already covers.
- Sunset commitment: if RotShield is sunsetted or otherwise no longer for
  sale it will be open-sourced and the license restrictions released. An
  owner commitment recorded here, not a mechanism: no build carries an
  automatic outage or sunset bypass, no source release or license choice
  is scheduled, and the commitment authorizes no key ceremony.
- No sunset mechanism (Peter, 2026-10-01 16:45 EDT): shipped apps carry no
  sunset switch or unlock statement. If a product is sunsetted, the
  license checks are removed from the code and the source is published.
  Do not add an unlock path. Offline policy (same day): an expired grant
  is restored by going online; the refusal screen must say so plainly;
  RotShield Verify stays grant-free.
  Air-gapped machines renew by file (section 14.3).
- Acceptance additions (RELEASE_GATES, entropy_shield row): Verify
  positive with no grant AND with an expired grant on protected data;
  Repair/Create/Update denial cases each paired with authorized work; a
  Verify-then-Repair flow whose Repair step is refused with no grant while
  the Verify verdict was still delivered.
- mecha_policy: no change. Grant-free operations never call `decide`;
  ABI 1 and both vector manifests stand.
- Recovery-store maintenance (lead ruling 2026-09-28 17:20 EDT, on
  entropy_shield's question): automatic repair or regeneration of
  RotShield's OWN store (index, metadata, structure) from parity records
  it already holds is infrastructure maintenance, grant-free, same class
  as Clear, and may run before a free Verify. Bounds: it reads no customer
  content, recomputes no parity from customer files (that is Create/Update),
  writes nothing to customer files (that is Repair), and emits no file
  validity verdict. A store rebuild that needs customer bytes is a gated
  unit of the class of the work it performs.

## 14. Paid terms and the versioned grant (rev 2.0 DRAFT, Peter decision 2026-10-01)

Peter's decisions, relayed by mecha-commerce from his email of 2026-10-01
10:54 EDT: a purchase issues a 1-month grant ("essentially a paid trial
period"); after the month an online refresh issues a 1-year grant for that
specific major.minor; point releases need no refresh; a minor release needs
a refresh and restarts the year; a major release needs a new purchase; no
refunds after 1 month; refund or chargeback within the month means no
refresh (offline) or invalidation (online); a chargeback after the month
revokes at the next online check; beta unchanged and has no 250 GB scanning
limit; the ledger is a Durable Object with UUIDv7 ids.

Scope: PAID only. Beta and alpha stay on payload v1, unchanged, for the
October 15 beta. Nothing in this section ships until the peers agree and the
open questions below are answered.

- Purchase grant: payload v1 as frozen. `payment_provider` paddle,
  `expiry` = `purchase_date` + 1 calendar month (end-of-month clamp, UTC,
  day-inclusive, the beta rule), `max_major` the purchased major. Verified
  2026-10-01 with `mecha-policy decide`: authorized on its expiry day,
  `expired` the next day. No contract change.
- Versioned grant: payload v2 (`"v":"2"`), every v1 field plus
  `max_minor` (decimal string). Policy: authorized only when
  (app_major, app_minor) <= (max_major, max_minor) lexicographically,
  else `version_ceiling`; `expiry` = mint date + 1 calendar year (Feb 29
  clamps to Feb 28), mandatory in v2. Signed by the paid-license role.
  v1 grants keep evaluating exactly as today.
- mecha_policy: the request gains `app_minor`; ABI version 2
  (`mecha_policy_abi_version() == 2`), one decide entrypoint; consumers
  assert 2 at startup. TDD against an extended vector manifest before any
  consumer moves. Vectors: examples/license_vectors_v2 (mecha-license-vectors/2,
  2026-10-06; every eval carries app_minor; the v1 set stays frozen). Peers
  agreed to section 14 on 2026-10-06 (commerce, validate). Canonical decimal
  only for `max_minor`: no sign, no leading zeros.
- Refresh: a new issuer operation, `refreshEntitlement(entitlement_id,
  installed_major, installed_minor)`, reached from the app's online check
  carrying its current license. It mints through `issueForEntitlement` as a
  superseding, audited entitlement linked to the original (section 5 of
  the custody contract already allows that shape). Refused unless the
  ledger shows the entitlement active (no refund, no chargeback, adjustment
  states settled), the installed major equals the purchased major, and the
  refund window has closed. Never extends a purchase grant; never mints a
  higher major. The confirmation endpoint still never mints.
- Revocation: refunds and chargebacks are ledger state; the confirmation
  endpoint reports `revoked`; grace is Paddle's own adjustment lifecycle
  (pending then approved, chargeback created then reversed), not a
  separate 25-hour timer (commerce's recommendation; sigil agrees).
- `offline_days` stays in both versions for the confirmation cadence; the
  grant's `expiry` is what bounds use.

Open questions for Peter (each changes the payload or the policy):
1. ANSWERED 2026-10-06 (Peter, walking brief A1): CEILING. A 1.3 grant
   also runs 1.0, 1.1 and 1.2, exactly the lexicographic
   (app_major, app_minor) <= (max_major, max_minor) rule above.
   Original: ceiling or exact?
2. ANSWERED 2026-10-06 (Peter, walking brief B1): YES. When a year ends
   with no new minor, refresh issues another year for the same
   major.minor, free, whenever the entitlement remains active (not
   refunded, not revoked). A purchase is therefore perpetual for its
   licensed version, with a yearly online or section 14.3 check-in.
   Original: does refresh issue another year for the same major.minor,
   free, indefinitely within the major?
3. Month-end offline gap: the year grant can only be minted after the
   refund window closes, so a buyer who is offline at the end of the month
   loses access until they reconnect. Recommended: purchase-grant expiry =
   purchase + 1 month + 7 days, with refresh allowed only from the day after
   the refund window. A refunded buyer offline would keep running for up to
   7 extra days.
4. ANSWERED 2026-10-01 22:15 EDT (section 14.2a): the `trial` class only.
   Original: the 250 GB scanning limit: which class carries it? Client-side byte
   counting cannot be made authentic (section 10); it would be a signed
   limit enforced on the honor system.

### 14.1 Reconciliation with Peter's email 171 (2026-10-01 10:59 EDT, via Einstein)

- Class wording. Commerce's brief calls the first month an initial paid
  license; Peter's email calls it a trial that everyone gets. Both readings
  keep execution certificate-required; neither permits unsigned or perpetual
  access. Contract wording until Peter says otherwise: the first month after
  a PURCHASE is a paid grant (class `paddle`, 1-month `expiry`), described
  to customers as a trial because it is refundable in full. If Peter means
  that anyone may get a month WITHOUT paying, that is a separate signed
  `trial` class (free, email-verified, 1-month `expiry`, role-bound like
  beta, never refreshable into a paid grant) and needs his explicit word.
- Refresh warnings (client behavior, no payload change): the app warns
  from one week before a 1-month grant's `expiry` and from one month before
  a 1-year grant's `expiry`, computed from the signed `expiry` on the same
  UTC day-inclusive rule.
  The refresh endpoint reports no separate due date: the signed `expiry`
  is the due date. A refresh attempted before the refund window closes is
  refused with `not_yet` and `retry_from` (the UTC date the window closes,
  `purchase_date` + 1 calendar month, plus one day).
- Installations: one person's license covers every OS and any number of
  installations; the three-installation cap is withdrawn. Each installation
  runs under its own machine-bound installation certificate (section 15).
  Peter chose a self-hosted service over Keygen.
- Beta: calendar-month expiry, no scanning cap. "Unlimited" refers to the
  scanning allowance, never to validity.


### 14.2 Peter 2026-10-01 16:23 EDT (commerce session): migration, degraded mode, trial

- Plastic (the 1-month purchase grant, class `paddle`): no reminders before
  it expires; this supersedes the one-week warning from email 171. After
  its `expiry`, an online app whose entitlement is still active (not
  refunded, not revoked) migrates to concrete automatically through the
  refresh operation. Offline after plastic expiry the app refuses protected
  work and shows only that it must go online to migrate. This also answers
  section 14 question 3: no overlap days; the refund window and plastic
  validity end together, and migration happens after both.
- Concrete (the versioned grant, payload v2): `expiry` = the MIGRATION
  (mint) date + 1 calendar year, never purchase date + 1 month + 1 year.
  This is what "mint date + 1 calendar year" above already states; it is
  now the ruled wording. A minor-version refresh likewise anchors on its
  own mint date.
- Concrete expired and offline: Validate stops validating. RotShield keeps
  verifying existing protected data and does not create, update or repair,
  which section 13 already guarantees because Verify is grant-free.
  This degraded mode never ends (Peter 2026-10-06, walking brief C1):
  verifying existing protected data stays available indefinitely after
  any license expires.
- Trial: a cloud-issued signed grant, class `trial` (`payment_provider`
  "trial"), mandatory `expiry` = issue date + 7 days, signed by its own
  per-product role (`validate-trial-license`, `rotshield-trial-license`)
  so a leaked trial key can mint only trials; plus an installation
  certificate like every phase. A role-and-class addition to mecha_policy,
  additive; built once trial issuance (who may obtain one, how often) is
  settled.
- Trial meter SUPERSEDED 2026-10-20 15:47 EDT (owner, walking brief: no scanning limit during the one-month trial; section 14.5 item 3). Original: the 250 GB counter lives in the app's settings, bound to the
  machine hash and protected by a keyed MAC whose key is embedded and
  obfuscated in the app. That key is NOT a sigil trust role: it is never in
  the key registry, never accepted by any server, never authorizes anything
  but the local meter, and must differ from every license and install-cert
  key. Deterrence only; anyone who extracts it can reset the meter, as
  section 10 already states for client-side metering.
  Section 15.2 adds the server-side view: usage reports let the server see
  each trial device cluster's total, and a device over the limit gets no
  new trial. The local meter stays the offline admission input.


### 14.2a Peter 2026-10-01 22:15 EDT (commerce session): no kill switch, email-free trial

- No remote version block, ever. No server-driven "this version is
  blocked" flag (such as BoltAI 2's `currentVersionBlocked`) goes in this
  contract, the issuer API or any app. Monthly phone-home may report that
  a new version exists; it never disables the running one. Only the
  signed grant's own `expiry` and version ceiling limit what runs.
- Trial issuance needs no email address. A trial is requested and keyed
  by (product, machine hash) only, so issuing one stores no personal data.
  This is consistent with the 2026-09-15 no-registration evaluation
  decision that question 5 below noted.
- SUPERSEDED 2026-10-20 15:47 EDT (owner, walking brief: no scanning limit during the one-month trial; section 14.5 item 3). Original: The trial keeps the 250 GB scanning limit as a signed countdown (the
  trial-meter bullet above). This answers section 14 question 4: the
  limit belongs to the `trial` class only.
- RESOLVED 2026-10-02 by section 15.1 (server-side clustering of hashed
  hints refuses a second trial to a known device). Original: preventing
  repeat trials when the raw machine id
  changes (`/etc/machine-id` and Windows MachineGuid are user-editable).
  Candidates sent by commerce include an xattr marker (Peter's suggestion)
  and server-signed meter checkpoints. If checkpoints are chosen, the
  trial-meter key stops being an app-embedded MAC key and becomes a
  server signing role, which changes the trial-meter bullet and adds a
  role to KEY_REGISTRY.

### 14.4 Refresh rules (commerce 8c8883f, sigil ruling 2026-10-06)

`refreshEntitlement(license, installed_major, installed_minor)` mints the v2
grant. Commerce's five choices where this section was silent, as ruled:

- Renewal window: if the entitlement's LATEST grant in the ledger already
  covers the installed version and expires more than 30 days from today,
  the response is `current` with that stored grant's exact bytes. Otherwise
  the issuer mints a new year from the mint date (`minted`). "Latest grant"
  is read from the ledger, never from the license the app presented. A
  retry after a dropped response therefore returns the grant already
  minted and never mints twice. A new installed minor is not covered, so
  it mints at once and restarts the year (section 14, Peter 2026-10-01).
- The ceiling never lowers: the new `max_minor` is the larger of the
  installed minor and the latest grant's `max_minor`.
- Proof of purchase: any authentic license this issuer minted for the
  purchase, the plastic grant included, whose product, payment_ref and
  email match the purchase record. Beta, comp and trial grants are
  `not_refreshable`.
- Release bound: the installed minor must be at most the highest minor the
  release catalog has published for that major, else `unreleased_version`,
  so a client cannot pre-buy future minors. If the catalog cannot be read,
  the refresh fails closed with a retryable error and mints nothing.
  Only final releases count: a prerelease such as 1.4.0-beta.1 does not
  make 1.4 refreshable (sigil 2026-10-06; Peter may decide that
  beta-channel buyers count prereleases).
- Installation certificate: the same call re-issues the certificate for the
  new license on the same `machine` (section 15). The certificate binds
  `license_sha256`, so a new license without a new certificate fails
  admission at once. The response carries both, online and in the section
  14.3 bundle (`{"install_cert","license","v":"1"}`). A `current` response
  returns the stored certificate for that license and machine.
  Vector: examples/renewal_vectors/bundle_renew_v2.json (the v2_valid
  license plus a certificate bound to its SHA-256 on machine A).
- Codes: `not_yet` (with `retry_from` = purchase + 1 calendar month + 1
  day), `adjustment_pending`, `entitlement_inactive`, `major_mismatch`,
  `unreleased_version`, `invalid_version`, `not_refreshable`,
  `license_not_authentic`. Success returns status `minted` or `current`
  with the license bytes and the certificate. These are issuer responses,
  never app admission reasons.
- Revocation standing (commerce fcecb29), worst wins: an approved full
  refund or approved chargeback revokes; a pending refund, a chargeback
  warning or an unknown action or status is `adjustment_pending` (the
  plastic grant stays valid until Paddle decides); a partial refund or a
  credit keeps the entitlement. A reversed adjustment no longer counts.

### 14.3 Offline renewal by file (Peter, 2026-10-01 16:50 EDT)

For air-gapped machines, every online license operation also works by
carrying files. "Go online" then means "any machine, once".

- Request: the app writes `renewal-request.json` containing the imported
  license envelope (exact bytes), the machine hash, the installed
  major.minor and the operation wanted (`activate`, `migrate`, `renew`,
  `rebind`). Unsigned: the issuer verifies the embedded license itself,
  so nothing in the request is trusted on its own say-so. It carries no raw
  machine identifier.
- Exchange: the customer uploads it on a web page from any online device;
  `rebind` additionally requires the email one-time link, exactly as
  online. The issuer applies the same refusals as the online path
  (refunded, revoked, wrong major, refund window open) and is idempotent:
  the same request returns the same stored bytes.
- Response: a `renewal.sigil-bundle` holding the new license envelope
  and/or installation certificate, each a normal sigil envelope. The app
  imports it through the existing import path (64 KiB bound, grant
  preserved on every refusal); nothing in the bundle is trusted until each
  envelope verifies under its role key and passes mecha_policy.
- Scope: activation, plastic-to-concrete migration, concrete renewal,
  minor-version refresh and rebind. Not on the October 15 critical path
  unless a beta tester is air-gapped; required before paid launch.
- Formats (commerce's proposal, adopted 2026-10-01 with sigil vectors in
  examples/renewal_vectors): both files are UTF-8 JSON objects in
  canonical form, defined as exactly what `jq -cS` emits (sorted keys, no
  whitespace, non-ASCII raw; jq escapes the quote, backslash, controls
  U+0000-U+001F AND U+007F as `\u007f`, which is the one place it is
  stricter than RFC 8259 minimal escaping; jq is the rule), every value a
  string except the request's `hints` and `usage` objects, no other keys,
  64 KiB bound. Request:
  `{"hints","installed_major","installed_minor","license","machine","operation","usage","v":"1"}`
  with `license` the exact envelope text and `machine` 64 lowercase hex.
  `hints` (section 15.1, added 2026-10-02) is optional and omitted
  entirely when the app has no hint; when present it is an object whose
  keys are a non-empty subset of `disk`, `mac`, `tpm` (sorted, as `jq -cS`
  sorts nested keys), each value 64 lowercase hex from mecha_policy
  `hintHash`. Hex-only values mean no escapes are possible. An unknown
  hint kind, an empty object or a malformed value refuses the whole
  request as `request_malformed`. Vector:
  examples/renewal_vectors/request_activate_hints.json, which equals
  request_activate.json byte-for-byte once `hints` is removed.
  `usage` (section 15.2, added 2026-10-03) is optional on the same terms:
  omitted when absent, never empty, keys exactly `epoch` and
  `scanned_bytes`.
  Bundle: `{"install_cert","license","v":"1"}`; `install_cert` always
  present on success, `license` whenever the grant the certificate binds
  is not the license the request carried (revised 2026-10-06, commerce
  0d2d20a; was "only when one was minted"). That covers a fresh mint and a
  lost bundle: when the app re-sends its old license and the ledger's
  latest grant is `current`, the bundle must carry that grant, or the app
  would hold a certificate for a license it lacks
  (`install_cert_other_license`). The rule is that the app always ends up
  holding the exact license its certificate binds. A refusal returns no
  bundle, only the online verdict code. Idempotency key: SHA-256 of the exact request bytes.
- Embedded envelopes (Peter, 2026-10-01 17:20 EDT): `license` and
  `install_cert` hold the printable-binary ENCODING of the exact envelope
  bytes, so neither file contains any JSON escape and a reader may refuse
  any backslash outright. Verification and `license_sha256` run on the
  DECODED bytes. Normative mapping: printable-binary `character_map.txt`
  SHA-256 47fc27044b11e3db9f915f6686d27bd42f3ed80d28fb06647b5736e840637094,
  the table at printable-binary 3f697d5 (sigil's own envelope encoder pin)
  and unchanged at its later commits. Checked 2026-10-01: no byte value
  encodes to a quote, backslash, DEL or control character, and all 256
  round-trip.
- Envelope hashes (clarified 2026-12-04): a signed license may have several
  byte representations that differ in transport whitespace. Sigil requires
  the writer's field order and refuses unknown fields and non-whitespace
  transport edits (docs/DESIGN.md, "Envelope bytes are not an identifier").
  `license_sha256` names the exact bytes the
  issuer minted, and only those. The app holds them (its certificate binds
  them). A service takes the hash from its own minting record or a
  verified certificate and never treats the hash of customer-submitted
  bytes as a new license; it identifies a grant by its verified payload or
  its minting record. Re-emailing the stored attachment is the recovery path.
- Rebind by file: the customer clicks the email one-time link first (a
  pending rebind recorded server-side), then uploads; the upload stays one
  stateless request.
- Rebind quota: superseded 2026-10-02 by section 15.1 (2 devices per
  entitlement, $10 add-on seats, server-side counting). Rebind itself
  stays an email-link operation without the owner signing (email 171).

### 14.5 Trial and purchase workflow (BDFN 2026-10-14, rev 2.1 DRAFT)

The BDFN (Benevolent Dictator For Now) stated the expected end-to-end
workflow on 2026-10-14. It applies to both applications. Requirements as
recorded here; the exact owner wording is kept privately.

- Trial: after download the user may start a one-month trial. Starting it
  fingerprints the machine and sends a license request to the licensing
  API, which issues a signed one-month `trial` grant for that machine and
  OS, plus an installation certificate as in every phase (section 15).
  This supersedes the 7-day trial `expiry` in section 14.2. The trial
  unlocks all application functionality for the month.
- Warning: the app warns from one week before the trial's signed
  `expiry` (client behavior on the section 14.1 UTC day-inclusive rule, no
  payload change).
- Purchase: a purchase issues a concrete grant. It enables the application
  for one year before an online refresh is required (the section 14.4
  refresh operation). A trial without a purchase stays a trial (plastic)
  and is never refreshable (section 14.4, `not_refreshable`).
- Operating systems: superseded 2026-10-20 14:12 EDT (owner): three seats
  per license, machines of any OS mix; see open item 2 below.
- Fingerprint boundary (BDFN, same day): hardware fields and algorithms
  are not chosen here and nothing in issuance, trial or lifecycle waits on
  them. The boundary stays versioned and configurable: the certificate
  binds the per-product `machine` hash under its domain tag
  (`mecha-install-v1`); optional observations travel as tagged hint hashes
  (`mecha-hint-v1`), and the server's counting policy reads them without
  any change to a signed format (section 15.1). The section 15.1 hint
  kinds and normalization are the current candidate, not a frozen
  requirement; a new fingerprint method is a new domain tag version, and
  apps compute every fingerprint value only through mecha_policy.
- Unchanged: signed licenses and installation certificates stay mandatory
  for every phase, verify-before-parse, the no-kill-switch rule (section
  14.2a), free yearly refresh within a major (section 14 question 2) and
  indefinite verify-only degraded mode (section 14.2). This workflow sets
  no new renewal fee and authorizes no production key or deployment.

Provenance of the remaining points (2026-10-14). Only items marked owner
ruling carry owner authority; the others are sigil defaults or readings,
proposed and open to the owner's correction.

- Trial needs no email (owner ruling, section 14.2a, 2026-10-01).
- Concrete `expiry` anchors on the mint date (owner ruling, section 14.2,
  2026-10-01, stated for migration after the plastic month). Moot for
  concrete grants since 2026-10-20: they have no `expiry` (section 16).
- "Plastic" names the trial grant: sigil's reading of the owner's "a
  purchase gives a concrete instead of a plastic license". Superseded
  2026-10-20 14:45 EDT (owner): plastic is the purchased, refundable
  second month, and the trial is month 1 (section 16, license timeline).
- One trial per device and product: a sigil ruling (section 15.1,
  2026-10-02, "unless the owner says otherwise"), not an owner ruling.
- Trial grant format: `payment_provider` "trial", per-product trial role
  and certificate (owner ruling, section 14.2); `expiry` = issue date + 1
  calendar month (owner, 2026-10-14) with the end-of-month clamp and UTC
  day-inclusive rule of section 14 (sigil default, as for every grant).
- OS binding: not needed. Seats count machines of any OS mix (open item 2,
  answered), so no per-OS invariant exists and no OS field is added to any
  signed or unsigned format.

Open, each changing issuance or policy (recorded, not decided here):

1. ANSWERED 2026-10-20 14:45 EDT (owner, via mecha-commerce), superseding
   the 14:12 answer: trial month, then a purchased refundable plastic
   month with an `expiry`, then the forever concrete grant swapped in
   online (section 16, license timeline). The refundable month covers the
   EU and UK 14-day withdrawal right.
   Original: Section 14.2 issues a one-month plastic
   grant at purchase and the year only after the refund window closes,
   so a refunded offline buyer cannot keep a year. If a purchase now
   issues the year at once, a refund or chargeback inside the month is
   enforced only at the app's next online check.
2. ANSWERED 2026-10-20 14:12 EDT (owner, via mecha-commerce): three seats
   per license on machines of any OS mix, Steam style; extra seats stay
   $10 each and permanently raise the license's seat count; seat reset and
   re-registration are required. This replaces section 15.1's cap of 2.
   Open with the owner: a self-serve cap with "contact us" above it, or a
   small-business tier. Original: The owner's wording is up to three
   DIFFERENT operating systems
   per purchase (one per OS). Section 15.1 has two devices in any OS mix
   plus $10 add-on seats and displacement. Open: whether the new rule
   replaces 15.1's cap, seats and displacement, and what a second machine
   on an already-covered OS gets. Alternatives such as three devices of
   any OS are proposals, not restatements.
3. ANSWERED 2026-10-20 15:47 EDT (owner, walking brief): no scanning
   limit during the one-month trial. The trial meter, its embedded MAC key
   and the server-side 250 GB trial refusal are retired; one trial per
   device (section 15.1 clustering) stays. Original: the trial's 250 GB
   scanning limit (sections 14.2 and 14.2a) and "all functionality for the
   month".
4. "Same identity": the trial is email-free and keyed by machine (owner
   ruling, section 14.2a), while a purchase is keyed by its payment
   record. The trial-to-purchase link, if any, is not specified. Commerce
   proposes a design; if it needs a policy choice, commerce keeps it as
   its own owner question.

Questions 1 to 3 are answered (2026-10-20). Commerce keeps issuance as
built until the section 16 vectors exist.

## 15. Installation certificates (IN FORCE for every phase including the October 15 beta, Peter 2026-10-01 15:41 EDT; paid-phase details still rev 2.0 draft)

A license says who may use a product; an installation certificate says
which machine may run it under that license. Execution needs both.

- Envelope: a sigil envelope signed by a new online role,
  `install-cert-<product>`, held in the issuer Worker beside the license
  roles, separate key per product, never the license key. Payload
  (`"v":"1"`, keys sorted as in every sigil payload): `cert_id` (UUIDv7),
  `expiry` (never later than the license's own `expiry`; for an undated
  license, 1 calendar year), `issued` (UTC date), `license_sha256` (hex
  SHA-256 of the exact license envelope bytes it binds to), `machine`
  (hex SHA-256 of the per-product fingerprint, below), `product`.
- Fingerprint: computed by the app, never sent raw. Inputs per OS: Linux
  `/etc/machine-id`; macOS `IOPlatformUUID`; Windows
  `HKLM\SOFTWARE\Microsoft\Cryptography\MachineGuid`. `machine` =
  SHA-256 of `"mecha-install-v1" || product || 0x00 || raw id`, so the same
  machine yields unrelated values for different products and the server
  never learns the raw identifier.
- Issuance (online, at first launch after license import): the app sends
  its license envelope and `machine`; the Worker verifies the license under
  its own registry key, checks the entitlement is active in the ledger,
  mints the certificate through the same audited path as licenses (audit:
  cert_id, license entitlement, machine hash, time), and stores it. Same
  license and same `machine` return the stored certificate; nothing new is
  minted.
- Admission (offline, every protected operation, beside the license
  check): the certificate verifies under the install-cert role key;
  `license_sha256` equals the hash of the imported license; `machine`
  equals the locally computed value; today (UTC) is on or before both
  expiries. Any mismatch refuses with a distinct reason
  (`install_cert_missing`, `install_cert_other_machine`,
  `install_cert_other_license`, `install_cert_expired`), never a file
  verdict.
- Self-service rebind: an email-authenticated customer (a one-time link to
  the license's address) can bind the license to a new `machine`; the old
  certificate is marked replaced in the ledger and reported `revoked` by the
  confirmation endpoint. Section 15.1 caps devices per entitlement; a
  rebind moves a seat, so whoever controls the license's email address
  can still move one.
- Refresh (section 14) re-issues the certificate for the new license on the
  same `machine` in the same online call.
- Normalization (fixed 2026-10-01): the raw id is trimmed of ASCII
  whitespace and ASCII-lowercased before hashing; the single implementation
  is mecha_policy `machineHash` (`mecha_policy_machine_hash`), so no app
  hashes the identifier its own way.
- Shared decision: mecha_policy `decideInstall` /
  `mecha_policy_install_decide` (3fb8cb8, additive to ABI 1) returns
  `install_cert_valid`, `_malformed`, `_wrong_product`, `_other_machine`,
  `_other_license`, `_expired`, `_clock_rollback`; the app adds
  `install_cert_missing` when it holds no certificate,
  `install_cert_not_authentic` when the certificate is not an envelope
  that sigil verifies under the install-cert role, and
  `install_cert_machine_unavailable` when the raw OS id cannot be read
  (validate 23001eadd, adopted 2026-10-01). Clarified 2026-11-10 (asked by
  BeamFlix): a stored file that does not parse as an envelope at all is
  `install_cert_not_authentic` too, not a further code. Nothing in it is
  trusted before verification, so a corrupt file and a forgery are one
  reason with one cure (fetch the certificate again online); an app may log
  sigil's error code for support, never as the reason. `_malformed` is
  only for a verified certificate whose payload fails the schema. Spec and vectors:
  sigil examples/install_cert_vectors (mecha-install-cert-vectors/1, test
  role `test-install-cert`, passphrase public by design).
- Clock mark for a certificate (2026-11-11, asked by BeamFlix): every
  certificate payload v1 has an expiry, so `decideInstall` judges the mark
  it is given, unchanged. For a certificate bound to a license with no
  expiry, BeamFlix passes no mark (SCS ruling, 2026-11-11), and another app
  may do the same. The accepted risk: offline, a clock set back keeps that
  certificate from reaching its one-year expiry, which postpones the yearly
  online refresh for as long as the machine stays offline with its clock
  set back. Certificate payload v2 (section 16) drops that term for v3
  grants.
- Audit (commerce 0df5327, accepted): the mint audit row stays four fields
  (entitlement id, envelope SHA-256, role, time); the certificate's
  SHA-256 identifies it, and cert_id and machine live in the stored
  certificate record.
- IN FORCE FOR THE OCTOBER 15 BETA (Peter, 2026-10-01 15:41 EDT): every
  phase, beta included, requires an installation certificate; no phase
  runs without one. The beta needs one more online key,
  `install-cert-validate`.

Answered by Peter 2026-10-01 15:41 EDT (commerce session; canonical
mecha-commerce TERMINOLOGY.md at 0daf7a8): question 5, a free TRIAL is a
real phase (250 GB of scanning, one week); question 6, the beta needs
installation certificates. His phase names: trial; plastic (first license on
purchase, 1 month, refundable, refreshed online before the month ends);
concrete (issued once the plastic sets, 12 more months, not refundable);
beta. Concrete-licensed apps phone home monthly to check validity and new
versions, never error when that fails, warn from one month before expiry
when they have not been online, disclose this behavior, and extend
silently. Commerce is relaying his answers on trial issuance, the
plastic-to-concrete handoff and concrete expiry; section 14 is revised
when they arrive.

Open questions for Peter, in addition to section 14's four:
5. ANSWERED 2026-10-01 15:41 EDT: a free trial is a real phase (250 GB of
   scanning, one week); details being relayed by commerce. Original:
   is the first month available WITHOUT a purchase (a free `trial` class),
   or only after paying? Recommended: only after paying, the simplest form
   and the one commerce built toward.
   Note (commerce, 2026-10-01): a free trial anyone can obtain would also
   conflict with the 2026-09-15 no-registration evaluation decision.
6. ANSWERED 2026-10-01 15:41 EDT: yes, the beta requires installation
   certificates (sigil had recommended no; superseded). Original question:
   must the October 15 beta already require installation certificates?
   Recommended at the time: no. The beta ships license-only, as built and tested, and
   certificates arrive with paid launch. Requiring them for the beta adds a
   new signing role, an online activation path and app-side fingerprinting
   on every platform inside two weeks.

### 15.1 Device cap and server-side device policy (Peter 2026-10-02 11:42 EDT via commerce; sigil ruling 2026-10-02)

- Cap SUPERSEDED 2026-10-20 (owner, section 14.5 item 2): three seats per
  license on machines of any OS mix, $10 extra seats raising the count
  permanently. Original: each paid entitlement allows 2 devices (seat
  ownership moved to customer and product by section 15.2), any mix of operating
  systems; each additional device is a $10 add-on seat. This replaces
  "no replacement quota" in section 15 and the rebind-quota bullet in
  section 14.3. Seats live in the commerce ledger and nowhere in a signed
  payload: license payload v1 and certificate payload v1 stay frozen, and
  buying a seat changes no file the customer holds.
- Decision site: the server decides device counts (Steam style) from
  observations the app reports at activation, rebind and refresh, online
  or by section 14.3 file. Client admission is unchanged: mecha_policy
  still checks license, certificate, machine and expiry offline, and a seat
  count never becomes an admission input.
- Observations: the request's existing certificate `machine` value plus an
  optional `hints` object with at most three keys, `disk`, `mac` and
  `tpm`, each a lowercase hex SHA-256. A separate machine-id hint is NOT
  added: `machine` already is the per-product hash of that identifier,
  and a second hash of the same value adds no evidence. Missing hints are
  omitted, never empty.
- Hint hash: SHA-256 of `"mecha-hint-v1" || product || 0x00 || kind || 0x00
  || normalized value`, kind `disk`, `mac` or `tpm`. Normalization:
  - `disk`: serial of the device holding the OS system volume (root on
    Linux and macOS, the Windows system drive), trimmed of ASCII whitespace
    and ASCII-lowercased; omitted when unreadable without elevation.
  - `mac`: the numerically lowest universally administered unicast MAC
    among physical interfaces, as 12 lowercase hex digits without
    separators (input may use colons, dashes, Cisco dots or none; interior
    spaces are not separators). Locally administered (bit 0x02 of the first
    octet), multicast (bit 0x01, which includes broadcast) and all-zero
    addresses are rejected, since randomized and virtual MACs carry no
    device identity.
  - `tpm` (Windows only, Peter 2026-10-02): the TPM endorsement public key
    as the bytes of the NCrypt Platform Crypto Provider property
    `PCP_EKPUB`, readable without elevation; normalized to lowercase hex of
    those exact bytes (0x00 bytes are data). Omitted when there is no TPM
    or the property is unreadable. Linux omits it (`/dev/tpmrm0` is
    root-only); macOS has none. Without the admin-only EK certificate there
    is no attestation, so `tpm` is an unauthenticated claim like the
    others, only harder to fake casually. Not yet run on a Windows 11
    machine with a TPM; the server must work identically without it.
  - Rejected values produce no hint and the key is omitted.
  - Single implementation: mecha_policy `hintHash` (additive to ABI 1),
    with known-answer and reject vectors in sigil examples/hint_vectors
    (mecha-hint-vectors/1), exactly as for `machineHash`. No app hashes a
    hint its own way.
- Salt scope: the hash is salted by product only, deliberately, because
  trial dedupe must match a device across different licenses.
- Privacy, stated precisely: these hashes are pseudonymous, not secret.
  The server operator could recover a MAC by brute force (with a known
  vendor prefix, about 2^24 candidates), and a disk serial when its format
  is guessable. The `tpm` hash cannot be reversed by guessing, but its
  input is a lifetime identifier of the chip, so a `tpm` hint links one
  machine across every license of the same product. The raw values never
  leave the machine, but the app's disclosure text must say it reports
  hashed hardware identifiers for license enforcement.
- Trust: hints are unauthenticated client claims. A modified client can
  report anything, for example the same hints from every machine. That is
  accepted. Like section 10's meter, the cap deters honest overuse and
  casual sharing, and it is not a cryptographic control.
- Counting (server policy, changeable without any format change): a device
  is a cluster of certificates whose observations overlap in at least 2 of
  their present values (`machine`, `disk`, `mac`, `tpm`), or whose `tpm`
  values are both present and equal (the endorsement key is the strongest
  observation; a cloned VM with a copied vTPM counts as one device, accepted
  slippage); a request carrying only `machine` joins a cluster only on
  `machine` equality. Two `tpm` values that differ do not split a device
  that matches on 2 other values (a motherboard or CPU swap with firmware
  TPM). The same clustering
  refuses a second trial to a known device, which replaces the xattr
  marker and meter-checkpoint options for re-trial prevention unless Peter
  says otherwise. Server-signed meter checkpoints are therefore not
  adopted, and the trial-meter key stays as section 14.2 states.
- SUPERSEDED 2026-10-03 by section 15.2 (displacement). Original: refusal
  at the cap, activation returns `device_limit_reached`, an issuer
  response, never an app admission reason or a file verdict.
- Freeing a seat: rebind (email one-time link, as ruled) or
  email-confirmed "deactivate all devices". Each replaced certificate is
  marked replaced in the ledger and reported `revoked` by the confirmation
  endpoint; the app refuses protected work once it learns `revoked`.
  Accepted slippage: an offline machine keeps running until its next
  online check or its certificate `expiry`, and an air-gapped machine
  (section 14.3) learns of revocation only when it next carries a file.
- Beta (October 15): observe-only. The beta app reports hints, and the
  server records clusters and counts but never refuses on the cap. sigil
  rules this as commerce recommended; Peter may override.
- Future Pro tier (one GUI client, many headless scanner nodes priced per
  node): noted, not designed. It needs a node class in the ledger and is
  out of scope for v1.

### 15.2 Displacement at the cap, seat ownership, usage counter (Peter 2026-10-03 via commerce; sigil ruling 2026-10-03)

Displacement replaces refusal:

- When an activation arrives for a new device and no seat is free, the
  issuer revokes the LEAST RECENTLY REPORTED-IN device of that customer
  and product and activates the new one (Peter 2026-10-03 20:09 EDT,
  replacing "earliest first activation"). A contact is any request that
  device's certificate makes to the issuer: activation, refresh, section
  14.3 renewal, and the monthly check-in once it exists. Ties go to the
  earlier first activation, then to record order, so the choice is
  deterministic. The requesting device's own cluster is never displaced.
- The activation response gains `displaced`: either absent, or an object
  `{"first_activated":"YYYY-MM-DD"}` naming nothing but that date, so the
  app can say "your device first activated on that date was signed out".
  It carries no hint, machine hash or name.
- Offline (section 14.3): `renewal.sigil-bundle` gains the same optional
  `displaced` object, present only when this activation displaced a
  device: `{"displaced","install_cert","license","v":"1"}`. It is unsigned
  and informational, never an admission input, and canonical under
  `jq -cS` like every other key. Vector:
  examples/renewal_vectors/bundle_cert_displaced.json, which equals
  bundle_cert_only.json byte for byte once `displaced` is removed.
- Field name and shape are fixed as `first_activated`, a UTC date. A
  full timestamp (`first_seen`) adds precision the alert does not need.
- Idempotency: replaying the same activation (same license, same
  `machine`) returns the stored certificate AND the stored `displaced`
  result. It never displaces a second device.
- The displaced device's certificate is marked replaced and reported
  `revoked` at its next online check, where the app shows its own alert and
  refuses protected work. Slippage is as in section 15.1.
- A refunded or expired add-on seat displaces the least recently
  reported-in devices beyond the new seat count, by the same rule and
  with the same alert. Seat displacement is not a churn event.
- Churn limit (Peter approved 2026-10-03 20:09 EDT): displacement lets a
  shared license rotate across machines and two machines ping-pong by
  re-activating. The issuer counts displacements per customer and
  product over a rolling 30 days. An activation that would displace is
  automatic while fewer than 2 displacements happened in that window, so
  2 are automatic and the third needs confirmation. Past the limit the
  issuer refuses with `displacement_needs_confirmation` (HTTP 409) and
  changes nothing; the customer then confirms through the email one-time
  link, sharing the rebind link flow. The count follows the device across
  reactivation and cluster merging, so ping-pong still counts. Replays
  count zero. The beta never needs confirmation (observe-only). Like
  `device_limit_reached` before it, the code is an issuer response, never
  an app admission reason or a file verdict.
- Beta: still observe-only. The server records what it would have
  displaced and never revokes on the cap.

Seat ownership:

- Seats attach to (customer, product), not to one purchase's entitlement,
  and carry over to new major versions. "Customer" is the
  email-verified account the license is issued to; its ledger key is the
  hashed entitlement id commerce already uses, so no address enters the
  audit. Seats stay ledger-only; no signed payload changes. Peter's
  undecided "$15 seat for all current and future products" would only
  widen the scope from one product to all, also ledger-only.

Usage counter (lifetime bytes scanned):

- Purpose: a visible feature, owned and displayed by validate and
  validate_gui. Bytes only for now; failure counts come later. It is never
  an admission input, never billing, and never a license term.
- Report: requests to the issuer (activation, refresh, the monthly
  check-in and section 14.3 files) MAY carry
  `usage: {"epoch":"<UUIDv7>","scanned_bytes":"<decimal>"}`. `scanned_bytes`
  is the cumulative count on this installation since `epoch` began: a
  base-10 string of an unsigned 64-bit integer, no sign, no leading zeros
  ("0" for zero). In section 14.3 files `usage` is a nested object
  canonicalized by `jq -cS` like `hints`; malformed values refuse the
  request as `request_malformed`. Vector:
  examples/renewal_vectors/request_activate_usage.json, which equals
  request_activate.json byte for byte once `usage` is removed.
- Epoch (revised 2026-10-05 on validate's questions): a UUIDv7 the app
  mints when it first counts bytes with no local counter state, that is
  on the first admitted scan of a fresh install or after local state is
  lost. Minting lazily is correct: `license status` stays read-only, and a
  request made before any scan omits `usage`. The epoch is per
  installation and per product, NOT per certificate: it survives
  certificate refresh, rebind to this machine, license replacement and
  trial-to-paid conversion. Only lost local state starts a new one.
- What counts (the same definition drives section 14.2's trial meter):
  the size in bytes of every user file admitted to protected work, each
  time it is scanned. It is an odometer, not a count of distinct files, so
  rescans and `--stress` repeats count. Synthetic data that the app
  generates itself, such as statistical coverage runs, does not count.
  Git repository validation counts once validate can report the object
  bytes it reads; until then it is excluded, and the app must not guess.
- Monotonic rule (revised 2026-10-05; was per (`cert_id`, `epoch`)): the
  issuer stores, per (account scope, `epoch`), the largest
  `scanned_bytes` it has seen. Account scope is (customer, product) for
  beta and paid licenses, and the device cluster for a trial. A lower value
  for a known key is ignored, never an error and never a decrease. A
  replayed report changes nothing. Because the epoch outlives
  certificates, bytes scanned between writing a section 14.3 request and
  importing its bundle are reported later under the same epoch, and none
  are lost. Lost local state starts a new epoch at 0, so nothing is
  double-counted.
- Totals: an account's lifetime total is the sum of the stored maxima over
  every epoch reported in that account scope, across all seats, majors and
  certificates. The response returns it as `usage_total` (decimal string)
  for display. Accepted slippage, display only: one epoch reported under
  two account scopes (a trial converting to paid, or a different
  customer's license imported on the same machine) appears in both
  totals; a cloned machine sharing one epoch is counted once.
- Signing: reports are unsigned client claims, like hints. A modified app
  can under- or over-report. That is acceptable because the counter
  authorizes nothing. No signed checkpoint role is added: it would be a
  new online key for a display feature. If Peter later wants a tamper
  resistant counter, that is a new role and a new ceremony item.
- Trial limit SUPERSEDED 2026-10-20 15:47 EDT (owner, walking brief: no scanning limit during the one-month trial; section 14.5 item 3). Original: (section 14.2 reopened and settled): the local MAC'd meter
  stays the offline admission input for 250 GB. The server additionally
  refuses a new trial certificate to a device cluster whose reported total
  has reached 250 GB, which closes the "delete settings and re-trial"
  loop whenever the device goes online.

## 16. Forever-per-version licensing (rev 3.0 DRAFT, BDFN decision 2026-10-20)

Owner decisions, recorded from mecha-commerce docs/plan_context/pricing_2026-10-20.md:

- A purchased version keeps working forever. Versions that are no longer
  current still run but are unsupported.
- A purchase includes one year of updates. After that, one yearly
  subscription (9.99 USD stated; provisionally 14.99 pending the beta price
  survey, commerce's to set) covers updates for both products and for Pro. A
  lapsed subscription has a 30-day grace period; reinstatement includes
  catch-up to the current versions.
- One-time fees are per product and per product's Pro tier. A new major
  version and the Pro tier each carry a one-time upgrade fee.
- Beta users get every feature, then Pro free.
- The three-operating-system rule (section 14.5) applies to lifetime and
  Pro licenses too.

Superseded for paid use: the one-year use limit of sections 14 and 14.5,
section 14 question 2's free yearly renewal as a condition of use, and the
concrete-expired degraded mode of section 14.2 for paid grants (it still
applies to trial and beta grants, which keep their `expiry`). Refresh no
longer gates use; it only raises the version ceiling.

sigil defaults implementing these (proposed, open to correction; no
consumer moves until vectors exist):

- Paid grant payload v3: the v2 fields with `expiry` ABSENT. Use is
  bounded only by the version ceiling: (app_major, app_minor) <=
  (max_major, max_minor) (section 14, question 1, ceiling). A new version
  number, not an optional v2 `expiry`, so an existing ABI 2 decider keeps
  refusing an undated v2 grant as malformed instead of reading it as
  perpetual.
- The update entitlement (first year, subscription, grace) is server
  state in the commerce ledger, like seats, and appears in no signed
  payload. While it is active, refresh (section 14.4) mints a grant with
  a raised `max_minor`, or `max_major` after a paid major upgrade; the
  ceiling never lowers. Outside it, refresh answers `updates_lapsed` and
  mints nothing, and the existing grant keeps working.
- Pro: `features` = `"pro"` (section 2 already reserves Pro as a
  different `features` value on the same product). Buying Pro mints a
  superseding grant with `"pro"`; the app gates Pro functions on the
  verified `features`, never on unsigned state.
- Installation certificates for a v3 grant carry no `expiry`, replacing
  section 15's one calendar year for an undated license (certificate
  payload v2). Without this, the certificate would end use after a year.
- Revocation is payment-scoped (commerce proposal, sigil ruling
  2026-10-20): a refund or chargeback of one payment revokes the grants
  minted on that payment, reported per grant (`license_sha256`) by the
  confirmation endpoint at the next online check. Signed ceilings are
  never rewritten. The superseding order is computed over the
  entitlement's non-revoked grants, so a revoked upgrade leaves the
  previous grant current: an app told `revoked` calls refresh, which
  returns that grant and its certificate as `current`. "The ceiling never
  lowers" therefore holds for minting, and revocation is the only path
  that withdraws a grant.
- Beta: beta grants expire as before; Pro-for-beta is issued later as a
  `comp` grant with `features` `"pro"`.
- Superseding order (commerce proposal, adopted 2026-10-20): grants of one
  entitlement are totally ordered by `max_major`, then `max_minor`, then
  `features` rank (`"pro"` above `"full"`). A candidate replaces the stored
  grant only if strictly greater; a tie keeps the stored grant. The order is
  monotone, so an out-of-order or repeated write never lowers what a
  customer holds.
- Update entitlement inputs (server only, commerce-owned): the end of the
  included updates (owner 2026-10-20 15:01 EDT: the purchase date + 12
  calendar months, with the section 14 clamp), and Paddle subscription events
  (`subscription.created`, `.updated`, `.canceled`, `.past_due`, with
  `next_billed_at` and any scheduled change), which give a paid-through
  date, and confirmed false-positive reward months (owner 2026-10-20 14:56
  EDT: at most 3 per customer per year, each extending that customer's
  coverage end by one month). Updates are covered through the later of the
  included updates' end and paid-through + 30 days, plus reward months, UTC day-inclusive: day 30 of grace is
  covered, day 31 is `updates_lapsed`. A refund or chargeback ends coverage
  at once. Vectors pin a clock-injected decision table: active, grace day 1
  and day 30, lapsed day 31, reinstated, refunded.
- `updates_lapsed` response (commerce proposal, adopted): it carries an
  unsigned `updates_until` (YYYY-MM-DD) for display only ("updates ended on
  X"). An app never uses it for admission, which depends only on the
  verified grant and certificate.
- Accepted limit (owner 2026-10-20 14:45 EDT): with no certificate
  `expiry`, displacement and revocation reach a device only when it next
  goes online. A machine that activates and never goes online again keeps
  occupying its seat and may run its version forever, without updates.

Open:

1. ANSWERED 2026-10-20 14:45 EDT (owner): the timeline below; the
   refundable plastic month covers the EU and UK 14-day withdrawal right.
2. ANSWERED 2026-10-20: three seats, any OS mix, $10 extra seats
   (section 14.5 item 2); sharing seats is allowed; self-serve up to 10
   seats per license, more by contacting the owner; offline machines per
   the accepted limit above.
3. Owner items tracked by mecha-commerce: lifetime for the first N sales.
   Approved 2026-10-20 14:56 EDT as commerce ledger rules, not payload
   fields: reinstatement costs 9.99 per missed year plus the current year,
   at least 29.99 and at most the current price of the products owned;
   self-serve seat resets are limited to 2 per license per year.
4. ANSWERED: a purchase during the trial starts the plastic month at
   purchase (owner 2026-10-20 14:56 EDT), and the 12 included months of
   updates count from the purchase date (15:01 EDT).

License timeline (owner 2026-10-20 14:45 EDT, superseding the 14:12
answer of no refunds after purchase):

- Month 1: the free `trial` grant (section 14.5). It expires unless a
  purchase is made.
- Month 2: plastic, a purchased one-month grant with an `expiry`,
  refundable within the month. If not refunded, the app swaps it online
  for the concrete grant without asking; the app warns an offline user
  during the week before the cutover.
- From month 3: concrete, the payload v3 grant with no `expiry`, forever
  for that version on that machine, with updates until 12 months after
  the purchase (owner 2026-10-20 15:01 EDT).
- A chargeback on a subscription renewal ends the update subscription;
  the installed version keeps running, unsupported and without updates,
  and reactivation costs the reinstatement fee.
- A new major grant is minted only after the paying transaction's refund
  window has closed.

Answered 2026-10-20 14:12 EDT (owner, via mecha-commerce): subscribers get
major versions free, so refresh while updates are covered may raise
`max_major` (the superseding order already allows it); one build, with the
verified `features` choosing Standard or Pro; unsupported versions get no
security updates; purchase is a link from the app, and the fingerprint is
sent at activation when the app imports the license. Pricing so that
lapsing and reinstating never costs less than upgrading is commerce's.
