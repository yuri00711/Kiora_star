(async function () {
    "use strict";

    const common = window.yuriArticles;
    const db = common.getClient();
    const auth = window.KioraAuth;
    const $ = (selector, root = document) => root.querySelector(selector);
    const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
    const esc = (value) => common.escapeHtml(String(value ?? ""));
    const STUDY_PHONE_PDF_QUERY = "(max-width: 520px)";
    const studyPdfResizeObservers = [];
    let savingAptitudeAnswer = false;
    const tables = Object.freeze({
        practices: "study_practices", files: "study_files", aptitude_answers: "study_aptitude_answers",
        answer_keys: "study_answer_keys", mistakes: "study_mistakes", mistake_attempts: "study_mistake_attempts",
        shenlun_questions: "study_shenlun_questions", shenlun_answers: "study_shenlun_answers",
        shenlun_references: "study_shenlun_references", reviews: "study_reviews", revisions: "study_revisions",
        notes: "study_notes", activities: "study_activities"
    });
    const state = {
        view: "home", practices: [], mistakes: [], revisions: [], notes: [], activities: [],
        calendarDate: new Date(), selectedDay: new Date(), practiceFilter: "all", mistakeSubject: "all",
        mistakeStatus: "all", mistakeMode: "index", currentMistake: 0, writable: false, activePractice: null,
        activeRevision: null, practiceListScrollY: 0, revisionListScrollY: 0, signedUrls: new Map()
    };

    function isoDate(value = new Date()) {
        const date = new Date(value);
        return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    }
    function displayDate(value) { return value ? String(value).slice(0, 10).replaceAll("-", ".") : "—"; }
    function monthLabel(date) { return new Intl.DateTimeFormat("ja-JP", { year: "numeric", month: "long" }).format(date); }
    function statusLabel(value) { return ({ draft:"下書き", active:"進行中", completed:"完了", learning:"学習中", review:"復習", mastered:"習得済み", rewriting:"書き直し中" })[String(value || "").toLowerCase()] || String(value || ""); }
    function activityLabel(value) { return String(value || "").replaceAll("_", " ").replace(/\b(create|created)\b/gi, "作成").replace(/\b(update|updated)\b/gi, "更新").replace(/\b(delete|deleted)\b/gi, "削除").replace(/\b(review|reviewed)\b/gi, "見直し"); }
    function status(text, error = false) { const node = $("#study-status"); node.textContent = text; node.classList.toggle("study-error", error); node.hidden = !text; }
    function empty(text, action = "") { return `<div class="study-empty"><p>${esc(text)}</p>${action}</div>`; }
    function uid() { return crypto.randomUUID(); }

    async function list(entity, options = {}) {
        if (auth.role === "editor") {
            return auth.readForEditor("study_list", { entity, filters: options.filters || {}, from: options.from, to: options.to, limit: options.limit || 300 });
        }
        let query = db.from(tables[entity]).select("*");
        for (const [key, value] of Object.entries(options.filters || {})) query = query.eq(key, value);
        if (options.from) query = query.gte(options.order || "created_at", options.from);
        if (options.to) query = query.lte(options.order || "created_at", options.to);
        query = query.limit(options.limit || 300);
        return query;
    }

    async function getEntity(entity, id) {
        if (auth.role === "editor") return auth.readForEditor("study_get", { entity, id });
        return db.from(tables[entity]).select("*").eq("id", id).maybeSingle();
    }

    async function upsert(entity, data, id = null) {
        return auth.write("study_upsert", { entity, id, data }, async () => {
            const query = id ? db.from(tables[entity]).update(data).eq("id", id) : db.from(tables[entity]).insert(data);
            return query.select("*").single();
        });
    }

    async function remove(entity, id) {
        return auth.write("study_delete", { entity, id }, () => db.from(tables[entity]).delete().eq("id", id).select("id").single());
    }

    async function getSignedUrl(path) {
        if (!path) return "";
        if (state.signedUrls.has(path)) return state.signedUrls.get(path);
        const result = await auth.studySignedUrl(path, 3600);
        const url = result.data?.signedUrl || "";
        if (url) state.signedUrls.set(path, url);
        return url;
    }

    async function loadBase() {
        status("学びの星座を読み込んでいます…");
        const publicViewer = auth.role === "viewer";
        const requests = [list("practices"), list("mistakes"), list("notes"), list("activities", { limit: 500 })];
        if (!publicViewer) requests.push(list("revisions"));
        const [practices, mistakes, notes, activities, revisions] = await Promise.all(requests);
        const failure = [practices, mistakes, notes, activities, revisions].find((result) => result?.error);
        if (failure) { status(`学習データを読み込めません：${failure.error.message || failure.error.code}。supabase-study-migration.sql を実行してください。`, true); return false; }
        state.practices = practices.data || []; state.mistakes = mistakes.data || []; state.notes = notes.data || [];
        state.activities = activities.data || []; state.revisions = revisions?.data || [];
        status(""); renderAll(); return true;
    }

    function setView(view, updateHash = true) {
        if (!$( `#study-view-${view}`)) return;
        const initialHome = !updateHash && view === "home";
        state.view = view;
        $$(".study-view").forEach((section) => { section.hidden = section.dataset.view !== view; });
        $$('[data-study-view]').forEach((button) => button.setAttribute("aria-current", button.dataset.studyView === view ? "page" : "false"));
        if (updateHash) history.replaceState(history.state, "", `#${view}`);
        if (view === "calendar") renderCalendar(); if (view === "practice") renderPractices();
        if (view === "mistakes") renderMistakes(); if (view === "revisions") renderRevisions(); if (view === "notes") renderNotes();
        if (!initialHome) window.scrollTo({ top: Math.max(0, $(".study-index").offsetTop - 80), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    }

    function renderAll() { renderHome(); renderCalendar(); renderPractices(); renderMistakes(); renderRevisions(); renderNotes(); }

    function renderHome() {
        const now = new Date(); $("#study-current-month").textContent = monthLabel(now);
        const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
        const counts = new Map();
        state.activities.forEach((item) => { const date = String(item.activity_at).slice(0, 10); if (date.startsWith(isoDate(now).slice(0, 7))) counts.set(Number(date.slice(8)), (counts.get(Number(date.slice(8))) || 0) + 1); });
        $("#study-month-stars").innerHTML = Array.from({ length: days }, (_, index) => `<button type="button" data-calendar-day="${index + 1}" style="--density:${Math.min(counts.get(index + 1) || 0, 4)}" aria-label="${index + 1}日，${counts.get(index + 1) || 0}条记录"><small>${index + 1}</small></button>`).join("");
        const aptitude = state.practices.filter((item) => item.practice_type === "aptitude").length;
        const shenlun = state.practices.filter((item) => item.practice_type === "shenlun").length;
        const subjects = Object.entries(state.mistakes.reduce((map, item) => ({ ...map, [item.subject]: (map[item.subject] || 0) + 1 }), {})).slice(0, 3);
        const cards = [
            ["01","練習",state.practices.length,`行測 ${aptitude}<br>申論 ${shenlun}`,"practice"],
            ["02","まちがいノート",state.mistakes.length,subjects.map(([name,count])=>`${esc(name)} ${count}`).join("<br>") || "まだ記録がありません。","mistakes"],
            ["03","答案の見直し",state.revisions.length,"書き直して比べる。","revisions"],
            ["04","メモ",state.notes.length,"学びのかけら。","notes"]
        ];
        $("#study-dashboard").innerHTML = cards.map(([index,title,count,detail,view]) => `<button type="button" class="study-dashboard-card" data-open-view="${view}"><span class="index">${index} / 記録</span><h3>${title}</h3><strong>${count}</strong><p>${detail}</p></button>`).join("");
    }

    function renderCalendar() {
        const date = state.calendarDate; $("#study-calendar-title").textContent = monthLabel(date);
        const first = new Date(date.getFullYear(), date.getMonth(), 1); const offset = (first.getDay() + 6) % 7;
        const start = new Date(first); start.setDate(first.getDate() - offset);
        $("#study-calendar-grid").innerHTML = Array.from({ length: 42 }, (_, index) => {
            const day = new Date(start); day.setDate(start.getDate() + index); const key = isoDate(day);
            const activities = state.activities.filter((item) => String(item.activity_at).slice(0,10) === key);
            const today = key === isoDate();
            const selected = key === isoDate(state.selectedDay);
            return `<button type="button" class="study-calendar-day ${day.getMonth() !== date.getMonth() ? "other" : ""} ${today ? "today" : ""} ${selected ? "selected" : ""}" data-date="${key}" aria-pressed="${selected}" ${today ? 'aria-current="date"' : ""} aria-label="${key}、${activities.length} 件"><span class="day-number">${day.getDate()}</span><span class="day-stars">${activities.length ? `${activities.length}件` : ""}</span></button>`;
        }).join("");
        renderDay();
    }

    function renderDay() {
        const key = isoDate(state.selectedDay); const events = state.activities.filter((item) => String(item.activity_at).slice(0,10) === key).sort((a,b) => String(a.activity_at).localeCompare(String(b.activity_at)));
        $("#study-day-title").textContent = new Intl.DateTimeFormat("ja-JP", { year:"numeric", month:"long", day:"numeric" }).format(state.selectedDay);
        $("#study-day-activities").innerHTML = events.length ? events.map((item) => `<a href="#${entityView(item.entity_type)}" class="study-timeline-item" data-activity-entity="${esc(item.entity_type)}" data-activity-id="${esc(item.entity_id || "")}"><time>${new Date(item.activity_at).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})}</time><em>${esc(activityLabel(item.activity_type))}</em><strong>${esc(item.title)}</strong></a>`).join("") : empty("この日の学習記録はありません。");
    }

    function entityView(type) { return type.includes("mistake") ? "mistakes" : type.includes("revision") ? "revisions" : type === "note" ? "notes" : "practice"; }

    function renderPractices() {
        const listItems = state.practices.filter((item) => state.practiceFilter === "all" || item.practice_type === state.practiceFilter).sort((a,b) => String(b.practice_date).localeCompare(String(a.practice_date)));
        $("#study-practice-list").innerHTML = listItems.length ? listItems.map((item,index) => `<button type="button" class="study-record" data-practice-id="${item.id}"><span class="study-record-index">${String(index+1).padStart(3,"0")}</span><span><h3>${esc(item.title)}</h3><p>${esc((item.practice_type === "aptitude" ? "適性試験" : "申論") + (item.subject ? ` · ${item.subject}` : ""))}</p></span><p class="study-record-meta">${displayDate(item.practice_date)}<br>${esc(statusLabel(item.status))}</p></button>`).join("") : empty("練習記録はまだありません。", state.writable ? '<button class="study-text-button" data-action="new-practice">＋ 練習を追加</button>' : "");
    }

    function setPracticeDetailMode(showDetail) {
        const section = $("#study-view-practice");
        $(".study-view-heading", section).hidden = showDetail;
        $(".study-filter-row", section).hidden = showDetail;
        $("#study-practice-list").hidden = showDetail;
        $("#study-practice-detail").hidden = !showDetail;
    }

    function closePractice() {
        disconnectStudyPdfResizeObservers();
        setPracticeDetailMode(false);
        state.activePractice = null;
        requestAnimationFrame(() => window.scrollTo({ top: state.practiceListScrollY, behavior: "auto" }));
    }

    async function openPractice(id) {
        const practice = state.practices.find((item) => item.id === id); if (!practice) return;
        if (!state.activePractice) state.practiceListScrollY = window.scrollY;
        disconnectStudyPdfResizeObservers();
        state.activePractice = practice;
        const detail = $("#study-practice-detail");
        if (detail.dataset.practiceId !== id) detail.dataset.question = "1";
        detail.dataset.practiceId = id;
        setPracticeDetailMode(true);
        detail.innerHTML = `<button class="study-text-button study-back-button" type="button" data-action="close-practice">← 練習一覧へ</button>${empty("練習を開いています…")}`;
        window.scrollTo({ top: Math.max($("#study-view-practice").offsetTop - 84, 0), behavior: "auto" });
        status("練習を開いています…");
        const entities = practice.practice_type === "aptitude" ? ["files","aptitude_answers","answer_keys"] : ["files","shenlun_questions"];
        const results = await Promise.all(entities.map((entity) => list(entity, { filters:{ practice_id:id }, limit:500 })));
        if (state.activePractice !== practice) return;
        if (results.some((result) => result.error)) {
            status("この練習を開けませんでした。", true);
            detail.innerHTML = `<button class="study-text-button study-back-button" type="button" data-action="close-practice">← 練習一覧へ</button>${empty("この練習を開けませんでした。")}`;
            return;
        }
        status("");
        const data = Object.fromEntries(entities.map((entity,index)=>[entity,results[index].data||[]]));
        if (practice.practice_type === "aptitude") await renderAptitude(practice, data); else await renderShenlun(practice, data);
    }

    async function paperMarkup(files) {
        const paper = files.find((file) => ["paper","material"].includes(file.file_kind));
        if (!paper) return empty("問題用紙はまだありません。");
        const url = await getSignedUrl(paper.storage_path);
        if (!url) return `<div class="study-empty study-error">問題用紙を開けませんでした。</div>`;
        if (paper.mime_type === "application/pdf") return `<div class="study-pdf-tools" hidden>
            <label>ページ <select data-study-pdf-page aria-label="表示するページ"></select></label>
            <label>表示 <select data-study-pdf-zoom aria-label="用紙の拡大率"><option value="1">幅に合わせる</option><option value="1.25">125%</option><option value="1.5">150%</option></select></label>
            <a class="study-pdf-answer-jump" href="#study-aptitude-controls">解答へ ↓</a>
        </div><div class="study-pdf-document" data-pdf-url="${esc(url)}"><p class="study-pdf-loading" role="status">PDF を読み込んでいます…</p></div>`;
        return paper.mime_type.startsWith("image/") ? `<img src="${esc(url)}" alt="問題用紙">` : `<iframe src="${esc(url)}#toolbar=1" title="問題用紙"></iframe>`;
    }

    function disconnectStudyPdfResizeObservers() {
        while (studyPdfResizeObservers.length) {
            const cleanup = studyPdfResizeObservers.pop();
            cleanup();
        }
    }

    function studyPdfContentWidth(container) {
        const containerStyle = window.getComputedStyle(container);
        const horizontalPadding = (Number.parseFloat(containerStyle.paddingLeft) || 0)
            + (Number.parseFloat(containerStyle.paddingRight) || 0);
        return Math.max(container.clientWidth - horizontalPadding, 1);
    }

    async function renderPdfPages(container, pdf) {
        const renderToken = {};
        container._studyPdfRenderToken = renderToken;
        container.replaceChildren();

        for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
            const page = await pdf.getPage(pageNumber);
            if (container._studyPdfRenderToken !== renderToken) return;

            const baseViewport = page.getViewport({ scale: 1 });
            const phone = window.matchMedia(STUDY_PHONE_PDF_QUERY).matches;
            const availableWidth = phone
                ? studyPdfContentWidth(container)
                : Math.max(container.clientWidth || baseViewport.width, 320);
            const zoom = Number(container.dataset?.pdfZoom) || 1;
            const displayScale = phone
                ? (availableWidth / baseViewport.width) * zoom
                : Math.min(2, availableWidth / baseViewport.width) * zoom;
            const displayViewport = page.getViewport({ scale: displayScale });

            // On phones DPR only increases backing-store resolution. The CSS size stays
            // equal to displayViewport, so PDF.js and the visible canvas keep one ratio.
            const dpr = phone ? Math.min(Math.max(window.devicePixelRatio || 1, 1), 2) : 1;
            const renderViewport = phone
                ? page.getViewport({ scale: displayScale * dpr })
                : displayViewport;
            const figure = document.createElement("figure");
            const canvas = document.createElement("canvas");
            const caption = document.createElement("figcaption");

            canvas.width = Math.floor(renderViewport.width);
            canvas.height = Math.floor(renderViewport.height);
            if (phone || zoom > 1) {
                figure.style.width = `${displayViewport.width}px`;
                canvas.style.width = `${displayViewport.width}px`;
                canvas.style.height = "auto";
            }

            const pageRatio = baseViewport.width / baseViewport.height;
            if (phone && (!Number.isFinite(pageRatio) || pageRatio < 0.2 || pageRatio > 5)) {
                console.warn("STUDY_PDF_UNUSUAL_PAGE_BOX", {
                    page: pageNumber,
                    width: baseViewport.width,
                    height: baseViewport.height
                });
            }

            caption.textContent = `${pageNumber} / ${pdf.numPages} ページ`;
            figure.append(canvas, caption);
            container.append(figure);
            await page.render({
                canvasContext: canvas.getContext("2d"),
                viewport: renderViewport
            }).promise;
            if (container._studyPdfRenderToken !== renderToken) return;
        }
    }

    function observePhonePdfWidth(container, pdf) {
        if (!window.matchMedia(STUDY_PHONE_PDF_QUERY).matches || typeof ResizeObserver === "undefined") return;

        let lastWidth = studyPdfContentWidth(container);
        let resizeTimer = 0;
        const resizeObserver = new ResizeObserver(() => {
            const nextWidth = studyPdfContentWidth(container);
            if (Math.abs(nextWidth - lastWidth) < 1) return;
            lastWidth = nextWidth;
            window.clearTimeout(resizeTimer);
            resizeTimer = window.setTimeout(() => {
                renderPdfPages(container, pdf).catch((error) => {
                    container.innerHTML = `<p class="study-empty study-error">PDFを読み込めませんでした。${esc(error.message || "")}</p>`;
                });
            }, 160);
        });
        resizeObserver.observe(container);
        studyPdfResizeObservers.push(() => {
            window.clearTimeout(resizeTimer);
            resizeObserver.disconnect();
            container._studyPdfRenderToken = null;
        });
    }

    async function renderPdfDocuments(root) {
        const documents = $$(".study-pdf-document[data-pdf-url]", root);
        if (!documents.length) return;
        disconnectStudyPdfResizeObservers();
        try {
            await loadScript("https://cdn.jsdelivr.net/npm/pdfjs-dist@4.8.69/build/pdf.min.mjs", "pdfjsLib", true);
            for (const container of documents) {
                const pdf = await window.pdfjsLib.getDocument(container.dataset.pdfUrl).promise;
                if (!container.isConnected) continue;
                await renderPdfPages(container, pdf);
                if (!container.isConnected) continue;
                observePhonePdfWidth(container, pdf);
                const tools = container.previousElementSibling;
                if (!tools?.matches(".study-pdf-tools")) continue;
                const page = $("[data-study-pdf-page]", tools);
                const zoom = $("[data-study-pdf-zoom]", tools);
                page.replaceChildren(...Array.from({ length: pdf.numPages }, (_, index) => new Option(`${index + 1} / ${pdf.numPages}`, index + 1)));
                const reader = tools.parentElement;
                const jump = () => {
                    const figure = container.children[Number(page.value) - 1];
                    if (!figure) return;
                    const offset = figure.getBoundingClientRect().top - reader.getBoundingClientRect().top;
                    reader.scrollTo({ top: reader.scrollTop + offset - tools.offsetHeight, behavior: "instant" });
                };
                page.addEventListener("change", jump);
                zoom.addEventListener("change", async () => {
                    page.disabled = true;
                    zoom.disabled = true;
                    container.dataset.pdfZoom = zoom.value;
                    try {
                        await renderPdfPages(container, pdf);
                        jump();
                    } catch (error) {
                        container.textContent = "PDF の表示を更新できませんでした。";
                    } finally {
                        page.disabled = false;
                        zoom.disabled = false;
                    }
                });
                $(".study-pdf-answer-jump", tools).addEventListener("click", (event) => {
                    event.preventDefault();
                    $("#study-aptitude-controls", root)?.scrollIntoView({ block: "center" });
                });
                tools.hidden = false;
            }
        } catch (error) {
            documents.forEach((container) => { container.innerHTML = `<p class="study-empty study-error">PDFを読み込めませんでした。${esc(error.message || "")}</p>`; });
        }
    }

    function mobileAnswerControls(current, total, answer, writable) {
        const options = ["A", "B", "C", "D"].map((option) => {
            const selected = answer?.answer === option;
            return `<button type="button" data-answer="${option}" class="${selected ? "active" : ""}" aria-label="第 ${current} 問で ${option} を選ぶ" aria-pressed="${selected}" ${writable ? "" : "disabled"}>${option}</button>`;
        }).join("");
        return `<div class="study-mobile-answer-center"><span class="study-current-question">第 ${current} 問 <small>/ ${total} 問</small></span><div class="study-answer-options">${options}</div></div><div class="study-mobile-answer-nav"><button type="button" data-answer-nav="prev" aria-label="前の問題" ${current <= 1 ? "disabled" : ""}>‹</button><button type="button" data-action="open-answer-sheet">解答一覧</button><button type="button" data-answer-nav="next" aria-label="次の問題" ${current >= total ? "disabled" : ""}>›</button></div>${writable ? `<div class="study-mini-actions"><button type="button" data-action="clear-answer" ${answer?.answer ? "" : "disabled"}>答えを消す</button><button type="button" data-action="toggle-flag">${answer?.flagged ? "印を外す" : "印をつける"}</button></div>` : ""}`;
    }

    async function renderAptitude(practice, data) {
        const detail = $("#study-practice-detail"); const total = practice.total_questions || Math.max(data.answer_keys.length, 1);
        const current = Math.min(Number(detail.dataset.question || 1), total); detail.dataset.question = current;
        const answers = new Map(data.aptitude_answers.map((item)=>[item.question_number,item])); const answer = answers.get(current);
        detail._studyData = data;
        const writable = state.writable;
        const markup = await paperMarkup(data.files);
        if (state.activePractice !== practice) return;
        detail.innerHTML = `<button class="study-text-button study-back-button" type="button" data-action="close-practice">← 練習一覧へ</button>
            <div class="study-detail-toolbar"><div><p class="study-kicker">適性試験 / ${esc(statusLabel(practice.status))}</p><h3>${esc(practice.title)}</h3></div><div class="study-action-row">${writable ? '<button class="study-secondary" data-action="upload-paper">問題用紙を追加</button><button class="study-secondary" data-action="import-key">解答を取り込む</button><button class="study-primary" data-action="finish-practice">結果</button>' : ""}</div></div>
            <p class="study-answer-progress" role="status"></p>
            <div class="study-paper-workspace"><div class="study-paper-reader">${markup}</div><aside class="study-answer-panel">${answerPanel(current,total,answer,writable)}</aside></div>
            <div id="study-aptitude-controls" class="study-mobile-dock">${mobileAnswerControls(current,total,answer,writable)}</div>`;
        updateAptitudeControls();
        await renderPdfDocuments(detail);
    }

    function answerPanel(current,total,answer,writable) {
        const options = ["A", "B", "C", "D"].map((option) => {
            const selected = answer?.answer === option;
            return `<button type="button" data-answer="${option}" class="${selected ? "active" : ""}" aria-pressed="${selected}" ${writable ? "" : "disabled"}>${option}</button>`;
        }).join("");
        return `<p class="study-current-question">第 ${current} 問 <small>/ ${total} 問</small></p><div class="study-answer-options">${options}</div>
            <div class="study-answer-nav"><button type="button" data-answer-nav="prev" ${current <= 1 ? "disabled" : ""}>← 前へ</button><button type="button" data-answer-nav="next" ${current >= total ? "disabled" : ""}>次へ →</button></div>
            <div class="study-mini-actions"><button type="button" data-action="open-answer-sheet">解答一覧</button>${writable ? `<button type="button" data-action="clear-answer" ${answer?.answer ? "" : "disabled"}>答えを消す</button><button type="button" data-action="toggle-flag">${answer?.flagged ? "印を外す" : "印をつける"}</button><label><input type="checkbox" data-auto-advance ${practiceAutoAdvance() ? "checked" : ""}> 自動で次へ</label>` : ""}</div>`;
    }
    function updateAptitudeControls() {
        const detail = $("#study-practice-detail");
        const data = detail._studyData;
        if (!data || !state.activePractice) return;
        const total = state.activePractice.total_questions || Math.max(data.answer_keys.length, 1);
        const current = Math.min(Math.max(Number(detail.dataset.question || 1), 1), total);
        detail.dataset.question = current;
        const answer = data.aptitude_answers.find((item) => item.question_number === current);
        const panel = $(".study-answer-panel", detail);
        if (panel) panel.innerHTML = answerPanel(current, total, answer, state.writable);
        const mobileDock = $(".study-mobile-dock", detail);
        if (mobileDock) mobileDock.innerHTML = mobileAnswerControls(current, total, answer, state.writable);
        const progress = $(".study-answer-progress", detail);
        if (progress) progress.textContent = `回答済み ${data.aptitude_answers.filter((item) => item.answer).length} / ${total} 問`;
    }
    function practiceAutoAdvance(){ return state.activePractice?.auto_advance !== false; }

    async function saveAptitudeAnswer(value, changes = {}) {
        if (!state.writable || savingAptitudeAnswer || !state.activePractice) return;
        const practice = state.activePractice;
        const detail = $("#study-practice-detail");
        const data = detail._studyData;
        const question = Number(detail.dataset.question);
        const existing = data.aptitude_answers.find((item) => item.question_number === question);
        const payload = {
            practice_id: practice.id, question_number: question,
            answer: value === undefined ? existing?.answer ?? null : value,
            flagged: changes.flagged ?? existing?.flagged ?? false
        };
        const activeControls = $$("[data-answer]:not(:disabled), [data-answer-nav]:not(:disabled)", detail);
        activeControls.forEach((button) => { button.disabled = true; });
        savingAptitudeAnswer = true;
        try {
            const result = await upsert("aptitude_answers", payload, existing?.id || null);
            if (result.error) throw result.error;
            if (existing) Object.assign(existing, result.data);
            else data.aptitude_answers.push(result.data);
            if (state.activePractice !== practice || detail._studyData !== data) return;
            const total = practice.total_questions || Math.max(data.answer_keys.length, 1);
            if (changes.advance && practiceAutoAdvance() && question < total) detail.dataset.question = question + 1;
            updateAptitudeControls();
            status("");
        } catch (error) {
            status(`答えを保存できませんでした：${error.message}`, true);
        } finally {
            savingAptitudeAnswer = false;
            activeControls.forEach((button) => { button.disabled = false; });
        }
    }

    function showAnswerSheet() {
        const detail=$("#study-practice-detail"),data=detail._studyData,total=state.activePractice.total_questions||Math.max(data.answer_keys.length,1),map=new Map(data.aptitude_answers.map(item=>[item.question_number,item]));
        openSheet(`<header><div><p class="study-kicker">適性試験</p><h2>解答一覧</h2></div><button class="study-dialog-close" data-close-sheet>×</button></header><div class="study-sheet-content"><div class="study-answer-grid">${Array.from({length:total},(_,i)=>{const item=map.get(i+1);return `<button data-sheet-question="${i+1}" class="${item?.answer?"answered":""} ${item?.flagged?"flagged":""}">${String(i+1).padStart(3,"0")} ${esc(item?.answer||"—")}</button>`}).join("")}</div></div>`);
    }

    async function finishPractice() {
        const data=$("#study-practice-detail")._studyData, keys=data.answer_keys.filter(item=>item.confirmed), answers=new Map(data.aptitude_answers.map(item=>[item.question_number,item.answer]));
        if(!keys.length){ return status("採点する前に解答を確認してください。",true); }
        if (state.activePractice.status !== "completed") {
            const p = state.activePractice;
            const completed = await upsert("practices", { practice_type:p.practice_type,title:p.title,practice_date:p.practice_date,source:p.source,subject:p.subject,note:p.note,status:"completed",total_questions:p.total_questions,auto_advance:p.auto_advance,is_public:p.is_public }, p.id);
            if (!completed.error) Object.assign(p, completed.data);
        }
        const rows=keys.map(key=>({number:key.question_number,mine:answers.get(key.question_number)||"",correct:key.correct_answer,ok:(answers.get(key.question_number)||"").toUpperCase()===key.correct_answer.toUpperCase()}));
        const correct=rows.filter(row=>row.ok).length, wrong=rows.filter(row=>!row.ok&&row.mine).length,unanswered=rows.filter(row=>!row.mine).length;
        openSheet(`<header><div><p class="study-kicker">適性試験の結果</p><h2>${esc(state.activePractice.title)}</h2></div><button class="study-dialog-close" data-close-sheet>×</button></header><div class="study-sheet-content"><div class="study-result-summary"><div><strong>${correct}</strong>正解</div><div><strong>${wrong}</strong>不正解</div><div><strong>${unanswered}</strong>未回答</div></div><form id="archive-wrong-form"><p class="study-kicker">まちがいノートに残す問題</p><div class="study-result-list">${rows.filter(row=>!row.ok).map(row=>`<label><input type="checkbox" name="wrong" value="${row.number}" ${row.mine?"":"disabled"}><span>${String(row.number).padStart(3,"0")}</span><span>${esc(row.mine||"—")} → ${esc(row.correct)}</span></label>`).join("")}</div>${state.writable?'<button class="study-primary" type="submit">選んだ問題をまちがいノートへ追加</button>':""}</form></div>`);
    }

   async function shenlunRegionMarkup(question, kind) {
    const regions = Array.isArray(question?.[kind]) ? question[kind] : [];

    if (!question?.source_file_id || !regions.length) {
        return `
            <div class="study-shenlun-region-empty">
                ${kind === "question_regions" ? "問題" : "参考答案"}の範囲が選ばれていません。
            </div>
        `;
    }

    const urls = await Promise.all(
        regions.map((region) =>
            mistakeMediaUrl({
                paper_file_id: question.source_file_id,
                paper_page: region.page,
                crop_x: region.crop_x,
                crop_y: region.crop_y,
                crop_width: region.crop_width,
                crop_height: region.crop_height
            })
        )
    );

    return `
        <div class="study-shenlun-region-stack">
            ${urls
                .map((url, index) =>
                    url
                        ? `
                            <figure>
                                <img
                                    src="${esc(url)}"
                                    alt="${
                                        kind === "question_regions"
                                            ? "Question"
                                            : "Reference answer"
                                    } selection ${index + 1}"
                                >
                                <figcaption>
                                    PAGE ${String(regions[index].page || 1).padStart(2, "0")}
                                    · AREA ${String(index + 1).padStart(2, "0")}
                                </figcaption>
                            </figure>
                        `
                        : ""
                )
                .join("")}
        </div>
    `;
}


async function renderShenlun(practice, data) {
    const detail = $("#study-practice-detail");

    detail._studyData = data;

    const questions = data.shenlun_questions.sort(
        (a, b) => a.question_number - b.question_number
    );

    const active =
        questions.find(
            (item) => item.id === detail.dataset.questionId
        ) || questions[0];

    if (active) {
        detail.dataset.questionId = active.id;
    }

    let answer = null;
    let reference = null;
    let reviews = [];

    if (active) {
        const results = await Promise.all([
            list("shenlun_answers", {
                filters: {
                    question_id: active.id
                }
            }),

            list("shenlun_references", {
                filters: {
                    question_id: active.id
                }
            }),

            list("reviews", {
                filters: {
                    question_id: active.id
                }
            })
        ]);

        answer =
            (results[0].data || [])
                .sort(
                    (a, b) =>
                        b.attempt_number - a.attempt_number
                )[0] || null;

        reference =
            (results[1].data || [])[0] || null;

        reviews =
            results[2].data || [];
    }

    detail._answer = answer;
    detail._reference = reference;

    const questionMarkup = active
        ? await shenlunRegionMarkup(
              active,
              "question_regions"
          )
        : "";

    const answerRegionMarkup = active
        ? await shenlunRegionMarkup(
              active,
              "answer_regions"
          )
        : "";

    /*
     * 只有用户已经写过答案，或者已经存在 Review，
     * 才展示参考答案。
     *
     * 这样刚进入题目时不会直接看到答案。
     */
    const hasWorked = Boolean(
        answer?.body?.trim() ||
        reviews.length
    );

    detail.innerHTML = `
        <button
            class="study-text-button study-back-button"
            type="button"
            data-action="close-practice"
        >
            ← BACK TO PRACTICE
        </button>

        <div class="study-detail-toolbar">

            <div>
                <p class="study-kicker">
                    SHENLUN /
                    ${esc(practice.status.toUpperCase())}
                </p>

                <h3>
                    ${esc(practice.title)}
                </h3>
            </div>

            <div class="study-action-row">

                ${
                    state.writable
                        ? `
                            <button
                                class="study-secondary"
                                data-action="upload-paper"
                            >
                                UPLOAD MATERIAL
                            </button>

                            <button
                                class="study-secondary"
                                data-action="add-shenlun-question"
                            >
                                ＋ QUESTION
                            </button>
                        `
                        : ""
                }

            </div>
        </div>


        <div class="study-filter-row">

            ${questions
                .map(
                    (q) => `
                        <button
                            data-shenlun-question="${q.id}"
                            class="${
                                active?.id === q.id
                                    ? "active"
                                    : ""
                            }"
                        >
                            ${String(q.question_number).padStart(2, "0")}
                            ${esc(q.title)}
                        </button>
                    `
                )
                .join("")}

        </div>


        ${
            active
                ? `
                    <div class="study-shenlun-layout">

                        <section class="study-material">

                            <p class="study-kicker">
                                QUESTION /
                                ${esc(
                                    active.question_type.toUpperCase()
                                )}
                            </p>

                            <h4>
                                ${esc(active.title)}
                            </h4>

                            ${questionMarkup}

                        </section>


                        <section class="study-answer-editor">

                            <p class="study-kicker">
                                YOUR ANSWER
                            </p>

                            ${
                                active.question_type === "essay"
                                    ? `
                                        <input
                                            id="shenlun-answer-title"
                                            value="${esc(
                                                answer?.title || ""
                                            )}"
                                            placeholder="TITLE"
                                        >

                                        <input
                                            id="shenlun-answer-thesis"
                                            value="${esc(
                                                answer?.thesis || ""
                                            )}"
                                            placeholder="THESIS / 中心论点"
                                        >

                                        <textarea
                                            id="shenlun-answer-outline"
                                            placeholder="OUTLINE — one point per line"
                                        >${esc(
                                            (
                                                answer?.outline || []
                                            ).join("\n")
                                        )}</textarea>
                                    `
                                    : ""
                            }

                            <textarea
                                id="shenlun-answer-body"
                                ${
                                    state.writable
                                        ? ""
                                        : "readonly"
                                }
                                placeholder="Write here…"
                            >${esc(answer?.body || "")}</textarea>


                            <p
                                id="shenlun-count"
                                class="study-character-count"
                            >
                                ${(answer?.body || "").length}
                                /
                                ${
                                    active.max_characters ||
                                    "∞"
                                }
                            </p>


                            ${
                                state.writable
                                    ? `
                                        <div class="study-action-row">

                                            <button
                                                class="study-secondary"
                                                data-action="save-shenlun-answer"
                                            >
                                                下書きを保存
                                            </button>

                                            <button
                                                class="study-secondary"
                                                data-action="import-reference"
                                            >
                                                参考答案のテキストを取り込む
                                            </button>

                                            <button
                                                class="study-primary"
                                                data-action="review-shenlun"
                                            >
                                                Kiora に添削を依頼
                                            </button>

                                        </div>
                                    `
                                    : ""
                            }

                        </section>

                    </div>


                    ${
                        hasWorked
                            ? `
                                <section
                                    class="study-shenlun-reference"
                                >

                                    <div
                                        class="study-shenlun-reference-heading"
                                    >

                                        <div>
                                            <p class="study-kicker">
                                                参考答案
                                            </p>

                                            <h4>
                                                Selected answer area
                                            </h4>
                                        </div>

                                    </div>

                                    ${answerRegionMarkup}

                                </section>
                            `
                            : ""
                    }


                    <div id="study-review-output">

                        ${
                            reviews.length
                                ? reviewMarkup(
                                      reviews.sort(
                                          (a, b) =>
                                              String(
                                                  b.created_at
                                              ).localeCompare(
                                                  String(
                                                      a.created_at
                                                  )
                                              )
                                      )[0]
                                  )
                                : ""
                        }

                    </div>
                `
                : empty(
                      "Add the first question to begin."
                  )
        }
    `;

    installShenlunAutosave(
        active,
        answer
    );
}

    function reviewMarkup(review){ const sections=[["内容の網羅",review.content_coverage],["資料にもとづく根拠",review.material_evidence],["設問の分析",review.task_analysis],["表現",review.expression_review],["構成",review.structure_review]];return `<div class="study-detail"><p class="study-kicker">Kioraの見直し / ${esc(review.assessment?.level||"")}</p>${sections.map(([title,value])=>`<section class="study-review-section"><h4>${title}</h4><p>${esc(value?.summary||"")}</p><ul>${(value?.findings||[]).map(item=>`<li><strong>${esc(statusLabel(item.status))}</strong> ${esc(item.point)}<br>${esc(item.evidence)}<br>${esc(item.suggestion)}</li>`).join("")}</ul></section>`).join("")}<section class="study-review-section"><h4>優先して直すところ</h4><p>${esc(review.assessment?.main_issue||"")}</p><ol>${(review.assessment?.priorities||[]).map(item=>`<li>${esc(item)}</li>`).join("")}</ol>${state.writable?'<button class="study-primary" data-action="add-revision">答案の見直しへ追加</button>':""}</section></div>`; }

    let autosaveTimer;
    function installShenlunAutosave(question,answer){ const body=$("#shenlun-answer-body");if(!body)return;const count=$("#shenlun-count"),limit=question.max_characters||Infinity;body.addEventListener("input",()=>{count.textContent=`${body.value.length} / ${Number.isFinite(limit)?limit:"∞"}`;count.classList.toggle("over",body.value.length>limit);localStorage.setItem(`kiora:study-draft:${question.id}`,body.value);clearTimeout(autosaveTimer);autosaveTimer=setTimeout(()=>saveShenlun(question,answer,true),1800)});if(!answer&&localStorage.getItem(`kiora:study-draft:${question.id}`))body.value=localStorage.getItem(`kiora:study-draft:${question.id}`); }

    async function saveShenlun(question,existing,silent=false){const body=$("#shenlun-answer-body")?.value||"";const data={practice_id:state.activePractice.id,question_id:question.id,attempt_number:existing?.attempt_number||1,title:$("#shenlun-answer-title")?.value||null,thesis:$("#shenlun-answer-thesis")?.value||null,outline:($("#shenlun-answer-outline")?.value||"").split("\n").map(x=>x.trim()).filter(Boolean),body};const result=await upsert("shenlun_answers",data,existing?.id||null);if(result.error){if(!silent)status("Draft save failed.",true);return null;}localStorage.removeItem(`kiora:study-draft:${question.id}`);$("#study-practice-detail")._answer=result.data;if(!silent)status("Draft saved.");return result.data;}

    function filteredMistakes(){return state.mistakes.filter(item=>(state.mistakeSubject==="all"||item.subject===state.mistakeSubject)&&(state.mistakeStatus==="all"||item.status===state.mistakeStatus)).sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)));}
    async function mistakeMediaUrl(item) {
        if (item.image_path) {
            return getSignedUrl(item.image_path);
        }

        if (!item.paper_file_id || !item.paper_page) {
            return "";
        }

        const hasCrop = [
            item.crop_x,
            item.crop_y,
            item.crop_width,
            item.crop_height
        ].every((value) =>
            value !== null &&
            value !== undefined &&
            Number.isFinite(Number(value))
        );

        const cropKey = hasCrop
            ? [item.crop_x, item.crop_y, item.crop_width, item.crop_height]
                .map((value) => Number(value).toFixed(8))
                .join(":")
            : "full";

        const cacheKey = `crop:${item.paper_file_id}:${item.paper_page}:${cropKey}`;
        if (state.signedUrls.has(cacheKey)) {
            return state.signedUrls.get(cacheKey);
        }

        const record = await getEntity("files", item.paper_file_id);
        const file = record.data;
        if (!file) return "";

        const url = await getSignedUrl(file.storage_path);
        if (!url) return "";

        let sourceCanvas;

        if (file.mime_type === "application/pdf") {
            await loadScript(
                "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.8.69/build/pdf.min.mjs",
                "pdfjsLib",
                true
            );

            const pdf = await window.pdfjsLib.getDocument(url).promise;
            const pageNumber = Math.min(
                Math.max(Number(item.paper_page) || 1, 1),
                pdf.numPages
            );
            const page = await pdf.getPage(pageNumber);
            const viewport = page.getViewport({ scale: 2 });

            sourceCanvas = document.createElement("canvas");
            sourceCanvas.width = Math.ceil(viewport.width);
            sourceCanvas.height = Math.ceil(viewport.height);

            await page.render({
                canvasContext: sourceCanvas.getContext("2d"),
                viewport
            }).promise;
        } else if (file.mime_type.startsWith("image/")) {
            if (!hasCrop) {
                state.signedUrls.set(cacheKey, url);
                return url;
            }

            const image = document.createElement("img");
            image.crossOrigin = "anonymous";
            image.src = url;
            await image.decode();

            sourceCanvas = document.createElement("canvas");
            sourceCanvas.width = image.naturalWidth;
            sourceCanvas.height = image.naturalHeight;
            sourceCanvas.getContext("2d").drawImage(image, 0, 0);
        } else {
            return "";
        }

        if (!hasCrop) {
            const image = sourceCanvas.toDataURL("image/jpeg", 0.92);
            state.signedUrls.set(cacheKey, image);
            return image;
        }

        const clamp = (value, min = 0, max = 1) =>
            Math.min(Math.max(value, min), max);

        const x1 = clamp(Number(item.crop_x));
        const y1 = clamp(Number(item.crop_y));
        const x2 = clamp(x1 + Number(item.crop_width));
        const y2 = clamp(y1 + Number(item.crop_height));

        const sx = Math.max(0, Math.floor(x1 * sourceCanvas.width));
        const sy = Math.max(0, Math.floor(y1 * sourceCanvas.height));
        const ex = Math.min(sourceCanvas.width, Math.ceil(x2 * sourceCanvas.width));
        const ey = Math.min(sourceCanvas.height, Math.ceil(y2 * sourceCanvas.height));

        const sw = Math.max(1, ex - sx);
        const sh = Math.max(1, ey - sy);

        const cropCanvas = document.createElement("canvas");
        cropCanvas.width = sw;
        cropCanvas.height = sh;

        cropCanvas.getContext("2d").drawImage(
            sourceCanvas,
            sx,
            sy,
            sw,
            sh,
            0,
            0,
            sw,
            sh
        );

        const resultImage = cropCanvas.toDataURL("image/jpeg", 0.94);
        state.signedUrls.set(cacheKey, resultImage);
        return resultImage;
    }
    function renderMistakes(){const subjects=[...new Set(state.mistakes.map(item=>item.subject))];$("#study-mistake-subjects").innerHTML=["all",...subjects].map(subject=>`<button data-mistake-subject="${esc(subject)}" class="${state.mistakeSubject===subject?"active":""}">${esc(subject==="all"?"すべての科目":subject)}</button>`).join("");const items=filteredMistakes(),container=$("#study-mistake-content");if(!items.length){container.innerHTML=empty("まちがいの記録はまだありません。",state.writable?'<button class="study-text-button" data-action="quick-mistake">＋ まちがいを追加</button>':"");return;}state.currentMistake=Math.min(state.currentMistake,items.length-1);if(state.mistakeMode==="index")container.innerHTML=`<table class="study-mistake-index"><thead><tr><th>番号</th><th>知識</th><th>日付</th><th>状態</th></tr></thead><tbody>${items.map((item,index)=>`<tr data-id="${item.id}"><td>${String(index+1).padStart(3,"0")}</td><td>${esc(item.knowledge_tag||item.subject)}</td><td>${displayDate(item.created_at)}</td><td>${esc(statusLabel(item.status))}</td></tr>`).join("")}</tbody></table>`;else renderMistakeCard(items[state.currentMistake],items);}

    async function renderMistakeCard(item, items = filteredMistakes(), revisit = false) {
        const container = $("#study-mistake-content");
        const image = await mistakeMediaUrl(item);

        container.innerHTML = `
            <article class="study-mistake-card" data-mistake-card="${item.id}">
                <p class="study-kicker">
                    まちがい ${String(state.currentMistake + 1).padStart(3, "0")} /
                    ${esc(statusLabel(item.status))}
                </p>

                <h3>
                    ${esc(item.subject)} ·
                    ${item.question_number ? `第 ${esc(item.question_number)} 問` : "問題番号なし"}
                </h3>

                <div class="study-question-media ${image ? "has-image" : ""}" style="${image ? "min-height:0" : ""}">
                    ${image
                        ? `<img src="${esc(image)}" alt="元の問題">`
                        : item.question_snapshot
                            ? `<p>${esc(item.question_snapshot)}</p>`
                            : "元の問題"
                    }
                </div>

                ${revisit
                    ? `
                        <div class="study-answer-options">
                            ${["A", "B", "C", "D"].map((option) =>
                                `<button data-revisit-answer="${option}">${option}</button>`
                            ).join("")}
                        </div>
                        <button class="study-primary" data-action="submit-revisit" disabled>答え合わせ</button>
                    `
                    : `
                        <div class="study-answer-reveal">
                            <div>
                                <span>自分の答え</span>
                                <strong>${esc(item.my_answer || "—")}</strong>
                            </div>
                            <div>
                                <span>正しい答え</span>
                                <strong>${esc(item.correct_answer)}</strong>
                            </div>
                        </div>

                        ${state.writable
                            ? `
                                <section class="study-mistake-reason" data-mistake-reason-editor="${item.id}">
                                    <label class="study-kicker" for="study-mistake-reason-${item.id}">間違えた理由</label>
                                    <div class="study-reason-presets" aria-label="理由をすばやく選ぶ">
                                        ${["知识点不会", "概念混淆", "审题", "粗心", "时间不足", "做题策略"].map((reason) => `<button type="button" data-reason-preset="${esc(reason)}">${esc(reason)}</button>`).join("")}
                                    </div>
                                    <textarea id="study-mistake-reason-${item.id}" data-mistake-reason-input placeholder="写下这道题为什么做错……">${esc(item.reason || "")}</textarea>
                                    <div class="study-reason-save-row">
                                        <span data-mistake-reason-status role="status"></span>
                                        <button class="study-primary" type="button" data-action="save-mistake-reason" data-id="${item.id}">保存</button>
                                    </div>
                                </section>
                            `
                            : `
                                <p class="study-mistake-reason-readonly">
                                    <span class="study-kicker">間違えた理由</span><br>
                                    ${esc(item.reason || "—")}
                                </p>
                            `
                        }

                        ${state.writable
                            ? `
                                <div class="study-action-row">
                                    <button class="study-primary" data-action="start-revisit">もう一度解く</button>
                                    ${item.paper_file_id
                                        ? `<button class="study-secondary" data-action="crop-mistake">問題範囲を選ぶ</button>`
                                        : ""
                                    }
                                    <button class="study-secondary" data-action="master-mistake">習得済みにする</button>
                                    <button class="study-secondary" data-action="delete-mistake">削除</button>
                                </div>
                            `
                            : ""
                        }
                    `
                }

                <footer class="study-detail-toolbar">
                    <button class="study-text-button" data-card-nav="prev">← 前へ</button>
                    <span>${state.currentMistake + 1} / ${items.length}</span>
                    <button class="study-text-button" data-card-nav="next">次へ →</button>
                </footer>
            </article>
        `;
    }

    async function saveMistakeReason(button) {
        const item = state.mistakes.find((entry) => entry.id === button.dataset.id);
        const editor = button.closest("[data-mistake-reason-editor]");
        const input = $("[data-mistake-reason-input]", editor);
        const message = $("[data-mistake-reason-status]", editor);
        if (!item || !input) return;

        button.disabled = true;
        message.textContent = "Saving…";
        const reason = input.value.trim();
        const result = await upsert("mistakes", mistakeData(item, { reason: reason || null }), item.id);
        button.disabled = false;

        if (result.error) {
            message.textContent = "Save failed.";
            return;
        }

        Object.assign(item, result.data);
        input.value = item.reason || "";
        message.textContent = "Saved.";
    }

    function renderRevisions(){const container=$("#study-revision-list");container.innerHTML=state.revisions.length?state.revisions.map((item,index)=>`<button class="study-record" data-revision-id="${item.id}"><span class="study-record-index">${String(index+1).padStart(3,"0")}</span><span><h3>${esc(item.title)}</h3><p>${esc((item.issue_tags||[]).join(" · ")||item.category||"")}</p></span><p class="study-record-meta">${displayDate(item.created_at)}<br>${esc(statusLabel(item.status))}</p></button>`).join(""):empty("見直す答案はまだありません。");}

    function setRevisionDetailMode(showDetail) {
        const section = $("#study-view-revisions");
        $(".study-view-heading", section).hidden = showDetail;
        $("#study-revision-list").hidden = showDetail;
        $("#study-revision-detail").hidden = !showDetail;
    }

    function closeRevision() {
        setRevisionDetailMode(false);
        state.activeRevision = null;
        requestAnimationFrame(() => window.scrollTo({ top: state.revisionListScrollY, behavior: "auto" }));
    }

    async function openRevision(id) {
        const item = state.revisions.find((entry) => entry.id === id);
        if (!item) return;

        if (!state.activeRevision) state.revisionListScrollY = window.scrollY;
        state.activeRevision = item;
        const detail = $("#study-revision-detail");
        setRevisionDetailMode(true);
        detail.innerHTML = `<button class="study-text-button study-back-button" type="button" data-action="close-revision">← 答案の見直しへ</button>${empty("答案を開いています…")}`;
        window.scrollTo({ top: Math.max($("#study-view-revisions").offsetTop - 84, 0), behavior: "auto" });

        const [attemptsResult, reviewsResult, questionResult] = item.question_id
            ? await Promise.all([
                list("shenlun_answers", { filters: { question_id: item.question_id } }),
                list("reviews", { filters: { question_id: item.question_id } }),
                getEntity("shenlun_questions", item.question_id)
            ])
            : [{ data: [] }, { data: [] }, { data: null }];

        const attempts = (attemptsResult.data || []).sort((a, b) => a.attempt_number - b.attempt_number);
        const reviews = reviewsResult.data || [];
        const question = questionResult.data || null;
        const snapshot = item.source_snapshot && typeof item.source_snapshot === "object" ? item.source_snapshot : {};
        const prompt = String(snapshot.prompt || question?.prompt || "").trim();
        const previousAnswer = attempts.find((answer) => answer.id === item.answer_id) || attempts[0] || null;
        const review = reviews.find((entry) => entry.id === item.review_id)
            || reviews.slice().sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0]
            || null;
        const mainIssue = String(review?.assessment?.main_issue || (item.issue_tags || []).join("；") || "").trim();
        const priorities = Array.isArray(review?.assessment?.priorities) ? review.assessment.priorities.filter(Boolean) : [];
        const hasQuestionRegions = Boolean(question?.source_file_id && Array.isArray(question.question_regions) && question.question_regions.length);
        const questionImage = hasQuestionRegions ? await shenlunRegionMarkup(question, "question_regions") : "";
        const questionNumber = question?.question_number ? `第 ${question.question_number} 题` : "原题";

        detail.innerHTML = `
            <button class="study-text-button study-back-button" type="button" data-action="close-revision">← BACK TO REVISIONS</button>
            <p class="study-kicker">答案の見直し / ${esc(statusLabel(item.status))}</p>
            <section class="study-revision-section">
                <p class="study-kicker">問題</p>
                <h4>${esc(questionNumber)}</h4>
                <p class="study-revision-copy">${esc(prompt || "原题文字未保存。")}</p>
                ${questionImage}
            </section>
            <section class="study-revision-section">
                <p class="study-kicker">前回の自分の答え</p>
                <p class="study-revision-copy">${esc(previousAnswer?.body || "—")}</p>
            </section>
            <section class="study-revision-section">
                <p class="study-kicker">直したいところ</p>
                <p class="study-revision-copy">${esc(mainIssue || "—")}</p>
                ${priorities.length ? `<ul class="study-revision-priorities">${priorities.map((priority) => `<li>${esc(priority)}</li>`).join("")}</ul>` : ""}
            </section>
            ${state.writable ? `<div class="study-action-row"><button class="study-primary" type="button" data-action="rewrite-revision" data-id="${item.id}">書き直す</button></div>` : ""}
        `;
    }
    function reviewMetrics(review){const findings=[...(review?.content_coverage?.findings||[]),...(review?.structure_review?.findings||[]),...(review?.expression_review?.findings||[])];return{covered:findings.filter(x=>x.status==="covered"||x.status==="good").length,missing:findings.filter(x=>x.status==="missing").length,partial:findings.filter(x=>x.status==="partial").length,issues:findings.filter(x=>x.status==="issue").length,priorities:review?.assessment?.priorities||[]};}
    function comparisonMarkup(attempts,reviews){const first=attempts[0],last=attempts[attempts.length-1],firstReview=reviews.find(x=>x.answer_id===first.id),lastReview=reviews.find(x=>x.answer_id===last.id),a=reviewMetrics(firstReview),b=reviewMetrics(lastReview),improvements=[];if(b.covered>a.covered)improvements.push(`網羅できた項目が ${b.covered-a.covered} 件増えました`);if(b.missing<a.missing)improvements.push(`漏れが ${a.missing-b.missing} 件減りました`);if(b.partial<a.partial)improvements.push(`不十分な項目が ${a.partial-b.partial} 件減りました`);if(b.issues<a.issues)improvements.push(`構成・表現の問題が ${a.issues-b.issues} 件減りました`);return `<div class="study-result-summary"><div><strong>${a.covered} → ${b.covered}</strong>網羅 / 良好</div><div><strong>${a.missing} → ${b.missing}</strong>不足</div><div><strong>${a.issues} → ${b.issues}</strong>問題点</div></div><section class="study-review-section"><h4>よくなったところ</h4><p>${esc(improvements.join("；")||"確認できる改善点はまだありません。")}</p><h4>まだ直したいところ</h4><p>${esc(b.priorities.join("；")||"大きな問題は見つかりませんでした。")}</p><p>${first.body.length} → ${last.body.length} 字</p></section><div class="study-answer-reveal"><div><span>1回目</span><p>${esc(first.body)}</p></div><div><span>${String(last.attempt_number).padStart(2,"0")}回目</span><p>${esc(last.body)}</p></div></div>`;}

    function renderNotes(){const subjects=[...new Set(state.notes.map(item=>item.subject).filter(Boolean))];$("#study-note-filters").innerHTML=["all",...subjects].map((subject,index)=>`<button data-note-subject="${esc(subject)}" class="${index===0?"active":""}">${esc(subject==="all"?"すべて":subject)}</button>`).join("");renderNoteList("all");}
    function renderNoteList(subject){const items=state.notes.filter(item=>subject==="all"||item.subject===subject);$("#study-note-list").innerHTML=items.length?items.map(item=>`<article class="study-note"><p class="study-kicker">${esc(item.subject||"学習メモ")}</p><h3>${esc(item.title)}</h3><p>${esc(item.body)}</p><footer><span>${displayDate(item.note_date)}</span>${state.writable?`<span><button class="study-text-button" data-edit-note="${item.id}">編集</button> <button class="study-text-button" data-delete-note="${item.id}">削除</button></span>`:""}</footer></article>`).join(""):empty("学習メモはまだありません。");}

    function fieldsMarkup(fields){return fields.map(field=>`<div class="study-field ${field.full?"full":""}"><label for="study-field-${field.name}">${esc(field.label)}</label>${field.type==="textarea"?`<textarea id="study-field-${field.name}" name="${field.name}" ${field.required?"required":""}>${esc(field.value||"")}</textarea>`:field.type==="select"?`<select id="study-field-${field.name}" name="${field.name}">${field.options.map(([value,label])=>`<option value="${esc(value)}" ${String(field.value)===String(value)?"selected":""}>${esc(label)}</option>`).join("")}</select>`:`<input id="study-field-${field.name}" name="${field.name}" type="${field.type||"text"}" value="${esc(field.value||"")}" ${field.required?"required":""} ${field.accept?`accept="${esc(field.accept)}"`:""} ${field.max?`max="${field.max}"`:""}>`}</div>`).join("");}
    function openEditor({title,kicker="学習記録の編集",fields,onSave}){const dialog=$("#study-editor");$("#study-editor-title").textContent=title;$("#study-editor-kicker").textContent=kicker;$("#study-editor-fields").innerHTML=fieldsMarkup(fields);$("#study-editor-message").textContent="";dialog._onSave=onSave;dialog.showModal();setTimeout(()=>$("input,textarea,select",dialog)?.focus(),50);}
    function openSheet(html){const dialog=$("#study-sheet");$("#study-sheet-content").innerHTML=html;dialog.showModal();}

    function newPractice(){openEditor({title:"新しい練習",kicker:"練習の記録",fields:[{name:"practice_type",label:"種類",type:"select",options:[["aptitude","適性試験"],["shenlun","申論"]]},{name:"title",label:"タイトル",required:true},{name:"practice_date",label:"練習日",type:"date",value:isoDate(),required:true},{name:"source",label:"出典"},{name:"subject",label:"科目"},{name:"total_questions",label:"問題数",type:"number"},{name:"note",label:"メモ",type:"textarea",full:true}],onSave:async data=>{data.total_questions=data.total_questions?Number(data.total_questions):null;data.status="draft";data.auto_advance=true;data.is_public=false;const result=await upsert("practices",data);if(!result.error){state.practices.unshift(result.data);return true;}throw result.error;}});}
    function noteEditor(note=null){openEditor({title:note?"メモを編集":"新しいメモ",kicker:"学びのかけら",fields:[{name:"title",label:"タイトル",value:note?.title,required:true},{name:"note_date",label:"日付",type:"date",value:note?.note_date||isoDate(),required:true},{name:"subject",label:"科目",value:note?.subject},{name:"tags",label:"タグ / 読点区切り",value:(note?.tags||[]).join(", ")},{name:"body",label:"本文",type:"textarea",value:note?.body,required:true,full:true}],onSave:async data=>{data.tags=data.tags.split(/[,，]/).map(x=>x.trim()).filter(Boolean);data.is_public=note?.is_public||false;const result=await upsert("notes",data,note?.id);if(result.error)throw result.error;if(note)Object.assign(note,result.data);else state.notes.unshift(result.data);return true;}});}
    function quickMistake(){openEditor({title:"まちがいを追加",kicker:"すばやく記録",fields:[{name:"image",label:"画像を貼り付ける、またはアップロード",type:"file",accept:"image/jpeg,image/png,image/webp",full:true},{name:"subject",label:"科目",required:true},{name:"knowledge_tag",label:"知識タグ"},{name:"my_answer",label:"自分の答え"},{name:"correct_answer",label:"正しい答え",required:true},{name:"reason",label:"間違えた理由",type:"select",options:[["知识点不会","知识点不会"],["概念混淆","概念混淆"],["审题","审题"],["粗心","粗心"],["时间不足","时间不足"],["做题策略","做题策略"],["其他","其他"]]},{name:"question_snapshot",label:"問題文（任意）",type:"textarea",full:true}],onSave:async(data,form)=>{const file=form.elements.image.files[0];delete data.image;data.source_type="quick";data.status="learning";data.is_public=false;let result=await upsert("mistakes",data);if(result.error)throw result.error;if(file){const upload=await uploadFile(file,`mistakes/${result.data.id}/${safeName(file.name)}`);if(upload.error)throw upload.error;result=await upsert("mistakes",{...data,image_path:upload.data.path},result.data.id);}state.mistakes.unshift(result.data);return true;}});const area=$("#study-editor-fields");area.addEventListener("paste",event=>{const file=Array.from(event.clipboardData?.files||[]).find(item=>item.type.startsWith("image/"));if(!file)return;const transfer=new DataTransfer();transfer.items.add(file);$("#study-field-image").files=transfer.files;},{once:true});}

    function safeName(name){return String(name||"file").normalize("NFKD").replace(/[^a-zA-Z0-9._-]+/g,"-").slice(-120);}
    async function uploadFile(file,path){if(file.size>50*1024*1024)return{error:{message:"File exceeds 50 MB."}};return auth.uploadStudyFile(file,`${path.replace(/^\/+/,"")}`);}

    async function attachPaper(){const input=document.createElement("input");input.type="file";input.accept="application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/jpeg,image/png,image/webp";input.onchange=async()=>{const file=input.files[0];if(!file)return;status("Uploading paper…");const upload=await uploadFile(file,`practices/${state.activePractice.id}/paper/${uid()}-${safeName(file.name)}`);if(upload.error){status(upload.error.message,true);return;}const extracted=await extractText(file).catch(()=>"");const saved=await upsert("files",{practice_id:state.activePractice.id,file_kind:state.activePractice.practice_type==="shenlun"?"material":"paper",storage_path:upload.data.path,file_name:file.name,mime_type:file.type,file_size:file.size,extracted_text:extracted||null});if(saved.error){status(saved.error.message,true);return;}status("Paper uploaded.");openPractice(state.activePractice.id);};input.click();}

    async function importAnswerKey() {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = "application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/jpeg,image/png,image/webp";

        input.onchange = async () => {
            const file = input.files?.[0];
            if (!file) return;

            const total = Number(state.activePractice?.total_questions) || 0;
            status("Reading Answer Key…");

            try {
                const upload = await uploadFile(file, `practices/${state.activePractice.id}/answer-key/${uid()}-${safeName(file.name)}`);
                if (upload.error) throw upload.error;

                let text = await extractAnswerKeyText(file, false).catch(() => "");
                let parsed = parseAnswerKey(text, total);
                const localResultIsIncomplete = () => total ? parsed.length < Math.ceil(total * 0.7) : parsed.length === 0;

                if (localResultIsIncomplete() && (file.type === "application/pdf" || file.type.startsWith("image/"))) {
                    status("The embedded text was incomplete. Reading the answer marks…");
                    const ocrText = await extractAnswerKeyText(file, true).catch(() => "");
                    const ocrParsed = parseAnswerKey(ocrText, total);
                    if (ocrParsed.length > parsed.length) parsed = ocrParsed;
                    if (ocrText.trim() && !text.includes(ocrText)) text = [text, ocrText].filter(Boolean).join("\n");
                }

                if (localResultIsIncomplete() && text.trim()) {
                    status("Completing unclear answer marks…");
                    const aiResult = await auth.requestAnswerKeyExtraction(text, total);
                    if (!aiResult.error) parsed = mergeAnswerKeyResults(parsed, aiResult.data?.answers, total);
                }

                const fileRecord = await upsert("files", {
                    practice_id: state.activePractice.id,
                    file_kind: "answer_key",
                    storage_path: upload.data.path,
                    file_name: file.name,
                    mime_type: file.type,
                    file_size: file.size,
                    extracted_text: text || null
                });
                if (fileRecord.error) throw fileRecord.error;

                status(total
                    ? `Recognized ${parsed.length}/${total} answers. Please review them before confirming.`
                    : `Recognized ${parsed.length} answers. Please review them before confirming.`
                );
                showKeyReview(parsed, fileRecord.data.id);
            } catch (error) {
                status(`Answer Key import failed: ${error.message}`, true);
            }
        };

        input.click();
    }

    function mergeAnswerKeyResults(primary, fallback, expectedTotal = 0) {
        const answers = new Map();
        for (const item of [...(primary || []), ...(Array.isArray(fallback) ? fallback : [])]) {
            const questionNumber = Number(item?.question_number);
            const correctAnswer = String(item?.correct_answer || "").trim().toUpperCase();
            if (!Number.isInteger(questionNumber) || questionNumber < 1 || (expectedTotal && questionNumber > expectedTotal)) continue;
            if (!/^[A-D]$/.test(correctAnswer) || answers.has(questionNumber)) continue;
            answers.set(questionNumber, correctAnswer);
        }
        return Array.from(answers, ([question_number, correct_answer]) => ({ question_number, correct_answer }))
            .sort((a, b) => a.question_number - b.question_number);
    }

    function showKeyReview(parsed, fileId) {
        const answerMap = new Map((parsed || []).map((item) => [Number(item.question_number), item.correct_answer]));
        const inferredTotal = Math.max(0, ...answerMap.keys());
        const total = Number(state.activePractice?.total_questions) || inferredTotal;
        const rows = total
            ? Array.from({ length: total }, (_, index) => {
                const number = index + 1;
                const answer = answerMap.get(number) || "";
                return `<label><span>${String(number).padStart(3, "0")}</span><select name="key-${number}" data-key-question="${number}"><option value="">—</option>${["A", "B", "C", "D"].map((option) => `<option value="${option}" ${answer === option ? "selected" : ""}>${option}</option>`).join("")}</select></label>`;
            }).join("")
            : `<p class="study-empty">解答番号を認識できませんでした。練習の「問題数」を設定して、もう一度取り込んでください。</p>`;

        openSheet(`<header><div><p class="study-kicker">正解一覧</p><h2>内容を確認</h2></div><button class="study-dialog-close" type="button" data-close-sheet>×</button></header><div class="study-sheet-content"><form id="answer-key-review-form"><div class="study-answer-grid">${rows}</div>${total && state.writable ? '<button class="study-primary" type="submit">正解を保存</button>' : ""}</form></div>`);
        const form = $("#answer-key-review-form");
        if (form) form._fileId = fileId;
    }


