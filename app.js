// ============================================================
// 운명의 서재 — SPA 라우터 & 전용 웹소설 뷰어 엔진
// ============================================================

(function () {
  const LIBRARY = window.NOVEL_LIBRARY;
  const STORAGE_SETTINGS = "novel_archive_settings_v1";
  const STORAGE_HISTORY = "novel_archive_history_v1";

  const DEFAULT_SETTINGS = {
    theme: "dark",
    font: "sans",       // sans | serif | batang
    fontSize: 17,       // 14 ~ 24
    lineHeight: 1.95,   // 1.7 | 1.95 | 2.2
    width: 680          // 580 | 680 | 780
  };

  let state = {
    filter: "전체",
    detailTab: "episodes",
    episodeSort: "asc",
    codexUnlocked: false,
    coverIndex: 0,
    settingsOpen: false,
    episodeMenuOpen: false,
    settings: loadSettings(),
    history: loadHistory()
  };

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
  function formatEpisodeHtml(rawText) {
    const blocks = rawText.trim().split(/\n{2,}/);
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

        // SMS Notification block (multi-line or contains " / ")
        if (
          lines.every((l) => /^\[.+\]$/.test(l.trim())) &&
          (lines.length > 1 || trimmed.includes(" / ") || trimmed.includes("안내"))
        ) {
          return `<div class="sms-box">${lines.map((l) => escapeHtml(l.trim())).join("<br>")}</div>`;
        }

        // Standalone Event Inspection box: [ ... ]
        if (lines.length === 1 && /^\[.+\]$/.test(trimmed)) {
          return `<div class="event-box">${escapeHtml(trimmed)}</div>`;
        }

        // Experiment notebook lines (e.g. "1. 발현 시점: ...")
        if (lines.length === 1 && /^\d+\.\s+[^:]+:/.test(trimmed)) {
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
          return `<p class="sfx-line">${escapeHtml(trimmed)}</p>`;
        }

        // Standard paragraph (preserve single line breaks for dialogue exchanges)
        return `<p>${lines.map((l) => escapeHtml(l)).join("<br>")}</p>`;
      })
      .join("\n");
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
            <div class="theme-pills" role="group" aria-label="화면 테마">
              <button class="theme-pill ${t === "light" ? "active" : ""}" data-set-theme="light">라이트</button>
              <button class="theme-pill ${t === "sepia" ? "active" : ""}" data-set-theme="sepia">세피아</button>
              <button class="theme-pill ${t === "dark" ? "active" : ""}" data-set-theme="dark">다크</button>
            </div>
          </div>
        </div>
      </header>
    `;
  }

  // ── Home View (Multi-Novel Bookshelf) ──
  function renderHome() {
    const featured = LIBRARY.novels.find((n) => !n.isPlaceholder) || LIBRARY.novels[0];
    const hist = state.history[featured.id];
    const continueEp =
      hist && featured.episodes.find((e) => e.id === hist.lastEpId);
    const firstEp = featured.episodes[0];
    const totalChars = featured.episodes.reduce((acc, e) => acc + countChars(e.content), 0);

    const filters = ["전체", "연재중", "완결", "준비중"];
    const filteredNovels = LIBRARY.novels.filter((n) =>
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
                        <a href="#/novel/${novel.id}" class="novel-card ${novel.isPlaceholder ? "placeholder" : ""}">
                          <div class="novel-card-cover">
                            ${
                              novel.cover
                                ? `<img src="${novel.cover}" alt="${escapeHtml(novel.title)}" />`
                                : `<div class="placeholder-cover">
                                     <div class="placeholder-plus">+</div>
                                     <div>새 작품 추가 예정</div>
                                   </div>`
                            }
                          </div>
                          <div class="novel-card-body">
                            <div class="badge-row" style="margin-bottom:8px;">
                              <span class="badge ${novel.status === "연재중" ? "status-active" : ""}">${escapeHtml(novel.status)}</span>
                              ${novel.genres
                                .slice(0, 2)
                                .map((g) => `<span class="badge">${escapeHtml(g)}</span>`)
                                .join("")}
                            </div>
                            <h3 class="novel-card-title">${escapeHtml(novel.title)}</h3>
                            <div class="novel-card-meta">${epCount > 0 ? `총 ${epCount}화 · ${novel.updatedAt}` : "연재 준비 중"}</div>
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
    const novel = LIBRARY.novels.find((n) => n.id === novelId);
    if (!novel) {
      return `${renderNavbar()}<main class="container"><div class="empty-state">작품을 찾을 수 없습니다. <a href="#/" style="color:var(--accent)">서재로 돌아가기</a></div></main>`;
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

    const availableWorld = novel.worldbuilding.filter(
      (item) => (item.unlockEp ?? 0) <= latestEpNum
    );
    const availableChars = novel.characters.filter(
      (ch) => (ch.unlockEp ?? 0) <= latestEpNum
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
                  <a href="#/novel/${novel.id}/ep/${ep.id}" class="episode-row ${isRead ? "read" : ""}">
                    <div class="episode-left">
                      <span class="episode-num">${escapeHtml(ep.numberLabel)}</span>
                      <span class="episode-name">${escapeHtml(ep.title)}</span>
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
      if (availableWorld.length === 0) {
        tabContent = `<div class="empty-state">현재 최신화 기준으로 공개된 세계관 설정이 아직 없습니다.</div>`;
      } else if (!state.codexUnlocked) {
        tabContent = renderSpoilerGate("세계관", availableWorld.length);
      } else {
        tabContent = `
          <div class="codex-banner">
            <span>현재 공개된 최신화(<strong>${escapeHtml(latestEp.numberLabel)} · ${escapeHtml(latestEp.title)}</strong>) 기준으로 밝혀진 세계관만 표시됩니다.</span>
            <button class="filter-pill" data-toggle-codex>🔒 다시 가리기</button>
          </div>
          <div class="codex-grid">
            ${availableWorld
              .map(
                (item) => `
                  <article class="codex-card">
                    <div class="codex-cat">
                      <span>${escapeHtml(item.category)}</span>
                      <span class="unlock-chip">${escapeHtml(epTagLabel(item.unlockEp ?? 0))}</span>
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
    } else if (state.detailTab === "characters") {
      if (availableChars.length === 0) {
        tabContent = `<div class="empty-state">현재 최신화 기준으로 공개된 인물 프로필이 아직 없습니다.</div>`;
      } else if (!state.codexUnlocked) {
        tabContent = renderSpoilerGate("인물 프로필", availableChars.length);
      } else {
        tabContent = `
          <div class="codex-banner">
            <span>현재 공개된 최신화(<strong>${escapeHtml(latestEp.numberLabel)} · ${escapeHtml(latestEp.title)}</strong>)까지 등장한 인물과 정보만 표시됩니다.</span>
            <button class="filter-pill" data-toggle-codex>🔒 다시 가리기</button>
          </div>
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
              세계관 <span class="tab-count">${availableWorld.length}</span>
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
    const novel = LIBRARY.novels.find((n) => n.id === novelId);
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
      </aside>

      <main class="reader-shell" style="max-width:${s.width + 40}px;">
        <header class="reader-header">
          <div class="reader-ep-badge">${escapeHtml(ep.numberLabel)}</div>
          <h1 class="reader-title">${escapeHtml(ep.title)}</h1>
          <div class="reader-meta">${escapeHtml(ep.date)} · ${formatNumber(chars)}자 · 읽는 시간 약 ${mins}분</div>
        </header>

        <article
          class="reader-prose"
          style="font-family:${fontFamily}; font-size:${s.fontSize}px; line-height:${s.lineHeight};"
        >
          ${formatEpisodeHtml(ep.content)}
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

  // ── Main Render & Event Wiring ──
  function render(scrollToTop = true) {
    applyTheme();
    const route = parseRoute();
    const app = document.getElementById("app");
    const progressEl = document.getElementById("reading-progress");

    if (route.view === "reader") {
      progressEl.classList.add("active");
      app.innerHTML = renderReader(route.novelId, route.epId);
    } else {
      state.settingsOpen = false;
      state.episodeMenuOpen = false;
      progressEl.classList.remove("active");
      progressEl.style.width = "0%";
      if (route.view === "detail") {
        app.innerHTML = renderDetail(route.novelId);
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

  // Event delegation
  document.addEventListener("click", (e) => {
    const target = e.target.closest("[data-set-theme], [data-filter], [data-tab], [data-toggle-sort], [data-toggle-codex], [data-cover-idx], [data-toggle-settings], [data-toggle-ep-menu], [data-set-font], [data-font-delta], [data-set-lh], [data-set-width], [data-go]");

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
    } else if (target.hasAttribute("data-filter")) {
      state.filter = target.getAttribute("data-filter");
      render(false);
    } else if (target.hasAttribute("data-tab")) {
      state.detailTab = target.getAttribute("data-tab");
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

  // Keyboard shortcuts inside reader (ArrowLeft / ArrowRight)
  document.addEventListener("keydown", (e) => {
    const route = parseRoute();
    if (route.view !== "reader") return;
    if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA") return;
    const novel = LIBRARY.novels.find((n) => n.id === route.novelId);
    if (!novel) return;
    const idx = novel.episodes.findIndex((ep) => ep.id === route.epId);
    if (e.key === "ArrowLeft" && idx > 0) {
      navigate(`#/novel/${novel.id}/ep/${novel.episodes[idx - 1].id}`);
    } else if (e.key === "ArrowRight" && idx < novel.episodes.length - 1) {
      navigate(`#/novel/${novel.id}/ep/${novel.episodes[idx + 1].id}`);
    }
  });

  window.addEventListener("scroll", updateProgressBar, { passive: true });
  window.addEventListener("hashchange", () => {
    state.coverIndex = 0;
    state.codexUnlocked = false;
    state.episodeMenuOpen = false;
    render(true);
  });

  render(true);
})();
