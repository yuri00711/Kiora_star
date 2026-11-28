(async function () {
    "use strict";
    const db = window.yuriArticles.getClient();
    const auth = window.KioraAuth;
    const ui = window.KioraUi;
    const draftKey = "yuri:currently-playing-draft";
    const byId = (id) => document.getElementById(id);
    const form = byId("currently-form");
    const gate = byId("settings-gate");
    const editor = byId("currently-editor");
    const profileLink = { href: "about.html", label: "プロフィールに戻る" };
    let dirty = false;
    let timer;
    let games = [];
    let tags = [];
    const message = (text, error = false) => { byId("settings-message").textContent = text; byId("settings-message").classList.toggle("error", error); };
    const normalizeTags = (value) => {
        let values = value;
        if (!Array.isArray(values) && typeof values === "string") {
            try { values = JSON.parse(values); } catch (_) { values = values.split(/[,，\n]/); }
        }
        if (!Array.isArray(values)) return [];
        return values.map((tag) => String(tag || "").trim()).filter((tag, index, all) => tag && all.indexOf(tag) === index).slice(0, 30);
    };
    const markDirty = () => { dirty = true; byId("settings-save-state").textContent = "未保存"; clearTimeout(timer); timer = setTimeout(saveDraft, 2500); };
    const renderTags = () => {
        const list = byId("currently-tag-list");
        list.replaceChildren();
        tags.forEach((tag) => {
            const chip = document.createElement("span");
            chip.className = "settings-tag-chip";
            chip.append(document.createTextNode(tag));
            const remove = document.createElement("button");
            remove.type = "button";
            remove.textContent = "×";
            remove.setAttribute("aria-label", `删除标签 ${tag}`);
            remove.addEventListener("click", () => { tags = tags.filter((item) => item !== tag); renderTags(); markDirty(); });
            chip.append(remove);
            list.append(chip);
        });
    };
    const collect = () => ({ game_id: byId("currently-game").value || null, title: byId("currently-title").value.trim(), subtitle: byId("currently-subtitle").value.trim(), status: byId("currently-status").value, note: byId("currently-note").value.trim(), tags: tags.slice() });
    const apply = (value = {}, fallbackTags = []) => {
        byId("currently-game").value = value.game_id ?? "";
        byId("currently-title").value = value.title || "";
        byId("currently-subtitle").value = value.subtitle || "";
        byId("currently-status").value = value.status || "";
        byId("currently-note").value = value.note || "";
        tags = normalizeTags(Object.prototype.hasOwnProperty.call(value, "tags") ? value.tags : fallbackTags);
        renderTags();
    };
    const addTag = () => {
        const input = byId("currently-tag-entry");
        const tag = input.value.trim();
        if (!tag) return;
        if (!tags.includes(tag)) {
            if (tags.length >= 30) return message("最多可添加 30 个标签。", true);
            tags.push(tag);
            renderTags();
            markDirty();
        }
        input.value = "";
        input.focus();
    };
    function saveDraft() { if (!dirty) return; localStorage.setItem(draftKey, JSON.stringify(collect())); byId("settings-save-state").textContent = "下書きを保存しました"; }
    form.addEventListener("input", markDirty);
    byId("currently-add-tag").addEventListener("click", addTag);
    byId("currently-tag-entry").addEventListener("keydown", (event) => { if (event.key !== "Enter") return; event.preventDefault(); addTag(); });
    window.addEventListener("beforeunload", (event) => { if (!dirty) return; saveDraft(); event.preventDefault(); event.returnValue = ""; });
    async function back() {
        if (dirty && !await ui.confirm("下書きはこの端末に残ります。プロフィールに戻りますか？", { accept: "戻る" })) return;
        saveDraft();
        dirty = false;
        clearTimeout(timer);
        if (window.KioraNavigation) window.KioraNavigation.back("about.html");
        else window.location.replace("about.html");
    }
    byId("settings-back").addEventListener("click", back);
    await auth.initialize(db);
    if (!auth.can("currently-playing:update")) { ui.denied(gate, auth.role, profileLink); return; }
    const [settingsResult, gamesResult, otomeResult, favoritesResult] = await Promise.all([db.from("site_settings").select("*").eq("id", 1).maybeSingle(), db.from("games").select("id,title").order("sort_order", { ascending: true, nullsFirst: false }), db.from("otome_profile").select("play_styles,favorite_elements").eq("id", 1).maybeSingle(), db.from("profile_favorites").select("name").order("sort_order", { ascending: true, nullsFirst: false })]);
    if (settingsResult.error || gamesResult.error) { ui.unavailable(gate, { error: true, back: profileLink }); return; }
    games = gamesResult.data || [];
    games.forEach((game) => { const option = document.createElement("option"); option.value = game.id; option.textContent = game.title; byId("currently-game").append(option); });
    const legacyTags = normalizeTags([...(otomeResult.data?.play_styles || []), ...(otomeResult.data?.favorite_elements || []), ...(favoritesResult.data || []).map((item) => item.name)]);
    apply(settingsResult.data?.currently_playing || {}, legacyTags);
    const draft = localStorage.getItem(draftKey);
    if (draft && await ui.confirm("この端末に残っている下書きを復元しますか？", { title: "下書きの復元", accept: "復元する" })) {
        try { apply(JSON.parse(draft), legacyTags); dirty = true; } catch (_) { localStorage.removeItem(draftKey); }
    }
    byId("currently-game").addEventListener("change", () => { const game = games.find((item) => String(item.id) === byId("currently-game").value); if (game && !byId("currently-title").value.trim()) byId("currently-title").value = game.title; });
    async function save(payload) {
        if (!auth.can("currently-playing:update")) return;
        const backButton = byId("settings-back");
        await ui.withFormBusy(form, [backButton], async () => {
            clearTimeout(timer);
            message("保存しています…");
            byId("settings-save-state").textContent = "保存中…";
            try {
                const { error } = await auth.write("currently_playing_update", { data: payload },
                    () => db.from("site_settings").upsert({ id: 1, currently_playing: payload }, { onConflict: "id" }));
                if (error) throw error;
                localStorage.removeItem(draftKey);
                dirty = false;
                if (!payload) apply({ tags: [] });
                byId("settings-save-state").textContent = "保存しました";
                message(payload ? "保存しました。" : "ゲーム一覧の先頭を自動表示する設定に戻しました。");
            } catch (_) {
                saveDraft();
                byId("settings-save-state").textContent = "保存できませんでした";
                message("保存できませんでした。もう一度お試しください。", true);
            }
        });
    }
    form.addEventListener("submit", event => { event.preventDefault(); void save(collect()); });
    byId("currently-clear").addEventListener("click", async () => {
        if (await ui.confirm("ゲーム一覧の先頭を自動表示する設定に戻しますか？", { accept: "設定を解除", danger: true })) await save(null);
    });
    window.addEventListener("kiora:authchange", () => {
        if (auth.can("currently-playing:update") || editor.hidden) return;
        saveDraft();
        editor.hidden = true;
        ui.denied(gate, auth.role, profileLink);
    });
    gate.hidden = true;
    editor.hidden = false;
    byId("settings-save-state").textContent = dirty ? "下書きを復元しました" : "準備完了";
})();
