(async function () {
    "use strict";

    const common = window.yuriArticles;
    const db = common.getClient();
    const auth = window.KioraAuth;
    const navigation = window.KioraNavigation;
    const id = new URLSearchParams(window.location.search).get("id");
    const status = document.getElementById("record-status");
    const record = document.getElementById("full-game-record");

    const showMissingRecord = error => window.KioraUi.unavailable(status, {
        error, title: "ゲームの全記録が見つかりません", message: "ゲーム一覧から作品を探してください。",
        back: { href: "games.html", label: "ゲーム一覧へ" }
    });
    if (!id) {
        showMissingRecord();
        return;
    }

    const gamePath = `game.html?id=${encodeURIComponent(id)}`;
    document.getElementById("record-back").href = gamePath;
    document.getElementById("record-back-bottom").href = gamePath;
    [document.getElementById("record-back"), document.getElementById("record-back-bottom")].forEach((link) => {
        link.addEventListener("click", (event) => {
            if (!navigation) return;
            event.preventDefault();
            navigation.back(gamePath);
        });
    });

    const [{ data: game, error }, { data: characters, error: characterError }, saleResult] = await Promise.all([
        db.from("games").select("*").eq("id", id).maybeSingle(),
        db.from("characters").select("*").eq("game_id", id).order("sort_order", { ascending: true, nullsFirst: false }),
        db.from("game_price_history").select("region,currency,sale_price,discount_percent,sale_starts_at,sale_ends_at,observed_at")
            .eq("game_id", id).not("sale_starts_at", "is", null).order("observed_at", { ascending: false }).limit(20),
        auth.initialize(db)
    ]);
    if (error || !game) {
        showMissingRecord(error);
        return;
    }
    if (characterError) console.warn("Character archive could not be loaded:", characterError.message);

    const archiveNumber = String(game.sort_order ?? game.id).padStart(3, "0");
    document.title = `${game.title || "Game"} · Full Record · Kiora`;
    document.getElementById("record-archive-number").textContent = `記録 ${archiveNumber} / 全記録`;
    document.getElementById("record-title").textContent = game.title || "タイトル未設定";

    const original = common.firstValue(game, ["original_title", "title_jp", "japanese_title"]);
    if (original) {
        document.getElementById("record-original").textContent = original;
        document.getElementById("record-original").hidden = false;
    }

    document.getElementById("record-rating").textContent = game.rating !== null && game.rating !== undefined && game.rating !== ""
        ? `✦ ${game.rating} / 10`
        : "未評価";
    const startedDate = common.formatPureDate(common.firstValue(game, ["started_at", "start_date"]));
    const completedDate = common.formatPureDate(common.firstValue(game, ["completed_at", "completed_date", "finished_at", "played_at", "played_date"]));
    document.getElementById("record-played").textContent = startedDate && completedDate
        ? `${startedDate} — ${completedDate}`
        : startedDate
            ? `${startedDate} —`
            : completedDate || "—";
    document.getElementById("record-played-fact").hidden = false;

    const description = common.firstValue(game, ["description", "summary", "introduction"]);
    if (description) {
        document.getElementById("record-description").innerHTML = common.markdownToHtml(description);
        document.getElementById("record-description-section").hidden = false;
    }

    const note = common.firstValue(game, ["note", "long_review", "review"]);
    if (note) {
        document.getElementById("record-note").innerHTML = common.markdownToHtml(note);
        document.getElementById("record-note-section").hidden = false;
    }

    const links = [];
    const officialUrl = common.safeUrl(game.official_site_url);
    if (officialUrl) links.push({ label: "公式サイト", url: officialUrl });
    common.normalizeStoreLinks(game.store_links).forEach((item) => {
        const url = common.safeUrl(item.url);
        if (url) links.push({ label: String(item.label || "ストア"), url });
    });
    if (links.length) {
        const container = document.getElementById("record-links");
        links.forEach((item) => {
            const anchor = document.createElement("a");
            anchor.href = item.url;
            anchor.target = "_blank";
            anchor.rel = "noopener noreferrer";
            anchor.textContent = `${item.label} ↗`;
            container.append(anchor);
        });
        document.getElementById("record-links-section").hidden = false;
    }

    let relatedWritings = [];
    if (auth.role === "editor") {
        const result = await auth.readForEditor("writing_list");
        if (!result.error) {
            relatedWritings = (result.data || []).filter((writing) =>
                String(writing.game_id || "") === String(game.id) && writing.category === "game_review"
            );
        }
    } else {
        let relatedQuery = db.from("writings")
            .select("id,title,subtitle,excerpt,published_at,is_public,game_id")
            .eq("game_id", game.id)
            .eq("category", "game_review")
            .order("published_at", { ascending: false });
        if (auth.role !== "owner") relatedQuery = relatedQuery.eq("is_public", true);
        const result = await relatedQuery;
        if (!result.error) relatedWritings = result.data || [];
    }

    if (relatedWritings.length) {
        const list = document.getElementById("record-writing-list");
        relatedWritings.forEach((writing) => {
            const link = document.createElement("a");
            link.href = `read.html?id=${encodeURIComponent(writing.id)}&from=game_review&gameId=${encodeURIComponent(game.id)}`;
            link.addEventListener("click", () => navigation?.capture({ label: game.title }));
            const copy = document.createElement("span");
            const label = document.createElement("small");
            label.textContent = common.formatDate(writing.published_at);
            const title = document.createElement("strong");
            title.textContent = writing.title || "タイトル未設定";
            copy.append(label, title);
            if (writing.subtitle || writing.excerpt) {
                const note = document.createElement("p");
                note.textContent = writing.subtitle || common.truncateText(writing.excerpt, 120);
                copy.append(note);
            }
            const arrow = document.createElement("i");
            arrow.textContent = "読む →";
            link.append(copy, arrow);
            list.append(link);
        });
        document.getElementById("record-writing-count").textContent = `${String(relatedWritings.length).padStart(2, "0")} 篇`;
        document.getElementById("record-writing-section").hidden = false;
    }

    const characterList = Array.isArray(characters) ? characters : [];
    const list = document.getElementById("record-character-list");
    characterList.forEach((character, index) => {
        const card = document.createElement("article");
        card.className = "game-character-card";

        const imageUrl = common.safeUrl(character.image_url);
        if (imageUrl) {
            card.classList.add("has-image");
            const image = document.createElement("img");
            image.className = "game-character-image";
            image.src = imageUrl;
            image.alt = character.name || "Character";
            image.loading = "lazy";
            image.addEventListener("error", () => {
                image.remove();
                card.classList.remove("has-image");
            }, { once: true });
            card.append(image);
        }

        const copy = document.createElement("div");
        copy.className = "game-character-copy";
        const meta = document.createElement("p");
        meta.className = "game-character-meta";
        meta.textContent = `キャラクター ${String(index + 1).padStart(2, "0")}${character.rating !== null && character.rating !== undefined ? `  /  ✦ ${character.rating}` : ""}`;
        const heading = document.createElement("h3");
        heading.textContent = character.name || "キャラクター";
        copy.append(meta, heading);

        if (character.subtitle) {
            const subtitle = document.createElement("p");
            subtitle.className = "game-character-subtitle";
            subtitle.textContent = character.subtitle;
            copy.append(subtitle);
        }
        if (character.review) {
            const preview = document.createElement("p");
            preview.className = "game-character-review";
            preview.textContent = common.truncateText(common.plainText(character.review), 150);
            copy.append(preview);
        }

        const view = document.createElement("a");
        view.className = "game-character-view";
        view.href = `character.html?id=${encodeURIComponent(character.id)}&gameId=${encodeURIComponent(game.id)}`;
        view.textContent = "感想を見る →";
        view.addEventListener("click", () => navigation?.capture({ label: game.title }));
        copy.append(view);
        card.append(copy);
        list.append(card);
    });

    document.getElementById("record-character-count").textContent = `${String(characterList.length).padStart(2, "0")} 人`;
    document.getElementById("record-character-empty").hidden = characterList.length !== 0;

    const saleList = document.getElementById("record-sales");
    const seenSales = new Set();
    for (const row of saleResult.data || []) {
        if (!row.sale_starts_at || !["JP", "HK"].includes(row.region)) continue;
        const start = common.formatPureDate(row.sale_starts_at);
        const end = common.formatPureDate(row.sale_ends_at);
        const key = [row.region, start, end].join("/");
        if (seenSales.has(key)) continue;
        seenSales.add(key);
        const item = document.createElement("li");
        const region = document.createElement("a");
        region.href = row.region === "JP" ? "sale-jp.html" : "sale-hk.html";
        region.textContent = `${row.region} ↗`;
        const period = document.createElement("span");
        period.textContent = end && start !== end ? `${start} 〜 ${end}` : start;
        const price = document.createElement("strong");
        const currency = row.region === "JP" ? "JPY" : "HKD";
        const amount = row.sale_price == null ? "" : new Intl.NumberFormat("ja-JP", { style: "currency", currency, currencyDisplay: "code" }).format(row.sale_price);
        price.textContent = [amount, row.discount_percent ? `−${row.discount_percent}%` : ""].filter(Boolean).join(" · ") || "—";
        item.append(region, period, price);
        saleList.append(item);
        if (seenSales.size >= 5) break;
    }
    document.getElementById("record-sales-section").hidden = !saleList.childElementCount;
    document.getElementById("record-sale-calendar").addEventListener("click", () => navigation?.capture({ label: game.title }));

    const recordIndex = document.getElementById("record-section-index");
    let visibleSectionNumber = 0;
    [
        ["record-description-section", "ゲームについて"],
        ["record-note-section", "ゲームメモ"],
        ["record-characters-section", `キャラクター · ${characterList.length}`],
        ["record-writing-section", `かきもの · ${relatedWritings.length}`],
        ["record-links-section", "リンク"],
        ["record-sales-section", "セール履歴"]
    ].forEach(([sectionId, label]) => {
        const section = document.getElementById(sectionId);
        if (!section || section.hidden) return;
        visibleSectionNumber += 1;
        const link = document.createElement("a");
        link.href = `#${sectionId}`;
        link.innerHTML = `<span>${String(visibleSectionNumber).padStart(2, "0")}</span>${label}`;
        recordIndex.append(link);
    });
    recordIndex.hidden = !recordIndex.childElementCount;

    const updatedAt = common.firstValue(game, ["updated_at", "created_at"]);
    document.getElementById("record-updated").textContent = updatedAt ? `更新 / ${common.formatDate(updatedAt)}` : "";
    status.hidden = true;
    record.hidden = false;
    window.KioraGameRecordData = { game, characters: characterList };
    window.dispatchEvent(new CustomEvent("kiora:game-record-ready", { detail: window.KioraGameRecordData }));
    navigation?.restore();
})();
