// Auto-moderation engine for global #lounge chat, handles, and invites.
// Zero external dependencies; defense-in-depth with per-IP rate limiting,
// link/scam blocking, deobfuscated slur/abuse filtering, duplicate detection,
// escalating auto-mutes, and community report quorum removal.

const MAX_LOUNGE_LEN = 160;
const MIN_MSG_INTERVAL_MS = 1200;
const CONNECT_WARMUP_MS = 1500;
const SHORT_WINDOW_MS = 10_000;
const SHORT_WINDOW_MAX = 4;
const LONG_WINDOW_MS = 60_000;
const LONG_WINDOW_MAX = 12;
const DUP_WINDOW_MS = 45_000;
const GLOBAL_DUP_WINDOW_MS = 25_000;
const STRIKE_DECAY_MS = 10 * 60_000;
const INVITE_COOLDOWN_MS = 20_000;
const REPORT_QUORUM = 2; // distinct IPs needed to auto-remove a message & mute sender

// Invisible / zero-width / bidi spoofing / control chars
const INVISIBLE_RE = /[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00AD\u034F\u061C\u180E]/g;
const COMBINING_RE = /[\u0300-\u036F\u0483-\u0489\u1AB0-\u1AFF\u1DC0-\u1DFF\u20D0-\u20FF\uFE20-\uFE2F]/g;

// Common homoglyphs (Cyrillic/Greek/fullwidth) + leetspeak used to evade filters
const CONFUSABLES = {
  а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', у: 'y', х: 'x', і: 'i', ј: 'j', к: 'k', т: 't', м: 'm', н: 'h',
  α: 'a', ε: 'e', ο: 'o', ρ: 'p', τ: 't', ν: 'v', ι: 'i',
  '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '@': 'a', '$': 's', '!': 'i', '|': 'i',
};

