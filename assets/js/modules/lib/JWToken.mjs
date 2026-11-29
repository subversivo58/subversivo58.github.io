/**
 * @file JWToken.mjs
 * @description Creation and verification of JWT tokens with WebCrypto.
 * @license The MIT License (MIT) - [https://github.com/subversivo58/subversivo58.github.io/blob/master/LICENSE]
 * @copyright Copyright (c) 2010-2026 Lauro Moraes - [https://github.com/subversivo58]
 * @version 0.1.0 [development stage]
 */
import {
  bytesToBase64Url,
  base64UrlToBytes
} from "../helpers/Base64.mjs";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

const ALGORITHM = "Ed25519";
const JWT_ALGORITHM = "EdDSA";

export class JWToken {
  constructor({
    issuer,
    audience,
    clockSkewSeconds = 0
  } = {}) {
    this.issuer = issuer;
    this.audience = audience;
    this.clockSkewSeconds = clockSkewSeconds;

    this.keys = new Map();
  }


  /**
   * Encodes bytes or an ArrayBuffer in Base64URL, without padding.
   * @param {Uint8Array|ArrayBuffer} data
   * @return {string}
   */
  static base64UrlEncode(data) {
    return bytesToBase64Url(data);
  }

  /**
   * Decodes a Base64URL string into bytes.
   * @param {string} value
   * @return {Uint8Array}
   */
  static base64UrlDecode(value) {
    return base64UrlToBytes(value);
  }

  /**
   * Encodes an object as Base64URL JSON.
   * @param {*} value
   * @return {string}
   */
  static encodeJSON(value) {
    return JWToken.base64UrlEncode(
      encoder.encode(JSON.stringify(value))
    );
  }

  /**
   * Decodes a Base64URL JSON string into an object.
   * @param {string} value
   * @return {*}
   */
  static decodeJSON(value) {
    return JSON.parse(
      decoder.decode(
        JWToken.base64UrlDecode(value)
      )
    );
  }

  /**
   * Creates an error with a code, used to identify token errors.
   * @param {string} code
   * @param {string} message
   * @return {Error} The error, with name and code set to the code.
   */
  static createError(code, message) {
    const error = new Error(message);
    error.name = code;
    error.code = code;
    return error;
  }


  async generateKeys({
    keyId,
    extractable = true
  } = {}) {
    if (keyId && this.keys.has(keyId)) {
      throw new Error(`The keyId "${keyId}" already exists.`);
    }

    const pair = await crypto.subtle.generateKey(
      {
        name: ALGORITHM
      },
      extractable,
      ["sign", "verify"]
    );

    if (keyId) {
      this.keys.set(keyId, {
        publicKey: pair.publicKey,
        privateKey: pair.privateKey
      });
    }

    return {
      publicKey: pair.publicKey,
      privateKey: pair.privateKey
    };
  }


  async importKey({
    keyId,
    type,
    keyData,
    format = "pkcs8",
    extractable = false
  }) {
    if (!keyId) {
      throw new Error("keyId is required.");
    }

    if (!["public", "private"].includes(type)) {
      throw new Error("Invalid key type.");
    }

    const expectedFormat = type === "private"
      ? ["pkcs8", "jwk"]
      : ["spki", "jwk"];

    if (!expectedFormat.includes(format)) {
      throw new Error("Format does not match the key type.");
    }

    const key = await crypto.subtle.importKey(
      format,
      format === "jwk"
        ? keyData
        : JWToken.base64UrlDecode(keyData),
      {
        name: ALGORITHM
      },
      extractable,
      type === "private" ? ["sign"] : ["verify"]
    );

    const entry = this.keys.get(keyId) || {};

    entry[type === "private" ? "privateKey" : "publicKey"] = key;

    this.keys.set(keyId, entry);

    return key;
  }


  async exportKey({
    key,
    format
  }) {
    if (!key) {
      throw new Error("Key not provided.");
    }

    if (!key.extractable) {
      throw new Error("The key does not allow export.");
    }

    if (!["pkcs8", "spki", "jwk"].includes(format)) {
      throw new Error("Invalid export format.");
    }

    const exported = await crypto.subtle.exportKey(
      format,
      key
    );

    if (format === "jwk") {
      return exported;
    }

    return JWToken.base64UrlEncode(exported);
  }

  // --------------------------------------------------
  // Assinatura
  // --------------------------------------------------

  async sign({
    payload,
    keyId,
    privateKey
  }) {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      throw new Error("Invalid JWT payload.");
    }

    if (!keyId) {
      throw new Error("keyId is required.");
    }

    const key = privateKey ||
      this.keys.get(keyId)?.privateKey;

    if (!key || key.type !== "private" ||
        key.algorithm?.name !== ALGORITHM) {
      throw new Error("Invalid Ed25519 private key.");
    }

    const header = {
      alg: JWT_ALGORITHM,
      typ: "JWT",
      kid: keyId
    };

    const encodedHeader = JWToken.encodeJSON(header);
    const encodedPayload = JWToken.encodeJSON(payload);

    const signingInput = `${encodedHeader}.${encodedPayload}`;

    const signature = await crypto.subtle.sign(
      {
        name: ALGORITHM
      },
      key,
      encoder.encode(signingInput)
    );

