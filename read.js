(async function () {
    "use strict";

    const common = window.yuriArticles;
    const db = common.getClient();
    const auth = window.KioraAuth;
    const params = new URLSearchParams(window.location.search);
    const id = params.get("id");
    const sourceGameId = params.get("gameId");
    const navigation = window.KioraNavigation;
    const status = document.getElementById("reader-status");
    const articleElement = document.getElementById("reader-article");
    const articleBody = document.getElementById("article-body");
    const opening = document.getElementById("article-opening");
    const coverFrame = document.querySelector(".article-front-cover");
    const readingInfo = document.getElementById("article-reading-info");
    const pagePager = document.getElementById("article-page-pager");
    const previousPageButton = document.getElementById("previous-page");
    const nextPageButton = document.getElementById("next-page");
    const pageLabel = document.getElementById("article-page-label");
    const pageProgress = document.getElementById("article-page-progress");
    let articlePages = [];
    let articleStats = null;
    let currentPage = 1;

    const pageStorageKey = `kiora:reading-page:${id || "unknown"}`;

    function pageNumber(value, total) {
        const parsed = Number.parseInt(String(value || ""), 10);
        if (!Number.isFinite(parsed)) return 1;
        return Math.min(Math.max(parsed, 1), Math.max(total, 1));
    }

    function pageText(page, total) {
        return `${page} / ${total} 頁`;
    }

    function updatePageUrl(page, mode) {
        const url = new URL(window.location.href);
        if (articlePages.length > 1) url.searchParams.set("page", String(page));
        else url.searchParams.delete("page");
        const state = { ...(history.state || {}), articleId: String(id), page };
        if (mode === "push") history.pushState(navigation?.markSameDocumentPush(state) || state, "", url);
        else if (mode === "replace") history.replaceState(state, "", url);
    }

    function updateReadingInfo(page) {
        if (!articleStats) return;
        const parts = [
            `${new Intl.NumberFormat("ja-JP").format(articleStats.characters)} 字`,
            `約 ${articleStats.minutes} 分`
        ];
        if (articlePages.length > 1) parts.push(pageText(page, articlePages.length));
        readingInfo.textContent = parts.join("  ·  ");
        readingInfo.hidden = false;
    }

    function renderArticlePage(page, options = {}) {
        if (!articlePages.length) return;
        const nextPage = pageNumber(page, articlePages.length);
        currentPage = nextPage;
        articleBody.innerHTML = articlePages[nextPage - 1].html;
        const openingBlocks = [];
        if (nextPage === 1 && !coverFrame.hidden) {
            let length = 0;
            for (const block of Array.from(articleBody.children).slice(0, 3)) {
                const characters = block.textContent.trim().length;
                if (block.localName !== "p" || !characters || length + characters > 500 || block.querySelector("img")) break;
                openingBlocks.push(block);
                length += characters;
            }
        }
        opening.replaceChildren(...openingBlocks);
        opening.hidden = !openingBlocks.length;
        sessionStorage.setItem(pageStorageKey, String(nextPage));
        sessionStorage.setItem("kiora:reading-position", JSON.stringify({ articleId: String(id), page: nextPage }));
        updateReadingInfo(nextPage);

        const hasMultiplePages = articlePages.length > 1;
        pagePager.hidden = !hasMultiplePages;
        if (hasMultiplePages) {
            previousPageButton.disabled = nextPage === 1;
            nextPageButton.disabled = nextPage === articlePages.length;
            pageLabel.textContent = pageText(nextPage, articlePages.length);
            pageProgress.style.width = `${(nextPage / articlePages.length) * 100}%`;
            pagePager.setAttribute("aria-label", `ノートのページ、${articlePages.length} 頁中 ${nextPage} 頁`);
        }

        if (options.historyMode) updatePageUrl(nextPage, options.historyMode);
        if (options.scroll) {
            requestAnimationFrame(() => (opening.hidden ? articleBody : opening).scrollIntoView({
                behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
                block: "start"
            }));
        }
    }

    function returnToJournal() {
        const fallback = sourceGameId
            ? `game.html?id=${encodeURIComponent(sourceGameId)}`
            : `writing.html${common.categories[params.get("from")] ? "?category=" + encodeURIComponent(params.get("from")) : ""}`;
        if (navigation) navigation.back(fallback);
        else window.location.replace(fallback);
    }

    document.getElementById("reader-back").addEventListener("click", returnToJournal);
    document.getElementById("back-to-category").addEventListener("click", returnToJournal);

    const returnState = navigation?.peek();
    const returningToGame = sourceGameId || returnState?.href.includes("/game.html");
    const returningHome = returnState?.href === "/" || returnState?.href.endsWith("/index.html");
    if (returningToGame) {
        document.getElementById("reader-back").textContent = "← ゲーム";
        document.getElementById("back-to-category").textContent = "ゲームへ戻る";
    } else if (returningHome) {
        document.getElementById("reader-back").textContent = "← ホーム";
        document.getElementById("back-to-category").textContent = "ホームへ戻る";
    }

    const settingsButton = document.getElementById("reader-settings-button");
    const settings = document.getElementById("reader-settings");
    let savedSettings = {};
    try {
        savedSettings = JSON.parse(localStorage.getItem("yuri:reader-settings") || "{}");
    } catch (_) {
        localStorage.removeItem("yuri:reader-settings");
    }
    const readerSettings = {
        fontSize: savedSettings.fontSize || "medium",
        lineHeight: savedSettings.lineHeight || "standard"
    };

    function applyReaderSettings() {
        document.body.classList.remove("reader-font-small", "reader-font-medium", "reader-font-large", "reader-leading-standard", "reader-leading-relaxed");
        document.body.classList.add(`reader-font-${readerSettings.fontSize}`, `reader-leading-${readerSettings.lineHeight}`);
        document.querySelectorAll("#reader-settings button").forEach((button) => {
            const selected = button.dataset.fontSize === readerSettings.fontSize || button.dataset.lineHeight === readerSettings.lineHeight;
            button.classList.toggle("active", selected);
            button.setAttribute("aria-pressed", String(selected));
        });
        localStorage.setItem("yuri:reader-settings", JSON.stringify(readerSettings));
    }

    settingsButton.addEventListener("click", () => {
        settings.hidden = !settings.hidden;
        settingsButton.setAttribute("aria-expanded", String(!settings.hidden));
    });
    settings.addEventListener("click", (event) => {
        const font = event.target.closest("[data-font-size]");
        const line = event.target.closest("[data-line-height]");
        if (font) readerSettings.fontSize = font.dataset.fontSize;
        if (line) readerSettings.lineHeight = line.dataset.lineHeight;
        applyReaderSettings();
    });
    document.addEventListener("keydown", (event) => {
        if (event.key !== "Escape" || settings.hidden) return;
        settings.hidden = true;
        settingsButton.setAttribute("aria-expanded", "false");
        settingsButton.focus();
    });
    applyReaderSettings();

    previousPageButton.addEventListener("click", () => {
        if (currentPage > 1) renderArticlePage(currentPage - 1, { historyMode: "push", scroll: true });
    });
    nextPageButton.addEventListener("click", () => {
        if (currentPage < articlePages.length) renderArticlePage(currentPage + 1, { historyMode: "push", scroll: true });
    });
    window.addEventListener("popstate", () => {
        if (articlePages.length < 2) return;
        const page = new URLSearchParams(window.location.search).get("page");
        renderArticlePage(page, { scroll: true });
    });

    const showMissingNote = error => window.KioraUi.unavailable(status, {
        error, title: "ノートが見つかりません", message: "公開中のノートは一覧からお読みいただけます。",
        back: { href: "writing.html", label: "ノート一覧へ" }
    });
    if (!id) {
        showMissingNote();
        return;
    }

    await auth.initialize(db);
    let writing;
    let error;
    if (auth.role === "editor") {
        const result = await auth.readForEditor("writing_get", { id });
        writing = result.data;
        error = result.error;
    } else {
        let articleQuery = db.from("writings").select("*").eq("id", id);
        if (auth.role !== "owner") articleQuery = articleQuery.eq("is_public", true);
        const result = await articleQuery.maybeSingle();
        writing = result.data;
        error = result.error;
    }
    if (error || !writing || writing.category === "archive") {
        showMissingNote(error);
        return;
    }

    const category = common.categories[writing.category];
    document.title = `${writing.title} · Kiora`;
    document.getElementById("article-meta").textContent = `${category?.label || "WRITING"} / ${common.formatDate(writing.published_at)}`;
    document.getElementById("article-title").textContent = writing.title;
    const edit = document.getElementById("reader-edit");
    edit.href = `write.html?id=${encodeURIComponent(writing.id)}`;
    edit.hidden = !auth.can("writing:edit");
    document.getElementById("article-subtitle").textContent = writing.subtitle || "";
    document.getElementById("article-subtitle").hidden = !writing.subtitle;
    const renderedArticle = document.createElement("div");
    renderedArticle.innerHTML = common.markdownToHtml(writing.body);
    renderedArticle.querySelectorAll("p").forEach((paragraph) => {
        if (paragraph.childNodes.length !== 1 || paragraph.firstElementChild?.tagName !== "IMG") return;
        const image = paragraph.firstElementChild;
        const figure = document.createElement("figure");
        figure.append(image);
        if (image.alt) {
            const caption = document.createElement("figcaption");
            caption.textContent = image.alt;
            figure.append(caption);
        }
        paragraph.replaceWith(figure);
    });
    articleStats = common.readingStats(writing.body);
    articlePages = common.paginateRenderedBlocks(renderedArticle, {
        target: 3000,
        minimumForPagination: 3600,
        maximum: 3500
    });
    document.getElementById("article-updated").textContent = writing.updated_at ? `更新 / ${common.formatDate(writing.updated_at)}` : "";

    const tags = document.getElementById("article-tags");
    (writing.tags || []).forEach((tag) => {
        const span = document.createElement("span");
        span.textContent = tag;
        tags.append(span);
    });
    tags.hidden = !tags.childElementCount;

    const cover = document.getElementById("article-cover");
    const coverUrl = common.safeUrl(writing.cover_url);
    const readingArtUrl = common.safeUrl(writing.reading_art_url) || coverUrl;
    if (readingArtUrl) {
        cover.onerror = () => {
            if (coverUrl && cover.src !== coverUrl) {
                cover.src = coverUrl;
                return;
            }
            coverFrame.hidden = true;
            articleBody.prepend(...opening.childNodes);
            opening.hidden = true;
        };
        coverFrame.hidden = false;
        cover.src = readingArtUrl;
    }

    if (writing.game_id) {
        const { data: relatedGame, error: relatedGameError } = await db.from("games")
            .select("id,title,cover_url")
            .eq("id", writing.game_id)
            .maybeSingle();
        if (!relatedGameError && relatedGame) {
            const related = document.getElementById("article-related-game");
            const relatedLink = document.getElementById("article-related-game-link");
            const relatedCover = document.getElementById("article-related-game-cover");
            const relatedCoverWrap = document.getElementById("article-related-game-cover-wrap");
            document.getElementById("article-related-game-title").textContent = relatedGame.title || "GAME RECORD";
            relatedLink.href = `game.html?id=${encodeURIComponent(relatedGame.id)}`;
            relatedLink.addEventListener("click", () => navigation?.capture({ label: writing.title }));
            const relatedCoverUrl = common.safeUrl(relatedGame.cover_url);
            if (relatedCoverUrl) {
                relatedCover.src = relatedCoverUrl;
                relatedCover.alt = `${relatedGame.title || "Game"} cover`;
                relatedCoverWrap.hidden = false;
                relatedCover.addEventListener("error", () => { relatedCoverWrap.hidden = true; }, { once: true });
            }
            related.hidden = false;
        }
    }

    const { data: neighbours } = await db.from("writings")
        .select("id,title,published_at,category,is_public")
        .eq("category", writing.category)
        .eq("is_public", true)
        .order("published_at", { ascending: false });
    const list = neighbours || [];
    const currentIndex = list.findIndex((item) => String(item.id) === String(writing.id));
    const previous = currentIndex >= 0 ? list[currentIndex + 1] : null;
    const next = currentIndex > 0 ? list[currentIndex - 1] : null;
    const previousLink = document.getElementById("previous-article");
    const nextLink = document.getElementById("next-article");
    if (previous) {
        previousLink.href = `read.html?id=${encodeURIComponent(previous.id)}&from=${encodeURIComponent(writing.category)}`;
        previousLink.hidden = false;
        previousLink.querySelector("strong").textContent = previous.title;
    }
    if (next) {
        nextLink.href = `read.html?id=${encodeURIComponent(next.id)}&from=${encodeURIComponent(writing.category)}`;
        nextLink.hidden = false;
        nextLink.querySelector("strong").textContent = next.title;
    }

    const explicitPage = new URLSearchParams(window.location.search).get("page");
    const storedPage = sessionStorage.getItem(pageStorageKey);
    const initialPage = pageNumber(explicitPage || storedPage || 1, articlePages.length);
    renderArticlePage(initialPage, { historyMode: "replace" });

    status.hidden = true;
    articleElement.hidden = false;
    navigation?.restore();
})();
