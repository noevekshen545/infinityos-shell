/* Infinity Social — компактные текстовые приглашения.
 *
 * Один код содержит весь SDP (offer или answer) и минимум профиля.
 * Формат:
 *   INF1Z.<base64url(gzip(JSON))>  — сжатый, основной
 *   INF1R.<base64url(JSON)>        — без CompressionStream
 *
 * Код можно вставлять вместе с любым сопроводительным текстом: декодер
 * сам находит последовательность INF1… и игнорирует остальное.
 */
(function (global) {
  "use strict";

  const PREFIX = "INF1";
  const FORMAT = "infinity-social-invite";
  const VERSION = 2;
  const MAX_TEXT = 256 * 1024;

  function bytesToBase64Url(bytes) {
    let binary = "";
    const chunk = 0x8000;
    for (let index = 0; index < bytes.length; index += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(index, index + chunk));
    }
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function base64UrlToBytes(text) {
    let value = String(text || "").replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
    while (value.length % 4) value += "=";
    const binary = atob(value);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes;
  }

  async function gzip(bytes) {
    if (typeof CompressionStream !== "function") return null;
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("gzip"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  async function gunzip(bytes) {
    if (typeof DecompressionStream !== "function") throw new Error("Сжатие не поддерживается");
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  function pack(kind, data) {
    const payload = {
      f: FORMAT,
      v: VERSION,
      k: kind === "answer" ? "answer" : "invite",
      i: String(data.inviteId || data.i || ""),
      s: String(data.sessionId || data.s || ""),
      at: Number(data.createdAt || data.at) || Date.now(),
      exp: Number(data.expiresAt || data.exp) || 0,
      p: data.profile && typeof data.profile === "object"
        ? {
            id: String(data.profile.id || ""),
            name: String(data.profile.name || ""),
            status: String(data.profile.status || ""),
            color: String(data.profile.color || ""),
            emoji: String(data.profile.emoji || ""),
            hasAvatar: data.profile.hasAvatar === true || Boolean(data.profile.avatar),
          }
        : null,
      st: data.settings && typeof data.settings === "object"
        ? {
            chainVisible: data.settings.chainVisible !== false,
            chainChat: data.settings.chainChat !== false,
            chainDepth: Number(data.settings.chainDepth) || 12,
          }
        : null,
      d: data.description && typeof data.description === "object"
        ? { type: String(data.description.type || ""), sdp: String(data.description.sdp || "") }
        : data.offer && typeof data.offer === "object"
          ? { type: String(data.offer.type || ""), sdp: String(data.offer.sdp || "") }
          : data.answer && typeof data.answer === "object"
            ? { type: String(data.answer.type || ""), sdp: String(data.answer.sdp || "") }
            : null,
    };
    if (!payload.d || !payload.d.sdp || (payload.d.type !== "offer" && payload.d.type !== "answer")) {
      throw new Error("В приглашении нет SDP");
    }
    if (!payload.i) payload.i = `invite-${Math.random().toString(36).slice(2, 12)}`;
    return payload;
  }

  async function encode(kind, data) {
    const payload = pack(kind, data);
    const bytes = new TextEncoder().encode(JSON.stringify(payload));
    const compressed = await gzip(bytes);
    if (compressed) return `${PREFIX}Z.${bytesToBase64Url(compressed)}`;
    return `${PREFIX}R.${bytesToBase64Url(bytes)}`;
  }

  function findCode(text) {
    const match = String(text || "").match(/INF1([ZR])\.([A-Za-z0-9_-]+)/);
    if (!match) return null;
    return { mode: match[1], body: match[2] };
  }

  async function decode(text) {
    const source = String(text || "").trim();
    if (source.length > MAX_TEXT) throw new Error("Приглашение слишком длинное");
    const found = findCode(source);
    if (!found) throw new Error("Это не код Infinity Social");
    let bytes = base64UrlToBytes(found.body);
    if (found.mode === "Z") bytes = await gunzip(bytes);
    let payload;
    try {
      payload = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      throw new Error("Код повреждён или обрезан");
    }
    if (!payload || payload.f !== FORMAT || (payload.k !== "invite" && payload.k !== "answer")) {
      throw new Error("Неизвестный формат приглашения");
    }
    if (!payload.d || (payload.d.type !== "offer" && payload.d.type !== "answer")) {
      throw new Error("В коде нет корректного SDP");
    }
    if (payload.exp && Date.now() > Number(payload.exp)) {
      throw new Error("Срок действия приглашения истёк");
    }
    return payload;
  }

  function toLegacy(payload) {
    if (!payload) return null;
    const base = {
      version: 2,
      kind: payload.k,
      inviteId: payload.i,
      sessionId: payload.s,
      createdAt: payload.at,
      expiresAt: payload.exp,
      profile: payload.p,
      settings: payload.st,
    };
    if (payload.k === "invite") {
      return { ...base, format: "infinityos-decentralization-invite", offer: payload.d };
    }
    return { ...base, format: "infinityos-decentralization-answer", answer: payload.d };
  }

  function friendlyText(code, kind) {
    const greeting = kind === "answer"
      ? "Ответ Infinity Social. Отправьте его пригласившему — он вставит код в приложении."
      : "Приглашение в Infinity Social. Откройте «Друзья» → «Принять приглашение» и вставьте код.";
    return `${greeting}\n\n${code}`;
  }

  global.InfinityInviteCodec = {
    FORMAT,
    VERSION,
    encode,
    decode,
    findCode,
    toLegacy,
    friendlyText,
  };
})(typeof window !== "undefined" ? window : globalThis);
