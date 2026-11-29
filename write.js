(async function () {
    "use strict";

    const common = window.yuriArticles;
    const db = common.getClient();
    const auth = window.KioraAuth;
    const params = new URLSearchParams(window.location.search);
    const writingId = params.get("id");
    const requestedType = params.get("type");
    const requestedGameId = params.get("gameId");
    const allowedCategories = Object.keys(common.categories);
    const initialType = allowedCategories.includes(requestedType) ? requestedType : "essay";
    const draftKey = `yuri:writing-draft:${writingId ? `id:${writingId}` : `new:${initialType}`}`;
    const editor = document.getElementById("write-editor");
    const gateStatus = document.getElementById("write-gate-status");
    const form = document.getElementById("write-form");
    const body = document.getElementById("write-body");
    const preview = document.getElementById("write-preview");
    const saveState = document.getElementById("save-state");
    const message = document.getElementById("write-message");
    let currentWriting = null;
    let adminUser = null;
    let dirty = false;
    let previewing = false;
    let saving = false;
    let draftTimer;
    let coverObjectUrl = "";
    let uploadedCover = null;

    const field = (id) => document.getElementById(id);
    const coverImage = field("write-cover-preview");
    const coverFile = field("write-cover-file");
    const coverInput = field("write-cover");
    const coverTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
    const setMessage = (text, error = false) => {
        message.textContent = text;
        message.classList.toggle("error", error);
    };

    function localDate(value = new Date()) {
        return new Intl.DateTimeFormat("sv-SE", {
            timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit"
        }).format(new Date(value));
    }

    function collectDraft() {
        return {
            title: field("write-title").value,
            subtitle: field("write-subtitle").value,
            excerpt: field("write-excerpt").value,
            date: field("write-date").value,
            category: field("write-category").value,
            gameId: field("write-game").value,
            tags: field("write-tags").value,
            sortOrder: field("write-sort").value,
            cover: field("write-cover").value,
            pinned: field("write-pinned").checked,
            isPublic: field("write-public").checked,
            body: body.value,
            savedAt: new Date().toISOString()
        };
    }

    function applyDraft(draft) {
        field("write-title").value = draft.title || "";
        field("write-subtitle").value = draft.subtitle || "";
        field("write-excerpt").value = draft.excerpt || "";
        field("write-date").value = draft.date || localDate();
        field("write-category").value = allowedCategories.includes(draft.category) ? draft.category : initialType;
        field("write-game").value = String(draft.gameId || "");
        field("write-tags").value = draft.tags || "";
        field("write-sort").value = draft.sortOrder ?? "";
        clearPendingCover();
        coverInput.value = draft.cover || "";
        renderCoverPreview();
        field("write-pinned").checked = Boolean(draft.pinned);
        field("write-public").checked = draft.isPublic !== false;
        updateSaveLabel();
        updatePinAvailability();
        body.value = draft.body || "";
        updateGameField();
        updateStats();
    }

    function updateGameField() {
        const isGameReview = field("write-category").value === "game_review";
        field("write-game-field").hidden = !isGameReview;
        field("write-game").disabled = !isGameReview;
    }

    async function loadGameOptions() {
        const result = auth.role === "editor"
            ? await auth.readForEditor("game_list")
            : await db.from("games").select("id,title,sort_order").order("sort_order", { ascending: true, nullsFirst: false }).order("title");
        if (result.error) {
            setMessage(`ゲーム記録を読み込めませんでした：${result.error.message}`, true);
            return;
        }
        const select = field("write-game");
        const previous = select.value;
        select.replaceChildren(new Option("関連づけない", ""));
        (result.data || []).forEach((game) => {
            select.append(new Option(game.title || `ゲーム ${game.id}`, String(game.id)));
        });
        select.value = previous;
    }

    function saveDraft() {
        if (!dirty) return;
        try {
            localStorage.setItem(draftKey, JSON.stringify(collectDraft()));
            if (!saving) saveState.textContent = "下書きを保存しました";
        } catch (_) {
            if (!saving) saveState.textContent = "端末に下書きを保存できません";
        }
    }

    function scheduleDraft() {
        dirty = true;
        saveState.textContent = "未保存";
        clearTimeout(draftTimer);
        draftTimer = setTimeout(saveDraft, 3000);
    }

    function updateStats() {
        const stats = common.readingStats(body.value);
        field("word-count").textContent = `${stats.characters} 文字`;
        field("reading-time").textContent = `読む時間 約${stats.minutes}分`;
        if (previewing) preview.innerHTML = common.markdownToHtml(body.value);
    }

    function togglePreview(force) {
        previewing = typeof force === "boolean" ? force : !previewing;
        body.hidden = previewing;
        preview.hidden = !previewing;
        field("toggle-preview").classList.toggle("active", previewing);
        field("toggle-preview").setAttribute("aria-pressed", String(previewing));
        field("toggle-preview").textContent = previewing ? "編集" : "プレビュー";
        const mobilePreview = document.querySelector('#mobile-write-toolbar [data-command="preview"]');
        mobilePreview.setAttribute("aria-pressed", String(previewing));
        mobilePreview.textContent = previewing ? "編集" : "見る";
        if (previewing) preview.innerHTML = common.markdownToHtml(body.value);
    }

    function replaceSelection(prefix, suffix = prefix) {
        body.focus();
        const start = body.selectionStart;
        const end = body.selectionEnd;
        const selected = body.value.slice(start, end);
        body.setRangeText(`${prefix}${selected}${suffix}`, start, end, "select");
        body.selectionStart = start + prefix.length;
        body.selectionEnd = start + prefix.length + selected.length;
        scheduleDraft();
        updateStats();
    }

    function prefixLines(prefix) {
        body.focus();
        const start = body.selectionStart;
        const end = body.selectionEnd;
        const selected = body.value.slice(start, end) || "文字";
        const changed = selected.split("\n").map((line) => `${prefix}${line}`).join("\n");
        body.setRangeText(changed, start, end, "end");
        scheduleDraft();
        updateStats();
    }

    function toolbarAction(button) {
        if (button.dataset.wrap) return replaceSelection(button.dataset.wrap);
        if (button.dataset.prefix) return prefixLines(button.dataset.prefix);
        const command = button.dataset.command;
        if (command === "undo" || command === "redo") {
            body.focus();
            document.execCommand(command);
            scheduleDraft();
            updateStats();
        } else if (command === "link") {
            body.focus();
            const start = body.selectionStart;
            const end = body.selectionEnd;
            const label = body.value.slice(start, end) || "リンクの文字";
            body.setRangeText(`[${label}](https://)`, start, end, "end");
            scheduleDraft();
        } else if (command === "rule") {
            body.setRangeText("\n\n---\n\n", body.selectionStart, body.selectionEnd, "end");
            scheduleDraft();
        } else if (command === "preview") {
            togglePreview();
        } else if (command === "save") {
            form.requestSubmit();
        }
    }

    document.querySelectorAll(".editor-toolbar, .mobile-write-toolbar").forEach((toolbar) => {
        toolbar.addEventListener("click", (event) => {
            const button = event.target.closest("button");
            if (!button) return;
            if (button.id === "toggle-preview") return togglePreview();
            toolbarAction(button);
        });
    });

    form.addEventListener("input", () => {
        scheduleDraft();
        updateStats();
    });
    field("write-category").addEventListener("change", () => {
        updateGameField();
        updatePinAvailability();
    });
    function updateSaveLabel() {
        field("save-writing").textContent = field("write-public").checked ? "公開で保存" : "非公開で保存";
    }
    function publicationDate() {
        if (currentWriting?.published_at && localDate(currentWriting.published_at) === field("write-date").value) {
            return new Date(currentWriting.published_at);
        }
        return new Date(`${field("write-date").value}T00:00:00+09:00`);
    }
    function updatePinAvailability() {
        const pin = field("write-pinned");
        const date = publicationDate();
        const eligible = !Number.isNaN(date.getTime()) && common.isHomeWriting({
            category: field("write-category").value,
            is_public: field("write-public").checked,
            published_at: date.toISOString()
        });
        pin.disabled = !eligible;
        if (!eligible) pin.checked = false;
        field("write-pin-help").textContent = eligible
            ? "ここで固定すると、今まで固定していたノートと入れ替わります。"
            : "公開済みのノートをホームに固定できます。";
    }
    field("write-public").addEventListener("change", () => {
        updateSaveLabel();
        updatePinAvailability();
    });
    field("write-date").addEventListener("input", updatePinAvailability);

    window.addEventListener("beforeunload", (event) => {
        if (!dirty) return;
        saveDraft();
        event.preventDefault();
        event.returnValue = "";
    });

    async function goBack() {
        if (saving) return;
        if (dirty && !await window.KioraUi.confirm("下書きはこの端末に残ります。編集画面を離れますか？", { accept: "戻る" })) return;
        saveDraft();
        dirty = false;
        const fallback = requestedGameId
            ? `game.html?id=${encodeURIComponent(requestedGameId)}`
            : "writing.html";
        if (window.KioraNavigation) window.KioraNavigation.back(fallback);
        else window.location.replace(fallback);
    }
    field("write-back").addEventListener("click", goBack);
    function coverMessage(text, isError = false) {
        const status = field("write-cover-message");
        status.textContent = text;
        status.classList.toggle("error", isError);
    }

    function clearPendingCover() {
        if (coverObjectUrl) URL.revokeObjectURL(coverObjectUrl);
        coverObjectUrl = "";
        coverFile.value = "";
        uploadedCover = null;
    }

    function renderCoverPreview() {
        const file = coverFile.files[0];
        const stored = currentWriting?.cover_url || "";
        const url = coverObjectUrl || common.safeUrl(coverInput.value);
        const empty = field("write-cover-empty");
        coverImage.hidden = !url;
        empty.hidden = Boolean(url);
        if (url) coverImage.src = url;
        else coverImage.removeAttribute("src");
        field("write-cover-remove").hidden = !file && !coverInput.value.trim();
        field("write-cover-reset").hidden = !stored || (!file && coverInput.value.trim() === stored);
        field("write-cover-file-label").textContent = url ? "画像を変更" : "画像を選ぶ";
        const fileName = field("write-cover-file-name");
        fileName.hidden = !file;
        fileName.textContent = file ? `${file.name}（未保存）` : "";
    }

    coverImage.addEventListener("error", () => {
        if (coverObjectUrl) {
            clearPendingCover();
            renderCoverPreview();
            coverMessage("この画像を開けませんでした。別の画像を選んでください。", true);
            return;
        }
        coverImage.hidden = true;
        field("write-cover-empty").hidden = false;
        coverMessage("画像を読み込めませんでした。URLを確認するか、画像を選び直してください。", true);
    });
    coverFile.addEventListener("change", () => {
        const file = coverFile.files[0];
        if (coverObjectUrl) URL.revokeObjectURL(coverObjectUrl);
        coverObjectUrl = "";
        uploadedCover = null;
        coverMessage("");
        if (file && (!coverTypes.has(file.type) || file.size > 5 * 1024 * 1024)) {
            clearPendingCover();
            coverMessage("JPG・PNG・WEBP・GIF の画像を5MB以下で選んでください。", true);
        } else if (file) {
            coverObjectUrl = URL.createObjectURL(file);
        }
        renderCoverPreview();
        scheduleDraft();
    });
    coverInput.addEventListener("change", () => {
        clearPendingCover();
        coverMessage("");
        renderCoverPreview();
    });
    field("write-cover-remove").addEventListener("click", () => {
        clearPendingCover();
        coverInput.value = "";
        coverMessage("保存すると、このノートのカバーが外れます。");
        renderCoverPreview();
        field("write-cover-file").focus();
        scheduleDraft();
    });
    field("write-cover-reset").addEventListener("click", () => {
        clearPendingCover();
        coverInput.value = currentWriting?.cover_url || "";
        coverMessage("");
        renderCoverPreview();
        field("write-cover-file").focus();
        scheduleDraft();
    });

    async function uploadCover() {
        const file = coverFile.files[0];
        if (!file) return coverInput.value.trim() || null;
        if (uploadedCover?.file === file) return uploadedCover.url;
        const extension = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
        const path = `writings/${crypto.randomUUID()}.${extension}`;
        const { data, error } = await auth.uploadSiteMedia(file, path);
        if (error || !data?.publicUrl) throw error || new Error("画像の保存先を確認できませんでした。");
        uploadedCover = { file, url: data.publicUrl };
        return uploadedCover.url;
    }

    function managedPath(url) {
        try {
            const marker = "/storage/v1/object/public/site-media/";
            const pathname = new URL(url).pathname;
            const index = pathname.indexOf(marker);
            return index < 0 ? null : decodeURIComponent(pathname.slice(index + marker.length));
        } catch (_) {
            return null;
        }
    }

    form.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (!adminUser || saving) return;

        const payload = {
            title: field("write-title").value.trim(),
            subtitle: field("write-subtitle").value.trim() || null,
            excerpt: field("write-excerpt").value.trim() || null,
            body: body.value.trim(),
            category: field("write-category").value,
            game_id: field("write-category").value === "game_review" && field("write-game").value
                ? Number(field("write-game").value)
                : null,
            published_at: publicationDate().toISOString(),
            tags: field("write-tags").value.split(/[,，]/).map((tag) => tag.trim()).filter(Boolean),
            sort_order: field("write-sort").value === "" ? null : Number(field("write-sort").value),
            is_pinned: !field("write-pinned").disabled && field("write-pinned").checked,
            is_public: field("write-public").checked
        };
        if (currentWriting && payload.is_pinned === Boolean(currentWriting.is_pinned)) delete payload.is_pinned;
        if (!payload.title || !payload.body) {
            setMessage("タイトルと本文を入力してください。", true);
            if (!payload.body) togglePreview(false);
            (payload.title ? body : field("write-title")).focus();
            saveDraft();
            return;
        }

        saving = true;
        window.clearTimeout(draftTimer);
        setMessage("保存しています…");
        saveState.textContent = "保存中…";
        let result;
        let savingCover = Boolean(coverFile.files[0]);
        try {
            await window.KioraUi.withFormBusy(form, [field("write-back")], async () => {
                if (savingCover) coverMessage("画像をアップロードしています…");
                payload.cover_url = await uploadCover();
                if (currentWriting && payload.cover_url === (currentWriting.cover_url || null)) delete payload.cover_url;
                savingCover = false;
                coverMessage("");
                result = await auth.write(
                    currentWriting ? "writing_update" : "writing_create",
                    currentWriting ? { id: currentWriting.id, data: payload } : { data: payload },
                    () => db.rpc("save_writing", { p_id: currentWriting?.id ?? null, p_changes: payload }).single()
                );
                if (result.error || !result.data?.id) throw result.error || new Error("保存結果を確認できませんでした。");
            });
        } catch (error) {
            if (savingCover) {
                coverMessage("画像をアップロードできませんでした。保存済みのカバーはそのままです。", true);
                setMessage("画像をアップロードできませんでした。画像を選び直すか、もう一度保存してください。", true);
            } else {
                setMessage(`保存できませんでした：${error.message}`, true);
            }
            saveState.textContent = "保存できませんでした";
            saveDraft();
            saving = false;
            return;
        }

        localStorage.removeItem(draftKey);
        dirty = false;
        saveState.textContent = "保存しました";
        setMessage("保存しました");
        window.setTimeout(() => {
            const target = new URL("read.html", window.location.href);
            target.searchParams.set("id", String(result.data.id));
            target.searchParams.set("from", payload.category);
            if (payload.game_id) target.searchParams.set("gameId", String(payload.game_id));
            window.location.replace(`${target.pathname.split("/").pop()}${target.search}`);
        }, 450);
    });

    field("delete-writing").addEventListener("click", async () => {
        if (auth.role !== "owner" || saving) return;
        if (!currentWriting || !await window.KioraUi.confirm(`「${currentWriting.title}」を削除しますか？`, { accept: "削除する", danger: true })) return;
        const { error } = await db.from("writings").delete().eq("id", currentWriting.id);
        if (error) {
            setMessage(`削除できませんでした：${error.message}`, true);
            return;
        }
        const path = managedPath(currentWriting.cover_url);
        if (path) await db.storage.from("site-media").remove([path]);
        localStorage.removeItem(draftKey);
        dirty = false;
        goBack();
    });

    document.addEventListener("keydown", (event) => {
        if (!editor.hidden && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
            event.preventDefault();
            form.requestSubmit();
        }
    });

    await auth.initialize(db);
    const writingBack = { href: "writing.html", label: "ノート一覧に戻る" };
    if (!(auth.can("writing:create") || auth.can("writing:edit"))) {
        window.KioraUi.denied(gateStatus, auth.role, writingBack);
        return;
    }
    adminUser = auth.state.identity || auth.role;
    await loadGameOptions();

    if (writingId) {
        const { data, error } = auth.role === "editor"
            ? await auth.readForEditor("writing_get", { id: writingId })
            : await db.from("writings").select("*").eq("id", writingId).maybeSingle();
        if (error || !data || data.category === "archive") {
            window.KioraUi.unavailable(gateStatus, {
                error, title: "ノートが見つかりません", message: "ノート一覧から開き直してください。", back: writingBack
            });
            return;
        }
        currentWriting = data;
        applyDraft({
            title: data.title,
            subtitle: data.subtitle,
            excerpt: data.excerpt,
            date: localDate(data.published_at),
            category: data.category,
            gameId: data.game_id,
            tags: (data.tags || []).join(", "),
            sortOrder: data.sort_order,
            cover: data.cover_url,
            pinned: data.is_pinned,
            isPublic: data.is_public,
            body: data.body
        });
        field("write-page-title").textContent = "文章を編集する";
        field("write-mode").textContent = common.categories[data.category]?.label || "かきもの編集";
        field("delete-writing").hidden = auth.role !== "owner";
        document.title = `${data.title}を編集 · Kiora`;
    } else {
        applyDraft({ date: localDate(), category: initialType, gameId: requestedGameId, isPublic: true });
        field("write-mode").textContent = common.categories[initialType].label;
    }

    const savedDraft = localStorage.getItem(draftKey);
    if (savedDraft) field("draft-recovery").hidden = false;
    field("restore-draft").addEventListener("click", () => {
        try {
            applyDraft(JSON.parse(savedDraft));
            dirty = true;
            saveState.textContent = "下書きを復元しました";
        } catch (_) {
            localStorage.removeItem(draftKey);
        }
        field("draft-recovery").hidden = true;
    });
    field("discard-draft").addEventListener("click", () => {
        localStorage.removeItem(draftKey);
        field("draft-recovery").hidden = true;
    });

    gateStatus.hidden = true;
    editor.hidden = false;
    field("mobile-write-toolbar").hidden = false;
    saveState.textContent = "準備完了";
    window.addEventListener("kiora:authchange", () => {
        if (auth.can("writing:edit") || editor.hidden) return;
        saveDraft();
        adminUser = null;
        editor.hidden = true;
        field("mobile-write-toolbar").hidden = true;
        saveState.textContent = "";
        window.KioraUi.denied(gateStatus, auth.role, writingBack);
    });
    updateStats();
})();
