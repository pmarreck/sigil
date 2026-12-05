# sigil

[![Mechatron Prime CI](https://img.shields.io/endpoint?url=https%3A%2F%2Fthelio-nixos.tail66c90.ts.net%2Fbadges%2Fsigil.json&style=for-the-badge)](https://thelio-nixos.tail66c90.ts.net/mechatron-prime/)

Verify Ed25519-signed documents whose payload **stays human-scannable**.

```json
{"data":"customer_email␣꞊␣ˮpeter@example.comˮ¶customer_name_canonical␣꞊␣ˮpeter␣marreckˮ¶features␣꞊␣ˮrepair٫batchˮ¶max_major␣꞊␣ˮ1ˮ¶product␣꞊␣ˮmecha˗validateˮ¶v␣꞊␣ˮ1ˮ¶","sigtype":"Ed25519","sig":"Ě2řŵ·ĤKƋµƵeɄJ¹Ğ˜ȹźĉȦhwǏhĎMKŠXUXĞƃµ²⏎ƃWƀŎIOUčĈ꞉ŇşΞƑ⟧U❩ĕeĕ3ŏ³ƒǃŠǑȯ"}
```

That is a real signed license, not a mockup. It verifies against this key, and
the test suite re-checks that on every run, so the example above cannot rot into
a plausible-looking fake:

```
sigil-pubkey-v1 rP⎋LHȕǰoFZǍĵšŞė⁎꞉ȵ꞊.ṾǧĥğU¡4¶XťĐh
```

You can read the payload. You can `grep` it. It is still plain JSON, and it is
still safe for arbitrary binary payloads.

## The one invariant

**The payload bytes are signed exactly as supplied.** sigil never canonicalizes,
re-orders, or re-serializes anything. What the signature covers is a short fixed
header — `"sigil.transcript.v1"`, an algorithm byte, a length — followed by your
bytes, verbatim. The header binds the signing method inside the signature so
nobody who can edit the envelope can swap it; the payload is never transformed.

Everything else follows from that:

- The JSON envelope tolerates **transport whitespace**, including line folds
  and CRLF, without changing the signed payload. Fields must remain in their
  original order and encoded text.
- No canonicalization scheme (cf. RFC 8785), no collation library, no locale.
  There is nothing for two implementations to disagree about.
- **Verify before parsing.** `verifyEnvelope` is the only way to obtain payload
  bytes, so a caller physically cannot interpret unauthenticated input.
- A signature produced by any other Ed25519 protocol — an SSH agent, a JWT
  signer, a bare `crypto_sign` call — is **not** a valid sigil signature. Domain
  separation is part of the format, not an etiquette request.

## Why printable-binary rather than base64

Not dogfooding — [printable-binary](https://github.com/pmarreck/printable-binary)
preserves legible ASCII, so a mostly-ASCII payload stays readable instead of
becoming an opaque blob. It also never emits `"`, `\` or a control character, so
it drops into a JSON string with no escaping. (That property is swept over all
256 byte values in the test suite, because the format depends on it.)

## Usage

```console
$ sigil keygen --out mecha.key          # writes mecha.key (encrypted) + mecha.key.pub
$ sigil keygen --out mecha.key --hot-bundle-out mecha.hot.sealed   # + sealed PKCS#8 recovery bundle
$ sigil hot-bundle open mecha.hot.sealed | wrangler secret put SIGNING_KEY   # restore-to-online; stdout only, never a file
$ sigil paper --key mecha.key --hot-bundle mecha.hot.sealed --pubkey mecha.key.pub \
      --label "Mecha Validate paid-license" --out mecha-cold-copy.pdf   # printable QR + hex cold copies
$ sigil sign license.toml --key mecha.key --out license.sigil
$ sigil verify license.sigil --pubkey mecha.key.pub
customer_email = "peter@example.com"
customer_name_canonical = "peter marreck"
features = "repair,batch"
max_major = "1"
product = "mecha-validate"
v = "1"
✓ verified license.sigil (156 bytes)
```

stdout is the authenticated payload and nothing else, so it pipes. Status goes
to stderr. Exit codes distinguish *rejected* (1) from *misused* (64), missing
input (66) and I/O trouble (74).

Embedding the key in a product:

```console
$ sigil pubkey --pubkey mecha.key.pub --format zig
pub const sigil_public_key: [32]u8 = .{
    0xe5, 0x35, 0x1e, 0xe4, ...
};
```

`--format` also takes `c`, `hex`, `raw` and `text`.

`--pubkey <file>` reads the `.pub` file `keygen` wrote and needs no passphrase.
`--key <keyfile>` also works but will prompt, because it derives the key by
decrypting the secret. The keyfile deliberately stores no public key: when it
did, anyone who could write that file chose which key you embedded in your
shipped product.

## Shape

```
any consumer ──► C FFI (libsigil.a) ──► Zig core (pure, no I/O)
```

The CLI is written in C on purpose: C *cannot* `@import` the Zig core, so
bypassing the FFI that Mecha Validate and Mecha Rotshield depend on is
inexpressible rather than merely discouraged.

Signing lives in a **separate** `libsigil_sign.a`. A product that links
`libsigil.a` cannot mint a license, because the code to do so is not in the
binary — a fact about the linker, checked with `nm` in CI rather than asserted
in a comment.

The verifier's entire dependency budget is `std.crypto.sign.Ed25519` plus a
printable-binary decode. It does not link libc.

On Linux the default packages and their C conformance harnesses use musl.
The shipped `sigil` CLI is fully static and runs on Linux of the same
architecture, including an offline machine with nothing else installed.

### Building the verifier for your product's target

A product that links the verifier from Nix asks the flake for its own target,
such as `x86_64-linux-gnu` for glibc:

```nix
sigil.legacyPackages.${system}.verifyLibraryFor "aarch64-macos.14.0"
```

That builds `lib/libsigil.a` (`lib/sigil.lib` on Windows) and
`include/sigil.h`, and nothing else: no signing code, no CLI. It uses
sigil's pinned Zig and `-Dcpu=baseline`, and gives macOS archives
Apple-linkable members. It runs `zig build verify-lib`, and
`tests/integration/verify_lib.sh` checks it for every product target. A Zig
product can instead depend on the `sigil` module through `build.zig.zon`.

## Key custody

The secret key is stored passphrase-encrypted (Argon2id → XChaCha20-Poly1305).
The realistic threat is a backup or a synced folder, not a burglar. The KDF
parameters, salt and public key are bound as AEAD associated data, so nobody can
downgrade the work factor and have the reader play along.

No secret crosses the FFI: `sigil sign` hands the library a keyfile and a
passphrase and gets back a finished envelope, so key material never becomes a
buffer that could reach a log line or a core dump.

## Prior art

JWS/JWT already uses this trick — it signs `base64url(header).base64url(payload)`
specifically to dodge JSON canonicalization — so the envelope idea is not novel
and sigil does not claim it is. [PASETO](https://paseto.io/) is the closest
conceptual competitor; `minisign` and OpenBSD's `signify` are the closest
tooling. RFC 8785 is the standards-track answer this design routes around.

What sigil offers instead: a payload you can still read, immunity to
whitespace and line folding, safety for arbitrary binary including embedded
JSON, and a verifier with essentially no dependencies.

## Build and test

```console
$ ./build      # nix build, ReleaseFast
$ ./test       # Zig unit tests + symbol separation + CLI surface
```

See `docs/DESIGN.md` for the envelope format and the recorded revocation and
key-custody decisions, and `PLAN.md` for what is next.

## License

Sigil is licensed under the [MIT License](LICENSE).