    return `${signingInput}.${JWToken.base64UrlEncode(signature)}`;
  }


  /**
   * Decodes a JWT without verifying its signature.
   * @param {string} token
   * @return {{header: Object, payload: Object, signature: string}}
   * @throws {Error} If the token is not a string or is malformed.
   * @description Use verification before trusting the payload.
   */
  decode(token) {
    if (typeof token !== "string") {
      throw new Error("Invalid JWT.");
    }

    const parts = token.split(".");

    if (parts.length !== 3) {
      throw new Error("Invalid JWT structure.");
    }

    try {
      return {
        header: JWToken.decodeJSON(parts[0]),
        payload: JWToken.decodeJSON(parts[1])
      };
    } catch {
      throw new Error("Could not decode the JWT.");
    }
  }


  async verify({
    token,
    publicKey,
    issuer = this.issuer,
    audience = this.audience,
    clockSkewSeconds = this.clockSkewSeconds,
    now = Date.now()
  }) {
    const { header, payload } = this.decode(token);

    if (header.alg !== JWT_ALGORITHM || header.typ !== "JWT") {
      throw new Error("Invalid JWT algorithm or type.");
    }

    if (!header.kid) {
      throw new Error("JWT has no key identifier (kid).");
    }

    const key = publicKey ||
      this.keys.get(header.kid)?.publicKey;

    if (!key || key.type !== "public" ||
        key.algorithm?.name !== ALGORITHM) {
      throw new Error("Ed25519 public key not found.");
    }

    if (typeof payload.iss !== "string" ||
        typeof payload.sub !== "string" && typeof payload.sub !== "number" ||
        typeof payload.aud !== "string" && !Array.isArray(payload.aud) ||
        typeof payload.iat !== "number" ||
        typeof payload.exp !== "number") {
      throw new Error("Required claims are missing or invalid.");
    }

    if (issuer && payload.iss !== issuer) {
      throw new Error("Invalid issuer.");
    }

    if (audience) {
      const audiences = Array.isArray(payload.aud)
        ? payload.aud
        : [payload.aud];

      if (!audiences.includes(audience)) {
        throw new Error("Invalid audience.");
      }
    }

    const nowSeconds = Math.floor(now / 1000);
    const skew = Math.max(0, clockSkewSeconds);

    if (payload.iat > nowSeconds + skew) {
      throw new Error("JWT emitido no futuro.");
    }

    if (payload.exp <= nowSeconds - skew) {
      throw new Error("JWT expirado.");
    }

    if (payload.nbf !== undefined) {
      if (typeof payload.nbf !== "number") {
        throw new Error("Invalid nbf claim.");
      }

      if (payload.nbf > nowSeconds + skew) {
        throw new Error("JWT is not valid yet.");
      }
    }

    const parts = token.split(".");
    const signingInput = `${parts[0]}.${parts[1]}`;

    const signature = JWToken.base64UrlDecode(parts[2]);

    const valid = await crypto.subtle.verify(
      {
        name: ALGORITHM
      },
      key,
      signature,
      encoder.encode(signingInput)
    );

    if (!valid) {
      throw new Error("Invalid JWT signature.");
    }

    return true;
  }


  isExpired(token, {
    serverTime,
    receivedMonotonic,
    monotonicNow
  } = {}) {
    const { payload } = this.decode(token);

    if (typeof payload.exp !== "number") {
      throw new Error("JWT has no valid exp claim.");
    }

    let currentTime;

    if (
      Number.isFinite(serverTime) &&
      Number.isFinite(receivedMonotonic)
    ) {
      const elapsed = (
        Number.isFinite(monotonicNow)
          ? monotonicNow
          : performance.now()
      ) - receivedMonotonic;

      currentTime = serverTime + elapsed;
    } else {
      currentTime = Date.now();
    }

    return currentTime >= payload.exp * 1000;
  }


  async refresh({
    url,
    token,
    fetchOptions = {}
  }) {
    if (!url) {
      throw new Error("Renewal URL not provided.");
    }

    if (!token) {
      throw JWToken.createError(
        "INVALID_TOKEN",
        "JWT atual não informado."
      );
    }

    let response;

    try {
      response = await fetch(url, {
        ...fetchOptions,
        method: "POST",
        headers: {
          ...fetchOptions.headers,
          Authorization: `Bearer ${token}`
        }
      });
    } catch (error) {
      throw JWToken.createError(
        "NETWORK_ERROR",
        "Falha de comunicação com o servidor."
      );
    }

    let data;

    try {
      data = await response.json();
    } catch {
      data = {};
    }

    if (!response.ok) {
      const code = data.code || data.error;

      if (code === "OAUTH_EXPIRED") {
        throw JWToken.createError(
          "OAUTH_EXPIRED",
          "A sessão OAuth expirou."
        );
      }

      if (
        code === "INVALID_TOKEN" ||
        response.status === 401 ||
        response.status === 403
      ) {
        throw JWToken.createError(
          "INVALID_TOKEN",
          "O JWT atual é inválido."
        );
      }

      throw JWToken.createError(
        "SERVER_ERROR",
        "O servidor não conseguiu renovar o JWT."
      );
    }

    if (typeof data.token !== "string") {
      throw JWToken.createError(
        "SERVER_ERROR",
        "Resposta do servidor não contém um JWT válido."
      );
    }

    try {
      await this.verify({
        token: data.token
      });
    } catch (error) {
      throw JWToken.createError(
        "INVALID_TOKEN",
        `O novo JWT não passou na verificação: ${error.message}`
      );
    }

    return data.token;
  }
}
