// ============================================================
// 운명의 서재 — SPA 라우터 & 전용 웹소설 뷰어 엔진
// ============================================================

(function () {
  const LIBRARY = window.NOVEL_LIBRARY;
  const STORAGE_SETTINGS = "novel_archive_settings_v1";
  const STORAGE_HISTORY = "novel_archive_history_v1";
  const STORAGE_AUTHOR_PIN = "novel_archive_author_pin_v1";

  // ── Pure-JS SHA-256 + HMAC-SHA256 + Draft Decryption (works on both HTTPS & file://) ──
  const SHA256_K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ]);

  function concatBytes(...arrays) {
    let total = 0;
    for (const a of arrays) total += a.length;
    const out = new Uint8Array(total);
    let pos = 0;
    for (const a of arrays) {
      out.set(a, pos);
      pos += a.length;
    }
    return out;
  }

  function sha256(bytes) {
    const len = bytes.length;
    const bitLen = len * 8;
    const paddedLen = Math.ceil((len + 9) / 64) * 64;
    const buf = new Uint8Array(paddedLen);
    buf.set(bytes);
    buf[len] = 0x80;
    const view = new DataView(buf.buffer);
    view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
    view.setUint32(paddedLen - 4, bitLen >>> 0, false);

    let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
    let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    const w = new Uint32Array(64);

    for (let offset = 0; offset < paddedLen; offset += 64) {
      for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4, false);
      for (let i = 16; i < 64; i++) {
        const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
        const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (let i = 0; i < 64; i++) {
        const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        const ch = (e & f) ^ (~e & g);
        const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
        const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const temp2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + temp1) >>> 0;
        d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
      }
      h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
      h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
    }

    const out = new Uint8Array(32);
    const outView = new DataView(out.buffer);
    [h0, h1, h2, h3, h4, h5, h6, h7].forEach((val, idx) => outView.setUint32(idx * 4, val, false));
    return out;
  }

  function hmacSha256(key, data) {
    let k = key.length > 64 ? sha256(key) : key;
    const ipad = new Uint8Array(64);
    const opad = new Uint8Array(64);
    ipad.fill(0x36);
    opad.fill(0x5c);
    for (let i = 0; i < k.length; i++) {
      ipad[i] ^= k[i];
      opad[i] ^= k[i];
    }
    return sha256(concatBytes(opad, sha256(concatBytes(ipad, data))));
  }

  function b64ToBytes(b64) {
    const bin = atob(b64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr;
  }

  function decryptDraftBundle(password) {
    const bundle = window.NOVEL_DRAFTS_ENCRYPTED;
    if (!bundle || !bundle.ct) return { novels: {} };
    const enc = new TextEncoder();
    const passBytes = enc.encode(password);
    const salt = b64ToBytes(bundle.salt);
    const nonce = b64ToBytes(bundle.nonce);
    const ct = b64ToBytes(bundle.ct);
    const expectedMac = b64ToBytes(bundle.mac);
    const iter = bundle.iter || 2000;

    let h = sha256(concatBytes(salt, passBytes));
    for (let i = 0; i < iter; i++) {
      h = sha256(concatBytes(h, salt, passBytes));
    }

    const encKey = sha256(concatBytes(h, enc.encode("enc")));
    const macKey = sha256(concatBytes(h, enc.encode("mac")));

    const actualMac = hmacSha256(macKey, concatBytes(salt, nonce, ct));
    let diff = actualMac.length ^ expectedMac.length;
    for (let i = 0; i < actualMac.length; i++) diff |= actualMac[i] ^ expectedMac[i];
    if (diff !== 0) return null;

    const plain = new Uint8Array(ct.length);
    const ctrBytes = new Uint8Array(4);
    const ctrView = new DataView(ctrBytes.buffer);
    let counter = 0;
    for (let offset = 0; offset < ct.length; offset += 32) {
      ctrView.setUint32(0, counter++, false);
      const ks = sha256(concatBytes(encKey, nonce, ctrBytes));
      const take = Math.min(32, ct.length - offset);
      for (let j = 0; j < take; j++) {
        plain[offset + j] = ct[offset + j] ^ ks[j];
      }
    }

    const jsonStr = new TextDecoder("utf-8").decode(plain);
    return JSON.parse(jsonStr);
  }

  function getMergedNovel(rawNovel) {
    if (!rawNovel) return null;
    if (!state.authorUnlocked || !state.draftData || !state.draftData.novels) {
      return rawNovel;
    }
    const draftPack = state.draftData.novels[rawNovel.id];
    if (!draftPack) return rawNovel;

    const overrides = draftPack.episodeOverrides || {};
    const baseEpisodes = rawNovel.episodes.map((ep) =>
      overrides[ep.id]
        ? { ...ep, content: overrides[ep.id].content, isStyleTest: true }
        : ep
    );

    const pubIds = new Set(rawNovel.episodes.map((e) => e.id));
    const draftEps = (draftPack.episodes || [])
      .filter((e) => !pubIds.has(e.id))
      .map((e) => ({ ...e, isDraft: true }));

    const mergedEpisodes = [...baseEpisodes, ...draftEps];
    const mergedWorld = [
      ...rawNovel.worldbuilding,
      ...(draftPack.worldbuilding || []).map((w) => ({ ...w, isDraft: true }))
    ];
    const noteMap = draftPack.characterProgressNotes || {};
    const mergedChars = rawNovel.characters.map((ch) =>
      noteMap[ch.name] ? { ...ch, progressNote: noteMap[ch.name] } : ch
    );

    return {
      ...rawNovel,
      episodes: mergedEpisodes,
      worldbuilding: mergedWorld,
      characters: mergedChars,
      highlights: draftPack.highlights || {},
      overrideCount: Object.keys(overrides).length,
      draftCount: draftEps.length
    };
  }

  function getAllNovels() {
    const publicMerged = LIBRARY.novels.map(getMergedNovel);
    if (!state.authorUnlocked || !state.draftData || !Array.isArray(state.draftData.privateNovels)) {
      return publicMerged;
    }
    const privateList = state.draftData.privateNovels.map((raw) => ({
      ...raw,
      isPrivateNovel: true,
      genres: raw.genres || [],
      episodes: (raw.episodes || []).map((e) => ({ ...e, isDraft: true })),
      worldbuilding: raw.worldbuilding || [],
      characters: raw.characters || []
    }));
    return [...publicMerged, ...privateList];
  }

  function getNovelById(novelId) {
    return getAllNovels().find((n) => n.id === novelId) || null;
  }

  const DEFAULT_SETTINGS = {
    theme: "dark",
    font: "sans",       // sans | serif | batang
    fontSize: 17,       // 14 ~ 24
    lineHeight: 1.95,   // 1.7 | 1.95 | 2.2
    width: 680,         // 580 | 680 | 780
    highlights: true    // 작가 모드 하이라이트 연출·삽화 ON/OFF
  };

  let state = {
    filter: "전체",
    detailTab: "episodes",
    worldSubTab: "overview",
    worldChapterId: null,
    selectedElementId: null,
    parchmentMode: "parchment", // parchment | dark
    lastDetailNovelId: null,
    episodeSort: "asc",
    codexUnlocked: false,
    coverIndex: 0,
    settingsOpen: false,
    episodeMenuOpen: false,
    authorUnlocked: false,
    authorModalOpen: false,
    authorError: "",
    draftData: null,
    settings: loadSettings(),
    history: loadHistory()
  };

  function restoreAuthorSession() {
    try {
      const savedPin = localStorage.getItem(STORAGE_AUTHOR_PIN);
      if (!savedPin) return;
      const data = decryptDraftBundle(savedPin);
      if (data) {
        state.authorUnlocked = true;
        state.draftData = data;
      } else {
        localStorage.removeItem(STORAGE_AUTHOR_PIN);
      }
    } catch {}
  }

  function unlockAuthorMode(pin, remember) {
    try {
      const data = decryptDraftBundle(pin);
      if (!data) {
        state.authorError = "비밀번호가 올바르지 않습니다.";
        return false;
      }
      state.authorUnlocked = true;
      state.draftData = data;
      state.authorModalOpen = false;
      state.authorError = "";
      try {
        if (remember) localStorage.setItem(STORAGE_AUTHOR_PIN, pin);
        else localStorage.removeItem(STORAGE_AUTHOR_PIN);
      } catch {}
      return true;
    } catch {
      state.authorError = "복호화 중 오류가 발생했습니다.";
      return false;
    }
  }

  function lockAuthorMode() {
    state.authorUnlocked = false;
    state.draftData = null;
    state.authorModalOpen = false;
    state.authorError = "";
    try {
      localStorage.removeItem(STORAGE_AUTHOR_PIN);
    } catch {}
  }

  function loadSettings() {
    try {
      const raw = localStorage.getItem(STORAGE_SETTINGS);
      return raw ? { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } : { ...DEFAULT_SETTINGS };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  function saveSettings() {
    try {
      localStorage.setItem(STORAGE_SETTINGS, JSON.stringify(state.settings));
    } catch {}
  }

  function loadHistory() {
    try {
      const raw = localStorage.getItem(STORAGE_HISTORY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  function saveHistory() {
    try {
      localStorage.setItem(STORAGE_HISTORY, JSON.stringify(state.history));
    } catch {}
  }

  function markEpisodeRead(novelId, epId) {
    if (!state.history[novelId]) {
      state.history[novelId] = { lastEpId: epId, readIds: [] };
    }
    state.history[novelId].lastEpId = epId;
    if (!state.history[novelId].readIds.includes(epId)) {
      state.history[novelId].readIds.push(epId);
    }
    saveHistory();
  }

  function applyTheme() {
    document.documentElement.setAttribute("data-theme", state.settings.theme);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function countChars(text) {
    return text.replace(/\n/g, "").length;
  }

  function estimateMinutes(chars) {
    return Math.max(1, Math.round(chars / 750));
  }

  function formatNumber(n) {
    return n.toLocaleString("ko-KR");
  }

  // ── Parse Hash Route ──
  function parseRoute() {
    const hash = window.location.hash.replace(/^#\/?/, "");
    const parts = hash.split("/").filter(Boolean);
    if (parts[0] === "novel" && parts[1] && parts[2] === "ep" && parts[3]) {
      return { view: "reader", novelId: parts[1], epId: parts[3] };
    }
    if (parts[0] === "novel" && parts[1]) {
      return { view: "detail", novelId: parts[1] };
    }
    return { view: "home" };
  }

  function navigate(path) {
    window.location.hash = path;
  }

  // ── Web-Novel Prose Renderer ──
  function formatEpisodeHtml(rawText, highlightCfg = null) {
    const blocks = rawText.trim().split(/\n{2,}/);
    const roars = (highlightCfg && highlightCfg.roarTriggers) || [];
    const glitches = (highlightCfg && highlightCfg.glitchTriggers) || [];
    const pulses = (highlightCfg && highlightCfg.pulseTriggers) || {};
    const events = highlightCfg && highlightCfg.eventTriggers;
    const calms = (highlightCfg && highlightCfg.calmTriggers) || [];
    const enableChoiceFx = Boolean(highlightCfg && highlightCfg.choiceTrigger);
    let roarCount = 0;

    return blocks
      .map((block) => {
        const trimmed = block.trim();
        if (!trimmed) return "";

        // Scene divider "..."
        if (trimmed === "...") {
          return `<div class="scene-break" aria-label="장면 전환"><span>·</span><span>·</span><span>·</span></div>`;
        }

        // Mini score table (Prologue)
        const lines = trimmed.split("\n");
        if (
          lines.length === 2 &&
          lines[0].includes("국어") &&
          lines[0].includes("물리학")
        ) {
          const headers = lines[0].trim().split(/\s+/);
          const vals = lines[1].trim().split(/\s+/);
          return `
            <div class="score-table-wrap">
              <table class="score-table">
                <thead><tr>${headers.map((h) => `<th>${escapeHtml(h)}</th>`).join("")}</tr></thead>
                <tbody><tr>${vals.map((v) => `<td>${escapeHtml(v)}</td>`).join("")}</tr></tbody>
              </table>
            </div>`;
        }

        // Multi-line Choice box (e.g. [포기] / [조건 수정] / [본인 감당])
        if (
          lines.length > 1 &&
          lines.every((l) => /^\[.+\]$/.test(l.trim())) &&
          lines.some((l) => l.includes("포기") || l.includes("본인 감당") || l.includes("조건 수정"))
        ) {
          const fxAttr = enableChoiceFx ? ` data-fx="choice-alert"` : "";
          const fxCls = enableChoiceFx ? ` fx-choice-target` : "";
          return `<div class="choice-box${fxCls}"${fxAttr}>${lines.map((l) => `<span class="choice-pill">${escapeHtml(l.trim())}</span>`).join("")}</div>`;
        }

        // SMS Notification block (multi-line or contains " / ")
        if (
          lines.every((l) => /^\[.+\]$/.test(l.trim())) &&
          (lines.length > 1 || trimmed.includes(" / ") || trimmed.includes("안내"))
        ) {
          return `<div class="sms-box">${lines.map((l) => escapeHtml(l.trim())).join("<br>")}</div>`;
        }

        // Standalone Event Inspection box: [ ... ]
        if (lines.length === 1 && /^\[.+\]$/.test(trimmed)) {
          const isEventFx =
            events === "*" || (Array.isArray(events) && events.includes(trimmed));
          if (isEventFx) {
            return `<div class="event-box fx-event-target" data-fx="event-reveal">${escapeHtml(trimmed)}</div>`;
          }
          return `<div class="event-box">${escapeHtml(trimmed)}</div>`;
        }

        // Experiment notebook lines (e.g. "1. 시작 — ..." or "1. 발현 시점: ...")
        if (lines.length === 1 && /^\d+\.\s+[^:—]+[:—]/.test(trimmed)) {
          return `<div class="note-line">${escapeHtml(trimmed)}</div>`;
        }

        // Standalone auditory SFX lines (e.g., "콰아아아아앙—!", "삐이이이이—!", "치직—.")
        if (
          lines.length === 1 &&
          trimmed.length <= 24 &&
          trimmed.includes("—") &&
          !/[“”‘’]/.test(trimmed) &&
          !/(그리고|무엇보다|하지만|그러나)/.test(trimmed)
        ) {
          if (roars.includes(trimmed)) {
            roarCount++;
            const strong = trimmed.includes("!!") || roarCount >= 2 || trimmed.includes("콰아") || trimmed.includes("콰직");
            return `<p class="sfx-line fx-roar-target" data-fx="roar" data-strong="${strong ? "1" : "0"}">${escapeHtml(trimmed)}</p>`;
          }
          if (glitches.includes(trimmed)) {
            const strong = trimmed.includes("!!");
            return `<p class="sfx-line fx-glitch-target" data-fx="glitch" data-strong="${strong ? "1" : "0"}">${escapeHtml(trimmed)}</p>`;
          }
          if (pulses[trimmed]) {
            return `<p class="sfx-line fx-pulse-target fx-pulse-${escapeHtml(pulses[trimmed])}" data-fx="pulse" data-pulse="${escapeHtml(pulses[trimmed])}">${escapeHtml(trimmed)}</p>`;
          }
          return `<p class="sfx-line">${escapeHtml(trimmed)}</p>`;
        }

        // Calm / silence trigger line for highlight vignette release
        if (calms.includes(trimmed)) {
          return `<p class="fx-calm-target" data-fx="calm">${escapeHtml(trimmed)}</p>`;
        }

        // Standard paragraph (preserve single line breaks for dialogue exchanges)
        return `<p>${lines.map((l) => escapeHtml(l)).join("<br>")}</p>`;
      })
      .join("\n");
  }

  // ── Author Mode Password Modal ──
  function renderAuthorModal() {
    if (!state.authorModalOpen) return "";
    return `
      <div class="modal-backdrop" data-close-author-modal>
        <div class="author-modal" role="dialog" aria-modal="true" aria-labelledby="author-modal-title">
          <div class="author-modal-head">
            <h3 id="author-modal-title">🔒 작가 모드 잠금 해제</h3>
            <button class="modal-close-btn" data-close-author-modal aria-label="닫기">✕</button>
          </div>
          <p class="author-modal-desc">비밀번호를 입력하면 수정 중인 미공개 초안 회차를 확인할 수 있습니다.</p>
          <form id="author-login-form" class="author-modal-form">
            <input
              type="password"
              id="author-pin-input"
              class="author-pin-input"
              inputmode="numeric"
              autocomplete="off"
              placeholder="비밀번호 입력"
              autofocus
            />
            ${state.authorError ? `<div class="author-error">${escapeHtml(state.authorError)}</div>` : ""}
            <label class="author-remember">
              <input type="checkbox" id="author-remember-chk" checked />
              <span>이 기기에서 작가 모드 유지</span>
            </label>
            <div class="author-modal-actions">
              <button type="button" class="btn btn-secondary" data-close-author-modal>취소</button>
              <button type="submit" class="btn btn-primary">열기</button>
            </div>
          </form>
        </div>
      </div>
    `;
  }

  // ── Shared Top Navbar (Home / Detail) ──
  function renderNavbar() {
    const t = state.settings.theme;
    return `
      <header class="navbar">
        <div class="navbar-inner">
          <a href="#/" class="brand">
            <span class="brand-dot"></span>
            <span>${escapeHtml(LIBRARY.siteTitle)}</span>
            <span class="brand-sub">${escapeHtml(LIBRARY.siteSubtitle)}</span>
          </a>
          <div class="nav-actions">
            ${
              state.authorUnlocked
                ? `<button class="author-nav-btn unlocked" data-lock-author title="클릭하여 작가 모드 잠그기">🔓 작가 모드 ON</button>`
                : `<button class="author-nav-btn" data-open-author-modal title="미공개 초안 보기 (작가 전용)">🔒 작가</button>`
            }
            <div class="theme-pills" role="group" aria-label="화면 테마">
              <button class="theme-pill ${t === "light" ? "active" : ""}" data-set-theme="light">라이트</button>
              <button class="theme-pill ${t === "sepia" ? "active" : ""}" data-set-theme="sepia">세피아</button>
              <button class="theme-pill ${t === "dark" ? "active" : ""}" data-set-theme="dark">다크</button>
            </div>
          </div>
        </div>
      </header>
      ${renderAuthorModal()}
    `;
  }

  // ── Typographic Cover Fallback for Private Draft Novels ──
  function renderPrivateCover(novel) {
    const accent = novel.coverAccent || "linear-gradient(155deg, #1b2434 0%, #0f1623 55%, #231b2e 100%)";
    const emblem = novel.coverEmblem || "◈";
    return `
      <div class="private-cover" style="background:${escapeHtml(accent)};">
        <div class="private-cover-top">🔒 AUTHOR ARCHIVE</div>
        <div class="private-cover-emblem">${escapeHtml(emblem)}</div>
        <div class="private-cover-bottom">
          ${novel.subtitle ? `<div class="private-cover-sub">${escapeHtml(novel.subtitle)}</div>` : ""}
          <div class="private-cover-title">${escapeHtml(novel.title)}</div>
        </div>
      </div>
    `;
  }

  // ── Rich Worldbuilding: Official Parchment Compendium (Click-to-Read Chapters) ──
  function getParchmentClass() {
    return state.parchmentMode === "parchment" ? "is-parchment" : "is-night-vellum";
  }

  function renderParchmentToggle() {
    const isParchment = state.parchmentMode === "parchment";
    return `
      <button class="grimoire-mode-btn" data-toggle-parchment title="양피지 밝기 전환">
        ${isParchment ? "🕯 야간 서책" : "📜 양피지 보기"}
      </button>
    `;
  }

  function renderCompendiumToc(compendium, novel) {
    const volumes = compendium.volumes || [];
    const chapters = compendium.chapters || [];
    const chapterMap = new Map(chapters.map((c) => [c.id, c]));

    const groupedHtml = volumes.length > 0
      ? volumes
          .map((vol) => {
            const volChapters = (vol.chapterIds || [])
              .map((id) => chapterMap.get(id))
              .filter(Boolean);
            return `
              <section class="toc-volume">
                <div class="toc-volume-head">
                  <span class="toc-volume-num">${escapeHtml(vol.label)}</span>
                  <h4 class="toc-volume-title">${escapeHtml(vol.title)}</h4>
                  ${vol.desc ? `<span class="toc-volume-desc">${escapeHtml(vol.desc)}</span>` : ""}
                </div>
                <div class="toc-chapter-list">
                  ${volChapters
                    .map(
                      (ch) => `
                        <button type="button" class="toc-chapter-row" data-open-chapter="${escapeHtml(ch.id)}">
                          <div class="toc-ch-left">
                            <span class="toc-ch-roman">${escapeHtml(ch.roman || "")}</span>
                            <div class="toc-ch-text">
                              <div class="toc-ch-title-row">
                                <span class="toc-ch-num">${escapeHtml(ch.numberLabel)}</span>
                                <span class="toc-ch-title">${escapeHtml(ch.title)}</span>
                              </div>
                              ${ch.subtitle ? `<div class="toc-ch-sub">${escapeHtml(ch.subtitle)}</div>` : ""}
                            </div>
                          </div>
                          <span class="toc-ch-arrow">펼치기 →</span>
                        </button>
                      `
                    )
                    .join("")}
                </div>
              </section>
            `;
          })
          .join("")
      : `<div class="toc-chapter-list">
          ${chapters
            .map(
              (ch) => `
                <button type="button" class="toc-chapter-row" data-open-chapter="${escapeHtml(ch.id)}">
                  <div class="toc-ch-left">
                    <span class="toc-ch-roman">${escapeHtml(ch.roman || "")}</span>
                    <div class="toc-ch-text">
                      <div class="toc-ch-title-row">
                        <span class="toc-ch-num">${escapeHtml(ch.numberLabel)}</span>
                        <span class="toc-ch-title">${escapeHtml(ch.title)}</span>
                      </div>
                      ${ch.subtitle ? `<div class="toc-ch-sub">${escapeHtml(ch.subtitle)}</div>` : ""}
                    </div>
                  </div>
                  <span class="toc-ch-arrow">펼치기 →</span>
                </button>
              `
            )
            .join("")}
        </div>`;

    const appendices = [];
    if (novel.historyMatrix) {
      appendices.push({
        subtab: "history",
        label: "부록 I",
        title: "역사 · 세력 계보 연표",
        desc: "시대별 흐름과 세력·가문 계보, 9~10성 전설 일람"
      });
    }
    if (novel.elementCodex) {
      appendices.push({
        subtab: "elements",
        label: "부록 II",
        title: "속성별 마법 도감",
        desc: "속성별 4대 지표, 대표 유파와 기술, 실전 운용록"
      });
    }
    if (novel.worldAtlasHtml) {
      appendices.push({
        subtab: "atlas",
        label: "부록 III",
        title: "대륙 공식 지도",
        desc: "전체 대륙과 권역별 동일 비율 확대 아틀라스"
      });
    }

    return `
      <div class="grimoire-sheet ${getParchmentClass()}">
        <div class="grimoire-inner">
          <div class="grimoire-top-tools">
            <span class="grimoire-seal">${escapeHtml(compendium.seal || "공식 세계관 전서")}</span>
            ${renderParchmentToggle()}
          </div>

          <header class="grimoire-cover-head">
            ${compendium.latinSubtitle ? `<div class="grimoire-latin">${escapeHtml(compendium.latinSubtitle)}</div>` : ""}
            <h2 class="grimoire-book-title">${escapeHtml(compendium.bookTitle || "세계관 전서")}</h2>
            <div class="grimoire-ornament"><span>✦</span></div>
            ${compendium.preface ? `<p class="grimoire-preface">${escapeHtml(compendium.preface)}</p>` : ""}
            ${compendium.compilerNote ? `<div class="grimoire-compiler">${escapeHtml(compendium.compilerNote)}</div>` : ""}
          </header>

          <div class="toc-volumes-wrap">
            ${groupedHtml}
          </div>

          ${
            appendices.length > 0
              ? `<section class="toc-appendix-sec">
                  <div class="toc-volume-head">
                    <span class="toc-volume-num">APPENDIX</span>
                    <h4 class="toc-volume-title">특별 부록 · 도감 및 아틀라스</h4>
                  </div>
                  <div class="toc-appendix-grid">
                    ${appendices
                      .map(
                        (ap) => `
                          <button type="button" class="toc-appendix-card" data-world-subtab="${escapeHtml(ap.subtab)}">
                            <span class="toc-appendix-label">${escapeHtml(ap.label)}</span>
                            <div class="toc-appendix-title">${escapeHtml(ap.title)}</div>
                            <div class="toc-appendix-desc">${escapeHtml(ap.desc)}</div>
                          </button>
                        `
                      )
                      .join("")}
                  </div>
                </section>`
              : ""
          }
        </div>
      </div>
    `;
  }

  function renderCompendiumChapter(compendium, chapterId) {
    const chapters = compendium.chapters || [];
    const idx = chapters.findIndex((c) => c.id === chapterId);
    const ch = chapters[idx];
    if (!ch) return renderCompendiumToc(compendium, {});

    const prevCh = idx > 0 ? chapters[idx - 1] : null;
    const nextCh = idx < chapters.length - 1 ? chapters[idx + 1] : null;

    return `
      <article class="grimoire-sheet grimoire-folio ${getParchmentClass()}">
        <div class="grimoire-inner">
          <div class="folio-topbar">
            <button type="button" class="folio-back-btn" data-open-chapter="">← 전서 목차로</button>
            <div class="folio-topbar-right">
              <span class="folio-page-pos">${escapeHtml(ch.numberLabel)} · ${idx + 1} / ${chapters.length}</span>
              ${renderParchmentToggle()}
            </div>
          </div>

          <header class="folio-header">
            <div class="folio-kicker">
              ${ch.volumeLabel ? `<span>${escapeHtml(ch.volumeLabel)}</span>` : ""}
              ${ch.roman ? `<span>CAPUT ${escapeHtml(ch.roman)}</span>` : ""}
            </div>
            <h2 class="folio-title">${escapeHtml(ch.title)}</h2>
            ${ch.subtitle ? `<p class="folio-subtitle">${escapeHtml(ch.subtitle)}</p>` : ""}
            <div class="grimoire-ornament"><span>❖</span></div>
            ${
              ch.epigraph
                ? `<blockquote class="folio-epigraph">
                    <p>“${escapeHtml(ch.epigraph.text)}”</p>
                    ${ch.epigraph.source ? `<footer>— ${escapeHtml(ch.epigraph.source)}</footer>` : ""}
                  </blockquote>`
                : ""
            }
          </header>

          <div class="folio-body">
            ${(ch.sections || [])
              .map(
                (sec) => `
                  <section class="folio-section">
                    ${sec.heading ? `<h3 class="folio-sec-heading">${escapeHtml(sec.heading)}</h3>` : ""}
                    ${(sec.paragraphs || [])
                      .map((p) => `<p class="folio-para">${escapeHtml(p)}</p>`)
                      .join("")}
                    ${
                      sec.bullets && sec.bullets.length > 0
                        ? `<ul class="folio-bullets">
                            ${sec.bullets
                              .map((b) =>
                                typeof b === "string"
                                  ? `<li>${escapeHtml(b)}</li>`
                                  : `<li><strong>${escapeHtml(b.lead)}</strong> — ${escapeHtml(b.text)}</li>`
                              )
                              .join("")}
                          </ul>`
                        : ""
                    }
                    ${
                      sec.table
                        ? `<div class="folio-table-wrap">
                            <table class="folio-table">
                              <thead>
                                <tr>${(sec.table.headers || []).map((h) => `<th>${escapeHtml(h)}</th>`).join("")}</tr>
                              </thead>
                              <tbody>
                                ${(sec.table.rows || [])
                                  .map(
                                    (row) =>
                                      `<tr>${row
                                        .map((cell, ci) =>
                                          ci === 0
                                            ? `<td class="folio-td-key">${escapeHtml(cell)}</td>`
                                            : `<td>${escapeHtml(cell)}</td>`
                                        )
                                        .join("")}</tr>`
                                  )
                                  .join("")}
                              </tbody>
                            </table>
                          </div>`
                        : ""
                    }
                    ${
                      sec.scholarNote
                        ? `<aside class="folio-scholar-note">
                            <div class="folio-note-label">학회 주석</div>
                            <p>${escapeHtml(sec.scholarNote)}</p>
                          </aside>`
                        : ""
                    }
                  </section>
                `
              )
              .join("")}

            ${
              ch.authorNote
                ? `<details class="folio-author-note">
                    <summary>✒ 작가 비고 · 서사 및 설계 메모 펼치기</summary>
                    <p>${escapeHtml(ch.authorNote)}</p>
                  </details>`
                : ""
            }
          </div>

          <nav class="folio-footer" aria-label="장 이동">
            <button type="button" class="folio-nav-btn prev" ${prevCh ? `data-open-chapter="${escapeHtml(prevCh.id)}"` : "disabled"}>
              <span class="folio-nav-dir">← 이전 장</span>
              <span class="folio-nav-name">${prevCh ? `${escapeHtml(prevCh.numberLabel)} · ${escapeHtml(prevCh.title)}` : "전서의 첫 장입니다"}</span>
            </button>
            <button type="button" class="folio-nav-toc" data-open-chapter="">목차</button>
            <button type="button" class="folio-nav-btn next" ${nextCh ? `data-open-chapter="${escapeHtml(nextCh.id)}"` : "disabled"}>
              <span class="folio-nav-dir">다음 장 →</span>
              <span class="folio-nav-name">${nextCh ? `${escapeHtml(nextCh.numberLabel)} · ${escapeHtml(nextCh.title)}` : "전서의 마지막 장입니다"}</span>
            </button>
          </nav>
        </div>
      </article>
    `;
  }

  // ── Rich Worldbuilding: History & Faction Genealogy Matrix ──
  function renderHistoryMatrix(matrix) {
    if (!matrix) return "";
    const legend = matrix.elementLegend || [];
    const cols = matrix.columns || [];
    const eras = matrix.eras || [];

    return `
      <div class="grimoire-sheet grimoire-wide ${getParchmentClass()}">
        <div class="grimoire-inner">
          <div class="grimoire-top-tools">
            <span class="grimoire-seal">부록 I · 역사 및 세력 계보록</span>
            ${renderParchmentToggle()}
          </div>
          <div class="hm-wrap">
            <div class="hm-header">
              <div>
                <h3 class="hm-title">${escapeHtml(matrix.title || "역사 · 세력 연표")}</h3>
                ${matrix.subtitle ? `<p class="hm-subtitle">${escapeHtml(matrix.subtitle)}</p>` : ""}
              </div>
              ${
                legend.length > 0
                  ? `<div class="hm-legend">
                      ${legend
                        .map(
                          (item) =>
                            `<span class="hm-el-pill" data-el="${escapeHtml(item.id)}"><span class="hm-el-dot"></span>${escapeHtml(item.label)}</span>`
                        )
                        .join("")}
                    </div>`
                  : ""
              }
            </div>

            ${
              matrix.highlightStrip
                ? `<div class="hm-balance-bar">
                    <div class="hm-balance-label">${escapeHtml(matrix.highlightStrip.label)}</div>
                    <div class="hm-balance-chain">
                      ${(matrix.highlightStrip.items || [])
                        .map((it, idx, arr) => {
                          const sep = idx < arr.length - 1
                            ? `<span class="hm-balance-arrow">${escapeHtml(it.nextRel || "→")}</span>`
                            : "";
                          return `
                            <div class="hm-balance-node" data-el="${escapeHtml(it.element || "neutral")}">
                              <span class="hm-el-dot"></span>
                              <span class="hm-balance-name">${escapeHtml(it.name)}</span>
                              ${it.meta ? `<span class="hm-balance-meta">${escapeHtml(it.meta)}</span>` : ""}
                            </div>${sep}
                          `;
                        })
                        .join("")}
                    </div>
                    ${matrix.highlightStrip.note ? `<div class="hm-balance-note">${escapeHtml(matrix.highlightStrip.note)}</div>` : ""}
                  </div>`
                : ""
            }

            <div class="hm-scroll">
              <div class="hm-grid" style="grid-template-columns: 185px repeat(${cols.length}, minmax(215px, 1fr));">
                <div class="hm-col-head hm-col-era">시대 · 연대</div>
                ${cols
                  .map(
                    (col) => `
                      <div class="hm-col-head" style="--col-accent:${escapeHtml(col.accent || "var(--accent)")};">
                        <div class="hm-col-title">${escapeHtml(col.title)}</div>
                        ${col.subtitle ? `<div class="hm-col-sub">${escapeHtml(col.subtitle)}</div>` : ""}
                      </div>
                    `
                  )
                  .join("")}

                ${eras
                  .map(
                    (era) => `
                      <div class="hm-era-cell ${era.isCurrent ? "is-current" : ""}">
                        <div class="hm-era-badge">${escapeHtml(era.eraLabel)}</div>
                        <div class="hm-era-name">${escapeHtml(era.name)}</div>
                        <div class="hm-era-period">${escapeHtml(era.period)}</div>
                        ${era.summary ? `<div class="hm-era-summary">${escapeHtml(era.summary)}</div>` : ""}
                      </div>
                      ${cols
                        .map((col) => {
                          const cell = (era.cells && era.cells[col.id]) || null;
                          if (!cell) {
                            return `<div class="hm-cell hm-cell-empty"><span class="hm-empty-dash">—</span></div>`;
                          }
                          const events = cell.events || [];
                          const nodes = cell.nodes || [];
                          return `
                            <div class="hm-cell ${era.isCurrent ? "is-current" : ""}">
                              ${
                                events.length > 0
                                  ? `<ul class="hm-events">
                                      ${events.map((ev) => `<li>${escapeHtml(ev)}</li>`).join("")}
                                    </ul>`
                                  : ""
                              }
                              ${
                                nodes.length > 0
                                  ? `<div class="hm-nodes">
                                      ${nodes
                                        .map(
                                          (nd) => `
                                            <div class="hm-node" data-el="${escapeHtml(nd.element || "neutral")}">
                                              <div class="hm-node-top">
                                                <span class="hm-el-dot"></span>
                                                <span class="hm-node-name">${escapeHtml(nd.name)}</span>
                                                ${nd.rank ? `<span class="hm-node-rank">${escapeHtml(nd.rank)}</span>` : ""}
                                              </div>
                                              ${nd.school ? `<div class="hm-node-school">${escapeHtml(nd.school)}</div>` : ""}
                                              ${nd.note ? `<div class="hm-node-note">${escapeHtml(nd.note)}</div>` : ""}
                                              ${nd.lineage ? `<div class="hm-node-lineage">${escapeHtml(nd.lineage)}</div>` : ""}
                                            </div>
                                          `
                                        )
                                        .join("")}
                                    </div>`
                                  : ""
                              }
                            </div>
                          `;
                        })
                        .join("")}
                    `
                  )
                  .join("")}
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  // ── Rich Worldbuilding: Element-Grouped Magic Codex (Click-to-Read Folio) ──
  function renderElementCodex(codex) {
    if (!codex) return "";
    const elements = codex.elements || [];
    const commonMechanics = codex.commonMechanics || [];
    const selectedIdx = state.selectedElementId
      ? elements.findIndex((el) => el.id === state.selectedElementId)
      : -1;
    const selectedEl = selectedIdx >= 0 ? elements[selectedIdx] : null;

    function renderStatRow(label, rank, note) {
      const pct = Math.max(18, (6 - rank) * 20);
      return `
        <div class="el-stat-row">
          <div class="el-stat-head">
            <span>${escapeHtml(label)}</span>
            <span class="el-stat-val">${rank}위${note ? ` · ${escapeHtml(note)}` : ""}</span>
          </div>
          <div class="el-stat-track">
            <div class="el-stat-fill" style="width:${pct}%;"></div>
          </div>
        </div>
      `;
    }

    if (!selectedEl) {
      return `
        <div class="grimoire-sheet grimoire-wide ${getParchmentClass()}">
          <div class="grimoire-inner">
            <div class="grimoire-top-tools">
              <span class="grimoire-seal">부록 II · 오대 속성 마법 도감</span>
              ${renderParchmentToggle()}
            </div>

            <div class="el-codex-wrap">
              <div class="hm-header">
                <div>
                  <h3 class="hm-title">${escapeHtml(codex.title || "속성별 마법 도감")}</h3>
                  ${codex.subtitle ? `<p class="hm-subtitle">${escapeHtml(codex.subtitle)}</p>` : ""}
                </div>
              </div>

              ${
                commonMechanics.length > 0
                  ? `<div class="el-mechanics-grid">
                      ${commonMechanics
                        .map(
                          (m) => `
                            <div class="el-mech-card">
                              <div class="el-mech-title">${escapeHtml(m.title)}</div>
                              <div class="el-mech-desc">${escapeHtml(m.desc)}</div>
                            </div>
                          `
                        )
                        .join("")}
                    </div>`
                  : ""
              }

              <div class="el-index-grid">
                ${elements
                  .map((el) => {
                    const schoolCount = (el.schools || []).length;
                    const techCount = (el.schools || []).reduce((acc, s) => acc + (s.techniques || []).length, 0);
                    return `
                      <button type="button" class="el-index-card" data-el="${escapeHtml(el.id)}" data-open-element="${escapeHtml(el.id)}">
                        <div class="el-index-top">
                          <span class="el-icon-badge">${escapeHtml(el.symbol || "◆")}</span>
                          <div class="el-index-titles">
                            <div class="el-index-name">${escapeHtml(el.name)}</div>
                            ${el.tagline ? `<div class="el-index-tag">${escapeHtml(el.tagline)}</div>` : ""}
                          </div>
                        </div>
                        <div class="el-compat-row">
                          ${el.strongAgainst ? `<span class="el-compat-chip strong">우위 &gt; ${escapeHtml(el.strongAgainst)}</span>` : ""}
                          ${el.weakAgainst ? `<span class="el-compat-chip weak">열세 &lt; ${escapeHtml(el.weakAgainst)}</span>` : ""}
                          ${el.compatNote ? `<span class="el-compat-chip neutral">${escapeHtml(el.compatNote)}</span>` : ""}
                        </div>
                        ${
                          el.stats
                            ? `<div class="el-mini-stats">
                                <span>밀도 <strong>${el.stats.density}위</strong></span>
                                <span>양 <strong>${el.stats.volume}위</strong></span>
                                <span>시전 <strong>${el.stats.cast}위</strong></span>
                                <span>지속 <strong>${el.stats.duration}위</strong></span>
                              </div>`
                            : ""
                        }
                        <div class="el-index-foot">
                          <span>유파 ${schoolCount}개 · 기술 ${techCount}종</span>
                          <span class="toc-ch-arrow">도감 펼치기 →</span>
                        </div>
                      </button>
                    `;
                  })
                  .join("")}
              </div>
            </div>
          </div>
        </div>
      `;
    }

    const prevEl = selectedIdx > 0 ? elements[selectedIdx - 1] : null;
    const nextEl = selectedIdx < elements.length - 1 ? elements[selectedIdx + 1] : null;

    return `
      <article class="grimoire-sheet grimoire-wide ${getParchmentClass()}">
        <div class="grimoire-inner">
          <div class="folio-topbar">
            <button type="button" class="folio-back-btn" data-open-element="">← 속성 도감 목차로</button>
            <div class="folio-topbar-right">
              <div class="el-quick-pills">
                ${elements
                  .map(
                    (el) => `
                      <button type="button" class="el-filter-pill ${el.id === selectedEl.id ? "active" : ""}" data-el="${escapeHtml(el.id)}" data-open-element="${escapeHtml(el.id)}">
                        <span class="hm-el-dot"></span>${escapeHtml(el.shortName || el.name.split(" ")[0])}
                      </button>
                    `
                  )
                  .join("")}
              </div>
              ${renderParchmentToggle()}
            </div>
          </div>

          <div class="el-card el-folio-card" data-el="${escapeHtml(selectedEl.id)}">
            <div class="el-card-head">
              <div class="el-card-title-group">
                <span class="el-icon-badge">${escapeHtml(selectedEl.symbol || "◆")}</span>
                <div>
                  <h4 class="el-card-title">${escapeHtml(selectedEl.name)}</h4>
                  ${selectedEl.tagline ? `<div class="el-card-tagline">${escapeHtml(selectedEl.tagline)}</div>` : ""}
                </div>
              </div>
              <div class="el-compat-row">
                ${selectedEl.strongAgainst ? `<span class="el-compat-chip strong">우위 &gt; ${escapeHtml(selectedEl.strongAgainst)}</span>` : ""}
                ${selectedEl.weakAgainst ? `<span class="el-compat-chip weak">열세 &lt; ${escapeHtml(selectedEl.weakAgainst)}</span>` : ""}
                ${selectedEl.compatNote ? `<span class="el-compat-chip neutral">${escapeHtml(selectedEl.compatNote)}</span>` : ""}
              </div>
            </div>

            <div class="el-card-body">
              <div class="el-meta-col">
                ${
                  selectedEl.stats
                    ? `<div class="el-panel-box">
                        <div class="el-box-label">4대 지표 성향 (1위일수록 우수)</div>
                        <div class="el-stats-list">
                          ${renderStatRow("밀도", selectedEl.stats.density, selectedEl.stats.densityNote)}
                          ${renderStatRow("양 (범위)", selectedEl.stats.volume, selectedEl.stats.volumeNote)}
                          ${renderStatRow("시전시간", selectedEl.stats.cast, selectedEl.stats.castNote)}
                          ${renderStatRow("지속시간", selectedEl.stats.duration, selectedEl.stats.durationNote)}
                        </div>
                      </div>`
                    : ""
                }
                <div class="el-panel-box">
                  <div class="el-box-label">속성 기본 규칙</div>
                  <dl class="el-meta-dl">
                    ${selectedEl.bodyAffinity ? `<div><dt>신체 적성</dt><dd>${escapeHtml(selectedEl.bodyAffinity)}</dd></div>` : ""}
                    ${selectedEl.environment ? `<div><dt>발현 · 환경</dt><dd>${escapeHtml(selectedEl.environment)}</dd></div>` : ""}
                    ${selectedEl.factions ? `<div><dt>대표 세력</dt><dd>${escapeHtml(selectedEl.factions)}</dd></div>` : ""}
                    ${selectedEl.namingTone ? `<div><dt>작명 톤</dt><dd>${escapeHtml(selectedEl.namingTone)}</dd></div>` : ""}
                  </dl>
                </div>
              </div>

              <div class="el-content-col">
                <div class="el-panel-box">
                  <div class="el-box-label">대표 유파(○○류) 및 기술 목록</div>
                  <div class="el-schools-list">
                    ${(selectedEl.schools || [])
                      .map(
                        (sc) => `
                          <div class="el-school-item">
                            <div class="el-school-head">
                              <span class="el-school-name">${escapeHtml(sc.name)}</span>
                              ${sc.tier ? `<span class="el-school-tier">${escapeHtml(sc.tier)}</span>` : ""}
                              ${sc.master ? `<span class="el-school-master">${escapeHtml(sc.master)}</span>` : ""}
                            </div>
                            ${sc.summary ? `<div class="el-school-summary">${escapeHtml(sc.summary)}</div>` : ""}
                            <div class="el-tech-list">
                              ${(sc.techniques || [])
                                .map((t) =>
                                  typeof t === "string"
                                    ? `<span class="el-tech-chip">${escapeHtml(t)}</span>`
                                    : `<span class="el-tech-chip"><strong>${escapeHtml(t.name)}</strong>${t.note ? ` · ${escapeHtml(t.note)}` : ""}</span>`
                                )
                                .join("")}
                            </div>
                          </div>
                        `
                      )
                      .join("")}
                  </div>
                </div>

                <div class="el-panel-box el-tactics-box">
                  <div class="el-box-label">실전 운용법 · 전술 아카이브</div>
                  ${
                    selectedEl.tactics && selectedEl.tactics.length > 0
                      ? `<ul class="el-tactics-list">
                          ${selectedEl.tactics.map((tac) => `<li>${escapeHtml(tac)}</li>`).join("")}
                        </ul>`
                      : ""
                  }
                  ${
                    selectedEl.memoNote
                      ? `<div class="el-memo-slot">📝 ${escapeHtml(selectedEl.memoNote)}</div>`
                      : ""
                  }
                </div>
              </div>
            </div>
          </div>

          <nav class="folio-footer" aria-label="속성 이동">
            <button type="button" class="folio-nav-btn prev" ${prevEl ? `data-open-element="${escapeHtml(prevEl.id)}"` : "disabled"}>
              <span class="folio-nav-dir">← 이전 속성</span>
              <span class="folio-nav-name">${prevEl ? escapeHtml(prevEl.name) : "도감의 첫 속성입니다"}</span>
            </button>
            <button type="button" class="folio-nav-toc" data-open-element="">도감 목차</button>
            <button type="button" class="folio-nav-btn next" ${nextEl ? `data-open-element="${escapeHtml(nextEl.id)}"` : "disabled"}>
              <span class="folio-nav-dir">다음 속성 →</span>
              <span class="folio-nav-name">${nextEl ? escapeHtml(nextEl.name) : "도감의 마지막 속성입니다"}</span>
            </button>
          </nav>
        </div>
      </article>
    `;
  }

  // ── Rich Worldbuilding: Embedded Interactive Atlas ──
  function renderWorldAtlas() {
    return `
      <div class="world-atlas-wrap">
        <iframe
          id="world-atlas-frame"
          class="world-atlas-frame"
          sandbox="allow-scripts"
          title="공식 세계 지도"
        ></iframe>
      </div>
    `;
  }

  function hydrateWorldAtlas(novel) {
    const frame = document.getElementById("world-atlas-frame");
    if (!frame || !novel || !novel.worldAtlasHtml) return;
    frame.onload = () => {
      try {
        frame.contentWindow.postMessage({ type: "set-theme", theme: state.settings.theme }, "*");
      } catch {}
    };
    frame.srcdoc = novel.worldAtlasHtml;
  }

  function syncAtlasTheme() {
    const frame = document.getElementById("world-atlas-frame");
    if (!frame || !frame.contentWindow) return;
    try {
      frame.contentWindow.postMessage({ type: "set-theme", theme: state.settings.theme }, "*");
    } catch {}
  }

  // ── Home View (Multi-Novel Bookshelf) ──
  function renderHome() {
    const mergedNovels = getAllNovels();
    const featured = mergedNovels.find((n) => !n.isPlaceholder && !n.isPrivateNovel) || mergedNovels[0];
    const hist = state.history[featured.id];
    const continueEp =
      hist && featured.episodes.find((e) => e.id === hist.lastEpId);
    const firstEp = featured.episodes[0];
    const totalChars = featured.episodes.reduce((acc, e) => acc + countChars(e.content), 0);

    const filters = ["전체", "연재중", "완결", "준비중"];
    const filteredNovels = mergedNovels.filter((n) =>
      state.filter === "전체" ? true : n.status === state.filter
    );

    return `
      ${renderNavbar()}
      <main class="container">
        <section class="hero">
          <a href="#/novel/${featured.id}" class="hero-cover-wrap">
            <img src="${featured.cover}" alt="${escapeHtml(featured.title)} 표지" />
          </a>
          <div>
            <div class="hero-kicker">FEATURED NOVEL · ${escapeHtml(featured.status)}</div>
            <h1 class="hero-title">${escapeHtml(featured.title)}</h1>
            <p class="hero-logline">${escapeHtml(featured.logline)}</p>
            <div class="badge-row">
              <span class="badge status-active">${escapeHtml(featured.status)}</span>
              ${featured.genres.map((g) => `<span class="badge">${escapeHtml(g)}</span>`).join("")}
              <span class="badge">총 ${featured.episodes.length}화 · 약 ${formatNumber(totalChars)}자</span>
            </div>
            <p class="hero-synopsis">${escapeHtml(featured.synopsis)}</p>
            <div class="btn-row">
              ${
                continueEp
                  ? `<a href="#/novel/${featured.id}/ep/${continueEp.id}" class="btn btn-primary">이어 읽기 (${escapeHtml(continueEp.numberLabel)} · ${escapeHtml(continueEp.title)})</a>`
                  : firstEp
                  ? `<a href="#/novel/${featured.id}/ep/${firstEp.id}" class="btn btn-primary">프롤로그부터 읽기</a>`
                  : ""
              }
              <a href="#/novel/${featured.id}" class="btn btn-secondary">작품 상세 · 세계관 보기</a>
            </div>
          </div>
        </section>

        <section>
          <div class="section-head">
            <h2 class="section-title">전체 작품</h2>
            <div class="filter-pills">
              ${filters
                .map(
                  (f) =>
                    `<button class="filter-pill ${state.filter === f ? "active" : ""}" data-filter="${f}">${f}</button>`
                )
                .join("")}
            </div>
          </div>

          ${
            filteredNovels.length === 0
              ? `<div class="empty-state">해당 상태의 작품이 아직 없습니다.</div>`
              : `<div class="novel-grid">
                  ${filteredNovels
                    .map((novel) => {
                      const epCount = novel.episodes.length;
                      return `
                        <a href="#/novel/${novel.id}" class="novel-card ${novel.isPlaceholder ? "placeholder" : ""} ${novel.isPrivateNovel ? "is-private" : ""}">
                          <div class="novel-card-cover">
                            ${
                              novel.cover
                                ? `<img src="${novel.cover}" alt="${escapeHtml(novel.title)}" />`
                                : novel.isPrivateNovel
                                ? renderPrivateCover(novel)
                                : `<div class="placeholder-cover">
                                     <div class="placeholder-plus">+</div>
                                     <div>새 작품 추가 예정</div>
                                   </div>`
                            }
                          </div>
                          <div class="novel-card-body">
                            <div class="badge-row" style="margin-bottom:8px;">
                              ${novel.isPrivateNovel ? `<span class="draft-chip">🔒 비공개 · 기획</span>` : ""}
                              <span class="badge ${novel.status === "연재중" ? "status-active" : ""}">${escapeHtml(novel.status)}</span>
                              ${novel.genres
                                .slice(0, 2)
                                .map((g) => `<span class="badge">${escapeHtml(g)}</span>`)
                                .join("")}
                            </div>
                            <h3 class="novel-card-title">${escapeHtml(novel.title)}</h3>
                            <div class="novel-card-meta">${epCount > 0 ? `총 ${epCount}화 · ${novel.updatedAt}` : novel.isPrivateNovel ? `세계관 정리본 · ${novel.updatedAt}` : "연재 준비 중"}</div>
                            <p class="novel-card-desc">${escapeHtml(novel.logline)}</p>
                          </div>
                        </a>
                      `;
                    })
                    .join("")}
                </div>`
          }
        </section>
      </main>
      <footer class="site-footer">
        ${escapeHtml(LIBRARY.siteTitle)} · 개인 소설 연재 및 설정 아카이브
      </footer>
    `;
  }

  // ── Novel Detail View (Episodes / Worldbuilding / Characters) ──
  function renderDetail(novelId) {
    const novel = getNovelById(novelId);
    if (!novel) {
      return `
        ${renderNavbar()}
        <main class="container">
          <div class="empty-state">
            <p style="margin:0 0 16px;">작품을 찾을 수 없습니다.${!state.authorUnlocked ? " 비공개 기획 작품이라면 작가 모드를 해제해 주세요." : ""}</p>
            <div class="btn-row" style="justify-content:center;">
              ${!state.authorUnlocked ? `<button class="btn btn-primary" data-open-author-modal>🔒 작가 모드 열기</button>` : ""}
              <a href="#/" class="btn btn-secondary">서재로 돌아가기</a>
            </div>
          </div>
        </main>
      `;
    }

    if (state.lastDetailNovelId !== novel.id) {
      state.lastDetailNovelId = novel.id;
      state.detailTab = novel.episodes.length > 0 ? "episodes" : "world";
      state.worldSubTab = "overview";
      state.worldChapterId = null;
      state.selectedElementId = null;
    }

    const hist = state.history[novel.id] || { lastEpId: null, readIds: [] };
    const continueEp = novel.episodes.find((e) => e.id === hist.lastEpId);
    const firstEp = novel.episodes[0];
    const totalChars = novel.episodes.reduce((acc, e) => acc + countChars(e.content), 0);

    const covers = novel.covers && novel.covers.length > 0 ? novel.covers : novel.cover ? [{ label: "표지", src: novel.cover }] : [];
    const activeCover = covers[state.coverIndex] || covers[0];

    const latestEp = novel.episodes.length > 0 ? novel.episodes[novel.episodes.length - 1] : null;
    const latestEpNum = latestEp
      ? typeof latestEp.epNum === "number"
        ? latestEp.epNum
        : novel.episodes.length - 1
      : -1;

    const availableWorld = novel.isPrivateNovel
      ? novel.worldbuilding
      : novel.worldbuilding.filter((item) => (item.unlockEp ?? 0) <= latestEpNum);
    const availableChars = novel.isPrivateNovel
      ? novel.characters
      : novel.characters.filter((ch) => (ch.unlockEp ?? 0) <= latestEpNum);
    const worldCount = novel.worldCompendium
      ? (novel.worldCompendium.chapters || []).length
      : availableWorld.length;
    const hasStructuredWorld = Boolean(
      novel.worldCompendium || novel.historyMatrix || novel.elementCodex || novel.worldAtlasHtml
    );

    function epTagLabel(epNum) {
      return epNum === 0 ? "프롤로그 기준" : `${epNum}화 기준`;
    }

    function renderSpoilerGate(sectionName, count) {
      const latestText = latestEp
        ? `${latestEp.numberLabel} · ${latestEp.title}`
        : "최신화";
      return `
        <div class="spoiler-gate">
          <div class="spoiler-gate-icon">🔒</div>
          <h3 class="spoiler-gate-title">스포일러 방지 보호 중</h3>
          <p class="spoiler-gate-desc">
            이 ${escapeHtml(sectionName)} 탭은 현재 공개된 최신화(<strong>${escapeHtml(latestText)}</strong>)까지 밝혀진 내용(${count}건)만 반영되어 있습니다.<br>
            아직 최신화까지 읽지 않으셨다면 스포일러가 될 수 있습니다.
          </p>
          <button class="btn btn-primary" data-toggle-codex>
            최신화(${escapeHtml(latestEp ? latestEp.numberLabel : "최신")}) 기준 ${escapeHtml(sectionName)} 보기
          </button>
        </div>
      `;
    }

    let tabContent = "";

    if (state.detailTab === "episodes") {
      if (novel.episodes.length === 0) {
        tabContent = `<div class="empty-state">아직 등록된 회차가 없습니다.<br><code>data/library.js</code>에 새 회차를 추가하면 이곳에 표시됩니다.</div>`;
      } else {
        const list =
          state.episodeSort === "asc"
            ? [...novel.episodes]
            : [...novel.episodes].reverse();

        tabContent = `
          ${
            state.authorUnlocked
              ? `<div class="author-mode-banner">
                   <span>🔓 <strong>작가 모드 활성화</strong> — 문체 테스트본(${novel.overrideCount || 0}화) · 미공개 초안(${novel.draftCount || 0}화) · 텍스트 모션 연출 적용 중</span>
                   <button class="filter-pill" data-lock-author>🔒 원본 보기 (끄기)</button>
                 </div>`
              : ""
          }
          <div style="display:flex;justify-content:flex-end;margin-bottom:12px;">
            <button class="filter-pill" data-toggle-sort>
              정렬: ${state.episodeSort === "asc" ? "첫화부터 ↑" : "최신순 ↓"}
            </button>
          </div>
          <div class="episode-list">
            ${list
              .map((ep) => {
                const chars = countChars(ep.content);
                const mins = estimateMinutes(chars);
                const isRead = hist.readIds.includes(ep.id);
                return `
                  <a href="#/novel/${novel.id}/ep/${ep.id}" class="episode-row ${isRead ? "read" : ""} ${ep.isDraft ? "is-draft" : ""}">
                    <div class="episode-left">
                      <span class="episode-num">${escapeHtml(ep.numberLabel)}</span>
                      <span class="episode-name">${escapeHtml(ep.title)}</span>
                      ${ep.isDraft ? `<span class="draft-chip">초안 · 테스트</span>` : ep.isStyleTest ? `<span class="test-chip">문체 테스트</span>` : ""}
                    </div>
                    <div class="episode-right">
                      ${isRead ? `<span class="read-chip">읽음</span>` : ""}
                      <span>${formatNumber(chars)}자 · 약 ${mins}분</span>
                      <span>${escapeHtml(ep.date)}</span>
                    </div>
                  </a>
                `;
              })
              .join("")}
          </div>
        `;
      }
    } else if (state.detailTab === "world") {
      if (availableWorld.length === 0 && !hasStructuredWorld) {
        tabContent = `<div class="empty-state">현재 최신화 기준으로 공개된 세계관 설정이 아직 없습니다.</div>`;
      } else if (!novel.isPrivateNovel && !state.codexUnlocked) {
        tabContent = renderSpoilerGate("세계관", availableWorld.length);
      } else {
        const subTabsHtml = hasStructuredWorld
          ? `<div class="world-subtabs" role="tablist" aria-label="세계관 세부 보기">
              <button class="world-subtab-btn ${state.worldSubTab === "overview" ? "active" : ""}" data-world-subtab="overview">
                ${novel.worldCompendium ? "📖 세계관 전서" : "핵심 세계관"} <span class="tab-count">${worldCount}</span>
              </button>
              ${
                novel.historyMatrix
                  ? `<button class="world-subtab-btn ${state.worldSubTab === "history" ? "active" : ""}" data-world-subtab="history">
                      ⏳ 역사 · 세력 연표
                    </button>`
                  : ""
              }
              ${
                novel.elementCodex
                  ? `<button class="world-subtab-btn ${state.worldSubTab === "elements" ? "active" : ""}" data-world-subtab="elements">
                      ✦ 속성별 마법 도감
                    </button>`
                  : ""
              }
              ${
                novel.worldAtlasHtml
                  ? `<button class="world-subtab-btn ${state.worldSubTab === "atlas" ? "active" : ""}" data-world-subtab="atlas">
                      🗺 공식 지도
                    </button>`
                  : ""
              }
            </div>`
          : "";

        let worldBodyHtml = "";
        if (state.worldSubTab === "history" && novel.historyMatrix) {
          worldBodyHtml = renderHistoryMatrix(novel.historyMatrix);
        } else if (state.worldSubTab === "elements" && novel.elementCodex) {
          worldBodyHtml = renderElementCodex(novel.elementCodex);
        } else if (state.worldSubTab === "atlas" && novel.worldAtlasHtml) {
          worldBodyHtml = renderWorldAtlas();
        } else if (novel.worldCompendium) {
          worldBodyHtml = state.worldChapterId
            ? renderCompendiumChapter(novel.worldCompendium, state.worldChapterId)
            : renderCompendiumToc(novel.worldCompendium, novel);
        } else {
          worldBodyHtml = `
            <div class="codex-grid">
              ${availableWorld
                .map(
                  (item) => `
                    <article class="codex-card">
                      <div class="codex-cat">
                        <span>${escapeHtml(item.category)}</span>
                        ${
                          novel.isPrivateNovel
                            ? item.tag
                              ? `<span class="unlock-chip">${escapeHtml(item.tag)}</span>`
                              : ""
                            : `<span class="unlock-chip">${escapeHtml(epTagLabel(item.unlockEp ?? 0))}</span>`
                        }
                      </div>
                      <h3 class="codex-title">${escapeHtml(item.title)}</h3>
                      <p class="codex-summary">${escapeHtml(item.summary)}</p>
                      <p class="codex-detail">${escapeHtml(item.detail)}</p>
                    </article>
                  `
                )
                .join("")}
            </div>
          `;
        }

        const bannerHtml = novel.isPrivateNovel
          ? `<div class="author-mode-banner">
              <span>🔓 <strong>작가 전용 비공개 설정집</strong> — ${escapeHtml(novel.archiveVersion || "구상·세계관 최신 정리본")}</span>
              <button class="filter-pill" data-lock-author>🔒 작가 모드 잠그기</button>
            </div>`
          : `<div class="codex-banner">
              <span>현재 공개된 최신화(<strong>${escapeHtml(latestEp.numberLabel)} · ${escapeHtml(latestEp.title)}</strong>) 기준으로 밝혀진 세계관만 표시됩니다.</span>
              <button class="filter-pill" data-toggle-codex>🔒 다시 가리기</button>
            </div>`;

        tabContent = `${bannerHtml}${subTabsHtml}${worldBodyHtml}`;
      }
    } else if (state.detailTab === "characters") {
      if (availableChars.length === 0) {
        tabContent = `<div class="empty-state">현재 공개된 인물 프로필이 아직 없습니다.</div>`;
      } else if (!novel.isPrivateNovel && !state.codexUnlocked) {
        tabContent = renderSpoilerGate("인물 프로필", availableChars.length);
      } else {
        const charBanner = novel.isPrivateNovel
          ? `<div class="author-mode-banner">
              <span>🔓 <strong>작가 전용 인물 시드 · 초안</strong> — 세부 인물은 세계관 확정 후 보강됩니다.</span>
              <button class="filter-pill" data-lock-author>🔒 작가 모드 잠그기</button>
            </div>`
          : `<div class="codex-banner">
              <span>현재 공개된 최신화(<strong>${escapeHtml(latestEp.numberLabel)} · ${escapeHtml(latestEp.title)}</strong>)까지 등장한 인물과 정보만 표시됩니다.</span>
              <button class="filter-pill" data-toggle-codex>🔒 다시 가리기</button>
            </div>`;
        tabContent = `
          ${charBanner}
          <div class="codex-grid">
            ${availableChars
              .map(
                (ch) => `
                  <article class="codex-card">
                    <div class="char-header">
                      <div class="char-avatar" style="background:${ch.avatarAccent || "var(--accent)"}">
                        ${escapeHtml(ch.name.charAt(0))}
                      </div>
                      <div>
                        <div class="char-name-row">
                          <h3 class="codex-title">${escapeHtml(ch.name)}</h3>
                          ${ch.hanja ? `<span class="char-hanja">${escapeHtml(ch.hanja)}</span>` : ""}
                        </div>
                        <div class="char-role">${escapeHtml(ch.role)} · ${escapeHtml(ch.tag)}</div>
                      </div>
                    </div>
                    <p class="codex-detail" style="margin-top:4px;">${escapeHtml(ch.summary)}</p>
                    <div class="trait-list">
                      ${ch.traits.map((tr) => `<span class="trait-chip">${escapeHtml(tr)}</span>`).join("")}
                    </div>
                    ${
                      ch.progressNote
                        ? `<div class="progress-note">${escapeHtml(ch.progressNote)}</div>`
                        : ""
                    }
                  </article>
                `
              )
              .join("")}
          </div>
        `;
      }
    }

    return `
      ${renderNavbar()}
      <main class="container">
        <a href="#/" class="back-link">← 전체 작품 서재로</a>

        <section class="detail-header">
          <div class="cover-column">
            <div class="hero-cover-wrap">
              ${
                activeCover
                  ? `<img src="${activeCover.src}" alt="${escapeHtml(novel.title)}" />`
                  : novel.isPrivateNovel
                  ? renderPrivateCover(novel)
                  : `<div class="placeholder-cover"><div class="placeholder-plus">+</div><div>표지 준비 중</div></div>`
              }
            </div>
            ${
              covers.length > 1
                ? `<div class="cover-switcher">
                    ${covers
                      .map(
                        (c, idx) =>
                          `<button class="cover-switch-btn ${idx === state.coverIndex ? "active" : ""}" data-cover-idx="${idx}">${escapeHtml(c.label)}</button>`
                      )
                      .join("")}
                   </div>`
                : ""
            }
          </div>

          <div>
            ${novel.subtitle ? `<div class="detail-subtitle">${escapeHtml(novel.subtitle)}</div>` : ""}
            <h1 class="detail-title">${escapeHtml(novel.title)}</h1>
            <div class="badge-row">
              ${novel.isPrivateNovel ? `<span class="draft-chip">🔒 비공개 · 작가 전용</span>` : ""}
              <span class="badge ${novel.status === "연재중" ? "status-active" : ""}">${escapeHtml(novel.status)}</span>
              ${novel.genres.map((g) => `<span class="badge">${escapeHtml(g)}</span>`).join("")}
            </div>
            <div class="detail-stats">
              <span>총 ${novel.episodes.length}화</span>
              ${totalChars > 0 ? `<span>누적 ${formatNumber(totalChars)}자</span>` : ""}
              <span>최근 업데이트 ${escapeHtml(novel.updatedAt)}</span>
            </div>
            <p class="detail-synopsis">${escapeHtml(novel.synopsis)}</p>
            <div class="btn-row">
              ${
                firstEp
                  ? `<a href="#/novel/${novel.id}/ep/${firstEp.id}" class="btn btn-primary">첫 화부터 읽기</a>`
                  : ""
              }
              ${
                continueEp && continueEp.id !== firstEp?.id
                  ? `<a href="#/novel/${novel.id}/ep/${continueEp.id}" class="btn btn-secondary">이어 읽기 (${escapeHtml(continueEp.numberLabel)})</a>`
                  : ""
              }
            </div>
          </div>
        </section>

        <div class="tabs-bar">
          <div class="tabs-list" role="tablist">
            <button class="tab-btn ${state.detailTab === "episodes" ? "active" : ""}" data-tab="episodes">
              회차 목록 <span class="tab-count">${novel.episodes.length}</span>
            </button>
            <button class="tab-btn ${state.detailTab === "world" ? "active" : ""}" data-tab="world">
              세계관 <span class="tab-count">${worldCount}</span>
            </button>
            <button class="tab-btn ${state.detailTab === "characters" ? "active" : ""}" data-tab="characters">
              인물 프로필 <span class="tab-count">${availableChars.length}</span>
            </button>
          </div>
        </div>

        <section>${tabContent}</section>
      </main>
      <footer class="site-footer">
        ${escapeHtml(LIBRARY.siteTitle)} · ${escapeHtml(novel.title)}
      </footer>
    `;
  }

  // ── Dedicated Novel Reader View ──
  function renderReader(novelId, epId) {
    const novel = getNovelById(novelId);
    if (!novel) return renderDetail(novelId);
    const epIdx = novel.episodes.findIndex((e) => e.id === epId);
    const ep = novel.episodes[epIdx];
    if (!ep) return renderDetail(novelId);

    markEpisodeRead(novel.id, ep.id);

    const prevEp = epIdx > 0 ? novel.episodes[epIdx - 1] : null;
    const nextEp = epIdx < novel.episodes.length - 1 ? novel.episodes[epIdx + 1] : null;
    const chars = countChars(ep.content);
    const mins = estimateMinutes(chars);

    const s = state.settings;
    const highlightCfg =
      state.authorUnlocked && s.highlights && novel.highlights && novel.highlights[ep.id]
        ? novel.highlights[ep.id]
        : null;
    const hasHighlightForEp =
      state.authorUnlocked && novel.highlights && Boolean(novel.highlights[ep.id]);
    const fontFamily =
      s.font === "serif"
        ? "var(--font-serif)"
        : s.font === "batang"
        ? "var(--font-batang)"
        : "var(--font-sans)";

    return `
      <header class="reader-nav">
        <div class="reader-nav-inner">
          <div class="reader-nav-left">
            <a href="#/novel/${novel.id}" class="icon-btn" title="작품 목차로 돌아가기">←<span class="nav-btn-label"> 목차</span></a>
          </div>
          <div class="reader-nav-center">
            <button
              class="icon-btn nav-ep-btn"
              ${prevEp ? `data-go="#/novel/${novel.id}/ep/${prevEp.id}" title="이전 화: ${escapeHtml(prevEp.numberLabel)} · ${escapeHtml(prevEp.title)}"` : `disabled title="첫 번째 회차입니다"`}
              aria-label="이전 화"
            >
              <span>‹</span><span class="nav-ep-text">이전 화</span>
            </button>
            <button
              class="reader-nav-title ${state.episodeMenuOpen ? "active" : ""}"
              data-toggle-ep-menu
              title="회차 빠른 이동"
              aria-expanded="${state.episodeMenuOpen ? "true" : "false"}"
            >
              <div class="reader-novel-name">${escapeHtml(novel.title)}</div>
              <div class="reader-ep-name">
                <span>${escapeHtml(ep.numberLabel)} · ${escapeHtml(ep.title)}</span>
                <span class="reader-ep-caret">▾</span>
              </div>
            </button>
            <button
              class="icon-btn nav-ep-btn"
              ${nextEp ? `data-go="#/novel/${novel.id}/ep/${nextEp.id}" title="다음 화: ${escapeHtml(nextEp.numberLabel)} · ${escapeHtml(nextEp.title)}"` : `disabled title="최신 회차입니다"`}
              aria-label="다음 화"
            >
              <span class="nav-ep-text">다음 화</span><span>›</span>
            </button>
          </div>
          <div class="reader-nav-right">
            <button class="icon-btn ${state.settingsOpen ? "active" : ""}" data-toggle-settings title="보기 설정">
              <span>Aa</span><span class="nav-btn-label">보기 설정</span>
            </button>
          </div>
        </div>
      </header>

      <aside class="episode-drawer ${state.episodeMenuOpen ? "open" : ""}" id="episode-drawer" aria-label="회차 빠른 이동">
        ${novel.episodes
          .map(
            (item) => `
              <button
                class="episode-drawer-item ${item.id === ep.id ? "current" : ""}"
                data-go="#/novel/${novel.id}/ep/${item.id}"
              >
                <span class="episode-drawer-num">${escapeHtml(item.numberLabel)}</span>
                <span class="episode-drawer-title">${escapeHtml(item.title)}</span>
                ${item.isDraft ? `<span class="draft-chip">초안</span>` : ""}
              </button>
            `
          )
          .join("")}
      </aside>

      <aside class="settings-drawer ${state.settingsOpen ? "open" : ""}" id="settings-drawer" aria-label="뷰어 설정">
        <div class="setting-group">
          <div class="setting-label"><span>배경 테마</span></div>
          <div class="setting-options">
            <button class="setting-opt ${s.theme === "light" ? "active" : ""}" data-set-theme="light">라이트</button>
            <button class="setting-opt ${s.theme === "sepia" ? "active" : ""}" data-set-theme="sepia">세피아</button>
            <button class="setting-opt ${s.theme === "dark" ? "active" : ""}" data-set-theme="dark">다크</button>
          </div>
        </div>

        <div class="setting-group">
          <div class="setting-label"><span>글꼴</span></div>
          <div class="setting-options">
            <button class="setting-opt ${s.font === "sans" ? "active" : ""}" data-set-font="sans">고딕</button>
            <button class="setting-opt ${s.font === "serif" ? "active" : ""}" data-set-font="serif">명조</button>
            <button class="setting-opt ${s.font === "batang" ? "active" : ""}" data-set-font="batang">바탕</button>
          </div>
        </div>

        <div class="setting-group">
          <div class="setting-label"><span>글자 크기</span><span>${s.fontSize}px</span></div>
          <div class="font-size-bar">
            <button data-font-delta="-1" aria-label="글자 작게">A-</button>
            <span style="font-size:0.84rem;color:var(--text-muted);">${s.fontSize}px</span>
            <button data-font-delta="1" aria-label="글자 크게">A+</button>
          </div>
        </div>

        <div class="setting-group">
          <div class="setting-label"><span>줄 간격</span></div>
          <div class="setting-options">
            <button class="setting-opt ${s.lineHeight === 1.7 ? "active" : ""}" data-set-lh="1.7">좁게</button>
            <button class="setting-opt ${s.lineHeight === 1.95 ? "active" : ""}" data-set-lh="1.95">보통</button>
            <button class="setting-opt ${s.lineHeight === 2.2 ? "active" : ""}" data-set-lh="2.2">넓게</button>
          </div>
        </div>

        <div class="setting-group">
          <div class="setting-label"><span>본문 폭</span></div>
          <div class="setting-options">
            <button class="setting-opt ${s.width === 580 ? "active" : ""}" data-set-width="580">좁게</button>
            <button class="setting-opt ${s.width === 680 ? "active" : ""}" data-set-width="680">보통</button>
            <button class="setting-opt ${s.width === 780 ? "active" : ""}" data-set-width="780">넓게</button>
          </div>
        </div>

        ${
          state.authorUnlocked
            ? `<div class="setting-group">
                 <div class="setting-label"><span>텍스트 모션 연출</span><span>작가 시범</span></div>
                 <div class="setting-options" style="grid-template-columns:repeat(2,1fr);">
                   <button class="setting-opt ${s.highlights ? "active" : ""}" data-set-highlights="on">켜기</button>
                   <button class="setting-opt ${!s.highlights ? "active" : ""}" data-set-highlights="off">끄기</button>
                 </div>
               </div>`
            : ""
        }
      </aside>

      ${highlightCfg ? `<div class="reader-fx-vignette" id="reader-fx-vignette" aria-hidden="true"></div>` : ""}

      <main class="reader-shell" id="reader-shell" style="max-width:${s.width + 40}px;">
        <header class="reader-header">
          <div class="reader-ep-badge">
            ${escapeHtml(ep.numberLabel)}
            ${ep.isDraft ? `<span class="draft-chip" style="margin-left:6px;">초안 · 테스트</span>` : ep.isStyleTest ? `<span class="test-chip" style="margin-left:6px;">문체 테스트</span>` : ""}
            ${hasHighlightForEp ? `<span class="draft-chip" style="margin-left:6px;">${s.highlights ? "연출 ON" : "연출 OFF"}</span>` : ""}
          </div>
          <h1 class="reader-title">${escapeHtml(ep.title)}</h1>
          <div class="reader-meta">${escapeHtml(ep.date)} · ${formatNumber(chars)}자 · 읽는 시간 약 ${mins}분</div>
        </header>

        <article
          class="reader-prose"
          style="font-family:${fontFamily}; font-size:${s.fontSize}px; line-height:${s.lineHeight};"
        >
          ${formatEpisodeHtml(ep.content, highlightCfg)}
        </article>

        <nav class="reader-footer" aria-label="회차 이동">
          <button
            class="ep-nav-btn prev"
            ${prevEp ? `data-go="#/novel/${novel.id}/ep/${prevEp.id}"` : "disabled"}
          >
            <span class="ep-nav-label">← 이전 화</span>
            <span class="ep-nav-title">${prevEp ? escapeHtml(prevEp.title) : "첫 번째 회차입니다"}</span>
          </button>

          <a href="#/novel/${novel.id}" class="btn btn-secondary btn-toc">목차</a>

          <button
            class="ep-nav-btn next"
            ${nextEp ? `data-go="#/novel/${novel.id}/ep/${nextEp.id}"` : "disabled"}
          >
            <span class="ep-nav-label">다음 화 →</span>
            <span class="ep-nav-title">${nextEp ? escapeHtml(nextEp.title) : "최신 회차입니다"}</span>
          </button>
        </nav>
      </main>
    `;
  }

  let activeFxObserver = null;

  function teardownHighlightFx() {
    if (activeFxObserver) {
      activeFxObserver.disconnect();
      activeFxObserver = null;
    }
  }

  function setupHighlightFx() {
    teardownHighlightFx();
    const targets = document.querySelectorAll("[data-fx]");
    if (!targets.length || typeof IntersectionObserver === "undefined") return;

    const shell = document.getElementById("reader-shell");
    const vignette = document.getElementById("reader-fx-vignette");

    function triggerTremor(strong) {
      if (!shell) return;
      shell.classList.remove("fx-shake", "fx-shake-strong");
      void shell.offsetWidth;
      shell.classList.add(strong ? "fx-shake-strong" : "fx-shake");
    }

    function activateFxElement(el) {
      const kind = el.getAttribute("data-fx");

      if (kind === "roar") {
        const strong = el.getAttribute("data-strong") === "1";
        if (!el.classList.contains("fx-triggered")) {
          el.classList.add("fx-triggered");
          triggerTremor(strong);
        }
        if (vignette) {
          vignette.classList.remove("chill");
          vignette.classList.add("active");
          if (strong) vignette.classList.add("peak");
        }
      } else if (kind === "glitch") {
        if (!el.classList.contains("fx-triggered")) {
          el.classList.add("fx-triggered");
        }
      } else if (kind === "pulse") {
        const mode = el.getAttribute("data-pulse");
        el.classList.add("fx-triggered");
        if (vignette && mode === "chill") {
          vignette.classList.add("active", "chill");
        } else if (vignette && mode === "focus") {
          vignette.classList.add("active");
        }
      } else if (kind === "choice-alert") {
        if (!el.classList.contains("fx-triggered")) {
          el.classList.add("fx-triggered");
        }
        if (vignette) {
          vignette.classList.add("active", "peak");
        }
      } else if (kind === "event-reveal") {
        el.classList.add("fx-triggered");
      } else if (kind === "calm") {
        el.classList.add("fx-triggered");
        if (vignette) {
          vignette.classList.remove("active", "peak", "chill");
        }
      }
    }

    // Trigger when the line reaches the vertical middle band of the viewport (~30% ~ 58% from top)
    activeFxObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          activateFxElement(entry.target);
        });
      },
      { threshold: 0.05, rootMargin: "-30% 0px -42% 0px" }
    );

    targets.forEach((el) => activeFxObserver.observe(el));

    // Fallback for elements near the very end of the episode when scrolled all the way down
    activeFxObserver._checkBottom = () => {
      const atBottom =
        window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 40;
      if (!atBottom) return;
      targets.forEach((el) => {
        if (el.classList.contains("fx-triggered")) return;
        const rect = el.getBoundingClientRect();
        if (rect.top >= 0 && rect.top < window.innerHeight) {
          activateFxElement(el);
        }
      });
    };
  }

  // ── Main Render & Event Wiring ──
  function render(scrollToTop = true) {
    teardownHighlightFx();
    applyTheme();
    const route = parseRoute();
    const app = document.getElementById("app");
    const progressEl = document.getElementById("reading-progress");

    if (route.view === "reader") {
      progressEl.classList.add("active");
      app.innerHTML = renderReader(route.novelId, route.epId);
      setupHighlightFx();
    } else {
      state.settingsOpen = false;
      state.episodeMenuOpen = false;
      progressEl.classList.remove("active");
      progressEl.style.width = "0%";
      if (route.view === "detail") {
        app.innerHTML = renderDetail(route.novelId);
        const detailNovel = getNovelById(route.novelId);
        if (state.detailTab === "world" && state.worldSubTab === "atlas" && detailNovel) {
          hydrateWorldAtlas(detailNovel);
        }
      } else {
        app.innerHTML = renderHome();
      }
    }

    if (scrollToTop) {
      window.scrollTo({ top: 0, behavior: "instant" });
    }
    updateProgressBar();
  }

  function updateProgressBar() {
    const progressEl = document.getElementById("reading-progress");
    if (!progressEl.classList.contains("active")) return;
    const scrollTop = window.scrollY;
    const docHeight = document.documentElement.scrollHeight - window.innerHeight;
    const pct = docHeight > 0 ? Math.min(100, Math.max(0, (scrollTop / docHeight) * 100)) : 0;
    progressEl.style.width = `${pct}%`;
  }

  function scrollToWorldSection() {
    const anchor = document.querySelector(".tabs-bar");
    if (anchor) {
      const y = anchor.getBoundingClientRect().top + window.scrollY - 72;
      window.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
    }
  }

  // Event delegation
  document.addEventListener("click", (e) => {
    const target = e.target.closest("[data-set-theme], [data-filter], [data-tab], [data-world-subtab], [data-open-chapter], [data-open-element], [data-toggle-parchment], [data-toggle-sort], [data-toggle-codex], [data-cover-idx], [data-toggle-settings], [data-toggle-ep-menu], [data-set-font], [data-font-delta], [data-set-lh], [data-set-width], [data-set-highlights], [data-go], [data-open-author-modal], [data-close-author-modal], [data-lock-author]");

    if (target && target.hasAttribute("data-close-author-modal")) {
      if (target.classList.contains("modal-backdrop") && e.target !== target) return;
      state.authorModalOpen = false;
      state.authorError = "";
      render(false);
      return;
    }

    if (!target) {
      // Close drawers if clicking outside them
      if (state.settingsOpen && !e.target.closest("#settings-drawer")) {
        state.settingsOpen = false;
        const drawer = document.getElementById("settings-drawer");
        if (drawer) drawer.classList.remove("open");
        const btn = document.querySelector("[data-toggle-settings]");
        if (btn) btn.classList.remove("active");
      }
      if (state.episodeMenuOpen && !e.target.closest("#episode-drawer")) {
        state.episodeMenuOpen = false;
        const drawer = document.getElementById("episode-drawer");
        if (drawer) drawer.classList.remove("open");
        const btn = document.querySelector("[data-toggle-ep-menu]");
        if (btn) btn.classList.remove("active");
      }
      return;
    }

    if (target.hasAttribute("data-set-theme")) {
      state.settings.theme = target.getAttribute("data-set-theme");
      saveSettings();
      render(false);
      syncAtlasTheme();
    } else if (target.hasAttribute("data-filter")) {
      state.filter = target.getAttribute("data-filter");
      render(false);
    } else if (target.hasAttribute("data-tab")) {
      state.detailTab = target.getAttribute("data-tab");
      render(false);
    } else if (target.hasAttribute("data-world-subtab")) {
      state.worldSubTab = target.getAttribute("data-world-subtab");
      if (state.worldSubTab === "overview") state.worldChapterId = null;
      if (state.worldSubTab === "elements") state.selectedElementId = null;
      render(false);
      scrollToWorldSection();
    } else if (target.hasAttribute("data-open-chapter")) {
      const chId = target.getAttribute("data-open-chapter");
      state.worldSubTab = "overview";
      state.worldChapterId = chId || null;
      render(false);
      scrollToWorldSection();
    } else if (target.hasAttribute("data-open-element")) {
      const elId = target.getAttribute("data-open-element");
      state.worldSubTab = "elements";
      state.selectedElementId = elId || null;
      render(false);
      scrollToWorldSection();
    } else if (target.hasAttribute("data-toggle-parchment")) {
      state.parchmentMode = state.parchmentMode === "parchment" ? "dark" : "parchment";
      render(false);
    } else if (target.hasAttribute("data-toggle-sort")) {
      state.episodeSort = state.episodeSort === "asc" ? "desc" : "asc";
      render(false);
    } else if (target.hasAttribute("data-toggle-codex")) {
      state.codexUnlocked = !state.codexUnlocked;
      render(false);
    } else if (target.hasAttribute("data-cover-idx")) {
      state.coverIndex = Number(target.getAttribute("data-cover-idx"));
      render(false);
    } else if (target.hasAttribute("data-toggle-settings")) {
      state.settingsOpen = !state.settingsOpen;
      if (state.settingsOpen) state.episodeMenuOpen = false;
      render(false);
    } else if (target.hasAttribute("data-toggle-ep-menu")) {
      state.episodeMenuOpen = !state.episodeMenuOpen;
      if (state.episodeMenuOpen) state.settingsOpen = false;
      render(false);
    } else if (target.hasAttribute("data-set-font")) {
      state.settings.font = target.getAttribute("data-set-font");
      saveSettings();
      render(false);
    } else if (target.hasAttribute("data-font-delta")) {
      const delta = Number(target.getAttribute("data-font-delta"));
      state.settings.fontSize = Math.min(24, Math.max(14, state.settings.fontSize + delta));
      saveSettings();
      render(false);
    } else if (target.hasAttribute("data-set-lh")) {
      state.settings.lineHeight = Number(target.getAttribute("data-set-lh"));
      saveSettings();
      render(false);
    } else if (target.hasAttribute("data-set-width")) {
      state.settings.width = Number(target.getAttribute("data-set-width"));
      saveSettings();
      render(false);
    } else if (target.hasAttribute("data-set-highlights")) {
      state.settings.highlights = target.getAttribute("data-set-highlights") === "on";
      saveSettings();
      render(false);
    } else if (target.hasAttribute("data-open-author-modal")) {
      state.authorModalOpen = true;
      state.authorError = "";
      render(false);
      const inp = document.getElementById("author-pin-input");
      if (inp) inp.focus();
    } else if (target.hasAttribute("data-lock-author")) {
      lockAuthorMode();
      render(false);
    } else if (target.hasAttribute("data-go")) {
      const dest = target.getAttribute("data-go");
      state.episodeMenuOpen = false;
      if (window.location.hash === dest) {
        render(false);
      } else {
        navigate(dest);
      }
    }
  });

  document.addEventListener("submit", (e) => {
    if (e.target && e.target.id === "author-login-form") {
      e.preventDefault();
      const inp = document.getElementById("author-pin-input");
      const chk = document.getElementById("author-remember-chk");
      const pin = inp ? inp.value.trim() : "";
      const remember = chk ? chk.checked : true;
      if (unlockAuthorMode(pin, remember)) {
        render(false);
      } else {
        render(false);
        const retry = document.getElementById("author-pin-input");
        if (retry) retry.focus();
      }
    }
  });

  // Keyboard shortcuts inside reader (ArrowLeft / ArrowRight) & Escape to close modal
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && state.authorModalOpen) {
      state.authorModalOpen = false;
      state.authorError = "";
      render(false);
      return;
    }
    const route = parseRoute();
    if (route.view !== "reader") return;
    if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA") return;
    const novel = getNovelById(route.novelId);
    if (!novel) return;
    const idx = novel.episodes.findIndex((ep) => ep.id === route.epId);
    if (e.key === "ArrowLeft" && idx > 0) {
      navigate(`#/novel/${novel.id}/ep/${novel.episodes[idx - 1].id}`);
    } else if (e.key === "ArrowRight" && idx < novel.episodes.length - 1) {
      navigate(`#/novel/${novel.id}/ep/${novel.episodes[idx + 1].id}`);
    }
  });

  window.addEventListener("scroll", () => {
    updateProgressBar();
    if (activeFxObserver && activeFxObserver._checkBottom) {
      activeFxObserver._checkBottom();
    }
  }, { passive: true });
  window.addEventListener("hashchange", () => {
    state.coverIndex = 0;
    state.codexUnlocked = false;
    state.episodeMenuOpen = false;
    render(true);
  });

  restoreAuthorSession();
  render(true);
})();
