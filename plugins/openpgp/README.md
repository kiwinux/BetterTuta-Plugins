# OpenPGP

OpenPGP requires a local installation of GnuPG. It uses your keyring to encrypt, decrypt, sign and verify messages, text and files.

[Setup](#gnupg-configuration) · [Compose](#writing-in-tuta) · [Read](#receiving-mail-in-tuta) · [Key sources](#key-sources) · [Text and files](#text-and-file-tools) · [Card](#openpgp-card) · [Access](#access-and-local-data)

## Before you start

If GnuPG is already installed, skip the table and enable OpenPGP below. Otherwise, follow the instructions for your operating system.

| Platform | How to install GnuPG |
| --- | --- |
| Windows | Download and run the [Gpg4win installer](https://www.gpg4win.org/download.html). |
| macOS | Install [GPG Suite](https://gpgtools.org/) with MacGPG. If you use Homebrew, you can run [`brew install gnupg`](https://formulae.brew.sh/formula/gnupg) instead. |
| Debian or Ubuntu | Install [`gnupg`](https://packages.debian.org/stable/gnupg) with `sudo apt install gnupg`. |
| Fedora | Install [`gnupg2`](https://packages.fedoraproject.org/pkgs/gnupg2/gnupg2/) with `sudo dnf install gnupg2`. |
| Other Linux distributions | Use your distribution’s package manager to install the full GnuPG suite. |

If you just installed GnuPG, quit BetterTuta completely and reopen it.

BetterTuta includes **OpenPGP** but leaves it disabled by default. Open **Settings → BetterTuta → Installed plugins → Disabled**, select **OpenPGP** to review its permissions, then turn it on. If you removed the plugin, [reinstall it from the catalog](../../README.md#install-a-plugin).

**Check the recipient fingerprint before encrypting.** Confirm it with the recipient through a trusted channel. A ready counter means a key was selected for each address. It cannot confirm who owns those keys.

**Review online lookup before enabling it.** Each configured network source can learn recipient addresses, including Bcc. Looking up missing verification keys can also reveal the sender’s address and when you check a message. Both types of lookup are off by default.

## GnuPG configuration

Open **Settings → BetterTuta → Installed plugins → OpenPGP settings → GnuPG**. Leave the fields empty and choose **Test configuration**. The plugin looks for `gpg` on the desktop app’s `PATH` and uses its inherited environment and default keyring.

If the test cannot find an existing installation, use **Browse…** next to **GnuPG executable** to select `gpg.exe` on Windows or `gpg` on macOS or Linux. On macOS and Linux, `command -v gpg` in a terminal can help you find the path. Run **Test configuration** again, then choose **Save GnuPG settings**. Prepare your keys with GnuPG before using them in BetterTuta.

- **GnuPG executable** accepts the absolute path to the executable, such as `gpg.exe` on Windows. **Browse…** opens a file picker.
- **GnuPG home directory** accepts an existing folder containing your GnuPG configuration and keys. This field takes precedence over `GNUPGHOME` in the environment.
- **Environment variables** accepts one literal `NAME=value` per line. Values override the environment for GnuPG child processes. A `PATH` override also controls executable discovery when the executable field is empty.

**Test configuration** displays the resolved executable and its GnuPG version using the values currently shown. **Save GnuPG settings** applies them to subsequent operations and refreshes the available keys. Clear all three fields and save to restore the defaults. These machine-specific values are stored locally in `bettertuta-openpgp-gnupg.json` in the desktop user profile, outside portable plugin settings backups.

## Writing in Tuta

1. Click the key icon beside the native compose actions to turn OpenPGP on or off for this draft. Choose **Encrypt** or **Sign only**. The notice below the subject reflects both Tuta confidential delivery and OpenPGP encryption.
2. Click **Keys** to open the recipient list and signing key selector. The list stays collapsed until opened. Each distinct To, Cc or Bcc address needs an encryption key. A unique matching key with a fully valid local identity, a remembered fingerprint, or an exact online match can be preselected. Signing is optional when encrypting. Send delivers an armored body and separately encrypted `.gpg` attachments.
3. **Sign only** requires a signing key. It sends clear-signed text and a detached `.sig` for each original attachment. Tuta’s confidential delivery setting still applies.

In **Outgoing mail**, **Enable OpenPGP for outgoing mail when possible** turns on **Sign only** when lookup is enabled, the sender has a matching signing key and all recipients have a usable selection. You still choose your signing key and select **Send**. A manual choice takes precedence for the draft.

To read newly encrypted messages in **Sent**, check **Also encrypt sent mail and attachments with my key** under **Outgoing mail**. In **Encrypt** mode, OpenPGP includes your key when encrypting the body and each attachment, with or without a signature. The message goes to the original To, Cc and Bcc addresses. This option is off by default. When it is off, only recipients can decrypt the sent message and attachments.

Under **My key**, choose how to include your own key. The list shows local encryption keys with a corresponding private key in GnuPG.

- **Ask for each message** is the default. In each encrypted draft, open **Keys** and select your key in the **My key** row above **To**. The choice applies to that draft.
- **Always use this key** saves the selected key’s full fingerprint. The composer selects that key by default. To change the fixed key, use the plugin settings.

With either setting, choose **Use only recipient keys for this message** under **Keys → My key** to skip adding your key to the body and attachments for this draft. Your saved preference and signing key stay unchanged. You can decrypt the sent copy only if you also hold a matching recipient key.

Turning the checkbox off hides **My key** in the composer and excludes the additional key from encryption.

[![Composer showing Encrypt, the recipient fingerprint and the signing key selector](assets/compose.png)](assets/compose.png)

**Encrypt** and **Sign only** use plain text. When you turn on OpenPGP in an HTML draft, Tuta asks you to confirm the change. The sent message loses HTML formatting and includes inline images as separate attachments. This also applies when automatic signing becomes available.

To return to HTML, select the grayed-out **HTML** option in Mail Text Editor Plus or the formatting button in Tuta’s editor. Confirming turns off OpenPGP for this draft. **Cancel** or **Esc** keeps the current format and OpenPGP choice. Tuta's own confidential delivery setting stays unchanged.

The subject and outer attachment filenames are visible. The selected mode applies to the open editor. Reopened drafts evaluate the outgoing mail preference again.

## Receiving mail in Tuta

Open an inline OpenPGP message. The reader recognizes a complete armored message in the unquoted body. Choose **Decrypt message** in the prompt above the body, or enable automatic decryption in the plugin settings. After successful decryption, select **Details** for the signer, signing key fingerprint, and verification information. Each message starts with its details collapsed. Click an encrypted file in Tuta's attachment header and choose **Decrypt and save**. The file's verification result is also available under **Details**.

PGP/MIME remains available when Tuta supplies the original encrypted headers, control part, and ciphertext. Enclosed filenames appear beneath the decrypted body. Choose **Details → Save decrypted EML** to save the message and its contents. Interoperability with external PGP/MIME senders has not yet been confirmed.

[![Decrypted message with expanded details and a valid signature](assets/read.png)](assets/read.png)

Under **Reading mail**, enable **Automatically look up missing sender verification keys** to retry verification after decryption. Choose WKD or key servers under **Key sources**. This setting works with both manual and automatic decryption. It also applies when you decrypt a received attachment. The plugin skips online lookup for unsigned messages, signatures with a local key, and mail in Sent.

When the verification key is missing, you can read the body as soon as decryption and integrity checks succeed. The status bar and **Signature details** show **Looking up the sender’s verification key…** while verification is pending. If no key is found, the status says **Sender’s verification key not found**. If the signature does not match the content, the reader keeps the body visible with an **Invalid signature** warning. Check with the sender before acting on the message. The reader withholds the body if decryption or the encrypted message’s integrity check fails.

The plugin searches the enabled sources using the sender’s address and verifies the original signature with matching public keys in a temporary keyring. With **Save automatically to GnuPG**, only a matching key that verifies the signature is saved. Otherwise the key is discarded after verification.

**Valid signature** and **Key identity unconfirmed** can appear together. The signature matches the key, but GnuPG has not established the key owner's identity. Finding or saving a public key does not certify it. Use the information icon beside **Key identity unconfirmed** for guidance. Compare the full fingerprint with the sender over a separate trusted channel before [certifying the matching key in GnuPG](https://www.gnupg.org/gph/en/manual.html).

## Key sources

[![Recipient key discovery with online lookup disabled](assets/key-discovery.png)](assets/key-discovery.png)

Enable WKD and/or individual HKP(S) servers under **Key sources**. These sources are shared by the composer and reader and are off by default. Committed To, Cc and Bcc addresses are checked when OpenPGP is on or outgoing automatic activation is enabled. With both off, the composer does not start discovery. Each enabled source receives the recipient address during an online lookup. The plugin checks the configured sources for each address and continues to other recipients after a miss or failure.

Under **Keys found online**, **Save automatically to GnuPG** applies to incoming and outgoing mail. Hover over the information icon or select it to see the details.

- **Checked** (default). Matching recipient keys and updates are saved in the active GnuPG keyring. The reader saves a sender key only after verifying the signature. Subsequent drafts reuse a known, usable exact match locally. First use of an unconfirmed local key can prompt an online lookup to establish its source.
- **Unchecked**. The composer keeps online results for the current draft and the reader uses a temporary keyring for verification. Missing keys are looked up again for each new draft or when you reopen a message. Previously saved or manually imported keys remain in the keyring.

One usable exact match from the enabled sources can be selected automatically on first use. The plugin remembers the full fingerprint for that address in the desktop profile, independently of the storage choice. A different fingerprint or multiple matching keys require a manual choice. A saved fingerprint is not proof of the recipient’s identity. You can compare it with the recipient through another trusted channel. OpenPGP never changes GnuPG ownertrust for these selections.

The readiness counter counts selected keys. **Refresh keys** rereads the keyring and checks the enabled sources for the draft’s recipients, including known keys. This also reloads GnuPG’s network service (`gpgconf --reload dirmngr`). Timeouts and network errors identify the affected source.

By default, the composer lists signing keys that match the sender and public keys that match each recipient. An address on any valid user ID counts. Changing the sender updates the signing key list.

To select a different local key manually, enable **Show keys that don’t match the sender’s or recipient’s email address** in **Outgoing mail**. Turning it off clears mismatched selections from open drafts. Automatic signing still requires an address match. **My key** for sent mail is independent of this setting.

In a recipient's key dropdown, choose **Paste public key…** for an armored key or **Import public key from file…** for an armored or binary public key file. Review the identities and full fingerprints, then choose **Save to GnuPG** to keep the public keys in the current keyring. **Cancel** discards the preview. After saving, **Use this key** selects a key for this draft. Saving and selecting a key leave GnuPG ownertrust unchanged.

## Text and file tools

Open the plugin’s settings from **Settings → BetterTuta → Installed plugins**. The tools open in a separate window.

- In **Text**, enter or paste text, choose an operation and run it. Encryption produces an armored message. Signing produces readable, clear-signed text. Paste an encrypted message to decrypt it, or clear-signed text to verify its signature. The result appears in the same window.
- In **File**, choose an operation and select the original file. File signing writes a detached signature. For verification, choose the original file and then its signature. Encryption and decryption preserve binary contents.
- For encryption, select the recipients’ public keys by fingerprint. Include your own encryption key to open a copy yourself. For signing, select your signing key.

## OpenPGP Card

GnuPG selects the corresponding card when a private-key operation requires it. Use Pinentry or the device for PIN entry. Card-backed signing keys are marked when GnuPG reports the token. Manage card keys and public certificates in GnuPG. The plugin stores no PIN, passphrase, or private key.

### Using a YubiKey with Kleopatra on Windows

If you use a YubiKey with Gpg4win and Kleopatra, connect it before decrypting or signing. When **Decrypt** or **Sign and encrypt** needs your YubiKey PIN, GnuPG automatically opens the [Pinentry dialog](https://www.gnupg.org/documentation/manuals/gnupg/GPG-Esoteric-Options.html) familiar from Kleopatra. Enter the PIN there. You may not see a prompt if the card is already unlocked. **Encrypt without signing** uses public keys only and normally requires no PIN.

If your [YubiKey touch policy](https://docs.yubico.com/hardware/yubikey/yk-tech-manual/yk5-apps-openpgp.html) requires physical confirmation, touch the sensor when the device flashes. The [GnuPG status interface](https://raw.githubusercontent.com/gpg/gnupg/gnupg-2.5.24/doc/DETAILS) reports card activity without distinguishing a touch request from other card operations.

Operations use a temporary working directory and remove it after success, cancellation, or failure. Decrypted output saved through the file picker remains at the location you selected.

## Access and local data

The plugin reads message bodies and attachments, edits the draft body in plain text, preserves the subject and uses Tuta’s send service. It runs the configured GnuPG programs for local cryptographic operations and optional network discovery. Review the [declared permission reasons](plugin.json) before use.

[![OpenPGP permission review in BetterTuta](../../screenshots/openpgp/permissions.png)](../../screenshots/openpgp/permissions.png)

| Location | Contents |
| --- | --- |
| Desktop profile, `bettertuta-openpgp-gnupg.json` | Local executable, home directory and environment overrides. Avoid putting secrets in these fields. |
| Desktop profile, `bettertuta-openpgp-recipients.sqlite` | Remembered recipient addresses and fingerprints, independent of whether a certificate is saved permanently. |
| GnuPG home | Your keyring, configuration and any public keys you save. |

Keep these files private. A BetterTuta settings export does not back up your GnuPG keyring or these two profile files.

## Source and compatibility

See [plugin.json](plugin.json) for the supported **Tuta Desktop** versions and entry points. Compare them with **Current Tuta version** in BetterTuta settings.

[Composer](composer.js) · [Reader](reader.js) · [Desktop integration](main.mjs) · [GnuPG](gnupg.mjs) · [Key discovery](keySources.js)

[All plugins](../../README.md#plugin-gallery) · [Install and manage plugins](https://github.com/kiwinux/BetterTuta/blob/main/docs/user-guide.md#try-a-plugin)
