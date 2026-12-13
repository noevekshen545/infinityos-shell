/*!
 * Infinity Social — browser adapter for the standalone E2EE module.
 *
 * This file is intentionally standalone: it depends only on `e2ee.js`
 * (`globalThis.InfinityE2EE` / `require("./e2ee.js")`) and the Web Cryptography
 * API. It does not import app.js, does not touch the DOM, and never logs.
 *
 * The adapter adds the pieces an application needs on top of e2ee.js:
 *   - identity lifecycle (create, private export/import, safe local storage)
 *   - a public profile bundle plus safety-number verification
 *   - direct-message helpers with explicit sender/recipient checks
 *   - room keys derived from random group keys, wrapped per member
 *   - deterministic JSON helpers for stable serialization
 *
 * UMD: attaches `globalThis.InfinitySocialE2EE` in browsers/workers and also
 * exports via `module.exports` when loaded through CommonJS.
 *
 * Security notes:
 *   - `exportIdentityPrivate()` / `exportIdentityJson()` return secret key
 *     material. Store it like a password; never put it in chat/profile data.
 *   - Room keys are secrets as well. Only share `wrapRoomKeyFor()` output.
 *   - Group messages are not signed by e2ee.js. The `from` field is an
 *     assertion by a group-key holder, so callers must pass `expectedFrom`
 *     when the sender identity matters.
 *   - This is development-grade crypto until independently audited.
 */