function normalizeAnswerKeyText(text) {
    return String(text || "")
        /*
         * 统一换行。
         */
        .replace(/\r\n?/g, "\n")

        /*
         * 一些常见全角符号。
         */
        .replace(/．/g, ".")
        .replace(/：/g, ":")
        .replace(/，/g, ",")
        .replace(/；/g, ";")

        /*
         * 连续空格压缩，
         * 但不要删除换行。
         */
        .replace(/[ \t]+/g, " ")

        /*
         * 太多空行压成一个。
         */
        .replace(/\n{3,}/g, "\n\n")

        .toUpperCase();
}


function parseAnswerKey(
    text,
    expectedTotal = 0
) {
    const source =
        normalizeAnswerKeyText(text);

    const answers =
        new Map();

    const rangePattern = /(?:^|\s)(\d{1,3})\s*[-–—~至]\s*(\d{1,3})\s*[.:、：]?\s*([A-D](?:\s*[A-D])*)/g;
    let rangeMatch;
    while ((rangeMatch = rangePattern.exec(source))) {
        const start = Number(rangeMatch[1]);
        const end = Number(rangeMatch[2]);
        const sequence = rangeMatch[3].replace(/\s+/g, "");
        if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end < start) continue;
        if (expectedTotal && end > expectedTotal) continue;
        if (sequence.length !== end - start + 1) continue;
        for (let offset = 0; offset < sequence.length; offset += 1) answers.set(start + offset, sequence[offset]);
    }


    /*
     * 你的主要格式：
     *
     * 1. A 解析……
     * 2、C 【解析】……
     * 3 B 答案解析……
     * 4（D）……
     *
     * 重点：
     * 只取题号后面第一个 A-D。
     * 后面解析内容完全不管。
     */
    const patterns = [

        /*
         * 优先匹配“新的一行开头”。
         *
         * 这是最安全的规则，
         * 可以避免解析正文里的数字干扰。
         */
        /(?:^|\n)[ \t]*(\d{1,3})[ \t]*[.、,:：\-]?[ \t]*[（(【\[]?[ \t]*([A-D])[）)】\]]?/g,


        /*
         * 某些 PDF 会把换行吃掉，
         * 所以准备一个较宽松的备用规则。
         *
         * 比如：
         * 1.A 解析…… 2.C 解析……
         */
        /(?:^|[ \t])(\d{1,3})[ \t]*[.、,:：\-][ \t]*[（(【\[]?[ \t]*([A-D])[）)】\]]?/g
    ];


    for (
        const pattern of patterns
    ) {
        let match;

        while (
            (
                match =
                    pattern.exec(source)
            )
        ) {
            const number =
                Number(match[1]);

            const answer =
                match[2];


            if (
                !Number.isFinite(number)
            ) {
                continue;
            }


            if (
                number < 1
            ) {
                continue;
            }


            /*
             * 如果 Practice 已经填写了
             * TOTAL QUESTIONS，
             * 就拒绝超出范围的数字。
             *
             * 比如解析正文出现：
             * “2025 年……”
             * 就不会被当题号。
             */
            if (
                expectedTotal &&
                number > expectedTotal
            ) {
                continue;
            }


            /*
             * 第一次识别到的答案优先。
             *
             * 防止解析正文后面又出现
             * “1.A” 这种干扰内容覆盖答案。
             */
            if (
                !answers.has(number)
            ) {
                answers.set(
                    number,
                    answer
                );
            }
        }


        /*
         * 第一套严格规则已经认得很好时，
         * 不需要继续用宽松规则污染结果。
         */
        if (
            expectedTotal
                ? answers.size >=
                  expectedTotal * 0.8
                : answers.size >= 10
        ) {
            break;
        }
    }


    /*
     * 最后再做一次简单连续性清理。
     */
    return Array
        .from(answers)
        .map(
            ([
                question_number,
                correct_answer
            ]) => ({
                question_number,
                correct_answer
            })
        )
        .filter(
            (item) =>
                /^[A-D]$/.test(
                    item.correct_answer
                )
        )
        .sort(
            (a, b) =>
                a.question_number -
                b.question_number
        );
}

    async function confirmAnswerKey(form){status("確認した正解を保存しています…");const fields=$$("[data-key-question]",form);for(const field of fields){const number=Number(field.dataset.keyQuestion),answer=field.value.trim().toUpperCase();if(!answer)continue;if(!/^[A-D]$/.test(answer))continue;const existing=$("#study-practice-detail")._studyData.answer_keys.find(item=>item.question_number===number);const result=await upsert("answer_keys",{practice_id:state.activePractice.id,question_number:number,correct_answer:answer,source_file_id:form._fileId,confirmed:true},existing?.id);if(result.error){status(`第 ${number} 問の正解を保存できませんでした。`,true);return;}}$("#study-sheet").close();status("正解を保存しました。");openPractice(state.activePractice.id);}

    

    async function extractAnswerKeyText(file, allowOcr = false) { return extractText(file, allowOcr); }
    async function extractText(file,allowOcr=false){if(file.type.includes("wordprocessingml")){await loadScript("https://cdn.jsdelivr.net/npm/mammoth@1.8.0/mammoth.browser.min.js","mammoth");return (await window.mammoth.extractRawText({arrayBuffer:await file.arrayBuffer()})).value;}if(file.type==="application/pdf"){await loadScript("https://cdn.jsdelivr.net/npm/pdfjs-dist@4.8.69/build/pdf.min.mjs","pdfjsLib",true);const pdf=await window.pdfjsLib.getDocument({data:await file.arrayBuffer()}).promise;let text="";for(let i=1;i<=pdf.numPages;i++){const page=await pdf.getPage(i);const content=await page.getTextContent();text+=content.items.map(item=>item.str).join(" ")+"\n";}if(text.trim().length>20)return text;if(!allowOcr)return text;await loadScript("https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js","Tesseract");for(let i=1;i<=pdf.numPages;i++){const page=await pdf.getPage(i),viewport=page.getViewport({scale:1.6}),canvas=document.createElement("canvas"),context=canvas.getContext("2d");canvas.width=viewport.width;canvas.height=viewport.height;await page.render({canvasContext:context,viewport}).promise;const result=await window.Tesseract.recognize(canvas,"chi_sim+eng",{logger:message=>status(`OCR 第 ${i}/${pdf.numPages} ページ · ${Math.round((message.progress||0)*100)}%`)});text+=result.data.text+"\n";}return text;}if(file.type.startsWith("image/")&&allowOcr){await loadScript("https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js","Tesseract");const result=await window.Tesseract.recognize(file,"chi_sim+eng",{logger:message=>status(`OCR ${Math.round((message.progress||0)*100)}%`)});return result.data.text;}throw new Error("このファイルから文字を取り出せませんでした。");}
    function loadScript(src,global,module=false){if(window[global])return Promise.resolve();if(module)return import(src).then(value=>{window[global]=value;if(global==="pdfjsLib"&&value.GlobalWorkerOptions)value.GlobalWorkerOptions.workerSrc="https://cdn.jsdelivr.net/npm/pdfjs-dist@4.8.69/build/pdf.worker.min.mjs";});return new Promise((resolve,reject)=>{const script=document.createElement("script");script.src=src;script.onload=resolve;script.onerror=()=>reject(new Error("読み取り機能を読み込めませんでした。"));document.head.append(script);});}

    function shenlunTypeOptions(selected = "summary") {
    const options = [
        [
            "summary",
            "要約問題"
        ],

        [
            "analysis",
            "分析問題"
        ],

        [
            "proposal",
            "対策問題"
        ],

        [
            "official_document",
            "公文書"
        ],

        [
            "essay",
            "論述作文"
        ],

        [
            "other",
            "その他"
        ]
    ];

    return options
        .map(
            ([value, label]) => `
                <option
                    value="${value}"
                    ${
                        value === selected
                            ? "selected"
                            : ""
                    }
                >
                    ${label}
                </option>
            `
        )
        .join("");
}


