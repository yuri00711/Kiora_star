(function () {
    "use strict";

    const auth = window.KioraAuth;
    const media = window.KioraMedia;

    function showcaseEntries(games, entries) {
        const byId = new Map(games.map((game) => [String(game.id), game]));
        const used = new Set();
        const picks = [];
        if (Array.isArray(entries)) {
            for (const entry of entries) {
                const key = String(entry?.game_id);
                if (used.has(key) || !byId.has(key)) continue;
                used.add(key);
                picks.push({ game: byId.get(key), image: entry.image_url });
                if (picks.length === 3) return picks;
            }
        }
        const hasCover = (game) => Boolean(window.yuriArticles.safeUrl(game.cover_url));
        const ordered = [...games.filter(hasCover), ...games.filter((game) => !hasCover(game))];
        for (const game of ordered) {
            if (used.has(String(game.id))) continue;
            picks.push({ game, image: null });
            if (picks.length === 3) break;
        }
        return picks;
    }

    function mount({ db, button, image, games, onShowcase }) {
        const isGames = Boolean(games);
        const label = isGames ? "ゲームのページ画像" : "ノートのページ画像";
        const column = isGames ? "games_header_url" : "note_header_url";
        const dialog = document.createElement("dialog");
        dialog.className = "page-image-dialog";
        dialog.setAttribute("aria-labelledby", "page-image-title");
        dialog.innerHTML = `
            <form>
                <header><h2 id="page-image-title"></h2><button type="button" data-close aria-label="閉じる">×</button></header>
                <div class="page-image-fields">
                    <section data-page-image-header></section>
                    <div data-page-image-games></div>
                    <p class="page-image-status" role="status"></p>
                </div>
                <footer><button type="button" data-close>キャンセル</button><button type="submit">保存</button></footer>
            </form>`;
        document.body.append(dialog);
        dialog.querySelector("h2").textContent = label;
        const form = dialog.querySelector("form");
        const status = dialog.querySelector(".page-image-status");
        const header = media.picker(dialog.querySelector("[data-page-image-header]"), {
            id: "page-header-image", label: isGames ? "ゲームの見出し画像" : "ノートの見出し画像",
            folder: "page-layout", hint: "横長の画像。空欄ではサイトの空の画像を使用"
        });
        const slots = [];
        if (isGames) {
            const list = dialog.querySelector("[data-page-image-games]");
            for (let i = 1; i <= 3; i++) {
                const slot = document.createElement("section");
                slot.className = "showcase-image-field";
                slot.innerHTML = `<label>展示 ${i}<select></select></label><div></div>`;
                list.append(slot);
                const select = slot.querySelector("select");
                const picture = media.picker(slot.querySelector("div"), {
                    id: `showcase-image-${i}`, label: `展示 ${i} の横長画像`, folder: "page-layout",
                    hint: "空欄では選んだゲームの表紙を使用"
                });
                let original;
                function reset(entry) {
                    original = entry;
                    select.replaceChildren(new Option("自動で選ぶ", ""), ...games().map((game) => new Option(game.title, String(game.id))));
                    select.value = entry ? String(entry.game.id) : "";
                    picture.reset(entry?.image);
                    slot.querySelector("div").hidden = !select.value;
                }
                select.addEventListener("change", () => {
                    picture.reset(select.value === String(original?.game.id) ? original?.image : "");
                    slot.querySelector("div").hidden = !select.value;
                });
                slots.push({ select, picture, reset });
            }
        }

        let settings = {};
        let loadError;
        function render() {
            media.showImage(image, settings[column]);
            if (isGames) onShowcase(settings.games_showcase);
        }
        const loaded = db.from("site_settings").select("*").eq("id", 1).maybeSingle().then(
            ({ data, error }) => {
                settings = data || {};
                loadError = error;
                render();
            },
            (error) => { loadError = error; }
        );

        function syncPermission() {
            button.hidden = auth.role !== "owner";
            if (button.hidden && dialog.open && form.getAttribute("aria-busy") !== "true") dialog.close();
        }
        window.addEventListener("kiora:authchange", syncPermission);
        syncPermission();
        void auth.initialize(db).then(syncPermission);

        button.addEventListener("click", async () => {
            await loaded;
            if (auth.role !== "owner" || dialog.open) return;
            if (loadError) {
                window.KioraUi.notify("画像設定を読み込めませんでした。");
                return;
            }
            header.reset(settings[column]);
            const picks = isGames ? showcaseEntries(games(), settings.games_showcase) : [];
            slots.forEach((slot, index) => slot.reset(picks[index]));
            status.textContent = "";
            dialog.showModal();
        });
        function close() {
            if (form.getAttribute("aria-busy") !== "true") dialog.close();
        }
        dialog.querySelectorAll("[data-close]").forEach((control) => control.addEventListener("click", close));
        dialog.addEventListener("cancel", (event) => {
            event.preventDefault();
            close();
        });
        dialog.addEventListener("close", () => {
            header.reset(null);
            slots.forEach(({ picture }) => picture.reset(null));
            if (!button.hidden) button.focus({ preventScroll: true });
        });

        window.KioraUi.onSubmit(form, async () => {
            if (auth.role !== "owner") return;
            const selected = slots.filter(({ select }) => select.value);
            if (new Set(selected.map(({ select }) => select.value)).size !== selected.length) {
                status.textContent = "展示には別々のゲームを選んでください。";
                return;
            }
            status.textContent = "保存しています…";
            try {
                const changes = {};
                if (header.dirty) changes[column] = await header.save();
                if (isGames) {
                    const entries = [];
                    for (const { select, picture } of selected) {
                        entries.push({ game_id: Number(select.value), image_url: await picture.save() });
                    }
                    changes.games_showcase = entries;
                }
                if (Object.keys(changes).length) {
                    const { error } = await db.from("site_settings").upsert({ id: 1, ...changes }, { onConflict: "id" });
                    if (error) throw error;
                    Object.assign(settings, changes);
                    render();
                }
                dialog.close();
                window.KioraUi.notify("画像設定を保存しました。", "success");
            } catch (error) {
                status.textContent = `保存できませんでした。 ${error.message || ""}`;
            }
        });
    }

    window.KioraPageMedia = Object.freeze({ mount, showcaseEntries });
})();