(function (root, factory) {
  "use strict";

  const api = factory(root);
  if (root) root.InfinitySocialE2EE = api;
  if (typeof module === "object" && module && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (root) {
  "use strict";

  /** @type {number} Adapter serialization version. */
  const VERSION = 1;
  /** @type {string} Fallback local-storage item name for ensureIdentity(). */
  const DEFAULT_STORAGE_KEY = "infinity-social-e2ee-identity-v1";
  /** @type {string} Domain separator for room-key ids. */
  const ROOM_KEY_INFO = "infinity-social/room-key/v1";
  /** @type {string} Upper bound for an imported identity JSON document. */
  const MAX_IDENTITY_JSON_CHARS = 1024 * 1024;
  /** @type {string} Marker for the private identity export format. */
  const IDENTITY_EXPORT_TYPE = "identity-private";
  /** @type {string} Marker for room-key wrappers. */
  const ROOM_WRAP_TYPE = "room-key-wrap";
  /** @type {string} Marker for room keys. */
  const ROOM_KEY_TYPE = "room-key";

  /** @type {Readonly<Record<string, string>>} */
  const ERROR_CODES = Object.freeze({
    INVALID_ARGUMENT: "INVALID_ARGUMENT",
    INVALID_IDENTITY: "INVALID_IDENTITY",
    IDENTITY_MISMATCH: "IDENTITY_MISMATCH",
    IDENTITY_NOT_EXPORTABLE: "IDENTITY_NOT_EXPORTABLE",
    IDENTITY_STORAGE_CORRUPT: "IDENTITY_STORAGE_CORRUPT",
    STORAGE_UNAVAILABLE: "STORAGE_UNAVAILABLE",
    STORAGE_FAILED: "STORAGE_FAILED",
    CRYPTO_UNAVAILABLE: "CRYPTO_UNAVAILABLE",
    E2EE_CORE_UNAVAILABLE: "E2EE_CORE_UNAVAILABLE",
    INVALID_PUBLIC_BUNDLE: "INVALID_PUBLIC_BUNDLE",
    PUBLIC_BUNDLE_MISMATCH: "PUBLIC_BUNDLE_MISMATCH",
    INVALID_ROOM_KEY: "INVALID_ROOM_KEY",
    INVALID_ENVELOPE: "INVALID_ENVELOPE",
    SENDER_MISMATCH: "SENDER_MISMATCH",
    RECIPIENT_MISMATCH: "RECIPIENT_MISMATCH",
    ROOM_MISMATCH: "ROOM_MISMATCH",
    KEY_MISMATCH: "KEY_MISMATCH",
    AUTH_FAILED: "AUTH_FAILED",
    SIGNATURE_INVALID: "SIGNATURE_INVALID",
    UNSUPPORTED_VERSION: "UNSUPPORTED_VERSION",
    WEB_CRYPTO_UNAVAILABLE: "WEB_CRYPTO_UNAVAILABLE",
    CRYPTO_FAILED: "CRYPTO_FAILED",
  });

  /**
   * Adapter errors. `code` is stable and contains no plaintext or key material.
   * Errors raised by e2ee.js are passed through unchanged: they also carry a
   * stable `code` (AUTH_FAILED, SIGNATURE_INVALID, KEY_MISMATCH, ...).
   */
  class SocialE2EEError extends Error {
    /**
     * @param {string} code
     * @param {string} message
     * @param {unknown} [cause]
     */
    constructor(code, message, cause) {
      super(message);
      this.name = "SocialE2EEError";
      this.code = code;
      if (cause !== undefined) this.cause = cause;
    }
  }

  /** @type {object | null} */
  let cachedCore = null;
  /** @type {WeakMap<object, Map<string, Promise<object>>>} */
  const ensureLocks = new WeakMap();

  // -------------------------------------------------------------------------
  // Core module + environment
  // -------------------------------------------------------------------------

  /**
   * @param {unknown} value
   * @returns {boolean}
   */
  function isCore(value) {
    return Boolean(
      value &&
        typeof value === "object" &&
        typeof value.createIdentity === "function" &&
        typeof value.fingerprintFromPublic === "function" &&
        typeof value.encryptDirect === "function" &&
        typeof value.decryptDirect === "function" &&
        typeof value.createGroupKey === "function" &&
        typeof value.encryptGroup === "function" &&
        typeof value.decryptGroup === "function" &&
        typeof value.wrapGroupKey === "function" &&
        typeof value.unwrapGroupKey === "function",
    );
  }

  /**
   * Resolve e2ee.js lazily so script order (adapter before/after e2ee) and the
   * CommonJS/browser UMD branches both work.
   * @returns {object}
   */
  function getCore() {
    if (cachedCore) return cachedCore;

    const globalCore = root && root.InfinityE2EE;
    if (isCore(globalCore)) {
      cachedCore = globalCore;
      return cachedCore;
    }

    try {
      if (typeof require === "function") {
        const requiredCore = require("./e2ee.js");
        if (isCore(requiredCore)) {
          cachedCore = requiredCore;
          return cachedCore;
        }
        if (root && isCore(root.InfinityE2EE)) {
          cachedCore = root.InfinityE2EE;
          return cachedCore;
        }
      }
    } catch (cause) {
      if (root && isCore(root.InfinityE2EE)) {
        cachedCore = root.InfinityE2EE;
        return cachedCore;
      }
      throw new SocialE2EEError(
        ERROR_CODES.E2EE_CORE_UNAVAILABLE,
        "Could not load e2ee.js for the social E2EE adapter",
        cause,
      );
    }

    throw new SocialE2EEError(
      ERROR_CODES.E2EE_CORE_UNAVAILABLE,
      "e2ee.js is not loaded; include it before social-e2ee-adapter.js",
    );
  }

  /**
   * @param {unknown} value
   * @returns {boolean}
   */
  function isUsableCrypto(value) {
    return Boolean(
      value &&
        typeof value === "object" &&
        value.subtle &&
        typeof value.getRandomValues === "function",
    );
  }

  /**
   * Return the platform WebCrypto object. e2ee.js reads `globalThis.crypto`, so
   * the adapter must use the same object; if globalThis.crypto is absent and
   * the caller supplied an implementation, install it first.
   *
   * @param {unknown} [cryptoApi]
   * @returns {Crypto}
   */
  function resolveCrypto(cryptoApi) {
    const globalCrypto = root && root.crypto;
    if (isUsableCrypto(globalCrypto)) return /** @type {Crypto} */ (globalCrypto);

    if (isUsableCrypto(cryptoApi)) {
      if (root) {
        try {
          Object.defineProperty(root, "crypto", {
            value: cryptoApi,
            configurable: true,
            writable: true,
          });
        } catch (cause) {
          throw new SocialE2EEError(
            ERROR_CODES.CRYPTO_UNAVAILABLE,
            "Could not install the provided WebCrypto implementation on globalThis.crypto",
            cause,
          );
        }
      }
      if (isUsableCrypto(root && root.crypto)) {
        return /** @type {Crypto} */ (root.crypto);
      }
    }

    throw new SocialE2EEError(
      ERROR_CODES.CRYPTO_UNAVAILABLE,
      "WebCrypto is unavailable. Use a secure context (HTTPS or localhost) with a modern browser, or Node.js 20+.",
    );
  }

  // -------------------------------------------------------------------------
  // Generic helpers
  // -------------------------------------------------------------------------

  /**
   * @param {unknown} value
   * @param {string} name
   * @returns {Record<string, any>}
   */
  function requireOptions(value, name) {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new SocialE2EEError(ERROR_CODES.INVALID_ARGUMENT, `${name} must be an options object`);
    }
    return /** @type {Record<string, any>} */ (value);
  }

  /**
   * @param {unknown} value
   * @param {string} name
   * @param {number} [max]
   * @returns {string}
   */
  function requireId(value, name, max) {
    if (typeof value !== "string") {
      throw new SocialE2EEError(ERROR_CODES.INVALID_ARGUMENT, `${name} must be a string`);
    }
    const trimmed = value.trim();
    if (!trimmed) {
      throw new SocialE2EEError(ERROR_CODES.INVALID_ARGUMENT, `${name} must not be empty`);
    }
    if (trimmed.length > (max || 256)) {
      throw new SocialE2EEError(ERROR_CODES.INVALID_ARGUMENT, `${name} is too long`);
    }
    return trimmed;
  }

  /**
   * @param {unknown} value
   * @param {unknown} [fallback]
   * @returns {unknown}
   */
  function firstDefined(value, fallback) {
    if (value !== undefined && value !== null) return value;
    if (fallback !== undefined && fallback !== null) return fallback;
    return undefined;
  }

  /**
   * @param {unknown} value
   * @param {string} code
   * @param {string} [label]
   * @returns {string} 64 uppercase hex characters.
   */
  function flattenFingerprint(value, code, label) {
    if (typeof value !== "string") {
      throw new SocialE2EEError(code, `${label || "fingerprint"} must be a string`);
    }
    const flat = value.replace(/[^0-9a-f]/gi, "").toUpperCase();
    if (flat.length !== 64) {
      throw new SocialE2EEError(code, `${label || "fingerprint"} must be a 32-byte SHA-256 digest`);
    }
    return flat;
  }

  /**
   * @param {unknown} value
   * @param {string} code
   * @param {string} [label]
   * @returns {string} 16 uppercase hex characters.
   */
  function flattenKeyId(value, code, label) {
    if (typeof value !== "string") {
      throw new SocialE2EEError(code, `${label || "keyId"} must be a string`);
    }
    const flat = value.replace(/[^0-9a-f]/gi, "").toUpperCase();
    if (flat.length !== 16) {
      throw new SocialE2EEError(code, `${label || "keyId"} must be a 16-hex-character key id`);
    }
    return flat;
  }

  /**
   * @param {Uint8Array} bytes
   * @returns {string}
   */
  function toHexLower(bytes) {
    let result = "";
    for (const byte of bytes) result += byte.toString(16).padStart(2, "0");
    return result;
  }

  /**
   * @param {unknown} value
   * @returns {number}
   */
  function normalizeCreatedAt(value) {
    if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
      return Math.floor(value);
    }
    return 0;
  }

  /**
   * Re-throw e2ee errors untouched (they already have a stable code) and turn
   * anything unexpected into a stable adapter error. Never includes values.
   *
   * @param {unknown} cause
   * @param {string} fallbackCode
   * @param {string} fallbackMessage
   * @returns {Error}
   */
  function translateError(cause, fallbackCode, fallbackMessage) {
    if (cause instanceof SocialE2EEError) return cause;
    if (
      cause &&
      typeof cause === "object" &&
      cause.name === "E2EEError" &&
      typeof (/** @type {any} */ (cause).code) === "string"
    ) {
      return /** @type {Error} */ (cause);
    }
    return new SocialE2EEError(fallbackCode || ERROR_CODES.CRYPTO_FAILED, fallbackMessage, cause);
  }

  // -------------------------------------------------------------------------
  // Deterministic JSON
  // -------------------------------------------------------------------------

  /**
   * Deterministic JSON: object keys are sorted recursively. This matches the
   * canonicalization used internally by e2ee.js for signatures/fingerprints.
   * Cycles, `undefined`, functions, symbols, and non-finite numbers are
   * rejected with INVALID_ARGUMENT.
   *
   * @param {unknown} value
   * @returns {string}
   */
  function canonicalJson(value) {
    /** @type {Set<object>} */
    const stack = new Set();

    /**
     * @param {unknown} node
     * @returns {string}
     */
    function encode(node) {
      if (node === null) return "null";
      const type = typeof node;

      if (type === "number") {
        if (!Number.isFinite(node)) {
          throw new SocialE2EEError(ERROR_CODES.INVALID_ARGUMENT, "Value is not JSON-serializable");
        }
        return JSON.stringify(node);
      }
      if (type === "string" || type === "boolean") return JSON.stringify(node);

      if (type !== "object") {
        throw new SocialE2EEError(ERROR_CODES.INVALID_ARGUMENT, "Value is not JSON-serializable");
      }

      const object = /** @type {object} */ (node);
      if (stack.has(object)) {
        throw new SocialE2EEError(ERROR_CODES.INVALID_ARGUMENT, "Value contains a cycle");
      }
      stack.add(object);
      try {
        if (Array.isArray(object)) {
          const parts = [];
          for (const item of object) parts.push(encode(item));
          return `[${parts.join(",")}]`;
        }
        const source = /** @type {Record<string, unknown>} */ (object);
        const keys = Object.keys(source).sort();
        const parts = [];
        for (const key of keys) {
          const child = source[key];
          if (child === undefined) {
            throw new SocialE2EEError(ERROR_CODES.INVALID_ARGUMENT, "Value is not JSON-serializable");
          }
          parts.push(`${JSON.stringify(key)}:${encode(child)}`);
        }
        return `{${parts.join(",")}}`;
      } finally {
        stack.delete(object);
      }
    }

    return encode(value);
  }

  // -------------------------------------------------------------------------
  // Identity lifecycle
  // -------------------------------------------------------------------------

  /**
   * Create a fresh E2EE identity (ECDH + ECDSA P-256). Private CryptoKey
   * handles stay in the returned object.
   *
   * @returns {Promise<object>}
   */
  async function createIdentity() {
    resolveCrypto();
    const core = getCore();
    try {
      return await core.createIdentity();
    } catch (cause) {
      throw translateError(cause, ERROR_CODES.CRYPTO_FAILED, "Could not create an E2EE identity");
    }
  }

  /**
   * @param {unknown} jwk
   * @param {string} field
   * @returns {{kty: "EC", crv: "P-256", x: string, y: string}}
   */
  function normalizePublicJwk(jwk, field) {
    if (!jwk || typeof jwk !== "object" || Array.isArray(jwk)) {
      throw new SocialE2EEError(ERROR_CODES.INVALID_IDENTITY, `${field} must be a JWK object`);
    }
    const value = /** @type {Record<string, any>} */ (jwk);
    if (value.d !== undefined) {
      throw new SocialE2EEError(
        ERROR_CODES.INVALID_IDENTITY,
        `${field} must not contain private key material`,
      );
    }
    if (value.kty !== "EC" || value.crv !== "P-256") {
      throw new SocialE2EEError(ERROR_CODES.INVALID_IDENTITY, `${field} must be an EC P-256 public key`);
    }
    if (
      typeof value.x !== "string" ||
      typeof value.y !== "string" ||
      !value.x ||
      !value.y ||
      !/^[A-Za-z0-9_-]+$/.test(value.x) ||
      !/^[A-Za-z0-9_-]+$/.test(value.y)
    ) {
      throw new SocialE2EEError(
        ERROR_CODES.INVALID_IDENTITY,
        `${field} has invalid public key coordinates`,
      );
    }
    return { kty: "EC", crv: "P-256", x: value.x, y: value.y };
  }

  /**
   * @param {unknown} jwk
   * @param {string} field
   * @returns {{kty: "EC", crv: "P-256", x: string, y: string, d: string}}
   */
  function normalizePrivateJwk(jwk, field) {
    if (!jwk || typeof jwk !== "object" || Array.isArray(jwk)) {
      throw new SocialE2EEError(ERROR_CODES.INVALID_IDENTITY, `${field} must be a JWK object`);
    }
    const value = /** @type {Record<string, any>} */ (jwk);
    if (value.kty !== "EC" || value.crv !== "P-256") {
      throw new SocialE2EEError(ERROR_CODES.INVALID_IDENTITY, `${field} must be an EC P-256 private key`);
    }
    if (
      typeof value.x !== "string" ||
      typeof value.y !== "string" ||
      typeof value.d !== "string" ||
      !value.x ||
      !value.y ||
      !value.d ||
      !/^[A-Za-z0-9_-]+$/.test(value.x) ||
      !/^[A-Za-z0-9_-]+$/.test(value.y) ||
      !/^[A-Za-z0-9_-]+$/.test(value.d)
    ) {
      throw new SocialE2EEError(ERROR_CODES.INVALID_IDENTITY, `${field} has invalid private key fields`);
    }
    return { kty: "EC", crv: "P-256", x: value.x, y: value.y, d: value.d };
  }

  /**
   * Shareable public half of an identity. Synchronous and safe to put in a
   * profile document: only `kty`, `crv`, `x`, `y` are included.
   *
   * Use verifyPublicBundle() on the receiving side (or before encrypting) to
   * prove that the fingerprint/keyId actually match the keys.
   *
   * @param {object} identity
   * @returns {object}
   */
  function publicBundle(identity) {
    const core = getCore();
    let bundle;
    try {
      bundle = core.exportIdentityPublic(identity);
    } catch (cause) {
      throw translateError(cause, ERROR_CODES.INVALID_IDENTITY, "Identity is not usable for a public bundle");
    }

    const flat = flattenFingerprint(bundle.fingerprint, ERROR_CODES.IDENTITY_MISMATCH, "identity fingerprint");
    const keyId = flat.slice(0, 16);
    if (flattenKeyId(bundle.keyId, ERROR_CODES.IDENTITY_MISMATCH, "identity keyId") !== keyId) {
      throw new SocialE2EEError(
        ERROR_CODES.IDENTITY_MISMATCH,
        "Identity key id does not match its fingerprint",
      );
    }

    return {
      version: bundle.version,
      format: bundle.format,
      algorithm: bundle.algorithm,
      createdAt: bundle.createdAt,
      keyId,
      fingerprint: bundle.fingerprint,
      ecdh: normalizePublicJwk(bundle.ecdh, "identity.ecdh"),
      ecdsa: normalizePublicJwk(bundle.ecdsa, "identity.ecdsa"),
    };
  }

  /**
   * Recompute a public bundle's fingerprint and, when the bundle carries
   * `fingerprint` / `keyId` metadata, verify that metadata.
   *
   * @param {object} bundle
   * @returns {Promise<{fingerprint: string, keyId: string}>}
   */
  async function verifyPublicBundle(bundle) {
    const core = getCore();
    resolveCrypto();

    if (!bundle || typeof bundle !== "object" || Array.isArray(bundle)) {
      throw new SocialE2EEError(ERROR_CODES.INVALID_PUBLIC_BUNDLE, "Public bundle must be an object");
    }

    if (bundle.version !== undefined && bundle.version !== core.VERSION) {
      throw new SocialE2EEError(
        ERROR_CODES.UNSUPPORTED_VERSION,
        `Unsupported public bundle version: ${String(bundle.version)}`,
      );
    }
    if (bundle.format !== undefined && bundle.format !== core.FORMAT) {
      throw new SocialE2EEError(ERROR_CODES.INVALID_PUBLIC_BUNDLE, "Unsupported public bundle format");
    }
    if (bundle.algorithm !== undefined && bundle.algorithm !== core.ALGORITHMS.identity) {
      throw new SocialE2EEError(ERROR_CODES.INVALID_PUBLIC_BUNDLE, "Unsupported public bundle algorithm");
    }

    let computed;
    try {
      computed = await core.fingerprintFromPublic(bundle);
    } catch (cause) {
      throw new SocialE2EEError(
        ERROR_CODES.INVALID_PUBLIC_BUNDLE,
        "Public bundle keys are invalid",
        cause,
      );
    }
    const flat = flattenFingerprint(computed, ERROR_CODES.INVALID_PUBLIC_BUNDLE, "computed fingerprint");
    const keyId = flat.slice(0, 16);

    if (bundle.fingerprint !== undefined) {
      let supplied;
      try {
        supplied = flattenFingerprint(bundle.fingerprint, ERROR_CODES.INVALID_PUBLIC_BUNDLE);
      } catch (cause) {
        throw translateError(cause, ERROR_CODES.INVALID_PUBLIC_BUNDLE, "Public bundle fingerprint is invalid");
      }
      if (supplied !== flat) {
        throw new SocialE2EEError(
          ERROR_CODES.PUBLIC_BUNDLE_MISMATCH,
          "Public bundle fingerprint does not match its keys",
        );
      }
    }

    if (bundle.keyId !== undefined) {
      let suppliedKeyId;
      try {
        suppliedKeyId = flattenKeyId(bundle.keyId, ERROR_CODES.INVALID_PUBLIC_BUNDLE);
      } catch (cause) {
        throw translateError(cause, ERROR_CODES.INVALID_PUBLIC_BUNDLE, "Public bundle key id is invalid");
      }
      if (suppliedKeyId !== keyId) {
        throw new SocialE2EEError(
          ERROR_CODES.PUBLIC_BUNDLE_MISMATCH,
          "Public bundle key id does not match its keys",
        );
      }
    }

    return { fingerprint: computed, keyId };
  }

  /**
   * Stable safety number for an identity or public bundle. This is e2ee.js's
   * SHA-256 fingerprint, rendered as 16 groups of four uppercase hex chars.
   *
   * @param {object} identityOrPublicBundle
   * @returns {Promise<string>}
   */
  async function safetyNumber(identityOrPublicBundle) {
    const core = getCore();
    resolveCrypto();
    try {
      return await core.safetyNumber(identityOrPublicBundle);
    } catch (cause) {
      throw translateError(cause, ERROR_CODES.INVALID_PUBLIC_BUNDLE, "Could not compute the safety number");
    }
  }

  /**
   * Export the secret half of an identity as JWK text. The result contains
   * private key material: encrypt it / keep it local and never share it.
   *
   * @param {object} identity
   * @returns {Promise<object>}
   */
  async function exportIdentityPrivate(identity) {
    const core = getCore();
    const cryptoObject = resolveCrypto();

    let bundle;
    try {
      bundle = core.exportIdentityPublic(identity);
    } catch (cause) {
      throw translateError(cause, ERROR_CODES.INVALID_IDENTITY, "Identity is not exportable");
    }

    let computed;
    try {
      computed = await core.fingerprintFromPublic(bundle);
    } catch (cause) {
      throw translateError(cause, ERROR_CODES.INVALID_IDENTITY, "Could not verify the identity");
    }
    const flat = flattenFingerprint(computed, ERROR_CODES.IDENTITY_MISMATCH, "identity fingerprint");
    if (flattenFingerprint(bundle.fingerprint, ERROR_CODES.IDENTITY_MISMATCH, "identity fingerprint") !== flat) {
      throw new SocialE2EEError(
        ERROR_CODES.IDENTITY_MISMATCH,
        "Identity fingerprint does not match its public keys",
      );
    }
    const keyId = flat.slice(0, 16);
    if (flattenKeyId(bundle.keyId, ERROR_CODES.IDENTITY_MISMATCH, "identity keyId") !== keyId) {
      throw new SocialE2EEError(
        ERROR_CODES.IDENTITY_MISMATCH,
        "Identity key id does not match its public keys",
      );
    }

    let ecdhPrivateJwk;
    let ecdsaPrivateJwk;
    try {
      [ecdhPrivateJwk, ecdsaPrivateJwk] = await Promise.all([
        cryptoObject.subtle.exportKey("jwk", identity.ecdh.privateKey),
        cryptoObject.subtle.exportKey("jwk", identity.ecdsa.privateKey),
      ]);
    } catch (cause) {
      throw new SocialE2EEError(
        ERROR_CODES.IDENTITY_NOT_EXPORTABLE,
        "Identity private keys are not extractable; create the identity with InfinityE2EE.createIdentity()",
        cause,
      );
    }

    const ecdhPrivate = normalizePrivateJwk(ecdhPrivateJwk, "identity.ecdh.privateJwk");
    const ecdsaPrivate = normalizePrivateJwk(ecdsaPrivateJwk, "identity.ecdsa.privateJwk");
    const ecdhPublic = normalizePublicJwk(bundle.ecdh, "identity.ecdh");
    const ecdsaPublic = normalizePublicJwk(bundle.ecdsa, "identity.ecdsa");

    if (
      ecdhPrivate.x !== ecdhPublic.x ||
      ecdhPrivate.y !== ecdhPublic.y ||
      ecdsaPrivate.x !== ecdsaPublic.x ||
      ecdsaPrivate.y !== ecdsaPublic.y
    ) {
      throw new SocialE2EEError(
        ERROR_CODES.IDENTITY_MISMATCH,
        "Identity private keys do not match its public keys",
      );
    }

    return {
      v: VERSION,
      type: IDENTITY_EXPORT_TYPE,
      format: core.FORMAT,
      algorithm: core.ALGORITHMS.identity,
      createdAt: normalizeCreatedAt(bundle.createdAt),
      keyId,
      fingerprint: computed,
      ecdh: { privateJwk: ecdhPrivate, publicJwk: ecdhPublic },
      ecdsa: { privateJwk: ecdsaPrivate, publicJwk: ecdsaPublic },
    };
  }

  /**
   * Export the secret half as deterministic JSON text.
   * @param {object} identity
   * @returns {Promise<string>}
   */
  async function exportIdentityJson(identity) {
    return canonicalJson(await exportIdentityPrivate(identity));
  }

  /**
   * Import an identity previously produced by exportIdentityPrivate() or
   * exportIdentityJson(). Accepts an object or a JSON string.
   *
   * @param {object | string} data
   * @returns {Promise<object>}
   */
  async function importIdentityPrivate(data) {
    const core = getCore();
    const cryptoObject = resolveCrypto();

    let source = data;
    if (typeof source === "string") {
      if (!source || source.length > MAX_IDENTITY_JSON_CHARS) {
        throw new SocialE2EEError(ERROR_CODES.INVALID_IDENTITY, "Identity JSON is empty or too large");
      }
      try {
        source = JSON.parse(source);
      } catch (cause) {
        throw new SocialE2EEError(ERROR_CODES.INVALID_IDENTITY, "Identity JSON is malformed", cause);
      }
    }
    if (!source || typeof source !== "object" || Array.isArray(source)) {
      throw new SocialE2EEError(ERROR_CODES.INVALID_IDENTITY, "Identity data must be an object");
    }
    const value = /** @type {Record<string, any>} */ (source);

    if (value.v !== undefined && value.v !== VERSION) {
      throw new SocialE2EEError(
        ERROR_CODES.UNSUPPORTED_VERSION,
        `Unsupported identity export version: ${String(value.v)}`,
      );
    }
    if (value.type !== undefined && value.type !== IDENTITY_EXPORT_TYPE) {
      throw new SocialE2EEError(ERROR_CODES.INVALID_IDENTITY, "Unsupported identity export type");
    }
    if (value.format !== undefined && value.format !== core.FORMAT) {
      throw new SocialE2EEError(ERROR_CODES.INVALID_IDENTITY, "Unsupported identity export format");
    }
    if (value.algorithm !== undefined && value.algorithm !== core.ALGORITHMS.identity) {
      throw new SocialE2EEError(ERROR_CODES.INVALID_IDENTITY, "Unsupported identity algorithm");
    }
    if (!value.ecdh || typeof value.ecdh !== "object" || !value.ecdsa || typeof value.ecdsa !== "object") {
      throw new SocialE2EEError(ERROR_CODES.INVALID_IDENTITY, "Identity export is missing key pairs");
    }

    const ecdhPrivate = normalizePrivateJwk(value.ecdh.privateJwk, "identity.ecdh.privateJwk");
    const ecdsaPrivate = normalizePrivateJwk(value.ecdsa.privateJwk, "identity.ecdsa.privateJwk");
    const ecdhPublic = normalizePublicJwk(value.ecdh.publicJwk, "identity.ecdh.publicJwk");
    const ecdsaPublic = normalizePublicJwk(value.ecdsa.publicJwk, "identity.ecdsa.publicJwk");

    /**
     * @param {{kty: string, crv: string, x: string, y: string, d: string}} privateJwk
     * @param {{kty: string, crv: string, x: string, y: string}} expectedPublic
     * @param {string} algorithm
     * @param {KeyUsage[]} privateUsages
     * @param {KeyUsage[]} publicUsages
     * @param {string} label
     * @returns {Promise<{privateKey: CryptoKey, publicKey: CryptoKey, publicJwk: object}>}
     */
    async function importPair(privateJwk, expectedPublic, algorithm, privateUsages, publicUsages, label) {
      let privateKey;
      try {
        privateKey = await cryptoObject.subtle.importKey(
          "jwk",
          privateJwk,
          { name: algorithm, namedCurve: "P-256" },
          true,
          privateUsages,
        );
      } catch (cause) {
        throw new SocialE2EEError(
          ERROR_CODES.INVALID_IDENTITY,
          `${label} private key is invalid`,
          cause,
        );
      }

      let exported;
      try {
        exported = await cryptoObject.subtle.exportKey("jwk", privateKey);
      } catch (cause) {
        throw new SocialE2EEError(
          ERROR_CODES.CRYPTO_FAILED,
          `Could not derive the ${label} public key`,
          cause,
        );
      }
      const derivedPublic = normalizePublicJwk(
        { kty: exported.kty, crv: exported.crv, x: exported.x, y: exported.y },
        `${label}.derivedPublicJwk`,
      );
      if (derivedPublic.x !== expectedPublic.x || derivedPublic.y !== expectedPublic.y) {
        throw new SocialE2EEError(
          ERROR_CODES.IDENTITY_MISMATCH,
          `${label} private key does not match the exported public key`,
        );
      }

      let publicKey;
      try {
        publicKey = await cryptoObject.subtle.importKey(
          "jwk",
          expectedPublic,
          { name: algorithm, namedCurve: "P-256" },
          false,
          publicUsages,
        );
      } catch (cause) {
        throw new SocialE2EEError(
          ERROR_CODES.INVALID_IDENTITY,
          `${label} public key is invalid`,
          cause,
        );
      }

      return { privateKey, publicKey, publicJwk: expectedPublic };
    }

    const ecdh = await importPair(
      ecdhPrivate,
      ecdhPublic,
      "ECDH",
      ["deriveKey", "deriveBits"],
      [],
      "identity.ecdh",
    );
    const ecdsa = await importPair(
      ecdsaPrivate,
      ecdsaPublic,
      "ECDSA",
      ["sign"],
      ["verify"],
      "identity.ecdsa",
    );

    const publicPair = { ecdh: ecdh.publicJwk, ecdsa: ecdsa.publicJwk };
    let computed;
    try {
      computed = await core.fingerprintFromPublic(publicPair);
    } catch (cause) {
      throw translateError(cause, ERROR_CODES.INVALID_IDENTITY, "Could not verify the imported identity");
    }
    const flat = flattenFingerprint(computed, ERROR_CODES.INVALID_IDENTITY, "computed fingerprint");
    const keyId = flat.slice(0, 16);

    let suppliedFingerprint;
    try {
      suppliedFingerprint = flattenFingerprint(
        value.fingerprint,
        ERROR_CODES.INVALID_IDENTITY,
        "identity.fingerprint",
      );
    } catch (cause) {
      throw translateError(cause, ERROR_CODES.INVALID_IDENTITY, "Identity fingerprint is invalid");
    }
    if (suppliedFingerprint !== flat) {
      throw new SocialE2EEError(
        ERROR_CODES.IDENTITY_MISMATCH,
        "Identity fingerprint does not match its public keys",
      );
    }

    let suppliedKeyId;
    try {
      suppliedKeyId = flattenKeyId(value.keyId, ERROR_CODES.INVALID_IDENTITY, "identity.keyId");
    } catch (cause) {
      throw translateError(cause, ERROR_CODES.INVALID_IDENTITY, "Identity key id is invalid");
    }
    if (suppliedKeyId !== keyId) {
      throw new SocialE2EEError(
        ERROR_CODES.IDENTITY_MISMATCH,
        "Identity key id does not match its public keys",
      );
    }

    return {
      version: VERSION,
      format: core.FORMAT,
      algorithm: core.ALGORITHMS.identity,
      createdAt: normalizeCreatedAt(value.createdAt),
      keyId,
      fingerprint: computed,
      ecdh,
      ecdsa,
    };
  }

  // -------------------------------------------------------------------------
  // Local identity storage
  // -------------------------------------------------------------------------

  /**
   * @param {string} value
   * @returns {string}
   */
  function requireStorageKey(value) {
    if (typeof value !== "string" || !value) {
      throw new SocialE2EEError(ERROR_CODES.INVALID_ARGUMENT, "storage key must be a non-empty string");
    }
    return value;
  }

  /**
   * Resolve the storage argument accepted by ensureIdentity():
   *
   *   ensureIdentity("identity.key", cryptoApi)          -> globalThis.localStorage
   *   ensureIdentity(memoryStorage, cryptoApi)           -> storage object
   *   ensureIdentity({ storage, key }, cryptoApi)        -> descriptor
   *   ensureIdentity(undefined, cryptoApi)               -> ephemeral identity
   *
   * @param {unknown} storageKey
   * @returns {{storage: {getItem: Function, setItem: Function}, key: string} | null}
   */
  function resolveStorage(storageKey) {
    if (storageKey === undefined || storageKey === null) return null;

    if (typeof storageKey === "string") {
      const key = requireStorageKey(storageKey);
      let storage;
      try {
        storage = root && root.localStorage;
      } catch (cause) {
        storage = null;
      }
      if (
        !storage ||
        typeof storage.getItem !== "function" ||
        typeof storage.setItem !== "function"
      ) {
        throw new SocialE2EEError(
          ERROR_CODES.STORAGE_UNAVAILABLE,
          "localStorage is unavailable; pass a storage object to ensureIdentity()",
        );
      }
      return { storage, key };
    }

    if (typeof storageKey === "object" && !Array.isArray(storageKey)) {
      const descriptor = /** @type {Record<string, any>} */ (storageKey);
      if (
        descriptor.storage &&
        typeof descriptor.storage.getItem === "function" &&
        typeof descriptor.storage.setItem === "function"
      ) {
        const descriptorKey = firstDefined(descriptor.key, descriptor.storageKey);
        return {
          storage: descriptor.storage,
          key: requireStorageKey(
            typeof descriptorKey === "string" ? descriptorKey : DEFAULT_STORAGE_KEY,
          ),
        };
      }
      if (typeof descriptor.getItem === "function" && typeof descriptor.setItem === "function") {
        const key = firstDefined(descriptor.key, descriptor.storageKey);
        return {
          storage: descriptor,
          key: requireStorageKey(typeof key === "string" ? key : DEFAULT_STORAGE_KEY),
        };
      }
    }

    throw new SocialE2EEError(
      ERROR_CODES.INVALID_ARGUMENT,
      "storageKey must be a string, a storage object, or undefined",
    );
  }

  /**
   * Load an identity from storage, creating and saving one if the slot is
   * empty. Existing corrupt data is never overwritten silently: callers get
   * IDENTITY_STORAGE_CORRUPT and can decide how to recover.
   *
   * @param {string | object} [storageKey]
   * @param {Crypto} [cryptoApi]
   * @returns {Promise<object>}
   */
  async function ensureIdentity(storageKey, cryptoApi) {
    resolveCrypto(cryptoApi);
    const ref = resolveStorage(storageKey);
    if (!ref) return createIdentity();

    let locks = ensureLocks.get(ref.storage);
    if (!locks) {
      locks = new Map();
      ensureLocks.set(ref.storage, locks);
    }
    const active = locks.get(ref.key);
    if (active) return active;

    const task = (async () => {
      let raw;
      try {
        raw = await Promise.resolve(ref.storage.getItem(ref.key));
      } catch (cause) {
        throw new SocialE2EEError(
          ERROR_CODES.STORAGE_FAILED,
          "Could not read the E2EE identity from storage",
          cause,
        );
      }

      if (raw === null || raw === undefined || raw === "") {
        const identity = await createIdentity();
        let json;
        try {
          json = await exportIdentityJson(identity);
        } catch (cause) {
          throw translateError(cause, ERROR_CODES.STORAGE_FAILED, "Could not serialize the E2EE identity");
        }
        try {
          await Promise.resolve(ref.storage.setItem(ref.key, json));
        } catch (cause) {
          throw new SocialE2EEError(
            ERROR_CODES.STORAGE_FAILED,
            "Could not save the E2EE identity to storage",
            cause,
          );
        }
        return identity;
      }

      try {
        return await importIdentityPrivate(raw);
      } catch (cause) {
        if (
          cause instanceof SocialE2EEError &&
          (cause.code === ERROR_CODES.E2EE_CORE_UNAVAILABLE ||
            cause.code === ERROR_CODES.CRYPTO_UNAVAILABLE ||
            cause.code === ERROR_CODES.CRYPTO_FAILED)
        ) {
          throw cause;
        }
        throw new SocialE2EEError(
          ERROR_CODES.IDENTITY_STORAGE_CORRUPT,
          "Stored E2EE identity is invalid; refusing to overwrite it",
          cause,
        );
      }
    })();

    locks.set(ref.key, task);
    try {
      return await task;
    } finally {
      locks.delete(ref.key);
    }
  }

  // -------------------------------------------------------------------------
  // Direct messages
  // -------------------------------------------------------------------------

  /**
   * Encrypt a direct text message for one recipient.
   *
   * @param {{
   *   identity?: object,
   *   senderIdentity?: object,
   *   recipientPublic: object,
   *   from: string,
   *   to: string,
   *   text: string
   * }} options
   * @returns {Promise<object>} Direct envelope from e2ee.js.
   */
  async function encryptDirectText(options) {
    const value = requireOptions(options, "options");
    const identity = firstDefined(value.identity, value.senderIdentity);
    if (!identity) {
      throw new SocialE2EEError(ERROR_CODES.INVALID_ARGUMENT, "identity is required");
    }
    if (!value.recipientPublic) {
      throw new SocialE2EEError(ERROR_CODES.INVALID_ARGUMENT, "recipientPublic is required");
    }

    await verifyPublicBundle(value.recipientPublic);
    const core = getCore();
    try {
      return await core.encryptDirect({
        senderIdentity: identity,
        recipientPublic: value.recipientPublic,
        from: value.from,
        to: value.to,
        text: value.text,
      });
    } catch (cause) {
      throw translateError(cause, ERROR_CODES.CRYPTO_FAILED, "Could not encrypt the direct message");
    }
  }

  /**
   * Verify and decrypt a direct envelope, optionally pinning both user ids and
   * the sender's public bundle.
   *
   * `envelope.to` is a user id signed by the sender, but e2ee.js cannot compare
   * it to a local identity (identities contain keys only). Pass `expectedTo`
   * with the local user id to enforce recipient identity.
   *
   * @param {{
   *   identity: object,
   *   envelope: object,
   *   senderPublic?: object,
   *   expectedFrom?: string,
   *   expectedTo?: string,
   *   from?: string,
   *   to?: string
   * }} options
   * @returns {Promise<{
   *   text: string,
   *   from: string,
   *   to: string,
   *   timestamp: number,
   *   keyId: string,
   *   senderFingerprint: string,
   *   senderKeyId: string
   * }>}
   */
  async function decryptDirectText(options) {
    const value = requireOptions(options, "options");
    if (!value.identity) {
      throw new SocialE2EEError(ERROR_CODES.INVALID_ARGUMENT, "identity is required");
    }
    if (!value.envelope || typeof value.envelope !== "object" || Array.isArray(value.envelope)) {
      throw new SocialE2EEError(ERROR_CODES.INVALID_ENVELOPE, "Envelope must be an object");
    }
    const envelope = /** @type {Record<string, any>} */ (value.envelope);
    const core = getCore();
    if (envelope.v !== undefined && envelope.v !== core.VERSION) {
      throw new SocialE2EEError(
        ERROR_CODES.UNSUPPORTED_VERSION,
        `Unsupported envelope version: ${String(envelope.v)}`,
      );
    }
    if (envelope.type !== undefined && envelope.type !== "direct") {
      throw new SocialE2EEError(ERROR_CODES.INVALID_ENVELOPE, 'Expected a "direct" envelope');
    }

    const expectedFrom = firstDefined(value.expectedFrom, value.from);
    if (expectedFrom !== undefined) {
      const wanted = requireId(expectedFrom, "expectedFrom");
      if (envelope.from !== wanted) {
        throw new SocialE2EEError(
          ERROR_CODES.SENDER_MISMATCH,
          "Message sender does not match the expected sender",
        );
      }
    }
    const expectedTo = firstDefined(value.expectedTo, value.to);
    if (expectedTo !== undefined) {
      const wanted = requireId(expectedTo, "expectedTo");
      if (envelope.to !== wanted) {
        throw new SocialE2EEError(
          ERROR_CODES.RECIPIENT_MISMATCH,
          "Message recipient does not match the local recipient",
        );
      }
    }

    if (value.senderPublic !== undefined && value.senderPublic !== null) {
      await verifyPublicBundle(value.senderPublic);
    }

    resolveCrypto();
    let text;
    try {
      text = await core.decryptDirect({
        identity: value.identity,
        envelope,
        senderPublic: value.senderPublic,
      });
    } catch (cause) {
      throw translateError(cause, ERROR_CODES.AUTH_FAILED, "Could not decrypt the direct message");
    }

    const sender = envelope.sender || {};
    return {
      text,
      from: envelope.from,
      to: envelope.to,
      timestamp: envelope.ts,
      keyId: envelope.keyId,
      senderFingerprint: sender.fingerprint,
      senderKeyId: sender.keyId,
    };
  }

  // -------------------------------------------------------------------------
  // Room / group keys
  // -------------------------------------------------------------------------

  /**
   * @param {string} roomId
   * @returns {Promise<string>} 32 lowercase hex chars.
   */
  async function roomTag(roomId) {
    const cryptoObject = resolveCrypto();
    let digest;
    try {
      digest = await cryptoObject.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(`${ROOM_KEY_INFO}\n${roomId}`),
      );
    } catch (cause) {
      throw new SocialE2EEError(ERROR_CODES.CRYPTO_FAILED, "Could not compute the room key id", cause);
    }
    return toHexLower(new Uint8Array(digest).subarray(0, 16));
  }

  /**
   * Create a random 256-bit AES key for a room. The returned `key` is secret;
   * only share wrapRoomKeyFor() output with members.
   *
   * @param {string} roomId
   * @returns {Promise<{v: number, type: string, format: string, roomId: string, keyId: string, key: string, createdAt: number}>}
   */
  async function createRoomKey(roomId) {
    const id = requireId(roomId, "roomId");
    resolveCrypto();
    const core = getCore();

    let groupKey;
    try {
      groupKey = core.createGroupKey();
    } catch (cause) {
      throw translateError(cause, ERROR_CODES.CRYPTO_FAILED, "Could not create a room key");
    }
    if (
      !groupKey ||
      typeof groupKey.keyId !== "string" ||
      !/^gk_[0-9a-f]{16}$/.test(groupKey.keyId) ||
      typeof groupKey.key !== "string"
    ) {
      throw new SocialE2EEError(ERROR_CODES.CRYPTO_FAILED, "Unexpected group key format");
    }

    let keyBytes;
    try {
      keyBytes = core.base64ToBytes(groupKey.key, "groupKey.key");
    } catch (cause) {
      throw new SocialE2EEError(ERROR_CODES.CRYPTO_FAILED, "Unexpected group key format", cause);
    }
    if (keyBytes.length !== 32) {
      throw new SocialE2EEError(ERROR_CODES.CRYPTO_FAILED, "Unexpected group key length");
    }

    const tag = await roomTag(id);
    return {
      v: VERSION,
      type: ROOM_KEY_TYPE,
      format: core.FORMAT,
      roomId: id,
      keyId: `rk_${tag}_${groupKey.keyId.slice(3)}`,
      key: core.bytesToBase64(keyBytes),
      createdAt: Date.now(),
    };
  }

  /**
   * Validate and normalize a room key. The key id commits to the room id, so a
   * relabeled room key fails with ROOM_MISMATCH.
   *
   * @param {unknown} roomKey
   * @param {unknown} [expectedRoomId]
   * @returns {Promise<{v: number, type: string, format: string, roomId: string, keyId: string, key: string, createdAt: number}>}
   */
  async function normalizeRoomKey(roomKey, expectedRoomId) {
    if (!roomKey || typeof roomKey !== "object" || Array.isArray(roomKey)) {
      throw new SocialE2EEError(ERROR_CODES.INVALID_ROOM_KEY, "roomKey must be a room key object");
    }
    const value = /** @type {Record<string, any>} */ (roomKey);
    if (value.v !== undefined && value.v !== VERSION) {
      throw new SocialE2EEError(
        ERROR_CODES.UNSUPPORTED_VERSION,
        `Unsupported room key version: ${String(value.v)}`,
      );
    }
    if (value.version !== undefined && value.version !== VERSION) {
      throw new SocialE2EEError(
        ERROR_CODES.UNSUPPORTED_VERSION,
        `Unsupported room key version: ${String(value.version)}`,
      );
    }
    if (value.type !== undefined && value.type !== ROOM_KEY_TYPE) {
      throw new SocialE2EEError(ERROR_CODES.INVALID_ROOM_KEY, "Unsupported room key type");
    }

    const core = getCore();
    if (value.format !== undefined && value.format !== core.FORMAT) {
      throw new SocialE2EEError(ERROR_CODES.INVALID_ROOM_KEY, "Unsupported room key format");
    }
    const roomId = requireId(value.roomId, "roomKey.roomId");
    if (typeof value.keyId !== "string" || !/^rk_[0-9a-f]{32}_[0-9a-f]{16}$/.test(value.keyId)) {
      throw new SocialE2EEError(ERROR_CODES.INVALID_ROOM_KEY, "roomKey.keyId is invalid");
    }
    const keyId = value.keyId;

    let keyBytes;
    try {
      keyBytes = core.base64ToBytes(value.key, "roomKey.key");
    } catch (cause) {
      throw new SocialE2EEError(ERROR_CODES.INVALID_ROOM_KEY, "roomKey.key must be valid base64", cause);
    }
    if (keyBytes.length !== 32) {
      throw new SocialE2EEError(ERROR_CODES.INVALID_ROOM_KEY, "roomKey.key must be a 32-byte AES-256 key");
    }

    if (expectedRoomId !== undefined && expectedRoomId !== null) {
      const expected = requireId(expectedRoomId, "roomId");
      if (roomId !== expected) {
        throw new SocialE2EEError(ERROR_CODES.ROOM_MISMATCH, "Room key belongs to a different room");
      }
    }

    const tag = await roomTag(roomId);
    if (keyId.slice(3, 35) !== tag) {
      throw new SocialE2EEError(ERROR_CODES.ROOM_MISMATCH, "Room key id does not match the room");
    }

    return {
      v: VERSION,
      type: ROOM_KEY_TYPE,
      format: core.FORMAT,
      roomId,
      keyId,
      key: core.bytesToBase64(keyBytes),
      createdAt: normalizeCreatedAt(value.createdAt),
    };
  }

  /**
   * Wrap a room key for one member's public bundle using e2ee.js
   * wrapGroupKey(). The result is safe to send over the room's transport.
   *
   * @param {{
   *   identity?: object,
   *   senderIdentity?: object,
   *   roomKey: object,
   *   recipientPublic: object,
   *   from: string,
   *   to: string,
   *   roomId?: string
   * }} options
   * @returns {Promise<object>}
   */
  async function wrapRoomKeyFor(options) {
    const value = requireOptions(options, "options");
    const identity = firstDefined(value.identity, value.senderIdentity);
    if (!identity) {
      throw new SocialE2EEError(ERROR_CODES.INVALID_ARGUMENT, "identity is required");
    }
    if (!value.recipientPublic) {
      throw new SocialE2EEError(ERROR_CODES.INVALID_ARGUMENT, "recipientPublic is required");
    }
    const room = await normalizeRoomKey(value.roomKey, value.roomId);
    await verifyPublicBundle(value.recipientPublic);

    const from = requireId(value.from, "from");
    const to = requireId(value.to, "to");
    resolveCrypto();
    const core = getCore();

    let wrapped;
    try {
      wrapped = await core.wrapGroupKey({
        groupKey: {
          version: core.VERSION,
          type: "group-key",
          keyId: room.keyId,
          key: room.key,
        },
        senderIdentity: identity,
        recipientPublic: value.recipientPublic,
        from,
        to,
      });
    } catch (cause) {
      throw translateError(cause, ERROR_CODES.CRYPTO_FAILED, "Could not wrap the room key");
    }

    if (
      !wrapped ||
      typeof wrapped !== "object" ||
      wrapped.type !== "group-key-wrap" ||
      wrapped.groupKeyId !== room.keyId ||
      wrapped.from !== from ||
      wrapped.to !== to
    ) {
      throw new SocialE2EEError(ERROR_CODES.CRYPTO_FAILED, "Unexpected group-key wrap format");
    }

    return {
      v: VERSION,
      type: ROOM_WRAP_TYPE,
      format: core.FORMAT,
      roomId: room.roomId,
      keyId: room.keyId,
      from,
      to,
      ts: wrapped.ts,
      wrap: wrapped,
    };
  }

  /**
   * Unwrap a room key on the member side, verifying the room id, the expected
   * sender/recipient user ids, and (optionally) the trusted sender bundle.
   *
   * @param {{
   *   identity: object,
   *   wrapped: object,
   *   roomId?: string,
   *   expectedRoomId?: string,
   *   senderPublic?: object,
   *   expectedFrom?: string,
   *   expectedTo?: string,
   *   from?: string,
   *   to?: string
   * }} options
   * @returns {Promise<{v: number, type: string, format: string, roomId: string, keyId: string, key: string, createdAt: number}>}
   */
  async function unwrapRoomKey(options) {
    const value = requireOptions(options, "options");
    if (!value.identity) {
      throw new SocialE2EEError(ERROR_CODES.INVALID_ARGUMENT, "identity is required");
    }
    if (!value.wrapped || typeof value.wrapped !== "object" || Array.isArray(value.wrapped)) {
      throw new SocialE2EEError(ERROR_CODES.INVALID_ENVELOPE, "Room key wrapper must be an object");
    }
    const wrapped = /** @type {Record<string, any>} */ (value.wrapped);
    const core = getCore();

    if (wrapped.v !== undefined && wrapped.v !== VERSION) {
      throw new SocialE2EEError(
        ERROR_CODES.UNSUPPORTED_VERSION,
        `Unsupported room key wrapper version: ${String(wrapped.v)}`,
      );
    }
    if (wrapped.type !== ROOM_WRAP_TYPE) {
      throw new SocialE2EEError(ERROR_CODES.INVALID_ENVELOPE, "Expected a room-key-wrap object");
    }
    if (wrapped.format !== undefined && wrapped.format !== core.FORMAT) {
      throw new SocialE2EEError(ERROR_CODES.INVALID_ENVELOPE, "Unsupported room key wrapper format");
    }
    if (!wrapped.wrap || typeof wrapped.wrap !== "object" || Array.isArray(wrapped.wrap)) {
      throw new SocialE2EEError(ERROR_CODES.INVALID_ENVELOPE, "Room key wrapper is missing the wrapped key");
    }
    if (typeof wrapped.roomId !== "string" || !wrapped.roomId) {
      throw new SocialE2EEError(ERROR_CODES.INVALID_ENVELOPE, "Room key wrapper has an invalid room id");
    }
    if (typeof wrapped.keyId !== "string" || !/^rk_[0-9a-f]{32}_[0-9a-f]{16}$/.test(wrapped.keyId)) {
      throw new SocialE2EEError(ERROR_CODES.INVALID_ENVELOPE, "Room key wrapper has an invalid key id");
    }

    const expectedRoom = firstDefined(value.expectedRoomId, value.roomId);
    if (expectedRoom !== undefined && expectedRoom !== null) {
      const wanted = requireId(expectedRoom, "roomId");
      if (wrapped.roomId !== wanted) {
        throw new SocialE2EEError(ERROR_CODES.ROOM_MISMATCH, "Wrapped room key belongs to a different room");
      }
    }

    const inner = /** @type {Record<string, any>} */ (wrapped.wrap);
    if (inner.groupKeyId !== wrapped.keyId) {
      throw new SocialE2EEError(ERROR_CODES.KEY_MISMATCH, "Wrapped key id does not match the wrapper");
    }
    if (wrapped.from !== inner.from || wrapped.to !== inner.to || wrapped.ts !== inner.ts) {
      throw new SocialE2EEError(ERROR_CODES.INVALID_ENVELOPE, "Room key wrapper metadata is inconsistent");
    }

    const expectedFrom = firstDefined(value.expectedFrom, value.from);
    if (expectedFrom !== undefined) {
      const wanted = requireId(expectedFrom, "expectedFrom");
      if (inner.from !== wanted) {
        throw new SocialE2EEError(
          ERROR_CODES.SENDER_MISMATCH,
          "Room key sender does not match the expected sender",
        );
      }
    }
    const expectedTo = firstDefined(value.expectedTo, value.to);
    if (expectedTo !== undefined) {
      const wanted = requireId(expectedTo, "expectedTo");
      if (inner.to !== wanted) {
        throw new SocialE2EEError(
          ERROR_CODES.RECIPIENT_MISMATCH,
          "Room key recipient does not match the local recipient",
        );
      }
    }

    const tag = await roomTag(wrapped.roomId);
    if (wrapped.keyId.slice(3, 35) !== tag) {
      throw new SocialE2EEError(ERROR_CODES.ROOM_MISMATCH, "Room key id does not match the room");
    }

    if (value.senderPublic !== undefined && value.senderPublic !== null) {
      await verifyPublicBundle(value.senderPublic);
    }

    resolveCrypto();
    let groupKey;
    try {
      groupKey = await core.unwrapGroupKey({
        identity: value.identity,
        envelope: inner,
        senderPublic: value.senderPublic,
      });
    } catch (cause) {
      throw translateError(cause, ERROR_CODES.AUTH_FAILED, "Could not unwrap the room key");
    }

    if (!groupKey || groupKey.keyId !== wrapped.keyId) {
      throw new SocialE2EEError(ERROR_CODES.KEY_MISMATCH, "Unwrapped key id does not match the wrapper");
    }

    let keyBytes;
    try {
      keyBytes = core.base64ToBytes(groupKey.key, "unwrappedRoomKey.key");
    } catch (cause) {
      throw new SocialE2EEError(ERROR_CODES.INVALID_ENVELOPE, "Unwrapped room key is malformed", cause);
    }
    if (keyBytes.length !== 32) {
      throw new SocialE2EEError(ERROR_CODES.INVALID_ENVELOPE, "Unwrapped room key has an invalid length");
    }

    return {
      v: VERSION,
      type: ROOM_KEY_TYPE,
      format: core.FORMAT,
      roomId: wrapped.roomId,
      keyId: wrapped.keyId,
      key: core.bytesToBase64(keyBytes),
      createdAt: normalizeCreatedAt(wrapped.ts),
    };
  }

  /**
   * Encrypt a text message for a room. The room id is bound into the AEAD
   * associated data by e2ee.js, and is also checked here against the room key.
   *
   * @param {{roomKey: object, roomId?: string, from: string, text: string}} options
   * @returns {Promise<object>} Group envelope from e2ee.js.
   */
  async function encryptRoomText(options) {
    const value = requireOptions(options, "options");
    const room = await normalizeRoomKey(value.roomKey, value.roomId);
    const from = requireId(value.from, "from");
    const core = getCore();
    resolveCrypto();

    try {
      return await core.encryptGroup({
        groupKey: {
          version: core.VERSION,
          type: "group-key",
          keyId: room.keyId,
          key: room.key,
        },
        groupId: room.roomId,
        from,
        text: value.text,
      });
    } catch (cause) {
      throw translateError(cause, ERROR_CODES.CRYPTO_FAILED, "Could not encrypt the room message");
    }
  }

  /**
   * Decrypt a room text message, verifying the room id and (optionally) the
   * claimed sender id. Group messages are not signed; see the module header.
   *
   * @param {{
   *   roomKey: object,
   *   envelope: object,
   *   roomId?: string,
   *   expectedFrom?: string,
   *   from?: string
   * }} options
   * @returns {Promise<{text: string, from: string, roomId: string, timestamp: number, keyId: string}>}
   */
  async function decryptRoomText(options) {
    const value = requireOptions(options, "options");
    if (!value.envelope || typeof value.envelope !== "object" || Array.isArray(value.envelope)) {
      throw new SocialE2EEError(ERROR_CODES.INVALID_ENVELOPE, "Envelope must be an object");
    }
    const envelope = /** @type {Record<string, any>} */ (value.envelope);
    const core = getCore();
    if (envelope.v !== undefined && envelope.v !== core.VERSION) {
      throw new SocialE2EEError(
        ERROR_CODES.UNSUPPORTED_VERSION,
        `Unsupported envelope version: ${String(envelope.v)}`,
      );
    }
    if (envelope.type !== undefined && envelope.type !== "group") {
      throw new SocialE2EEError(ERROR_CODES.INVALID_ENVELOPE, 'Expected a "group" envelope');
    }

    const room = await normalizeRoomKey(value.roomKey, value.roomId);
    if (typeof envelope.groupId !== "string" || !envelope.groupId) {
      throw new SocialE2EEError(ERROR_CODES.INVALID_ENVELOPE, "Envelope has an invalid room id");
    }
    if (envelope.groupId !== room.roomId) {
      throw new SocialE2EEError(ERROR_CODES.ROOM_MISMATCH, "Envelope belongs to a different room");
    }

    const expectedFrom = firstDefined(value.expectedFrom, value.from);
    if (expectedFrom !== undefined) {
      const wanted = requireId(expectedFrom, "expectedFrom");
      if (envelope.from !== wanted) {
        throw new SocialE2EEError(
          ERROR_CODES.SENDER_MISMATCH,
          "Room message sender does not match the expected sender",
        );
      }
    }

    resolveCrypto();
    let text;
    try {
      text = await core.decryptGroup({
        groupKey: {
          version: core.VERSION,
          type: "group-key",
          keyId: room.keyId,
          key: room.key,
        },
        envelope,
      });
    } catch (cause) {
      throw translateError(cause, ERROR_CODES.AUTH_FAILED, "Could not decrypt the room message");
    }

    return {
      text,
      from: envelope.from,
      roomId: envelope.groupId,
      timestamp: envelope.ts,
      keyId: envelope.keyId,
    };
  }

  // -------------------------------------------------------------------------
  // Public API
  // -------------------------------------------------------------------------

  const api = Object.freeze({
    VERSION,
    FORMAT: "infinity-social-e2ee",
    ERROR_CODES,
    SocialE2EEError,

    // Identity + safety number
    createIdentity,
    ensureIdentity,
    exportIdentity: exportIdentityPrivate,
    exportIdentityPrivate,
    exportIdentityJson,
    importIdentity: importIdentityPrivate,
    importIdentityPrivate,
    publicBundle,
    verifyPublicBundle,
    fingerprint: safetyNumber,
    safetyNumber,

    // Direct text
    encryptDirectText,
    decryptDirectText,

    // Room / group text
    createRoomKey,
    wrapRoomKeyFor,
    unwrapRoomKey,
    encryptRoomText,
    decryptRoomText,

    // Deterministic serialization
    canonicalJson,
    canonicalStringify: canonicalJson,
  });

  return api;
});