async function openShenlunRegionSelector({
    file,
    regions = [],
    label = "問題",
    onDone
}) {
    /*
     * 直接复用行测错题集现有框选样式和
     * installCropSelection。
     *
     * 不重新创造坐标系统。
     */
    ensureStudyCropStyles();

    if (!file) {
        return status(
            "先に申論の PDF を追加してください。",
            true
        );
    }

    const url =
        await getSignedUrl(
            file.storage_path
        );

    if (!url) {
        return status(
            "問題用紙を開けませんでした。",
            true
        );
    }

    /*
     * working 是本次正在编辑的全部框。
     *
     * 一个 QUESTION / ANSWER
     * 可以保存多个区域。
     */
    const working = (
        Array.isArray(regions)
            ? regions
            : []
    ).map((item) => ({
        ...item
    }));


    openSheet(`
        <header>

            <div>
                <p class="study-kicker">
                    申論
                </p>

                <h2>
                    ${label === "ANSWER" ? "答案の範囲を選ぶ" : "問題の範囲を選ぶ"}
                </h2>
            </div>

            <button
                class="study-dialog-close"
                data-close-sheet
                type="button"
            >
                ×
            </button>

        </header>


        <div class="study-sheet-content">

            <div class="study-crop-controls">

                <label>
                    ページ

                    <input
                        id="study-crop-page"
                        type="number"
                        min="1"
                        value="${
                            working.at(-1)?.page ||
                            1
                        }"
                    >
                </label>


                <button
                    class="study-secondary"
                    id="study-crop-load"
                    type="button"
                >
                    ページを表示
                </button>


                <div class="study-crop-jumps">

                    <button
                        class="study-secondary"
                        data-crop-jump="top"
                        type="button"
                    >
                        上部
                    </button>

                    <button
                        class="study-secondary"
                        data-crop-jump="middle"
                        type="button"
                    >
                        中央
                    </button>

                    <button
                        class="study-secondary"
                        data-crop-jump="bottom"
                        type="button"
                    >
                        下部
                    </button>

                </div>


                <button
                    class="study-secondary"
                    id="study-crop-select"
                    type="button"
                >
                    範囲を選択
                </button>


                <button
                    class="study-primary"
                    id="study-crop-add"
                    type="button"
                    disabled
                >
                    範囲を追加
                </button>

            </div>


            <p id="study-crop-hint">
                ページを表示し、「範囲を選択」を押してからドラッグしてください。複数の範囲を追加できます。
            </p>


            <div
                id="study-shenlun-region-list"
                class="study-shenlun-region-list"
            ></div>


            <div
                id="study-crop-scroll"
                class="study-crop-scroll"
            >

                <div
                    id="study-crop-stage"
                    class="study-crop-stage"
                ></div>

            </div>


            <div
                class="study-shenlun-selector-footer"
            >

                <button
                    class="study-secondary"
                    id="study-crop-clear"
                    type="button"
                >
                    すべて解除
                </button>

                <button
                    class="study-primary"
                    id="study-crop-done"
                    type="button"
                >
                    選択を確定
                </button>

            </div>

        </div>
    `);


    const sheet =
        $("#study-sheet");

    const scroll =
        $("#study-crop-scroll");

    const stage =
        $("#study-crop-stage");

    const pageInput =
        $("#study-crop-page");

    const selectButton =
        $("#study-crop-select");

    const addButton =
        $("#study-crop-add");

    const hint =
        $("#study-crop-hint");

    const listNode =
        $("#study-shenlun-region-list");


    let controller = null;
    let pdf = null;


    /*
     * 显示当前已经加入的框选区域。
     */
    const renderRegionList = () => {
        $("#study-crop-done", sheet).disabled = working.length === 0;
        listNode.innerHTML =
            working.length
                ? working
                      .map(
                          (
                              region,
                              index
                          ) => `
                              <div
                                  class="study-shenlun-region-chip"
                              >

                                  <span>
                                      ${String(
                                          index + 1
                                      ).padStart(
                                          2,
                                          "0"
                                      )}
                                      ·
                                      ページ
                                      ${String(
                                          region.page ||
                                              1
                                      ).padStart(
                                          2,
                                          "0"
                                      )}
                                  </span>

                                  <button
                                      type="button"
                                      data-remove-region="${index}"
                                  >
                                      削除
                                  </button>

                              </div>
                          `
                      )
                      .join("")
                : `
                    <p>
                        範囲はまだ選択されていません。
                    </p>
                `;


        $$(
            "[data-remove-region]",
            listNode
        ).forEach((button) => {

            button.onclick = () => {
                working.splice(
                    Number(
                        button.dataset
                            .removeRegion
                    ),
                    1
                );

                renderRegionList();
            };

        });
    };


    /*
     * 加载指定 PDF 页面。
     */
    const renderPage =
        async () => {

            controller?.destroy();
            controller = null;

            stage.replaceChildren();
            stage._selection = null;

            addButton.disabled = true;

            selectButton.textContent =
                "範囲を選択";

            selectButton.classList.remove(
                "active"
            );

            stage.classList.remove(
                "is-selecting"
            );

            scroll.scrollTop = 0;
            scroll.scrollLeft = 0;


            let canvas;
            let renderedPage = 1;


            if (
                file.mime_type ===
                "application/pdf"
            ) {
                await loadScript(
                    "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.8.69/build/pdf.min.mjs",
                    "pdfjsLib",
                    true
                );


                if (!pdf) {
                    pdf =
                        await window.pdfjsLib
                            .getDocument(url)
                            .promise;
                }


                const pageNumber =
                    Math.min(
                        Math.max(
                            Number(
                                pageInput.value
                            ) || 1,
                            1
                        ),
                        pdf.numPages
                    );


                pageInput.value =
                    pageNumber;
                renderedPage = pageNumber;


                const page =
                    await pdf.getPage(
                        pageNumber
                    );


                const viewport =
                    page.getViewport({
                        scale: 2
                    });


                canvas =
                    document.createElement(
                        "canvas"
                    );


                canvas.width =
                    Math.ceil(
                        viewport.width
                    );

                canvas.height =
                    Math.ceil(
                        viewport.height
                    );


                await page.render({
                    canvasContext:
                        canvas.getContext(
                            "2d"
                        ),

                    viewport
                }).promise;

            } else if (
                file.mime_type.startsWith(
                    "image/"
                )
            ) {
                const image =
                    document.createElement(
                        "img"
                    );

                image.crossOrigin =
                    "anonymous";

                image.src = url;

                await image.decode();


                canvas =
                    document.createElement(
                        "canvas"
                    );

                canvas.width =
                    image.naturalWidth;

                canvas.height =
                    image.naturalHeight;


                canvas
                    .getContext("2d")
                    .drawImage(
                        image,
                        0,
                        0
                    );

            } else {
                stage.innerHTML = `
                    <p
                        class="study-empty study-error"
                    >
                        This source cannot be cropped.
                    </p>
                `;

                return;
            }


            canvas.className =
                "study-crop-canvas";

            if (!sheet.open || !stage.isConnected) return;
            stage.dataset.paperPage = renderedPage;
            stage.append(canvas);


            /*
             * 这里直接调用你已经做好的
             * 行测框选器。
             */
            controller =
                installCropSelection({

                    stage,

                    source: canvas,

                    scroll,


                    onSelectionChange(
                        selection
                    ) {
                        addButton.disabled =
                            !selection ||
                            selection.crop_width <
                                0.003 ||
                            selection.crop_height <
                                0.003;
                    },


                    onModeChange(
                        selecting
                    ) {
                        stage.classList.toggle(
                            "is-selecting",
                            selecting
                        );

                        selectButton.classList.toggle(
                            "active",
                            selecting
                        );


                        selectButton.textContent =
                            selecting
                                ? "選択をやめる"
                                : stage._selection
                                    ? "RESELECT"
                                    : "範囲を選択";


                        hint.textContent =
                            selecting
                                ? "Selecting… keep holding. You can use the mouse wheel or drag near the top/bottom edge to continue scrolling."
                                : stage._selection
                                    ? "Area selected. Press ADD AREA, or RESELECT."
                                    : "ページを表示し、範囲を選択してください。";
                    }
                });
        };


    /*
     * LOAD PAGE
     */
    const loadPage = wireCropPageLoader(sheet, stage, renderPage);


    /*
     * TOP / MIDDLE / BOTTOM
     */
    $$(
        "[data-crop-jump]",
        sheet
    ).forEach((button) => {

        button.onclick = () => {

            const max =
                Math.max(
                    0,
                    scroll.scrollHeight -
                        scroll.clientHeight
                );


            const target =
                button.dataset.cropJump ===
                "middle"
                    ? max / 2
                    : button.dataset
                          .cropJump ===
                      "bottom"
                        ? max
                        : 0;


            scroll.scrollTo({
                top: target,

                behavior:
                    matchMedia(
                        "(prefers-reduced-motion: reduce)"
                    ).matches
                        ? "auto"
                        : "smooth"
            });
        };

    });


    /*
     * 开始 / 取消框选
     */
    selectButton.onclick = () => {

        if (!controller) {
            return;
        }


        if (
            controller.isSelecting()
        ) {
            controller.cancel();
        } else {
            controller.start();
        }

    };


    /*
     * 将当前框加入区域列表。
     *
     * 加完以后仍然可以继续：
     * - 当前页再框一次
     * - 切换下一页继续框
     */
    addButton.onclick = () => {

        const selection =
            stage._selection;


        if (!selection) {
            return;
        }


        working.push({

            page: Number(stage.dataset.paperPage) || 1,

            crop_x:
                selection.crop_x,

            crop_y:
                selection.crop_y,

            crop_width:
                selection.crop_width,

            crop_height:
                selection.crop_height
        });


        controller.cancel();

        renderRegionList();


        hint.textContent =
            "範囲を追加しました。このページで続けるか、別のページを表示して選択できます。";
    };


    /*
     * 删除当前 QUESTION / ANSWER
     * 的全部框。
     */
    $("#study-crop-clear").onclick =
        () => {

            working.splice(
                0,
                working.length
            );

            controller?.cancel();

            renderRegionList();
        };


    /*
     * 完成。
     */
    $("#study-crop-done").onclick =
        () => {

            if (!working.length) {
                return status(
                    "範囲を1つ以上選択してください。",
                    true
                );
            }


            controller?.destroy();

            controller = null;


            sheet.close();


            onDone(
                working.map(
                    (item) => ({
                        ...item
                    })
                )
            );
        };


    /*
     * 用户直接关闭弹窗时，
     * 销毁 pointer listener。
     */
    sheet.addEventListener(
        "close",
        () => {

            controller?.destroy();
            controller = null;

        },
        {
            once: true
        }
    );


    renderRegionList();

    await loadPage();
}


