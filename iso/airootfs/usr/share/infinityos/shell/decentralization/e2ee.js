/*!
 * Infinity Social — standalone end-to-end encryption (E2EE).
 *
 * Zero dependencies. Uses the Web Cryptography API (`globalThis.crypto.subtle`).
 * Works in modern browsers and Node.js 20+ (Node 22 is tested). Browsers expose
 * WebCrypto only in a *secure context*: HTTPS, `http://localhost`, or
 * `http://127.0.0.1`. On plain-HTTP LAN addresses `crypto.subtle` is absent and
 * every function here throws E2EEError with code "WEB_CRYPTO_UNAVAILABLE".
 *
 * UMD: attaches `globalThis.InfinityE2EE` in browsers/workers and also exports
 * via `module.exports` when loaded through CommonJS.
 *
 * Crypto:
 *   identity      ECDH P-256 + ECDSA P-256 key pairs
 *   fingerprint   SHA-256 over both canonical public JWKs, grouped hex
 *   direct        ECDH P-256 → HKDF-SHA-256 → AES-256-GCM, ECDSA signature
 *   group         AES-256-GCM with a random 256-bit group key
 *   group wrap    the same ECDH + HKDF + AES-GCM scheme (authentication only)
 *   backup        PBKDF2-SHA-256 (210 000 rounds) → AES-256-GCM
 *
 * Not included yet: a double ratchet / forward secrecy, key rotation, sealed
 * sender, multi-device key sharing, and protection against a compromised
 * endpoint. Treat this as a development module until it has been audited.
 */
