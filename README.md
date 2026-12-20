# Sigil

[![Mechatron Prime CI](https://img.shields.io/endpoint?url=https%3A%2F%2Fthelio-nixos.tail66c90.ts.net%2Fbadges%2Fsigil.json&style=for-the-badge)](https://thelio-nixos.tail66c90.ts.net/mechatron-prime/)

Verify readable licenses offline, even after email wraps the lines. Sign
files with Sigil’s Ed25519 CLI or embed the verifier in C, Zig or Rust.

[Try the verifier in your browser](https://pmarreck.github.io/sigil/README.html).
Change the major version from 1 to 2 to see the signature fail, or fold the
envelope across lines to see it still pass. Choose **Edit envelope** to try
your own line breaks or remove a field. **Current output** shows the CLI
exit code and any verified text. **Reset** restores the
[original example](#public-test-vector).

```console
$ sigil verify license.sigil --pubkey demo.pub
customer_email = "peter@example.com"
customer_name_canonical = "peter marreck"
features = "repair,batch"
max_major = "1"
product = "mecha-validate"
v = "1"
✓ verified license.sigil (156 bytes)
```

## Public test vector

Save this envelope as `license.sigil` and the public key as `demo.pub`. Both
come from a test fixture. The suite verifies the pair and rejects a one-byte
edit. Use your own trusted public key for real documents.

```json
{"data":"customer_email␣꞊␣ˮpeter@example.comˮ¶customer_name_canonical␣꞊␣ˮpeter␣marreckˮ¶features␣꞊␣ˮrepair٫batchˮ¶max_major␣꞊␣ˮ1ˮ¶product␣꞊␣ˮmecha˗validateˮ¶v␣꞊␣ˮ1ˮ¶","sigtype":"Ed25519","sig":"Ě2řŵ·ĤKƋµƵeɄJ¹Ğ˜ȹźĉȦhwǏhĎMKŠXUXĞƃµ²⏎ƃWƀŎIOUčĈ꞉ŇşΞƑ⟧U❩ĕeĕ3ŏ³ƒǃŠǑȯ"}
```

```text
sigil-pubkey-v1 rP⎋LHȕǰoFZǍĵšŞė⁎꞉ȵ꞊.ṾǧĥğU¡4¶XťĐh
```

[Printable-binary](https://github.com/pmarreck/printable_binary) represents
payload spaces and newlines with visible glyphs such as `␣` and `¶`. This
lets Sigil ignore transport whitespace, including CRLF, while preserving
every byte of the original document. Keep the field order and encoded text
intact. Even an extra space **in the decoded message** changes what was signed.

Sigil verifies a versioned header, algorithm identifier, length and the
original payload bytes. It never reorders or reserializes the payload.
Parse the bytes returned by `verifyEnvelope` only after verification succeeds.

## Build and use

With Nix flakes enabled, run these commands from the repository root.

```sh
./build
export PATH="$PWD/zig-out/bin:$PATH"
sigil verify examples/demo/license.sigil --pubkey examples/demo/demo.key.pub
./test
```

The bundled demo uses a separate JSON fixture. To build the offline
interactive README, run `nix build .#readme --out-link .nix-out/readme`
and open `.nix-out/readme/README.html`. The build compiles the Elm interface,
runs its tests and elm-review, and compares the WebAssembly verifier with
the native CLI. With Chromium and Node.js on your path, run
`node tests/browser.mjs` to check the generated page at desktop and phone
sizes, including offline editing and the script-free fallback.

To sign a document, start in a private directory with a file named
`license.toml`. Key generation prompts for a passphrase.

```sh
sigil keygen --out issuer.key
sigil sign license.toml --key issuer.key --out license.sigil
sigil verify license.sigil --pubkey issuer.key.pub
sigil pubkey --pubkey issuer.key.pub --format zig
```

Verification writes the authenticated payload to stdout and diagnostics to
stderr. Exit codes distinguish rejection (1), misuse (64), missing input
(66), I/O errors (74) and a wrong passphrase (77).

The encrypted keyfile uses Argon2id and XChaCha20-Poly1305. The public key
lives in the separate `.pub` file. For recovery bundles and paper copies,
see the [custody guide](docs/CUSTODY_AND_ISSUER_API_V1.md). Keep private
keys out of the products that verify signatures.

## Embed the verifier

The [C API](include/sigil.h) separates `libsigil.a` from `libsigil_sign.a`.
The suite checks the verifier's symbols for signing code and compares the
[Zig](src/lib.zig) and [Rust](rust/) implementations against shared vectors.
The default Linux CLI is static and uses musl.

A Nix consumer can request only the verifier archive and header for its
target. For example, to build for arm64 macOS, use

```nix
sigil.legacyPackages.${system}.verifyLibraryFor "aarch64-macos.14.0"
```

See the [C example](examples/embed_minimal.c), [format and design](docs/DESIGN.md),
[project plan](PLAN.md) and [MIT license](LICENSE).