async function addShenlunQuestion() {

    const detail =
        $("#study-practice-detail");

    const data =
        detail._studyData;


    const count =
        data.shenlun_questions.length;


    /*
     * 申论整份文件只上传一次。
     */
    const material =
        data.files.find(
            (file) =>
                [
                    "material",
                    "paper"
                ].includes(
                    file.file_kind
                )
        );


    if (!material) {
        return status(
            "問題を追加するには、申論の PDF を先にアップロードしてください。",
            true
        );
    }


    /*
     * 一个题目和一个答案
     * 都可以拥有多个框。
     */
    let questionRegions = [];
    let answerRegions = [];


    const dialog =
        $("#study-editor");


    $("#study-editor-title")
        .textContent =
        "申論の問題を追加";


    $("#study-editor-kicker")
        .textContent =
        "問題の設定";


    $("#study-editor-message")
        .textContent = "";


    /*
     * 导题阶段现在只显示：
     *
     * 题号
     * 题型
     * 题目框选
     * 答案框选
     */
    $("#study-editor-fields")
        .innerHTML = `

            <div class="study-field">

                <label
                    for="study-field-question_number"
                >
                    問題番号
                </label>

                <input
                    id="study-field-question_number"
                    name="question_number"
                    type="number"
                    min="1"
                    max="100"
                    value="${count + 1}"
                    required
                >

            </div>


            <div class="study-field">

                <label
                    for="study-field-question_type"
                >
                    種類
                </label>

                <select
                    id="study-field-question_type"
                    name="question_type"
                >
                    ${shenlunTypeOptions()}
                </select>

            </div>


            <div
                class="
                    study-field
                    full
                    study-shenlun-picker-field
                "
            >

                <label>
                    問題の範囲
                </label>


                <div
                    class="study-shenlun-picker-row"
                >

                    <span
                        id="study-shenlun-question-count"
                    >
                        0 件選択済み
                    </span>


                    <button
                        class="study-secondary"
                        id="study-select-question-regions"
                        type="button"
                    >
                        問題の範囲を選ぶ
                    </button>

                </div>

            </div>


            <div
                class="
                    study-field
                    full
                    study-shenlun-picker-field
                "
            >

                <label>
                    答案の範囲
                </label>


                <div
                    class="study-shenlun-picker-row"
                >

                    <span
                        id="study-shenlun-answer-count"
                    >
                        0 件選択済み
                    </span>


                    <button
                        class="study-secondary"
                        id="study-select-answer-regions"
                        type="button"
                    >
                        答案の範囲を選ぶ
                    </button>

                </div>

            </div>
        `;


    const updateCounts = () => {

        $("#study-shenlun-question-count")
            .textContent =
            `${questionRegions.length} 件選択済み`;


        $("#study-shenlun-answer-count")
            .textContent =
            `${answerRegions.length} 件選択済み`;
    };


    /*
     * 框题目。
     */
    $("#study-select-question-regions")
        .onclick = () =>
            openShenlunRegionSelector({

                file: material,

                regions:
                    questionRegions,

                label:
                    "QUESTION",

                onDone(regions) {
                    questionRegions =
                        regions;

                    updateCounts();
                }
            });


    /*
     * 框参考答案。
     */
    $("#study-select-answer-regions")
        .onclick = () =>
            openShenlunRegionSelector({

                file: material,

                regions:
                    answerRegions,

                label:
                    "ANSWER",

                onDone(regions) {
                    answerRegions =
                        regions;

                    updateCounts();
                }
            });


    /*
     * SAVE
     */
    dialog._onSave =
        async (formData) => {

            if (
                !questionRegions.length
            ) {
                throw new Error(
                    "Please select the question area first."
                );
            }


            if (
                !answerRegions.length
            ) {
                throw new Error(
                    "Please select the answer area first."
                );
            }


            const questionNumber =
                Number(
                    formData.question_number
                );


            /*
             * title / prompt
             * 数据库仍要求存在，
             * 但用户无需手动填写。
             */
            const payload = {

                practice_id:
                    state.activePractice.id,

                question_number:
                    questionNumber,

                title:
                    `第${questionNumber}题`,

                question_type:
                    formData.question_type ||
                    "other",

                prompt: "",

                material_scope:
                    null,

                max_characters:
                    null,

                points:
                    null,

                source_file_id:
                    material.id,

                question_regions:
                    questionRegions,

                answer_regions:
                    answerRegions
            };


            const result =
                await upsert(
                    "shenlun_questions",
                    payload
                );


            if (result.error) {
                throw result.error;
            }


            return true;
        };


    updateCounts();


    dialog.showModal();


    setTimeout(
        () =>
            $(
                "#study-field-question_number"
            )?.focus(),
        50
    );
}

    async function importReference(){const input=document.createElement("input");input.type="file";input.accept="application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/jpeg,image/png,image/webp";input.onchange=async()=>{const file=input.files[0],question=$("#study-practice-detail")._studyData.shenlun_questions.find(item=>item.id===$("#study-practice-detail").dataset.questionId);if(!file||!question)return;status("参考答案を読み取っています…");try{const text=await extractText(file,true);openEditor({title:"参考答案を取り込む",kicker:"保存前に内容を確認",fields:[{name:"body",label:`${String(question.question_number).padStart(2,"0")} ${question.title}`,type:"textarea",value:text,required:true,full:true}],onSave:async data=>{const existing=$("#study-practice-detail")._reference;const result=await upsert("shenlun_references",{practice_id:state.activePractice.id,question_id:question.id,body:data.body,confirmed:true},existing?.id);if(result.error)throw result.error;return true;}});}catch(error){status(error.message,true);}};input.click();}
    
    async function runReview() {
    const detail =
        $("#study-practice-detail");

    const question =
        detail._studyData.shenlun_questions.find(
            item =>
                item.id ===
                detail.dataset.questionId
        );

    if (!question) {
        status(
            "Question unavailable.",
            true
        );
        return;
    }

    const answer =
        await saveShenlun(
            question,
            detail._answer,
            true
        );

    if (!answer) {
        return;
    }

    if (!answer.body?.trim()) {
        status(
            "请先填写答案。",
            true
        );
        return;
    }

    const button =
        $('[data-action="review-shenlun"]');

    if (button) {
        button.disabled = true;
        button.textContent =
            "Kiora が添削しています…";
    }

    status(
        "Kiora is reviewing the answer…"
    );

    const result =
        await auth.requestStudyReview(
            answer.id
        );

    if (result.error) {
        if (button) {
            button.disabled = false;
            button.textContent =
                "Kiora に添削を依頼";
        }

        status(
            `Review unavailable: ${
                result.error.code ||
                result.error.message
            }.`,
            true
        );

        return;
    }

    const output =
        $("#study-review-output");

    if (output) {
        output.innerHTML =
            reviewMarkup(
                result.data
            );

        output.scrollIntoView({
            behavior: "smooth",
            block: "start"
        });
    }

    detail._answer = answer;

    if (button) {
        button.disabled = false;
        button.textContent =
            "もう一度見直す";
    }

    status(
        `見直しが完了しました${
            result.data?.model
                ? ` · ${result.data.model}${
                      result.data?.model_version
                          ? ` · ${result.data.model_version}`
                          : ""
                  }`
                : ""
        }。`
    );
}

    async function addRevision(){const detail=$("#study-practice-detail"),question=detail._studyData.shenlun_questions.find(item=>item.id===detail.dataset.questionId),answer=detail._answer,reviews=await list("reviews",{filters:{question_id:question.id}}),review=(reviews.data||[]).sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)))[0];if(!review)return;const result=await upsert("revisions",{practice_id:state.activePractice.id,question_id:question.id,answer_id:answer.id,review_id:review.id,title:`${state.activePractice.title} · ${question.title}`,category:question.question_type,issue_tags:[review.assessment?.main_issue].filter(Boolean),source_snapshot:{material_scope:question.material_scope,prompt:question.prompt},status:"pending"});if(result.error)return status(result.error.message,true);state.revisions.unshift(result.data);status("答案の見直しに追加しました。");}

    async function archiveSelected(form){const detail=$("#study-practice-detail"),data=detail._studyData,selected=Array.from(form.elements.wrong).filter(input=>input.checked).map(input=>Number(input.value));for(const number of selected){const mine=data.aptitude_answers.find(x=>x.question_number===number)?.answer||null,correct=data.answer_keys.find(x=>x.question_number===number)?.correct_answer;if(!correct)continue;const result=await upsert("mistakes",{practice_id:state.activePractice.id,question_number:number,source_type:"practice",subject:state.activePractice.subject||"APTITUDE",paper_file_id:data.files.find(x=>x.file_kind==="paper")?.id||null,my_answer:mine,correct_answer:correct,reason:null,status:"learning",is_public:false});if(!result.error)state.mistakes.unshift(result.data);}$("#study-sheet").close();status(`${selected.length} 件をまちがいノートに追加しました。`);renderHome();}

    function mistakeData(item, overrides = {}) {
        return {
            practice_id: item.practice_id,
            question_number: item.question_number,
            source_type: item.source_type,
            subject: item.subject,
            knowledge_tag: item.knowledge_tag,
            image_path: item.image_path,
            paper_file_id: item.paper_file_id,
            paper_page: item.paper_page,
            crop_x: item.crop_x,
            crop_y: item.crop_y,
            crop_width: item.crop_width,
            crop_height: item.crop_height,
            question_snapshot: item.question_snapshot,
            my_answer: item.my_answer,
            correct_answer: item.correct_answer,
            reason: item.reason,
            status: item.status,
            is_public: item.is_public,
            ...overrides
        };
    }

    function ensureStudyCropStyles() {
        if ($("#study-crop-runtime-styles")) return;

        const style = document.createElement("style");
        style.id = "study-crop-runtime-styles";
        style.textContent = `
            .study-crop-controls {
                display: flex !important;
                align-items: center !important;
                flex-wrap: wrap !important;
                gap: 12px !important;
                margin-bottom: 20px !important;
            }

            .study-crop-controls label {
                display: flex !important;
                align-items: center !important;
                gap: 8px !important;
                color: var(--study-soft) !important;
                font-size: 8px !important;
                letter-spacing: 1.5px !important;
            }

            .study-crop-controls input {
                width: 70px !important;
                min-height: 40px !important;
                border: 1px solid var(--study-line) !important;
                background: transparent !important;
                color: inherit !important;
                text-align: center !important;
            }

            .study-crop-jumps {
                display: flex !important;
                flex-wrap: wrap !important;
                gap: 8px !important;
            }

            .study-crop-scroll {
                position: relative !important;
                width: 100% !important;
                max-height: 65vh !important;
                overflow: auto !important;
                border: 1px solid var(--study-line) !important;
                background: #fff !important;
                overscroll-behavior: contain !important;
                -webkit-overflow-scrolling: touch !important;
                touch-action: pan-x pan-y !important;
            }

            .study-crop-stage {
                position: relative !important;
                width: 100% !important;
                min-width: 0 !important;
                max-height: none !important;
                overflow: visible !important;
                border: 0 !important;
                background: #fff !important;
                touch-action: pan-x pan-y !important;
                cursor: default !important;
            }

            .study-crop-stage.is-selecting {
                touch-action: none !important;
                cursor: crosshair !important;
                user-select: none !important;
            }

            .study-crop-canvas {
                display: block !important;
                width: 100% !important;
                height: auto !important;
                max-width: 100% !important;
            }

            .study-crop-selection {
                position: absolute !important;
                z-index: 20 !important;
                box-sizing: border-box !important;
                border: 2px solid rgba(139, 93, 134, .95) !important;
                background: rgba(220, 190, 218, .18) !important;
                box-shadow: 0 0 0 9999px rgba(64, 51, 66, .10) !important;
                pointer-events: none !important;
            }

            .study-question-media.has-image {
                min-height: 0 !important;
            }

            .study-question-media.has-image img {
                display: block !important;
                position: static !important;
                width: 100% !important;
                max-width: 100% !important;
                height: auto !important;
                transform: none !important;
                left: auto !important;
                top: auto !important;
                object-fit: contain !important;
            }

            @media (max-width: 900px) {
                .study-crop-scroll {
                    max-height: 62vh !important;
                    touch-action: pan-y !important;
                }

                .study-crop-controls {
                    align-items: stretch !important;
                }

                .study-crop-controls button {
                    min-height: 44px !important;
                }
            }
        `;

        document.head.append(style);
    }

    function wireCropPageLoader(sheet, stage, renderPage) {
        const loadButton = $("#study-crop-load", sheet);
        const selectButton = $("#study-crop-select", sheet);
        const load = async () => {
            loadButton.disabled = true;
            selectButton.disabled = true;
            stage.setAttribute("aria-busy", "true");
            try {
                await renderPage();
                selectButton.disabled = !$("canvas", stage);
            } catch (_) {
                stage.innerHTML = '<p class="study-empty study-error">用紙を開けませんでした。もう一度お試しください。</p>';
            } finally {
                stage.removeAttribute("aria-busy");
                loadButton.disabled = false;
            }
        };
        loadButton.onclick = load;
        return load;
    }

    async function openCropEditor(item) {
        ensureStudyCropStyles();

        const fileResult = await getEntity("files", item.paper_file_id);
        const file = fileResult.data;
        if (!file) return status("問題用紙を利用できません。", true);

        const url = await getSignedUrl(file.storage_path);
        if (!url) return status("問題用紙を開けませんでした。", true);

        openSheet(`
            <header>
                <div>
                    <p class="study-kicker">問題の切り抜き</p>
                    <h2>問題の範囲を選ぶ</h2>
                </div>
                <button class="study-dialog-close" data-close-sheet type="button">×</button>
            </header>

            <div class="study-sheet-content">
                <div class="study-crop-controls">
                    <label>
                        ページ
                        <input
                            id="study-crop-page"
                            type="number"
                            min="1"
                            value="${item.paper_page || 1}"
                        >
                    </label>

                    <button class="study-secondary" id="study-crop-load" type="button">
                        ページを表示
                    </button>

                    <div class="study-crop-jumps">
                        <button class="study-secondary" data-crop-jump="top" type="button">上へ</button>
                        <button class="study-secondary" data-crop-jump="middle" type="button">中央へ</button>
                        <button class="study-secondary" data-crop-jump="bottom" type="button">下へ</button>
                    </div>

                    <button class="study-secondary" id="study-crop-select" type="button">
                        範囲を選ぶ
                    </button>

                    <button class="study-primary" id="study-crop-save" type="button" disabled>
                        範囲を保存
                    </button>
                </div>

                <p id="study-crop-hint">
                    問題までスクロールし、「範囲を選ぶ」を押してからドラッグしてください。選択中もスクロールできます。
                </p>

                <div id="study-crop-scroll" class="study-crop-scroll">
                    <div id="study-crop-stage" class="study-crop-stage"></div>
                </div>
            </div>
        `);

        const sheet = $("#study-sheet");
        const scroll = $("#study-crop-scroll");
        const stage = $("#study-crop-stage");
        const pageInput = $("#study-crop-page");
        const selectButton = $("#study-crop-select");
        const saveButton = $("#study-crop-save");
        const hint = $("#study-crop-hint");

        let controller = null;
        let pdf = null;

        const clearCropCache = () => {
            const prefix = `crop:${item.paper_file_id}:`;
            for (const key of Array.from(state.signedUrls.keys())) {
                if (key.startsWith(prefix)) {
                    state.signedUrls.delete(key);
                }
            }
        };

        const renderPage = async () => {
            controller?.destroy();
            controller = null;

            stage.replaceChildren();
            stage._selection = null;
            saveButton.disabled = true;
            selectButton.textContent = "範囲を選ぶ";
            selectButton.classList.remove("active");
            stage.classList.remove("is-selecting");

            hint.textContent =
                "問題までスクロールし、「範囲を選ぶ」を押してからドラッグしてください。ドラッグ中はホイールか上下端への移動でスクロールできます。";

            scroll.scrollTop = 0;
            scroll.scrollLeft = 0;

            let canvas;
            let renderedPage = 1;

            if (file.mime_type === "application/pdf") {
                await loadScript(
                    "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.8.69/build/pdf.min.mjs",
                    "pdfjsLib",
                    true
                );

                if (!pdf) {
                    pdf = await window.pdfjsLib.getDocument(url).promise;
                }

                const pageNumber = Math.min(
                    Math.max(Number(pageInput.value) || 1, 1),
                    pdf.numPages
                );
                pageInput.value = pageNumber;
                renderedPage = pageNumber;

                const page = await pdf.getPage(pageNumber);
                const viewport = page.getViewport({ scale: 2 });

                canvas = document.createElement("canvas");
                canvas.width = Math.ceil(viewport.width);
                canvas.height = Math.ceil(viewport.height);

                await page.render({
                    canvasContext: canvas.getContext("2d"),
                    viewport
                }).promise;
            } else if (file.mime_type.startsWith("image/")) {
                const image = document.createElement("img");
                image.crossOrigin = "anonymous";
                image.src = url;
                await image.decode();

                canvas = document.createElement("canvas");
                canvas.width = image.naturalWidth;
                canvas.height = image.naturalHeight;
                canvas.getContext("2d").drawImage(image, 0, 0);
            } else {
                stage.innerHTML = `
                    <p class="study-empty study-error">この形式の問題用紙は切り抜けません。</p>
                `;
                return;
            }

            canvas.className = "study-crop-canvas";
            if (!sheet.open || !stage.isConnected) return;
            stage.dataset.paperPage = renderedPage;
            stage.append(canvas);

            controller = installCropSelection({
                stage,
                source: canvas,
                scroll,

                onSelectionChange(selection) {
                    saveButton.disabled =
                        !selection ||
                        selection.crop_width < 0.003 ||
                        selection.crop_height < 0.003;
                },

                onModeChange(selecting) {
                    stage.classList.toggle("is-selecting", selecting);
                    selectButton.classList.toggle("active", selecting);

                    selectButton.textContent = selecting
                        ? "選択をやめる"
                        : stage._selection
                            ? "選び直す"
                            : "範囲を選ぶ";

                    hint.textContent = selecting
                        ? "選択中です…押したまま、ホイールまたは上下端へ動かすとスクロールできます。"
                        : stage._selection
                            ? "範囲を選びました。確認して「範囲を保存」するか、選び直してください。"
                            : "問題までスクロールして、「範囲を選ぶ」を押してください。";
                }
            });
        };

        const loadPage = wireCropPageLoader(sheet, stage, renderPage);

        $$("[data-crop-jump]", sheet).forEach((button) => {
            button.onclick = () => {
                const max = Math.max(0, scroll.scrollHeight - scroll.clientHeight);
                const target = button.dataset.cropJump === "middle"
                    ? max / 2
                    : button.dataset.cropJump === "bottom"
                        ? max
                        : 0;

                scroll.scrollTo({
                    top: target,
                    behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"
                });
            };
        });

        selectButton.onclick = () => {
            if (!controller) return;

            if (controller.isSelecting()) {
                controller.cancel();
            } else {
                controller.start();
            }
        };

        saveButton.onclick = async () => {
            const selection = stage._selection;
            if (!selection || saveButton.disabled) return;
            const loadButton = $("#study-crop-load", sheet);
            saveButton.disabled = selectButton.disabled = loadButton.disabled = true;
            hint.textContent = "範囲を保存しています…";
            try {
                const result = await upsert("mistakes", mistakeData(item, {
                    paper_page: Number(stage.dataset.paperPage) || 1,
                    crop_x: selection.crop_x,
                    crop_y: selection.crop_y,
                    crop_width: selection.crop_width,
                    crop_height: selection.crop_height
                }), item.id);
                if (result.error) throw result.error;
                clearCropCache();
                Object.assign(item, result.data);
                if (sheet.open && stage.isConnected) sheet.close();
                renderMistakes();
            } catch (_) {
                hint.textContent = "範囲を保存できませんでした。もう一度お試しください。";
                saveButton.disabled = selectButton.disabled = loadButton.disabled = false;
            }
        };

        sheet.addEventListener(
            "close",
            () => {
                controller?.destroy();
                controller = null;
            },
            { once: true }
        );

        await loadPage();
    }

    function installCropSelection({
        stage,
        source,
        scroll,
        onSelectionChange,
        onModeChange
    }) {
        let selecting = false;
        let dragging = false;
        let pointerId = null;

        let startContentX = 0;
        let startContentY = 0;
        let box = null;

        let lastClientX = 0;
        let lastClientY = 0;
        let autoScrollFrame = 0;

        const EDGE_SIZE = 72;
        const MAX_SCROLL_SPEED = 24;

        const clamp = (value, min, max) =>
            Math.min(Math.max(value, min), max);

        const contentPoint = (clientX, clientY) => {
            const rect = source.getBoundingClientRect();

            return {
                x: clamp(clientX - rect.left, 0, rect.width),
                y: clamp(clientY - rect.top, 0, rect.height),
                width: rect.width,
                height: rect.height
            };
        };

        const removeBox = () => {
            stage.querySelector(".study-crop-selection")?.remove();
            box = null;
        };

        const makeBox = () => {
            removeBox();
            box = document.createElement("i");
            box.className = "study-crop-selection";
            stage.append(box);
        };

        const updateSelection = () => {
            if (!dragging || !box) return;

            const end = contentPoint(lastClientX, lastClientY);
            const rect = source.getBoundingClientRect();
            if (!rect.width || !rect.height) return;

            const left = Math.min(startContentX, end.x);
            const top = Math.min(startContentY, end.y);
            const width = Math.abs(end.x - startContentX);
            const height = Math.abs(end.y - startContentY);

            const cropX = clamp(left / rect.width, 0, 1);
            const cropY = clamp(top / rect.height, 0, 1);
            const cropWidth = clamp(width / rect.width, 0, 1 - cropX);
            const cropHeight = clamp(height / rect.height, 0, 1 - cropY);

            Object.assign(box.style, {
                left: `${cropX * 100}%`,
                top: `${cropY * 100}%`,
                width: `${cropWidth * 100}%`,
                height: `${cropHeight * 100}%`
            });

            stage._selection = {
                crop_x: cropX,
                crop_y: cropY,
                crop_width: cropWidth,
                crop_height: cropHeight
            };

            onSelectionChange?.(stage._selection);
        };

        const stopAutoScroll = () => {
            if (autoScrollFrame) {
                cancelAnimationFrame(autoScrollFrame);
                autoScrollFrame = 0;
            }
        };

        const autoScrollLoop = () => {
            if (!selecting || !dragging) {
                autoScrollFrame = 0;
                return;
            }

            const rect = scroll.getBoundingClientRect();
            let speed = 0;

            if (lastClientY < rect.top + EDGE_SIZE) {
                const strength = clamp(
                    (rect.top + EDGE_SIZE - lastClientY) / EDGE_SIZE,
                    0,
                    1
                );
                speed = -MAX_SCROLL_SPEED * strength;
            } else if (lastClientY > rect.bottom - EDGE_SIZE) {
                const strength = clamp(
                    (lastClientY - (rect.bottom - EDGE_SIZE)) / EDGE_SIZE,
                    0,
                    1
                );
                speed = MAX_SCROLL_SPEED * strength;
            }

            if (speed !== 0) {
                const before = scroll.scrollTop;
                scroll.scrollTop += speed;

                if (scroll.scrollTop !== before) {
                    updateSelection();
                }
            }

            autoScrollFrame = requestAnimationFrame(autoScrollLoop);
        };

        const startAutoScroll = () => {
            if (!autoScrollFrame) {
                autoScrollFrame = requestAnimationFrame(autoScrollLoop);
            }
        };

        const releasePointer = () => {
            if (
                pointerId !== null &&
                stage.hasPointerCapture?.(pointerId)
            ) {
                try {
                    stage.releasePointerCapture(pointerId);
                } catch (_) {}
            }
            pointerId = null;
        };

        const finishSelection = () => {
            if (!dragging) return;

            updateSelection();
            dragging = false;
            stopAutoScroll();
            releasePointer();
            selecting = false;
            onModeChange?.(false);
        };

        const pointerDown = (event) => {
            if (!selecting) return;
            if (event.pointerType === "mouse" && event.button !== 0) return;

            event.preventDefault();

            lastClientX = event.clientX;
            lastClientY = event.clientY;

            const point = contentPoint(lastClientX, lastClientY);
            startContentX = point.x;
            startContentY = point.y;

            dragging = true;
            pointerId = event.pointerId;
            stage._selection = null;
            onSelectionChange?.(null);

            makeBox();
            Object.assign(box.style, {
                left: `${(point.x / point.width) * 100}%`,
                top: `${(point.y / point.height) * 100}%`,
                width: "0%",
                height: "0%"
            });

            try {
                stage.setPointerCapture?.(event.pointerId);
            } catch (_) {}

            startAutoScroll();
        };

        const pointerMove = (event) => {
            if (!selecting || !dragging) return;

            event.preventDefault();
            lastClientX = event.clientX;
            lastClientY = event.clientY;
            updateSelection();
        };

        const pointerUp = (event) => {
            if (!selecting || !dragging) return;

            event.preventDefault();
            lastClientX = event.clientX;
            lastClientY = event.clientY;
            finishSelection();
        };

        const pointerCancel = () => {
            dragging = false;
            stopAutoScroll();
            releasePointer();
            selecting = false;
            onModeChange?.(false);
        };

        const scrollWhileSelecting = () => {
            if (dragging) {
                updateSelection();
            }
        };

        stage.addEventListener("pointerdown", pointerDown);
        stage.addEventListener("pointermove", pointerMove);
        stage.addEventListener("pointerup", pointerUp);
        stage.addEventListener("pointercancel", pointerCancel);
        scroll.addEventListener("scroll", scrollWhileSelecting, { passive: true });

        return {
            start() {
                selecting = true;
                dragging = false;
                stage._selection = null;
                onSelectionChange?.(null);
                removeBox();
                onModeChange?.(true);
            },

            cancel() {
                selecting = false;
                dragging = false;
                stopAutoScroll();
                releasePointer();
                removeBox();
                stage._selection = null;
                onSelectionChange?.(null);
                onModeChange?.(false);
            },

            isSelecting() {
                return selecting;
            },

            destroy() {
                stopAutoScroll();
                releasePointer();
                stage.removeEventListener("pointerdown", pointerDown);
                stage.removeEventListener("pointermove", pointerMove);
                stage.removeEventListener("pointerup", pointerUp);
                stage.removeEventListener("pointercancel", pointerCancel);
                scroll.removeEventListener("scroll", scrollWhileSelecting);
            }
        };
    }

    async function submitRevisit(){const item=filteredMistakes()[state.currentMistake],answer=$("[data-revisit-answer].active")?.dataset.revisitAnswer;if(!answer)return;const isCorrect=answer.toUpperCase()===item.correct_answer.toUpperCase();const result=await upsert("mistake_attempts",{mistake_id:item.id,answer,is_correct:isCorrect,attempted_at:new Date().toISOString()});if(result.error)return status(result.error.message,true);await upsert("mistakes",mistakeData(item,{status:isCorrect?"review":"learning"}),item.id);item.status=isCorrect?"review":"learning";const attempts=await list("mistake_attempts",{filters:{mistake_id:item.id}});openSheet(`<header><div><p class="study-kicker">復習の結果</p><h2>${isCorrect?"✓ 正解":"× もう一度見直す"}</h2></div><button class="study-dialog-close" data-close-sheet>×</button></header><div class="study-sheet-content"><div class="study-answer-reveal"><div><span>今回</span><strong>${esc(answer)} ${isCorrect?"✓":"×"}</strong></div><div><span>前回</span><strong>${esc(item.my_answer||"—")}</strong></div></div><p class="study-kicker">これまでの回答</p>${(attempts.data||[]).map(attempt=>`<p>${displayDate(attempt.attempted_at)}　${esc(attempt.answer)} ${attempt.is_correct?"✓":"×"}</p>`).join("")}</div>`);}

    async function rewriteRevision(id){const revision=state.revisions.find(item=>item.id===id);if(!revision?.question_id)return;const questions=await list("shenlun_questions",{filters:{practice_id:revision.practice_id}}),question=(questions.data||[]).find(item=>item.id===revision.question_id),answers=await list("shenlun_answers",{filters:{question_id:revision.question_id}}),attempt=Math.max(0,...(answers.data||[]).map(item=>item.attempt_number))+1;openEditor({title:"答案を書き直す",kicker:"資料と問題",fields:[{name:"prompt",label:"問題",type:"textarea",value:question?.prompt||revision.source_snapshot?.prompt||"",full:true},{name:"body",label:"新しい答案",type:"textarea",required:true,full:true}],onSave:async data=>{const result=await upsert("shenlun_answers",{practice_id:revision.practice_id,question_id:revision.question_id,attempt_number:attempt,body:data.body,outline:[],submitted_at:new Date().toISOString()});if(result.error)throw result.error;const review=await auth.requestStudyReview(result.data.id);const nextStatus=review.error?"rewriting":"completed";await upsert("revisions",{practice_id:revision.practice_id,question_id:revision.question_id,answer_id:revision.answer_id,review_id:revision.review_id,title:revision.title,category:revision.category,issue_tags:revision.issue_tags,source_snapshot:revision.source_snapshot,status:nextStatus},revision.id);revision.status=nextStatus;if(review.error)status("書き直した答案を保存しました。見直しを利用できないため、申論の記録からもう一度お試しください。",true);return true;}});}

    $("#study-editor-form").addEventListener("submit",async event=>{event.preventDefault();const form=event.currentTarget,data=Object.fromEntries(new FormData(form).entries());$("#study-editor-save").disabled=true;$("#study-editor-message").textContent="保存しています…";try{const done=await $("#study-editor")._onSave(data,form);if(done){$("#study-editor").close();await loadBase();if(state.activePractice)openPractice(state.activePractice.id);}}catch(error){$("#study-editor-message").textContent=error.message||"保存できませんでした。";}finally{$("#study-editor-save").disabled=false;}});
    $$(".study-dialog-close",$("#study-editor")).forEach(button=>button.addEventListener("click",()=>$("#study-editor").close()));

    document.addEventListener("click",async event=>{
        const activityLink=event.target.closest("[data-activity-entity]");if(activityLink){event.preventDefault();const view=entityView(activityLink.dataset.activityEntity);setView(view);if(view==="practice"&&activityLink.dataset.activityId)openPractice(activityLink.dataset.activityId);return;}
        const viewButton=event.target.closest("[data-study-view],[data-open-view]");if(viewButton){setView(viewButton.dataset.studyView||viewButton.dataset.openView);return;}
        const day=event.target.closest("[data-calendar-day]");if(day){state.selectedDay=new Date(state.calendarDate.getFullYear(),state.calendarDate.getMonth(),Number(day.dataset.calendarDay));setView("calendar");renderCalendar();return;}
        const calendarDay=event.target.closest(".study-calendar-day");if(calendarDay){state.selectedDay=new Date(`${calendarDay.dataset.date}T12:00:00`);renderCalendar();return;}
        const practice = event.target.closest("button[data-practice-id]");
        if (practice) { openPractice(practice.dataset.practiceId); return; }
        const filter=event.target.closest("[data-practice-filter]");if(filter){state.practiceFilter=filter.dataset.practiceFilter;$$('[data-practice-filter]').forEach(x=>x.classList.toggle("active",x===filter));renderPractices();return;}
        const subject=event.target.closest("[data-mistake-subject]");if(subject){state.mistakeSubject=subject.dataset.mistakeSubject;renderMistakes();return;}
        const mistakeStatus=event.target.closest("[data-mistake-status]");if(mistakeStatus){state.mistakeStatus=mistakeStatus.dataset.mistakeStatus;$$('[data-mistake-status]').forEach(x=>x.classList.toggle("active",x===mistakeStatus));renderMistakes();return;}
        const mode=event.target.closest("[data-mistake-mode]");if(mode){state.mistakeMode=mode.dataset.mistakeMode;$$('[data-mistake-mode]').forEach(x=>x.classList.toggle("active",x===mode));renderMistakes();return;}
        const row=event.target.closest(".study-mistake-index tr[data-id]");if(row){state.currentMistake=filteredMistakes().findIndex(x=>x.id===row.dataset.id);state.mistakeMode="card";renderMistakes();return;}
        const cardNav=event.target.closest("[data-card-nav]");if(cardNav){const items=filteredMistakes();state.currentMistake=(state.currentMistake+(cardNav.dataset.cardNav==="next"?1:-1)+items.length)%items.length;renderMistakeCard(items[state.currentMistake],items);return;}
        const answer=event.target.closest("[data-answer]");if(answer){await saveAptitudeAnswer(answer.dataset.answer,{advance:!answer.closest(".study-mobile-dock")});return;}
        const answerNav = event.target.closest("[data-answer-nav]");
        if (answerNav && state.activePractice) {
            const detail = $("#study-practice-detail");
            const total = state.activePractice.total_questions || Math.max(detail._studyData.answer_keys.length, 1);
            const step = answerNav.dataset.answerNav === "next" ? 1 : -1;
            detail.dataset.question = Math.min(Math.max(Number(detail.dataset.question) + step, 1), total);
            updateAptitudeControls();
            return;
        }
        const sheetQuestion=event.target.closest("[data-sheet-question]");if(sheetQuestion){$("#study-practice-detail").dataset.question=sheetQuestion.dataset.sheetQuestion;$("#study-sheet").close();updateAptitudeControls();return;}
        const question=event.target.closest("[data-shenlun-question]");if(question){$("#study-practice-detail").dataset.questionId=question.dataset.shenlunQuestion;renderShenlun(state.activePractice,$("#study-practice-detail")._studyData);return;}
        const revisit=event.target.closest("[data-revisit-answer]");if(revisit){$$('[data-revisit-answer]').forEach(x=>x.classList.toggle("active",x===revisit));$("[data-action=submit-revisit]").disabled=false;return;}
        const reasonPreset=event.target.closest("[data-reason-preset]");if(reasonPreset){const editor=reasonPreset.closest("[data-mistake-reason-editor]"),input=$("[data-mistake-reason-input]",editor);if(input){input.value=reasonPreset.dataset.reasonPreset;input.focus();}return;}
        const revision=event.target.closest("[data-revision-id]");if(revision){openRevision(revision.dataset.revisionId);return;}
        const noteFilter=event.target.closest("[data-note-subject]");if(noteFilter){$$('[data-note-subject]').forEach(x=>x.classList.toggle("active",x===noteFilter));renderNoteList(noteFilter.dataset.noteSubject);return;}
        const editNote=event.target.closest("[data-edit-note]");if(editNote){noteEditor(state.notes.find(x=>x.id===editNote.dataset.editNote));return;}
        const close=event.target.closest("[data-close-sheet]");if(close){$("#study-sheet").close();return;}
        const action=event.target.closest("[data-action]")?.dataset.action;if(!action)return;
        if(action==="new-practice")newPractice();if(action==="new-note")noteEditor();if(action==="quick-mistake")quickMistake();
        if(action==="close-practice")closePractice();if(action==="close-revision")closeRevision();
        if(action==="upload-paper")attachPaper();if(action==="import-key")importAnswerKey();if(action==="finish-practice")finishPractice();if(action==="open-answer-sheet")showAnswerSheet();
        if(action==="clear-answer")saveAptitudeAnswer(null);if(action==="toggle-flag"){const detail=$("#study-practice-detail"),item=detail._studyData.aptitude_answers.find(x=>x.question_number===Number(detail.dataset.question));saveAptitudeAnswer(undefined,{flagged:!item?.flagged});}
        if(action==="add-shenlun-question")addShenlunQuestion();if(action==="save-shenlun-answer"){const detail=$("#study-practice-detail"),q=detail._studyData.shenlun_questions.find(x=>x.id===detail.dataset.questionId);saveShenlun(q,detail._answer);}
        if(action==="import-reference")importReference();if(action==="review-shenlun")runReview();if(action==="add-revision")addRevision();
        if(action==="start-revisit")renderMistakeCard(filteredMistakes()[state.currentMistake],filteredMistakes(),true);if(action==="submit-revisit")submitRevisit();if(action==="crop-mistake")openCropEditor(filteredMistakes()[state.currentMistake]);
        if(action==="save-mistake-reason")await saveMistakeReason(event.target.closest("[data-id]"));
        if(action==="master-mistake"){const item=filteredMistakes()[state.currentMistake];const result=await upsert("mistakes",{...Object.fromEntries(Object.entries(item).filter(([key])=>!["id","owner_id","created_at","updated_at"].includes(key))),status:"mastered"},item.id);if(!result.error){Object.assign(item,result.data);renderMistakes();}}
        if (action === "delete-mistake") {
            const item = filteredMistakes()[state.currentMistake];
            if (!item || !await window.KioraUi.confirm("このまちがい記録を削除しますか？", { accept: "削除する", danger: true })) return;
            const result = await remove("mistakes", item.id);
            if (result.error) window.KioraUi.notify("まちがい記録を削除できませんでした。");
            else { state.mistakes = state.mistakes.filter(record => record.id !== item.id); renderMistakes(); }
        }
        if(action==="rewrite-revision")rewriteRevision(event.target.closest("[data-id]").dataset.id);
    });
    $("#study-calendar-prev").addEventListener("click",()=>{state.calendarDate=new Date(state.calendarDate.getFullYear(),state.calendarDate.getMonth()-1,1);renderCalendar();});
    $("#study-calendar-next").addEventListener("click",()=>{state.calendarDate=new Date(state.calendarDate.getFullYear(),state.calendarDate.getMonth()+1,1);renderCalendar();});
    $("#study-calendar-today").addEventListener("click",()=>{state.calendarDate=new Date();state.selectedDay=new Date();renderCalendar();});
    $("#study-sheet").addEventListener("submit",event=>{if(event.target.id==="answer-key-review-form"){event.preventDefault();confirmAnswerKey(event.target);}if(event.target.id==="archive-wrong-form"){event.preventDefault();archiveSelected(event.target);}});
    $("#study-practice-detail").addEventListener("change",async event=>{if(event.target.matches("[data-auto-advance]")){const p=state.activePractice;const result=await upsert("practices",{practice_type:p.practice_type,title:p.title,practice_date:p.practice_date,source:p.source,subject:p.subject,note:p.note,status:p.status,total_questions:p.total_questions,auto_advance:event.target.checked,is_public:p.is_public},p.id);if(!result.error)Object.assign(p,result.data);}});
    $("#study-note-list").addEventListener("click", async event => {
        const button = event.target.closest("[data-delete-note]");
        if (!button || !await window.KioraUi.confirm("このメモを削除しますか？", { accept: "削除する", danger: true })) return;
        const result = await remove("notes", button.dataset.deleteNote);
        if (result.error) window.KioraUi.notify("メモを削除できませんでした。");
        else { state.notes = state.notes.filter(record => record.id !== button.dataset.deleteNote); renderNotes(); }
    });

    await auth.initialize(db); state.writable=auth.can("study:write");
    if(!state.writable) $$('[data-action="new-practice"],[data-action="quick-mistake"],[data-action="new-note"]').forEach(button=>button.remove());
    const initial=location.hash.slice(1);if($( `#study-view-${initial}`))state.view=initial;
    await loadBase();setView(state.view,false);
})();