// Web TLDs and shorteners commonly abused in chat spam/phishing.
// Intentionally excludes `.exe` / `.log` / `.js` so game talk like `calc.exe` passes.
const URL_PROTO_RE = /\b(?:https?:\/\/|ftp:\/\/|www\.)\S+/i;
const DOMAIN_RE =
  /(?:^|[\s([{"'<>])(?:[a-z0-9](?:[a-z0-9-]{0,40}[a-z0-9])?\.)+(?:com|net|org|io|gg|me|co|xyz|ru|cn|tk|ml|ga|cf|gq|top|vip|click|link|site|online|shop|store|club|live|fun|app|dev|tv|cc|ly|to|gl|is|ai|pro|info|biz|us|uk|de|fr|nl|pl|br|in|au|ca)(?:\/[^\s]*)?(?=$|[\s)\]}"'.,!?;:])/i;
const OBFUSCATED_LINK_RE =
  /\b[a-z0-9-]{2,}\s*(?:\[\s*dot\s*\]|\(\s*dot\s*\)|\{\s*dot\s*\}|\s+dot\s+)\s*(?:com|net|org|io|gg|me|xyz|ru|co|ly|to|app|tv)\b/i;
const INVITE_PLATFORM_RE = /\b(?:discord\.gg|t\.me|telegram\.me|wa\.me|bit\.ly|tinyurl|shorturl|rb\.gy|cutt\.ly|linktr\.ee)\b/i;

// Crypto wallets & classic scam lures
const CRYPTO_WALLET_RE = /\b(?:0x[a-f0-9]{38,42}|bc1[a-z0-9]{25,60}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})\b/;
const SCAM_PHRASE_RE =
  /\b(?:free\s+(?:nitro|robux|vbucks|crypto|btc|eth|usdt|skins|money|gift\s*card)|airdrop\s+claim|claim\s+(?:your\s+)?(?:reward|bonus|airdrop|prize)|seed\s+phrase|private\s+key\s+giveaway|send\s+(?:btc|eth|usdt|sol)|double\s+your\s+(?:btc|eth|crypto|money)|guaranteed\s+profit|dm\s+me\s+(?:for|to)\s+(?:earn|make|buy|promo)|whatsapp\s*\+?\d|telegram\s*@\w+|onlyfans|sugar\s*daddy|crypto\s+signals|forex\s+signals|click\s+my\s+bio|check\s+my\s+profile\s+link)\b/i;

// Severe slurs, hate speech, and self-harm encouragement (checked against
// deobfuscated text with word boundaries to avoid false positives).
const SEVERE_PATTERNS = [
  /\bn[i1l]+g+[e3a4]+r+s?\b/i,
  /\bn[i1l]+g+a+s?\b/i,
  /\bf[a4]+g+[o0]+t+s?\b/i,
  /\bk[i1l]+k+[e3]+s?\b/i,
  /\bch[i1l]+n+k+s?\b/i,
  /\bsp[i1l]+c+s?\b/i,
  /\bw[e3]+t+b[a4]+c+k+s?\b/i,
  /\btr[a4]+n+n+(?:y|ies)\b/i,
  /\br[e3]+t[a4]+r+d+(?:ed|s)?\b/i,
  /\bc[u]+n+t+s?\b/i,
  /\bwh[o0]+r+[e3]+s?\b/i,
  /\bk+y+s+\b/i,
  /\bkill\s+your\s*self\b/i,
  /\bgo\s+die\b/i,
  /\bheil\s+hitler\b/i,
  /\bwhite\s+power\b/i,
  /\bcp\s+(?:links?|mega|trade)\b/i,
];

// Reserved / impersonation handle prefixes
const RESERVED_HANDLE_RE = /^(?:\[?(?:system|admin|mod|moderator|staff|server|root_admin|cpu)\]?)$/i;

// Optional operator-configured extra blocklist via env var (comma-separated)
const EXTRA_BLOCKED = String(process.env.CHAT_BLOCKLIST || '')
  .split(',')
  .map((w) => w.trim().toLowerCase())
  .filter((w) => w.length >= 2);

function stripInvisible(str) {
  return String(str || '').replace(INVISIBLE_RE, '');
}

function countCombining(str) {
  const m = String(str || '').match(COMBINING_RE);
  return m ? m.length : 0;
}

// Clean human-readable display string (collapses whitespace, removes invisible chars)
function cleanText(raw, maxLen = MAX_LOUNGE_LEN) {
  return stripInvisible(raw).replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

// Deobfuscated ASCII lowercase form for matching evasion tricks
function canonicalize(raw) {
  const nfkd = stripInvisible(raw).normalize('NFKD').replace(COMBINING_RE, '').toLowerCase();
  let mapped = '';
  for (const ch of nfkd) {
    mapped += CONFUSABLES[ch] || ch;
  }
  // Collapse long repeated characters ("heeeeelllo" -> "heello")
  return mapped.replace(/(.)\1{2,}/g, '$1$1');
}

// Compact form with punctuation between single letters stripped ("f.r.e.e" -> "free")
function deSpaceSingles(str) {
  return str.replace(/\b(?:[a-z][\s._*-]+){2,}[a-z]\b/g, (m) => m.replace(/[\s._*-]+/g, ''));
}

function containsSevereContent(raw) {
  const canon = canonicalize(raw);
  const despaced = deSpaceSingles(canon);
  for (const re of SEVERE_PATTERNS) {
    if (re.test(canon) || re.test(despaced)) return true;
  }
  for (const word of EXTRA_BLOCKED) {
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`\\b${escaped}\\b`, 'i');
    if (re.test(canon) || re.test(despaced)) return true;
  }
  return false;
}

function containsLinkOrScam(raw) {
  const text = stripInvisible(raw);
  if (URL_PROTO_RE.test(text) || DOMAIN_RE.test(text) || OBFUSCATED_LINK_RE.test(text) || INVITE_PLATFORM_RE.test(text)) {
    return { blocked: true, reason: 'Links and external URLs are not allowed in #lounge.' };
  }
  if (CRYPTO_WALLET_RE.test(text)) {
    return { blocked: true, reason: 'Crypto addresses are not allowed in #lounge.' };
  }
  const canon = canonicalize(text);
  if (SCAM_PHRASE_RE.test(text) || SCAM_PHRASE_RE.test(canon)) {
    return { blocked: true, reason: 'Message flagged by anti-scam filter.' };
  }
  return { blocked: false };
}

function isFloodGarbage(text) {
  // Excessive Zalgo combining marks
  if (countCombining(text) > 6) {
    return 'Excessive special characters are not allowed.';
  }
  // Excessive single-char spam ("aaaaaaaa", "!!!!!!!!")
  if (/(.)\1{6,}/.test(text)) {
    return 'Please avoid repeating characters excessively.';
  }
  // Excessive ALL-CAPS shouting on longer messages
  const letters = text.replace(/[^a-zA-Z]/g, '');
  if (letters.length >= 16) {
    const upper = letters.replace(/[^A-Z]/g, '').length;
    if (upper / letters.length > 0.82) {
      return 'Too much ALL-CAPS shouting — please lower your voice.';
    }
  }
  return null;
}

function extractIp(socket) {
  const xff = socket?.handshake?.headers?.['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  return socket?.handshake?.address || socket?.id || 'unknown';
}

function formatDuration(ms) {
  const sec = Math.max(1, Math.ceil(ms / 1000));
  if (sec < 60) return `${sec}s`;
  const min = Math.ceil(sec / 60);
  return `${min}m`;
}

class AutoModerator {
  constructor() {
    // ip -> { msgTimes: number[], recent: [{ norm, ts }], strikes: number, lastStrikeAt: number, mutedUntil: number, lastInviteAt: number }
    this.ips = new Map();
    // recent global messages: [{ norm, ts }]
    this.globalRecent = [];
    // messageId -> { senderIp, reporters: Set<string>, removed: boolean }
    this.msgIndex = new Map();

    // Periodic cleanup of stale IP records
    this._gc = setInterval(() => this.cleanup(), 5 * 60_000);
    if (this._gc.unref) this._gc.unref();
  }

  _getRecord(ip) {
    const now = Date.now();
    let rec = this.ips.get(ip);
    if (!rec) {
      rec = {
        msgTimes: [],
        recent: [],
        strikes: 0,
        lastStrikeAt: 0,
        mutedUntil: 0,
        lastInviteAt: 0,
      };
      this.ips.set(ip, rec);
    }
    // Decay strikes gradually after good behavior
    if (rec.strikes > 0 && now - rec.lastStrikeAt > STRIKE_DECAY_MS) {
      const steps = Math.floor((now - rec.lastStrikeAt) / STRIKE_DECAY_MS);
      rec.strikes = Math.max(0, rec.strikes - steps);
      rec.lastStrikeAt = now;
    }
    return rec;
  }

  _addStrike(rec, weight = 1) {
    const now = Date.now();
    rec.strikes += weight;
    rec.lastStrikeAt = now;
    if (rec.strikes >= 8) {
      rec.mutedUntil = Math.max(rec.mutedUntil, now + 60 * 60_000);
    } else if (rec.strikes >= 5) {
      rec.mutedUntil = Math.max(rec.mutedUntil, now + 15 * 60_000);
    } else if (rec.strikes >= 3) {
      rec.mutedUntil = Math.max(rec.mutedUntil, now + 2 * 60_000);
    }
  }

  checkMuted(ip) {
    const rec = this._getRecord(ip);
    const now = Date.now();
    if (rec.mutedUntil > now) {
      const rem = rec.mutedUntil - now;
      return {
        muted: true,
        remainingMs: rem,
        error: `Auto-muted for ${formatDuration(rem)} due to repeated violations.`,
      };
    }
    return { muted: false };
  }

  // Validate & clean a username/handle. Returns { ok, name, changed }
  moderateHandle(raw) {
    const cleaned = cleanText(raw, 20).replace(/[<>]/g, '');
    if (!cleaned) return { ok: true, name: 'anon', changed: false };

    if (
      countCombining(cleaned) > 3 ||
      RESERVED_HANDLE_RE.test(cleaned) ||
      containsSevereContent(cleaned) ||
      containsLinkOrScam(cleaned).blocked
    ) {
      const fallback = `player_${Math.floor(100 + Math.random() * 899)}`;
      return { ok: false, name: fallback, changed: true, error: 'Handle not allowed — assigned a temporary handle.' };
    }
    return { ok: true, name: cleaned, changed: false };
  }

  // Moderate a global #lounge message.
  // Returns { ok: true, text } or { ok: false, error, mutedForSec? }
  checkLoungeMessage(ip, rawText, connectedAt = 0) {
    const now = Date.now();
    const rec = this._getRecord(ip);

    const muteState = this.checkMuted(ip);
    if (muteState.muted) {
      return {
        ok: false,
        error: muteState.error,
        mutedForSec: Math.ceil(muteState.remainingMs / 1000),
      };
    }

    if (connectedAt && now - connectedAt < CONNECT_WARMUP_MS) {
      return { ok: false, error: 'Just connected — wait a moment before chatting.' };
    }

    const text = cleanText(rawText, MAX_LOUNGE_LEN);
    if (!text) return { ok: false, error: 'Message is empty.' };

    // 1. Burst & cooldown rate limit
    rec.msgTimes = rec.msgTimes.filter((t) => now - t < LONG_WINDOW_MS);
    const lastTime = rec.msgTimes[rec.msgTimes.length - 1] || 0;
    if (now - lastTime < MIN_MSG_INTERVAL_MS) {
      return { ok: false, error: 'Slow down — wait a second between messages.' };
    }
    const shortCount = rec.msgTimes.filter((t) => now - t < SHORT_WINDOW_MS).length;
    if (shortCount >= SHORT_WINDOW_MAX || rec.msgTimes.length >= LONG_WINDOW_MAX) {
      this._addStrike(rec, 1);
      const m = this.checkMuted(ip);
      return {
        ok: false,
        error: m.muted ? m.error : 'Too many messages — slow down.',
        ...(m.muted ? { mutedForSec: Math.ceil(m.remainingMs / 1000) } : {}),
      };
    }

    // 2. Garbage / Zalgo / shouting check
    const garbageErr = isFloodGarbage(rawText);
    if (garbageErr) {
      this._addStrike(rec, 1);
      return { ok: false, error: garbageErr };
    }

    // 3. Links, crypto wallets & scam phrases
    const scamCheck = containsLinkOrScam(text);
    if (scamCheck.blocked) {
      this._addStrike(rec, 2); // links/scams escalate faster
      const m = this.checkMuted(ip);
      return {
        ok: false,
        error: m.muted ? m.error : scamCheck.reason,
        ...(m.muted ? { mutedForSec: Math.ceil(m.remainingMs / 1000) } : {}),
      };
    }

    // 4. Severe slurs / hate speech / self-harm
    if (containsSevereContent(text)) {
      this._addStrike(rec, 2);
      const m = this.checkMuted(ip);
      return {
        ok: false,
        error: m.muted ? m.error : 'Message blocked by auto-moderation.',
        ...(m.muted ? { mutedForSec: Math.ceil(m.remainingMs / 1000) } : {}),
      };
    }

    // 5. Duplicate / copy-paste spam (per-IP and global botnet check)
    const norm = canonicalize(text).replace(/[^a-z0-9]/g, '');
    rec.recent = rec.recent.filter((r) => now - r.ts < DUP_WINDOW_MS);
    if (norm.length >= 4 && rec.recent.some((r) => r.norm === norm)) {
      this._addStrike(rec, 1);
      return { ok: false, error: 'Duplicate message — please do not spam.' };
    }

    this.globalRecent = this.globalRecent.filter((r) => now - r.ts < GLOBAL_DUP_WINDOW_MS);
    const globalMatches = norm.length >= 10
      ? this.globalRecent.filter((r) => r.norm === norm).length
      : 0;
    if (globalMatches >= 2) {
      this._addStrike(rec, 2);
      return { ok: false, error: 'Repeated spam detected across #lounge.' };
    }

    // Approved! Record history
    rec.msgTimes.push(now);
    rec.recent.push({ norm, ts: now });
    if (rec.recent.length > 6) rec.recent.shift();
    this.globalRecent.push({ norm, ts: now });
    if (this.globalRecent.length > 25) this.globalRecent.shift();

    return { ok: true, text };
  }

  // Light moderation for private/room chat (allows normal chatter, still strips
  // Zalgo/invisible chars and blocks severe slurs).
  checkRoomMessage(rawText) {
    const text = cleanText(rawText, 240);
    if (!text) return { ok: false, error: 'Empty message.' };
    if (countCombining(rawText) > 8) {
      return { ok: false, error: 'Too many combining characters.' };
    }
    if (containsSevereContent(text)) {
      return { ok: false, error: 'Message blocked by auto-moderation.' };
    }
    return { ok: true, text };
  }

  // Per-IP cooldown & mute check for broadcasting a room invite to #lounge
  checkInviteBroadcast(ip) {
    const muteState = this.checkMuted(ip);
    if (muteState.muted) return { ok: false, error: muteState.error };
    const rec = this._getRecord(ip);
    const now = Date.now();
    if (now - rec.lastInviteAt < INVITE_COOLDOWN_MS) {
      const wait = formatDuration(INVITE_COOLDOWN_MS - (now - rec.lastInviteAt));
      return { ok: false, error: `Wait ${wait} before pinging #lounge again.` };
    }
    rec.lastInviteAt = now;
    return { ok: true };
  }

  // Register a posted #lounge message so users can report it
  trackLoungeMessage(msgId, senderIp) {
    this.msgIndex.set(msgId, { senderIp, reporters: new Set(), removed: false });
    if (this.msgIndex.size > 100) {
      const oldestKey = this.msgIndex.keys().next().value;
      this.msgIndex.delete(oldestKey);
    }
  }

  // Community report: if REPORT_QUORUM distinct IPs flag a message, auto-remove
  // it for everyone and apply strikes to the sender's IP.
  reportLoungeMessage(msgId, reporterIp) {
    const entry = this.msgIndex.get(msgId);
    if (!entry) return { ok: false, error: 'Message not found.' };
    if (entry.removed) return { ok: true, removed: false, alreadyRemoved: true };
    if (entry.senderIp === reporterIp) {
      return { ok: false, error: 'You cannot report your own message.' };
    }
    entry.reporters.add(reporterIp);
    if (entry.reporters.size >= REPORT_QUORUM) {
      entry.removed = true;
      const senderRec = this._getRecord(entry.senderIp);
      this._addStrike(senderRec, 3); // triggers automatic 2m+ mute
      return { ok: true, removed: true, msgId };
    }
    return { ok: true, removed: false, count: entry.reporters.size };
  }

  cleanup() {
    const now = Date.now();
    for (const [ip, rec] of this.ips.entries()) {
      const lastActive = Math.max(
        rec.lastStrikeAt,
        rec.lastInviteAt,
        rec.msgTimes[rec.msgTimes.length - 1] || 0
      );
      if (now - lastActive > 60 * 60_000 && rec.mutedUntil < now) {
        this.ips.delete(ip);
      }
    }
  }
}

module.exports = {
  AutoModerator,
  extractIp,
  MAX_LOUNGE_LEN,
};