(function (root, factory) {
  "use strict";

  const api = factory(root);
  if (root) root.InfinityE2EE = api;
  if (typeof module === "object" && module && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (root) {
  "use strict";

  /** @type {number} Envelope/format version understood by this module. */
  const VERSION = 1;
  /** @type {string} Format marker used on identity exports and backups. */
  const FORMAT = "infinity-social-e2ee";
  /** @type {Readonly<Record<string, string>>} Algorithm identifiers. */
  const ALGORITHMS = Object.freeze({
    identity: "ECDH-P256+ECDSA-P256",
    direct: "ECDH-P256+HKDF-SHA256+AES-256-GCM+ECDSA-P256-SHA256",
    group: "AES-256-GCM",
    groupWrap: "ECDH-P256+HKDF-SHA256+AES-256-GCM",
    backup: "PBKDF2-SHA256+AES-256-GCM",
  });

  const CURVE = "P-256";
  const AES_KEY_BITS = 256;
  const IV_BYTES = 12;
  const SALT_BYTES = 16;
  const SIGNATURE_BYTES = 64;
  const MAX_TEXT_BYTES = 1_000_000;
  const MAX_BACKUP_BYTES = 8 * 1024 * 1024;
  const MAX_ID_CHARS = 256;
  const MAX_PASSPHRASE_CHARS = 4096;
  const PBKDF2_ITERATIONS = 210_000;
  const MIN_PBKDF2_ITERATIONS = 10_000;
  const MAX_PBKDF2_ITERATIONS = 2_000_000;

  const INFO_DIRECT = "infinity-social/direct-message/v1";
  const INFO_GROUP_WRAP = "infinity-social/group-key-wrap/v1";
  const INFO_FINGERPRINT = "infinity-social/e2ee-fingerprint/v1";

  const encoder = new TextEncoder();
  const decoder = new TextDecoder("utf-8", { fatal: true });

  /**
   * Errors raised by this module. `code` is stable and safe to switch on;
   * messages never contain key material or plaintext.
   */
  class E2EEError extends Error {
    /**
     * @param {string} code
     * @param {string} message
     * @param {unknown} [cause]
     */
    constructor(code, message, cause) {
      super(message);
      this.name = "E2EEError";
      this.code = code;
      if (cause !== undefined) this.cause = cause;
    }
  }

  // -------------------------------------------------------------------------
  // Runtime + encoding helpers
  // -------------------------------------------------------------------------

  /** @returns {Crypto} */
  function getCrypto() {
    const cryptoObject = root && root.crypto;
    if (!cryptoObject || !cryptoObject.subtle || typeof cryptoObject.getRandomValues !== "function") {
      throw new E2EEError(
        "WEB_CRYPTO_UNAVAILABLE",
        "WebCrypto is unavailable. Use a secure context (HTTPS or localhost) with a modern browser, or Node.js 20+.",
      );
    }
    return cryptoObject;
  }

  /** @returns {SubtleCrypto} */
  function getSubtle() {
    return getCrypto().subtle;
  }

  /**
   * @param {ArrayBuffer | ArrayBufferView} value
   * @param {string} [field]
   * @returns {Uint8Array}
   */
  function asBytes(value, field) {
    if (value instanceof Uint8Array) return value;
    if (value instanceof ArrayBuffer) return new Uint8Array(value);
    if (ArrayBuffer.isView(value)) {
      return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    }
    throw new E2EEError("INVALID_ARGUMENT", `${field || "value"} must be an ArrayBuffer or typed array`);
  }

  /**
   * Encode bytes as standard, padded base64.
   * @param {ArrayBuffer | ArrayBufferView} value
   * @returns {string}
   */
  function bytesToBase64(value) {
    const bytes = asBytes(value, "bytes");
    let binary = "";
    const chunk = 0x8000;
    for (let index = 0; index < bytes.length; index += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(index, index + chunk));
    }
    if (typeof btoa === "function") return btoa(binary);
    if (typeof Buffer !== "undefined") return Buffer.from(binary, "binary").toString("base64");
    throw new E2EEError("WEB_CRYPTO_UNAVAILABLE", "Base64 encoding is unavailable");
  }

  /**
   * Decode standard or base64url text. Whitespace is ignored, padding is
   * optional, URL-safe `-`/`_` are accepted, and anything else is rejected.
   * @param {string} value
   * @param {string} [field] Field name used in error messages.
   * @returns {Uint8Array}
   */
  function base64ToBytes(value, field) {
    const label = field || "value";
    if (typeof value !== "string") {
      throw new E2EEError("INVALID_ARGUMENT", `${label} must be a base64 string`);
    }
    let text = value
      .replace(/[\s\u00a0]+/g, "")
      .replace(/-/g, "+")
      .replace(/_/g, "/");
    if (!text) return new Uint8Array(0);
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(text)) {
      throw new E2EEError("INVALID_ARGUMENT", `${label} is not valid base64`);
    }
    const padIndex = text.indexOf("=");
    if (padIndex !== -1) {
      if (!/^=+$/.test(text.slice(padIndex))) {
        throw new E2EEError("INVALID_ARGUMENT", `${label} is not valid base64`);
      }
      text = text.slice(0, padIndex);
    }
    if (!text || !/^[A-Za-z0-9+/]+$/.test(text) || text.length % 4 === 1) {
      throw new E2EEError("INVALID_ARGUMENT", `${label} is not valid base64`);
    }
    while (text.length % 4 !== 0) text += "=";
    let binary;
    try {
      binary = atob(text);
    } catch (cause) {
      throw new E2EEError("INVALID_ARGUMENT", `${label} is not valid base64`, cause);
    }
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    return bytes;
  }

  /**
   * @param {string} text
   * @returns {Uint8Array}
   */
  function utf8Encode(text) {
    return encoder.encode(text);
  }

  /**
   * @param {Uint8Array} bytes
   * @returns {string}
   */
  function utf8Decode(bytes) {
    try {
      return decoder.decode(bytes);
    } catch (cause) {
      throw new E2EEError("INVALID_ENVELOPE", "Decrypted data is not valid UTF-8", cause);
    }
  }

  /**
   * Deterministic JSON (object keys sorted recursively). Used for signatures,
   * fingerprints, and AEAD associated data so both peers hash identical bytes.
   * @param {unknown} value
   * @returns {string}
   */
  function canonicalJson(value) {
    if (value === null || typeof value !== "object") {
      const json = JSON.stringify(value);
      if (json === undefined) {
        throw new E2EEError("INVALID_ARGUMENT", "Value is not JSON-serializable");
      }
      return json;
    }
    if (Array.isArray(value)) {
      return `[${value.map(canonicalJson).join(",")}]`;
    }
    const keys = Object.keys(value).sort();
    const parts = [];
    for (const key of keys) {
      parts.push(`${JSON.stringify(key)}:${canonicalJson(value[key])}`);
    }
    return `{${parts.join(",")}}`;
  }

  /**
   * @param {number} length
   * @returns {Uint8Array}
   */
  function randomBytes(length) {
    const bytes = new Uint8Array(length);
    getCrypto().getRandomValues(bytes);
    return bytes;
  }

  /** @param {Uint8Array} bytes */
  function toHex(bytes) {
    let result = "";
    for (const byte of bytes) result += byte.toString(16).padStart(2, "0");
    return result.toUpperCase();
  }

  /**
   * Format a SHA-256 hex digest as groups of four uppercase hex characters.
   * @param {string} value
   * @returns {string}
   */
  function groupHex(value) {
    const flat = String(value).replace(/[^0-9a-f]/gi, "").toUpperCase();
    if (!flat) throw new E2EEError("INVALID_ARGUMENT", "Fingerprint is empty");
    const groups = [];
    for (let index = 0; index < flat.length; index += 4) {
      groups.push(flat.slice(index, index + 4));
    }
    return groups.join("-");
  }

  /**
   * @param {string} value
   * @returns {string} Uppercase hex without separators.
   */
  function fingerprintHex(value) {
    const flat = String(value).replace(/[^0-9a-f]/gi, "").toUpperCase();
    if (flat.length !== 64) {
      throw new E2EEError("INVALID_ARGUMENT", "Fingerprint must be a 32-byte SHA-256 digest");
    }
    return flat;
  }

  /**
   * @param {string} fingerprint
   * @returns {string} First 16 hex characters of the fingerprint.
   */
  function keyIdFromFingerprint(fingerprint) {
    return fingerprintHex(fingerprint).slice(0, 16);
  }

  /**
   * @param {string} value
   * @returns {string}
   */
  function normalizedKeyId(value) {
    if (typeof value !== "string") {
      throw new E2EEError("INVALID_ENVELOPE", "Envelope key id must be a string");
    }
    return value.replace(/[^0-9a-f]/gi, "").toUpperCase();
  }

  /**
   * @param {unknown} value
   * @param {string} name
   * @param {number} [max]
   * @returns {string}
   */
  function requireId(value, name, max) {
    if (typeof value !== "string") {
      throw new E2EEError("INVALID_ARGUMENT", `${name} must be a string`);
    }
    const trimmed = value.trim();
    if (!trimmed) throw new E2EEError("INVALID_ARGUMENT", `${name} must not be empty`);
    if (trimmed.length > (max || MAX_ID_CHARS)) {
      throw new E2EEError("INVALID_ARGUMENT", `${name} is too long`);
    }
    return trimmed;
  }

  /**
   * @param {unknown} value
   * @param {string} name
   * @param {number} [max]
   * @returns {string}
   */
  function requireEnvelopeId(value, name, max) {
    if (typeof value !== "string" || !value || value.length > (max || MAX_ID_CHARS)) {
      throw new E2EEError("INVALID_ENVELOPE", `Envelope field "${name}" is invalid`);
    }
    return value;
  }

  /**
   * @param {unknown} value
   * @param {string} name
   * @returns {string}
   */
  function requireText(value, name) {
    if (typeof value !== "string") {
      throw new E2EEError("INVALID_ARGUMENT", `${name} must be a string`);
    }
    return value;
  }

  /**
   * @param {unknown} value
   * @param {string} name
   * @returns {number}
   */
  function requireTimestamp(value, name) {
    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || Math.floor(value) !== value) {
      throw new E2EEError("INVALID_ENVELOPE", `${name} is not a valid timestamp`);
    }
    return value;
  }

  /**
   * @param {unknown} value
   * @param {string} name
   * @param {{min?: number, max?: number}} [limits]
   * @returns {Uint8Array}
   */
  function decodeEnvelopeField(value, name, limits) {
    let bytes;
    try {
      bytes = base64ToBytes(value, `envelope.${name}`);
    } catch (cause) {
      throw new E2EEError("INVALID_ENVELOPE", `Envelope field "${name}" is not valid base64`, cause);
    }
    const min = limits && limits.min !== undefined ? limits.min : 1;
    const max = limits && limits.max !== undefined ? limits.max : Infinity;
    if (bytes.length < min || bytes.length > max) {
      throw new E2EEError("INVALID_ENVELOPE", `Envelope field "${name}" has an invalid length`);
    }
    return bytes;
  }

  /**
   * @param {{v?: unknown, type?: unknown, alg?: unknown}} envelope
   * @param {string} type
   * @param {string} algorithm
   */
  function requireEnvelopeHeader(envelope, type, algorithm) {
    if (!envelope || typeof envelope !== "object" || Array.isArray(envelope)) {
      throw new E2EEError("INVALID_ENVELOPE", "Envelope must be an object");
    }
    if (envelope.v !== VERSION) {
      throw new E2EEError("UNSUPPORTED_VERSION", `Unsupported envelope version: ${String(envelope.v)}`);
    }
    if (envelope.type !== type) {
      throw new E2EEError("INVALID_ENVELOPE", `Expected a "${type}" envelope`);
    }
    if (envelope.alg !== algorithm) {
      throw new E2EEError("INVALID_ENVELOPE", "Unsupported envelope algorithm");
    }
  }

  // -------------------------------------------------------------------------
  // Identity + fingerprint
  // -------------------------------------------------------------------------

  /**
   * @param {unknown} jwk
   * @param {string} field
   * @returns {{kty: "EC", crv: "P-256", x: string, y: string}}
   */
  function normalizePublicJwk(jwk, field) {
    if (!jwk || typeof jwk !== "object" || Array.isArray(jwk)) {
      throw new E2EEError("INVALID_ARGUMENT", `${field} must be a JWK object`);
    }
    if (jwk.d !== undefined) {
      throw new E2EEError("INVALID_ARGUMENT", `${field} must not contain private key material ("d")`);
    }
    if (jwk.kty !== "EC" || jwk.crv !== CURVE) {
      throw new E2EEError("INVALID_ARGUMENT", `${field} must be an EC ${CURVE} public key`);
    }
    if (
      typeof jwk.x !== "string" ||
      typeof jwk.y !== "string" ||
      !jwk.x ||
      !jwk.y ||
      !/^[A-Za-z0-9_-]+$/.test(jwk.x) ||
      !/^[A-Za-z0-9_-]+$/.test(jwk.y)
    ) {
      throw new E2EEError("INVALID_ARGUMENT", `${field} has invalid public key coordinates`);
    }
    return { kty: "EC", crv: CURVE, x: jwk.x, y: jwk.y };
  }

  /**
   * Accept `{ ecdh, ecdsa }`, an exported identity, or an identity and return
   * only the canonical public JWKs.
   * @param {unknown} value
   * @param {string} [field]
   * @returns {{ecdh: {kty: string, crv: string, x: string, y: string}, ecdsa: {kty: string, crv: string, x: string, y: string}}}
   */
  function normalizePublicPair(value, field) {
    if (!value || typeof value !== "object") {
      throw new E2EEError("INVALID_ARGUMENT", `${field || "publicKeys"} must be an object`);
    }
    const source = /** @type {Record<string, any>} */ (value);
    const ecdh = source.ecdh && source.ecdh.publicJwk ? source.ecdh.publicJwk : source.ecdh;
    const ecdsa = source.ecdsa && source.ecdsa.publicJwk ? source.ecdsa.publicJwk : source.ecdsa;
    const label = field || "publicKeys";
    return {
      ecdh: normalizePublicJwk(ecdh, `${label}.ecdh`),
      ecdsa: normalizePublicJwk(ecdsa, `${label}.ecdsa`),
    };
  }

  /**
   * Stable safety number: SHA-256 over both canonical public keys (ECDH and
   * ECDSA), rendered as 16 groups of four uppercase hex characters.
   *
   * Compare this out-of-band. The same key material always produces the same
   * value, on every browser and in Node.
   *
   * @param {{ecdh: unknown, ecdsa: unknown} | object} publicKeys
   * @returns {Promise<string>}
   */
  async function fingerprintFromPublic(publicKeys) {
    const pair = normalizePublicPair(publicKeys, "publicKeys");
    const input = utf8Encode(`${INFO_FINGERPRINT}\n${canonicalJson(pair)}`);
    let digest;
    try {
      digest = await getSubtle().digest("SHA-256", input);
    } catch (cause) {
      throw new E2EEError("CRYPTO_FAILED", "Could not compute the identity fingerprint", cause);
    }
    return groupHex(toHex(new Uint8Array(digest)));
  }

  /**
   * @param {unknown} value
   * @param {string} [name]
   * @returns {Record<string, any>}
   */
  function assertIdentity(value, name) {
    const label = name || "identity";
    if (!value || typeof value !== "object") {
      throw new E2EEError("INVALID_ARGUMENT", `${label} must be an identity object from createIdentity()`);
    }
    const identity = /** @type {Record<string, any>} */ (value);
    if (
      !identity.ecdh ||
      !identity.ecdh.privateKey ||
      !identity.ecdh.publicJwk ||
      !identity.ecdsa ||
      !identity.ecdsa.privateKey ||
      !identity.ecdsa.publicJwk
    ) {
      throw new E2EEError("INVALID_ARGUMENT", `${label} is missing key material`);
    }
    if (identity.version !== undefined && identity.version !== VERSION) {
      throw new E2EEError("UNSUPPORTED_VERSION", `Unsupported identity version: ${String(identity.version)}`);
    }
    fingerprintHex(identity.fingerprint);
    return identity;
  }

  /**
   * Create a fresh long-lived identity: ECDH P-256 for key agreement and ECDSA
   * P-256 for signatures. Private keys stay in this object (CryptoKey handles)
   * and are never serialized by this module.
   *
   * @returns {Promise<{
   *   version: number,
   *   format: string,
   *   algorithm: string,
   *   createdAt: number,
   *   keyId: string,
   *   fingerprint: string,
   *   ecdh: {privateKey: CryptoKey, publicKey: CryptoKey, publicJwk: object},
   *   ecdsa: {privateKey: CryptoKey, publicKey: CryptoKey, publicJwk: object}
   * }>}
   */
  async function createIdentity() {
    const subtle = getSubtle();
    let ecdhPair;
    let ecdsaPair;
    try {
      [ecdhPair, ecdsaPair] = await Promise.all([
        subtle.generateKey({ name: "ECDH", namedCurve: CURVE }, true, ["deriveKey", "deriveBits"]),
        subtle.generateKey({ name: "ECDSA", namedCurve: CURVE }, true, ["sign", "verify"]),
      ]);
    } catch (cause) {
      throw new E2EEError("CRYPTO_FAILED", "Could not generate identity keys", cause);
    }

    let ecdhJwk;
    let ecdsaJwk;
    try {
      [ecdhJwk, ecdsaJwk] = await Promise.all([
        subtle.exportKey("jwk", ecdhPair.publicKey),
        subtle.exportKey("jwk", ecdsaPair.publicKey),
      ]);
    } catch (cause) {
      throw new E2EEError("CRYPTO_FAILED", "Could not export identity public keys", cause);
    }

    const publicPair = {
      ecdh: normalizePublicJwk(ecdhJwk, "ECDH public key"),
      ecdsa: normalizePublicJwk(ecdsaJwk, "ECDSA public key"),
    };
    const fingerprint = await fingerprintFromPublic(publicPair);

    return {
      version: VERSION,
      format: FORMAT,
      algorithm: ALGORITHMS.identity,
      createdAt: Date.now(),
      keyId: keyIdFromFingerprint(fingerprint),
      fingerprint,
      ecdh: {
        privateKey: ecdhPair.privateKey,
        publicKey: ecdhPair.publicKey,
        publicJwk: publicPair.ecdh,
      },
      ecdsa: {
        privateKey: ecdsaPair.privateKey,
        publicKey: ecdsaPair.publicKey,
        publicJwk: publicPair.ecdsa,
      },
    };
  }

  /**
   * Export the shareable half of an identity. The result contains only public
   * JWK fields (`kty`, `crv`, `x`, `y`) — never private `d`.
   *
   * @param {object} identity
   * @returns {{
   *   version: number,
   *   format: string,
   *   algorithm: string,
   *   createdAt: number,
   *   keyId: string,
   *   fingerprint: string,
   *   ecdh: {kty: string, crv: string, x: string, y: string},
   *   ecdsa: {kty: string, crv: string, x: string, y: string}
   * }}
   */
  function exportIdentityPublic(identity) {
    const source = assertIdentity(identity, "identity");
    const pair = normalizePublicPair(source, "identity");
    const fingerprint = groupHex(fingerprintHex(source.fingerprint));
    return {
      version: VERSION,
      format: FORMAT,
      algorithm: ALGORITHMS.identity,
      createdAt: typeof source.createdAt === "number" ? source.createdAt : 0,
      keyId: keyIdFromFingerprint(fingerprint),
      fingerprint,
      ecdh: pair.ecdh,
      ecdsa: pair.ecdsa,
    };
  }

  /**
   * Re-export an identity's canonical public half and make sure its stored
   * fingerprint actually matches its public keys.
   * @param {object} identity
   * @returns {Promise<object>}
   */
  async function checkedPublicIdentity(identity) {
    const publicIdentity = exportIdentityPublic(identity);
    const computed = await fingerprintFromPublic(publicIdentity);
    if (fingerprintHex(computed) !== fingerprintHex(publicIdentity.fingerprint)) {
      throw new E2EEError(
        "INVALID_ARGUMENT",
        "identity fingerprint does not match its public keys; create a new identity",
      );
    }
    publicIdentity.fingerprint = computed;
    publicIdentity.keyId = keyIdFromFingerprint(computed);
    return publicIdentity;
  }

  // -------------------------------------------------------------------------
  // Direct messages
  // -------------------------------------------------------------------------

  /**
   * @param {CryptoKey} privateKey
   * @param {CryptoKey} publicKey
   * @param {Uint8Array} salt
   * @param {string} info
   * @param {string} context
   * @returns {Promise<CryptoKey>}
   */
  async function deriveAesKey(privateKey, publicKey, salt, info, context) {
    const subtle = getSubtle();
    let sharedBits;
    try {
      sharedBits = await subtle.deriveBits({ name: "ECDH", public: publicKey }, privateKey, 256);
    } catch (cause) {
      throw new E2EEError("CRYPTO_FAILED", "ECDH key agreement failed", cause);
    }
    let hkdfKey;
    try {
      hkdfKey = await subtle.importKey("raw", sharedBits, "HKDF", false, ["deriveKey"]);
    } catch (cause) {
      throw new E2EEError("CRYPTO_FAILED", "Could not prepare the shared secret", cause);
    }
    try {
      return await subtle.deriveKey(
        {
          name: "HKDF",
          hash: "SHA-256",
          salt,
          info: utf8Encode(`${info}\n${context}`),
        },
        hkdfKey,
        { name: "AES-GCM", length: AES_KEY_BITS },
        false,
        ["encrypt", "decrypt"],
      );
    } catch (cause) {
      throw new E2EEError("CRYPTO_FAILED", "Could not derive the message key", cause);
    }
  }

  /**
   * @param {unknown} jwk
   * @returns {Promise<CryptoKey>}
   */
  async function importEcdhPublic(jwk) {
    try {
      return await getSubtle().importKey(
        "jwk",
        normalizePublicJwk(jwk, "ECDH public key"),
        { name: "ECDH", namedCurve: CURVE },
        false,
        [],
      );
    } catch (cause) {
      if (cause instanceof E2EEError) throw cause;
      throw new E2EEError("INVALID_ARGUMENT", "Invalid ECDH public key", cause);
    }
  }

  /**
   * @param {unknown} jwk
   * @returns {Promise<CryptoKey>}
   */
  async function importEcdsaPublic(jwk) {
    try {
      return await getSubtle().importKey(
        "jwk",
        normalizePublicJwk(jwk, "ECDSA public key"),
        { name: "ECDSA", namedCurve: CURVE },
        false,
        ["verify"],
      );
    } catch (cause) {
      if (cause instanceof E2EEError) throw cause;
      throw new E2EEError("INVALID_ARGUMENT", "Invalid ECDSA public key", cause);
    }
  }

  /**
   * @param {{ecdh: object, ecdsa: object}} publicKeys
   * @returns {Promise<{publicKeys: object, ecdhKey: CryptoKey, ecdsaKey: CryptoKey, fingerprint: string, keyId: string}>}
   */
  async function prepareSender(publicKeys) {
    const pair = normalizePublicPair(publicKeys, "senderPublic");
    const fingerprint = await fingerprintFromPublic(pair);
    const [ecdhKey, ecdsaKey] = await Promise.all([
      importEcdhPublic(pair.ecdh),
      importEcdsaPublic(pair.ecdsa),
    ]);
    return {
      publicKeys: pair,
      ecdhKey,
      ecdsaKey,
      fingerprint,
      keyId: keyIdFromFingerprint(fingerprint),
    };
  }

  /**
   * Associated data that binds the visible direct-message metadata to the GCM
   * ciphertext. The sender's full public keys are additionally covered by the
   * ECDSA signature.
   * @param {Record<string, any>} envelope
   * @returns {Uint8Array}
   */
  function directAad(envelope) {
    return utf8Encode(
      canonicalJson({
        v: envelope.v,
        type: envelope.type,
        alg: envelope.alg,
        from: envelope.from,
        to: envelope.to,
        ts: envelope.ts,
        keyId: envelope.keyId,
        salt: envelope.salt,
        iv: envelope.iv,
        senderFingerprint: envelope.sender && envelope.sender.fingerprint,
        senderKeyId: envelope.sender && envelope.sender.keyId,
      }),
    );
  }

  /**
   * @param {Record<string, any>} envelope
   * @returns {Record<string, any>}
   */
  function withoutSignature(envelope) {
    const copy = {};
    for (const key of Object.keys(envelope)) {
      if (key !== "sig") copy[key] = envelope[key];
    }
    return copy;
  }

  /**
   * @param {unknown} envelope
   * @returns {{salt: Uint8Array, iv: Uint8Array, ct: Uint8Array, sig: Uint8Array}}
   */
  function validateDirectEnvelope(envelope) {
    requireEnvelopeHeader(envelope, "direct", ALGORITHMS.direct);
    const value = /** @type {Record<string, any>} */ (envelope);
    requireEnvelopeId(value.from, "from");
    requireEnvelopeId(value.to, "to");
    requireTimestamp(value.ts, "Envelope field \"ts\"");
    if (typeof value.keyId !== "string" || !value.keyId) {
      throw new E2EEError("INVALID_ENVELOPE", "Envelope field \"keyId\" is invalid");
    }
    if (!value.sender || typeof value.sender !== "object") {
      throw new E2EEError("INVALID_ENVELOPE", "Direct envelope is missing sender public keys");
    }
    return {
      salt: decodeEnvelopeField(value.salt, "salt", { min: SALT_BYTES, max: SALT_BYTES }),
      iv: decodeEnvelopeField(value.iv, "iv", { min: IV_BYTES, max: IV_BYTES }),
      ct: decodeEnvelopeField(value.ct, "ct", { min: 16, max: MAX_TEXT_BYTES + 16 }),
      sig: decodeEnvelopeField(value.sig, "sig", { min: SIGNATURE_BYTES, max: SIGNATURE_BYTES }),
    };
  }

  /**
   * Validate the sender block against its own fingerprint and, optionally,
   * against a trusted sender public key supplied by the caller.
   * @param {Record<string, any>} envelope
   * @param {unknown} [expectedSenderPublic]
   * @returns {Promise<{fingerprint: string, keyId: string, ecdhKey: CryptoKey, ecdsaKey: CryptoKey}>}
   */
  async function resolveSender(envelope, expectedSenderPublic) {
    if (!envelope.sender || typeof envelope.sender !== "object") {
      throw new E2EEError("INVALID_ENVELOPE", "Envelope is missing sender public keys");
    }
    const pair = normalizePublicPair(envelope.sender, "envelope.sender");
    const computed = await fingerprintFromPublic(pair);

    let supplied;
    try {
      supplied = fingerprintHex(envelope.sender.fingerprint);
    } catch (cause) {
      throw new E2EEError("INVALID_ENVELOPE", "Envelope sender fingerprint is invalid", cause);
    }
    if (supplied !== fingerprintHex(computed)) {
      throw new E2EEError("INVALID_ENVELOPE", "Envelope sender fingerprint does not match its public keys");
    }

    const keyId = keyIdFromFingerprint(computed);
    if (normalizedKeyId(envelope.sender.keyId) !== keyId || normalizedKeyId(envelope.keyId) !== keyId) {
      throw new E2EEError("INVALID_ENVELOPE", "Envelope key id does not match the sender key");
    }

    if (expectedSenderPublic !== undefined && expectedSenderPublic !== null) {
      const expectedPair = normalizePublicPair(expectedSenderPublic, "senderPublic");
      const expectedFingerprint = await fingerprintFromPublic(expectedPair);
      if (fingerprintHex(expectedFingerprint) !== fingerprintHex(computed)) {
        throw new E2EEError("SENDER_MISMATCH", "Sender public keys do not match the expected sender");
      }
    }

    const [ecdhKey, ecdsaKey] = await Promise.all([
      importEcdhPublic(pair.ecdh),
      importEcdsaPublic(pair.ecdsa),
    ]);
    return { fingerprint: computed, keyId, ecdhKey, ecdsaKey };
  }

  /**
   * Validate a direct envelope and verify its ECDSA signature. Internal: used
   * by verifyDirect() and decryptDirect().
   * @param {unknown} envelope
   * @param {unknown} [expectedSenderPublic]
   * @returns {Promise<{sender: {fingerprint: string, keyId: string, ecdhKey: CryptoKey, ecdsaKey: CryptoKey}, salt: Uint8Array, iv: Uint8Array, ct: Uint8Array}>}
   */
  async function openDirectEnvelope(envelope, expectedSenderPublic) {
    const decoded = validateDirectEnvelope(envelope);
    const value = /** @type {Record<string, any>} */ (envelope);
    const sender = await resolveSender(value, expectedSenderPublic);

    let valid;
    try {
      valid = await getSubtle().verify(
        { name: "ECDSA", hash: "SHA-256" },
        sender.ecdsaKey,
        decoded.sig,
        utf8Encode(canonicalJson(withoutSignature(value))),
      );
    } catch (cause) {
      throw new E2EEError("SIGNATURE_INVALID", "Could not verify the message signature", cause);
    }
    if (!valid) {
      throw new E2EEError("SIGNATURE_INVALID", "Message signature verification failed");
    }
    return { sender, salt: decoded.salt, iv: decoded.iv, ct: decoded.ct };
  }

  /**
   * Encrypt a direct message for one recipient.
   *
   * The returned envelope contains version/type/algorithm, sender and recipient
   * ids, timestamp, sender key id, random HKDF salt, random 12-byte IV, base64
   * ciphertext, the sender's public keys, and an ECDSA P-256 SHA-256 signature
   * over all of the above. AES-GCM additionally authenticates the visible
   * metadata as associated data.
   *
   * @param {{
   *   senderIdentity: object,
   *   recipientPublic: object,
   *   from: string,
   *   to: string,
   *   text: string
   * }} options
   * @returns {Promise<object>} Direct message envelope.
   */
  async function encryptDirect(options) {
    const { senderIdentity, recipientPublic, from, to, text } = options || {};
    assertIdentity(senderIdentity, "senderIdentity");
    const senderPublic = await checkedPublicIdentity(senderIdentity);
    const recipientPair = normalizePublicPair(recipientPublic, "recipientPublic");
    const recipientFingerprint = await fingerprintFromPublic(recipientPair);
    const fromId = requireId(from, "from");
    const toId = requireId(to, "to");
    const sourceText = requireText(text, "text");
    const plaintext = utf8Encode(sourceText);
    if (plaintext.length > MAX_TEXT_BYTES) {
      throw new E2EEError("INVALID_ARGUMENT", `text is too large (max ${MAX_TEXT_BYTES} UTF-8 bytes)`);
    }

    const recipientEcdh = await importEcdhPublic(recipientPair.ecdh);
    const salt = randomBytes(SALT_BYTES);
    const iv = randomBytes(IV_BYTES);
    const context = [fingerprintHex(senderPublic.fingerprint), fingerprintHex(recipientFingerprint)]
      .sort()
      .join("|");
    const key = await deriveAesKey(senderIdentity.ecdh.privateKey, recipientEcdh, salt, INFO_DIRECT, context);

    const envelope = {
      v: VERSION,
      type: "direct",
      alg: ALGORITHMS.direct,
      from: fromId,
      to: toId,
      ts: Date.now(),
      keyId: senderPublic.keyId,
      salt: bytesToBase64(salt),
      iv: bytesToBase64(iv),
      ct: "",
      sender: senderPublic,
      sig: "",
    };

    let ciphertext;
    try {
      ciphertext = await getSubtle().encrypt(
        { name: "AES-GCM", iv, additionalData: directAad(envelope), tagLength: 128 },
        key,
        plaintext,
      );
    } catch (cause) {
      throw new E2EEError("CRYPTO_FAILED", "Could not encrypt the message", cause);
    }
    envelope.ct = bytesToBase64(ciphertext);

    let signature;
    try {
      signature = await getSubtle().sign(
        { name: "ECDSA", hash: "SHA-256" },
        senderIdentity.ecdsa.privateKey,
        utf8Encode(canonicalJson(withoutSignature(envelope))),
      );
    } catch (cause) {
      throw new E2EEError("CRYPTO_FAILED", "Could not sign the message", cause);
    }
    envelope.sig = bytesToBase64(signature);
    return envelope;
  }

  /**
   * Verify a direct envelope's sender block and signature without decrypting.
   * Throws E2EEError on malformed data or an invalid signature.
   *
   * @param {{envelope: object, senderPublic?: object}} options
   * @returns {Promise<{from: string, to: string, timestamp: number, keyId: string, fingerprint: string}>}
   */
  async function verifyDirect(options) {
    const { envelope, senderPublic } = options || {};
    const opened = await openDirectEnvelope(envelope, senderPublic);
    const value = /** @type {Record<string, any>} */ (envelope);
    return {
      from: value.from,
      to: value.to,
      timestamp: value.ts,
      keyId: opened.sender.keyId,
      fingerprint: opened.sender.fingerprint,
    };
  }

  /**
   * Verify and decrypt a direct message. The recipient must own the ECDH
   * private key that matches `envelope.to`. Pass `senderPublic` (the trusted
   * key for the claimed sender) whenever possible; without it the sender keys
   * embedded in the envelope are used, which only proves consistency.
   *
   * The envelope's `to` field is signed by the sender, but this function cannot
   * compare it to a local user id (identities contain keys only). Integration
   * code should additionally check that `envelope.to` is the local user id.
   *
   * @param {{identity: object, envelope: object, senderPublic?: object}} options
   * @returns {Promise<string>} Decrypted UTF-8 text.
   */
  async function decryptDirect(options) {
    const { identity, envelope, senderPublic } = options || {};
    assertIdentity(identity, "identity");
    const opened = await openDirectEnvelope(envelope, senderPublic);
    const recipientFingerprint = await fingerprintFromPublic(identity);
    const context = [fingerprintHex(opened.sender.fingerprint), fingerprintHex(recipientFingerprint)]
      .sort()
      .join("|");
    const key = await deriveAesKey(
      identity.ecdh.privateKey,
      opened.sender.ecdhKey,
      opened.salt,
      INFO_DIRECT,
      context,
    );

    let plaintext;
    try {
      plaintext = await getSubtle().decrypt(
        {
          name: "AES-GCM",
          iv: opened.iv,
          additionalData: directAad(/** @type {Record<string, any>} */ (envelope)),
          tagLength: 128,
        },
        key,
        opened.ct,
      );
    } catch (cause) {
      throw new E2EEError(
        "AUTH_FAILED",
        "Could not decrypt the message: wrong recipient, wrong key, or tampered data",
        cause,
      );
    }
    return utf8Decode(new Uint8Array(plaintext));
  }

  // -------------------------------------------------------------------------
  // Group messages
  // -------------------------------------------------------------------------

  /**
   * @param {unknown} groupKey
   * @returns {{keyId: string, keyBytes: Uint8Array}}
   */
  function normalizeGroupKey(groupKey) {
    if (!groupKey || typeof groupKey !== "object") {
      throw new E2EEError("INVALID_ARGUMENT", "groupKey must be an object from createGroupKey()");
    }
    const value = /** @type {Record<string, any>} */ (groupKey);
    if (value.version !== undefined && value.version !== VERSION) {
      throw new E2EEError("UNSUPPORTED_VERSION", `Unsupported group key version: ${String(value.version)}`);
    }
    if (typeof value.keyId !== "string" || !value.keyId || value.keyId.length > 128) {
      throw new E2EEError("INVALID_ARGUMENT", "groupKey.keyId is invalid");
    }
    let keyBytes;
    try {
      keyBytes = base64ToBytes(value.key, "groupKey.key");
    } catch (cause) {
      throw new E2EEError("INVALID_ARGUMENT", "groupKey.key must be valid base64", cause);
    }
    if (keyBytes.length !== 32) {
      throw new E2EEError("INVALID_ARGUMENT", "groupKey.key must be a 32-byte AES-256 key");
    }
    return { keyId: value.keyId, keyBytes };
  }

  /**
   * @param {{keyId: string, keyBytes: Uint8Array}} groupKey
   * @returns {Promise<CryptoKey>}
   */
  async function importGroupKey(groupKey) {
    try {
      return await getSubtle().importKey("raw", groupKey.keyBytes, { name: "AES-GCM" }, false, [
        "encrypt",
        "decrypt",
      ]);
    } catch (cause) {
      throw new E2EEError("CRYPTO_FAILED", "Could not import the group key", cause);
    }
  }

  /**
   * Generate a random 256-bit group key. The returned object contains secret
   * key material (`key`, base64): store it securely and wrap it for members
   * with wrapGroupKey(); never post it to a group chat.
   *
   * @returns {{version: number, type: string, keyId: string, key: string}}
   */
  function createGroupKey() {
    const keyBytes = randomBytes(32);
    return {
      version: VERSION,
      type: "group-key",
      keyId: `gk_${toHex(randomBytes(8)).toLowerCase()}`,
      key: bytesToBase64(keyBytes),
    };
  }

  /**
   * @param {Record<string, any>} envelope
   * @returns {Uint8Array}
   */
  function groupAad(envelope) {
    return utf8Encode(
      canonicalJson({
        v: envelope.v,
        type: envelope.type,
        alg: envelope.alg,
        groupId: envelope.groupId,
        from: envelope.from,
        ts: envelope.ts,
        keyId: envelope.keyId,
        iv: envelope.iv,
      }),
    );
  }

  /**
   * Encrypt a group message with the shared group key.
   *
   * Group messages rely on AES-GCM for confidentiality and integrity. Unlike
   * direct messages they are not signed: any member with the group key can
   * produce a valid message, so the `from` field is an assertion by the sender,
   * not cryptographic proof.
   *
   * @param {{groupKey: object, groupId: string, from: string, text: string}} options
   * @returns {Promise<object>} Group envelope.
   */
  async function encryptGroup(options) {
    const { groupKey, groupId, from, text } = options || {};
    const keyInfo = normalizeGroupKey(groupKey);
    const sourceText = requireText(text, "text");
    const plaintext = utf8Encode(sourceText);
    if (plaintext.length > MAX_TEXT_BYTES) {
      throw new E2EEError("INVALID_ARGUMENT", `text is too large (max ${MAX_TEXT_BYTES} UTF-8 bytes)`);
    }
    const key = await importGroupKey(keyInfo);
    const iv = randomBytes(IV_BYTES);

    const envelope = {
      v: VERSION,
      type: "group",
      alg: ALGORITHMS.group,
      groupId: requireId(groupId, "groupId"),
      from: requireId(from, "from"),
      ts: Date.now(),
      keyId: keyInfo.keyId,
      iv: bytesToBase64(iv),
      ct: "",
    };

    let ciphertext;
    try {
      ciphertext = await getSubtle().encrypt(
        { name: "AES-GCM", iv, additionalData: groupAad(envelope), tagLength: 128 },
        key,
        plaintext,
      );
    } catch (cause) {
      throw new E2EEError("CRYPTO_FAILED", "Could not encrypt the group message", cause);
    }
    envelope.ct = bytesToBase64(ciphertext);
    return envelope;
  }

  /**
   * Decrypt and authenticate a group message.
   * @param {{groupKey: object, envelope: object}} options
   * @returns {Promise<string>}
   */
  async function decryptGroup(options) {
    const { groupKey, envelope } = options || {};
    requireEnvelopeHeader(envelope, "group", ALGORITHMS.group);
    const value = /** @type {Record<string, any>} */ (envelope);
    requireEnvelopeId(value.groupId, "groupId");
    requireEnvelopeId(value.from, "from");
    requireTimestamp(value.ts, "Envelope field \"ts\"");
    if (typeof value.keyId !== "string" || !value.keyId) {
      throw new E2EEError("INVALID_ENVELOPE", "Envelope field \"keyId\" is invalid");
    }
    const keyInfo = normalizeGroupKey(groupKey);
    if (value.keyId !== keyInfo.keyId) {
      throw new E2EEError("KEY_MISMATCH", "Group key id does not match the envelope");
    }
    const iv = decodeEnvelopeField(value.iv, "iv", { min: IV_BYTES, max: IV_BYTES });
    const ct = decodeEnvelopeField(value.ct, "ct", { min: 16, max: MAX_TEXT_BYTES + 16 });
    const key = await importGroupKey(keyInfo);

    let plaintext;
    try {
      plaintext = await getSubtle().decrypt(
        { name: "AES-GCM", iv, additionalData: groupAad(value), tagLength: 128 },
        key,
        ct,
      );
    } catch (cause) {
      throw new E2EEError("AUTH_FAILED", "Could not decrypt the group message: wrong key or tampered data", cause);
    }
    return utf8Decode(new Uint8Array(plaintext));
  }

  /**
   * @param {Record<string, any>} envelope
   * @returns {Uint8Array}
   */
  function groupWrapAad(envelope) {
    return utf8Encode(
      canonicalJson({
        v: envelope.v,
        type: envelope.type,
        alg: envelope.alg,
        from: envelope.from,
        to: envelope.to,
        ts: envelope.ts,
        keyId: envelope.keyId,
        groupKeyId: envelope.groupKeyId,
        salt: envelope.salt,
        iv: envelope.iv,
        senderFingerprint: envelope.sender && envelope.sender.fingerprint,
        senderKeyId: envelope.sender && envelope.sender.keyId,
      }),
    );
  }

  /**
   * Wrap (encrypt) a group key for one member using the same ECDH + HKDF +
   * AES-GCM construction as direct messages. No signature is produced, but the
   * AES-GCM tag authenticates the wrapped key and the envelope metadata.
   *
   * The returned envelope includes the sender's public keys. Recipients should
   * still pass the expected `senderPublic` to unwrapGroupKey() to authenticate
   * who sent the key.
   *
   * @param {{
   *   groupKey: object,
   *   senderIdentity: object,
   *   recipientPublic: object,
   *   from: string,
   *   to: string
   * }} options
   * @returns {Promise<object>}
   */
  async function wrapGroupKey(options) {
    const { groupKey, senderIdentity, recipientPublic, from, to } = options || {};
    const keyInfo = normalizeGroupKey(groupKey);
    assertIdentity(senderIdentity, "senderIdentity");
    const senderPublic = await checkedPublicIdentity(senderIdentity);
    const recipientPair = normalizePublicPair(recipientPublic, "recipientPublic");
    const recipientFingerprint = await fingerprintFromPublic(recipientPair);
    const recipientEcdh = await importEcdhPublic(recipientPair.ecdh);
    const salt = randomBytes(SALT_BYTES);
    const iv = randomBytes(IV_BYTES);
    const context = [fingerprintHex(senderPublic.fingerprint), fingerprintHex(recipientFingerprint)]
      .sort()
      .join("|");
    const key = await deriveAesKey(senderIdentity.ecdh.privateKey, recipientEcdh, salt, INFO_GROUP_WRAP, context);
    const payload = utf8Encode(
      canonicalJson({
        v: VERSION,
        type: "group-key",
        keyId: keyInfo.keyId,
        key: bytesToBase64(keyInfo.keyBytes),
      }),
    );

    const envelope = {
      v: VERSION,
      type: "group-key-wrap",
      alg: ALGORITHMS.groupWrap,
      from: requireId(from, "from"),
      to: requireId(to, "to"),
      ts: Date.now(),
      keyId: senderPublic.keyId,
      groupKeyId: keyInfo.keyId,
      salt: bytesToBase64(salt),
      iv: bytesToBase64(iv),
      ct: "",
      sender: senderPublic,
    };

    let ciphertext;
    try {
      ciphertext = await getSubtle().encrypt(
        { name: "AES-GCM", iv, additionalData: groupWrapAad(envelope), tagLength: 128 },
        key,
        payload,
      );
    } catch (cause) {
      throw new E2EEError("CRYPTO_FAILED", "Could not wrap the group key", cause);
    }
    envelope.ct = bytesToBase64(ciphertext);
    return envelope;
  }

  /**
   * Unwrap a group key. Pass `senderPublic` to bind the result to a trusted
   * sender; otherwise the embedded sender keys are only checked for internal
   * consistency (no signature exists on key wraps).
   *
   * @param {{identity: object, envelope: object, senderPublic?: object}} options
   * @returns {Promise<{version: number, type: string, keyId: string, key: string}>}
   */
  async function unwrapGroupKey(options) {
    const { identity, envelope, senderPublic } = options || {};
    assertIdentity(identity, "identity");
    requireEnvelopeHeader(envelope, "group-key-wrap", ALGORITHMS.groupWrap);
    const value = /** @type {Record<string, any>} */ (envelope);
    requireEnvelopeId(value.from, "from");
    requireEnvelopeId(value.to, "to");
    requireTimestamp(value.ts, "Envelope field \"ts\"");
    if (typeof value.groupKeyId !== "string" || !value.groupKeyId) {
      throw new E2EEError("INVALID_ENVELOPE", "Envelope field \"groupKeyId\" is invalid");
    }
    const salt = decodeEnvelopeField(value.salt, "salt", { min: SALT_BYTES, max: SALT_BYTES });
    const iv = decodeEnvelopeField(value.iv, "iv", { min: IV_BYTES, max: IV_BYTES });
    const ct = decodeEnvelopeField(value.ct, "ct", { min: 16, max: 4096 });
    const sender = await resolveSender(value, senderPublic);
    const recipientFingerprint = await fingerprintFromPublic(identity);
    const context = [fingerprintHex(sender.fingerprint), fingerprintHex(recipientFingerprint)]
      .sort()
      .join("|");
    const key = await deriveAesKey(identity.ecdh.privateKey, sender.ecdhKey, salt, INFO_GROUP_WRAP, context);

    let plaintext;
    try {
      plaintext = await getSubtle().decrypt(
        { name: "AES-GCM", iv, additionalData: groupWrapAad(value), tagLength: 128 },
        key,
        ct,
      );
    } catch (cause) {
      throw new E2EEError(
        "AUTH_FAILED",
        "Could not unwrap the group key: wrong recipient, wrong key, or tampered data",
        cause,
      );
    }

    let parsed;
    try {
      parsed = JSON.parse(utf8Decode(new Uint8Array(plaintext)));
    } catch (cause) {
      if (cause instanceof E2EEError) throw cause;
      throw new E2EEError("INVALID_ENVELOPE", "Wrapped group key payload is malformed", cause);
    }
    const unwrapped = normalizeGroupKey(parsed);
    if (parsed.v !== VERSION || parsed.type !== "group-key") {
      throw new E2EEError("INVALID_ENVELOPE", "Wrapped group key payload has an unsupported format");
    }
    if (unwrapped.keyId !== value.groupKeyId) {
      throw new E2EEError("INVALID_ENVELOPE", "Wrapped group key id does not match the envelope");
    }
    return {
      version: VERSION,
      type: "group-key",
      keyId: unwrapped.keyId,
      key: bytesToBase64(unwrapped.keyBytes),
    };
  }

  // -------------------------------------------------------------------------
  // Encrypted backups
  // -------------------------------------------------------------------------

  /**
   * @param {Record<string, any>} envelope
   * @returns {Uint8Array}
   */
  function backupAad(envelope) {
    return utf8Encode(
      canonicalJson({
        v: envelope.v,
        type: envelope.type,
        format: envelope.format,
        alg: envelope.alg,
        createdAt: envelope.createdAt,
        kdf: envelope.kdf,
        iv: envelope.iv,
      }),
    );
  }

  /**
   * @param {string} passphrase
   * @param {Uint8Array} salt
   * @param {number} iterations
   * @returns {Promise<CryptoKey>}
   */
  async function deriveBackupKey(passphrase, salt, iterations) {
    const subtle = getSubtle();
    const secret = utf8Encode(passphrase);
    try {
      let baseKey;
      try {
        baseKey = await subtle.importKey("raw", secret, "PBKDF2", false, ["deriveKey"]);
      } catch (cause) {
        throw new E2EEError("CRYPTO_FAILED", "Could not prepare the backup passphrase", cause);
      }
      try {
        const key = await subtle.deriveKey(
          { name: "PBKDF2", hash: "SHA-256", salt, iterations },
          baseKey,
          { name: "AES-GCM", length: AES_KEY_BITS },
          false,
          ["encrypt", "decrypt"],
        );
        return key;
      } catch (cause) {
        throw new E2EEError("CRYPTO_FAILED", "Could not derive the backup key", cause);
      }
    } finally {
      secret.fill(0);
    }
  }

  /**
   * Encrypt a JSON-serializable backup (settings, message history, etc.) with a
   * passphrase. Uses PBKDF2-SHA-256 with 210 000 iterations, a fresh 16-byte
   * salt, AES-256-GCM, and a fresh 12-byte IV. The KDF parameters and IV are
   * authenticated as AEAD associated data.
   *
   * @param {{data: unknown, passphrase: string}} options
   * @returns {Promise<{
   *   v: number,
   *   type: string,
   *   format: string,
   *   alg: string,
   *   createdAt: number,
   *   kdf: {name: string, hash: string, iterations: number, salt: string},
   *   iv: string,
   *   ct: string
   * }>}
   */
  async function encryptBackup(options) {
    const { data, passphrase } = options || {};
    if (data === undefined) {
      throw new E2EEError("INVALID_ARGUMENT", "data must be JSON-serializable and must not be undefined");
    }
    if (typeof passphrase !== "string" || !passphrase) {
      throw new E2EEError("INVALID_ARGUMENT", "passphrase must be a non-empty string");
    }
    if (passphrase.length > MAX_PASSPHRASE_CHARS) {
      throw new E2EEError("INVALID_ARGUMENT", "passphrase is too long");
    }
    let dataJson;
    try {
      dataJson = JSON.stringify(data);
    } catch (cause) {
      throw new E2EEError("INVALID_ARGUMENT", "data must be JSON-serializable", cause);
    }
    if (dataJson === undefined) {
      throw new E2EEError("INVALID_ARGUMENT", "data must be JSON-serializable and must not be undefined");
    }
    const plaintext = utf8Encode(`{"data":${dataJson}}`);
    if (plaintext.length > MAX_BACKUP_BYTES) {
      throw new E2EEError("INVALID_ARGUMENT", `Backup is too large (max ${MAX_BACKUP_BYTES} bytes)`);
    }

    const salt = randomBytes(SALT_BYTES);
    const iv = randomBytes(IV_BYTES);
    const key = await deriveBackupKey(passphrase, salt, PBKDF2_ITERATIONS);
    const envelope = {
      v: VERSION,
      type: "backup",
      format: FORMAT,
      alg: ALGORITHMS.backup,
      createdAt: Date.now(),
      kdf: {
        name: "PBKDF2",
        hash: "SHA-256",
        iterations: PBKDF2_ITERATIONS,
        salt: bytesToBase64(salt),
      },
      iv: bytesToBase64(iv),
      ct: "",
    };

    let ciphertext;
    try {
      ciphertext = await getSubtle().encrypt(
        { name: "AES-GCM", iv, additionalData: backupAad(envelope), tagLength: 128 },
        key,
        plaintext,
      );
    } catch (cause) {
      throw new E2EEError("CRYPTO_FAILED", "Could not encrypt the backup", cause);
    }
    envelope.ct = bytesToBase64(ciphertext);
    return envelope;
  }

  /**
   * Decrypt and authenticate a backup envelope.
   *
   * @param {{envelope: object, passphrase: string}} options
   * @returns {Promise<unknown>} The original `data` value.
   */
  async function decryptBackup(options) {
    const { envelope, passphrase } = options || {};
    requireEnvelopeHeader(envelope, "backup", ALGORITHMS.backup);
    const value = /** @type {Record<string, any>} */ (envelope);
    if (value.format !== FORMAT) {
      throw new E2EEError("INVALID_ENVELOPE", "Unsupported backup format");
    }
    if (typeof passphrase !== "string" || !passphrase) {
      throw new E2EEError("INVALID_ARGUMENT", "passphrase must be a non-empty string");
    }
    if (passphrase.length > MAX_PASSPHRASE_CHARS) {
      throw new E2EEError("INVALID_ARGUMENT", "passphrase is too long");
    }
    requireTimestamp(value.createdAt, "Envelope field \"createdAt\"");
    if (!value.kdf || typeof value.kdf !== "object") {
      throw new E2EEError("INVALID_ENVELOPE", "Backup envelope is missing KDF parameters");
    }
    if (value.kdf.name !== "PBKDF2" || value.kdf.hash !== "SHA-256") {
      throw new E2EEError("INVALID_ENVELOPE", "Unsupported backup KDF");
    }
    const iterations = value.kdf.iterations;
    if (
      typeof iterations !== "number" ||
      Math.floor(iterations) !== iterations ||
      iterations < MIN_PBKDF2_ITERATIONS ||
      iterations > MAX_PBKDF2_ITERATIONS
    ) {
      throw new E2EEError("INVALID_ENVELOPE", "Backup KDF iteration count is outside the allowed range");
    }
    const salt = decodeEnvelopeField(value.kdf.salt, "kdf.salt", { min: SALT_BYTES, max: 64 });
    const iv = decodeEnvelopeField(value.iv, "iv", { min: IV_BYTES, max: IV_BYTES });
    const ct = decodeEnvelopeField(value.ct, "ct", { min: 16, max: MAX_BACKUP_BYTES + 16 });
    const key = await deriveBackupKey(passphrase, salt, iterations);

    let plaintext;
    try {
      plaintext = await getSubtle().decrypt(
        { name: "AES-GCM", iv, additionalData: backupAad(value), tagLength: 128 },
        key,
        ct,
      );
    } catch (cause) {
      throw new E2EEError(
        "AUTH_FAILED",
        "Backup decryption failed: wrong passphrase or corrupted backup",
        cause,
      );
    }

    let parsed;
    try {
      parsed = JSON.parse(utf8Decode(new Uint8Array(plaintext)));
    } catch (cause) {
      if (cause instanceof E2EEError) throw cause;
      throw new E2EEError("INVALID_ENVELOPE", "Backup payload is malformed", cause);
    }
    if (!parsed || typeof parsed !== "object" || !Object.prototype.hasOwnProperty.call(parsed, "data")) {
      throw new E2EEError("INVALID_ENVELOPE", "Backup payload is malformed");
    }
    return parsed.data;
  }

  // -------------------------------------------------------------------------
  // Public API
  // -------------------------------------------------------------------------

  const api = Object.freeze({
    VERSION,
    FORMAT,
    ALGORITHMS,
    BACKUP_ITERATIONS: PBKDF2_ITERATIONS,
    E2EEError,

    // Identity + fingerprint
    createIdentity,
    exportIdentityPublic,
    fingerprintFromPublic,
    safetyNumber: fingerprintFromPublic,

    // Direct messages
    encryptDirect,
    decryptDirect,
    verifyDirect,

    // Groups
    createGroupKey,
    encryptGroup,
    decryptGroup,
    wrapGroupKey,
    unwrapGroupKey,

    // Encrypted backups
    encryptBackup,
    decryptBackup,

    // Small, dependency-free encoding helpers (useful to integration code)
    bytesToBase64,
    base64ToBytes,
  });

  return api;
});
