const assert = require("node:assert/strict");

const endpoint = process.env.CDP_ENDPOINT || "http://127.0.0.1:9223";
const base = process.env.SITE_URL || "http://127.0.0.1:8765";

class Cdp {
    constructor(url) {
        this.id = 0;
        this.pending = new Map();
        this.events = new Map();
        this.ws = new WebSocket(url);
    }
    async open() {
        await new Promise((resolve, reject) => {
            this.ws.addEventListener("open", resolve, { once: true });
            this.ws.addEventListener("error", reject, { once: true });
        });
        this.ws.addEventListener("message", (event) => {
            const message = JSON.parse(event.data);
            if (message.id) {
                const waiter = this.pending.get(message.id);
                this.pending.delete(message.id);
                if (message.error) waiter?.reject(new Error(message.error.message));
                else waiter?.resolve(message.result);
                return;
            }
            const queue = this.events.get(message.method);
            if (queue?.length) queue.shift()(message.params);
        });
    }
    send(method, params = {}) {
        const id = ++this.id;
        return new Promise((resolve, reject) => {
            this.pending.set(id, { resolve, reject });
            this.ws.send(JSON.stringify({ id, method, params }));
        });
    }
    waitEvent(method, timeout = 15000) {
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${method}`)), timeout);
            const done = (value) => { clearTimeout(timer); resolve(value); };
            const queue = this.events.get(method) || [];
            queue.push(done);
            this.events.set(method, queue);
        });
    }
    async evaluate(expression) {
        const result = await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
        if (result.exceptionDetails) throw new Error(result.exceptionDetails.text || "Evaluation failed");
        return result.result.value;
    }
    async navigate(url) {
        const loaded = this.waitEvent("Page.loadEventFired");
        await this.send("Page.navigate", { url });
        await loaded;
    }
    async waitFor(expression, timeout = 20000) {
        const started = Date.now();
        while (Date.now() - started < timeout) {
            if (await this.evaluate(`Boolean(${expression})`)) return;
            await new Promise((resolve) => setTimeout(resolve, 150));
        }
        throw new Error(`Timed out: ${expression}`);
    }
}

(async () => {
    const targets = await fetch(`${endpoint}/json/list`).then((response) => response.json());
    const target = targets.find((item) => item.type === "page");
    assert.ok(target, "A Chrome page target is required");
    const cdp = new Cdp(target.webSocketDebuggerUrl);
    await cdp.open();
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });

    await cdp.navigate(`${base}/games.html`);
    await cdp.waitFor('document.readyState === "complete" && document.querySelector("#games-list")');
    await cdp.waitFor('document.querySelector("a.game-card, a.game-index-row")');
    const listState = await cdp.evaluate(`(() => {
        const input = document.querySelector("#games-search");
        const initial = document.querySelector("a.game-card, a.game-index-row");
        const filter = initial?.querySelector("h3, strong")?.textContent?.trim()?.slice(0, 1) || "";
        if (input) { input.value = filter; input.dispatchEvent(new Event("input", { bubbles: true })); }
        window.scrollTo({ top: Math.min(420, document.documentElement.scrollHeight - innerHeight), behavior: "instant" });
        const link = document.querySelector("a.game-card, a.game-index-row");
        return { href: link.href, listUrl: location.href, scrollY, filter };
    })()`);
    assert.ok(listState.href.includes("game.html?id="));

    await cdp.evaluate(`document.querySelector("a.game-card, a.game-index-row").click()`);
    await cdp.waitFor('location.pathname.endsWith("/game.html") && document.querySelector("#game-detail")?.hidden === false');
    const gameUrl = await cdp.evaluate("location.href");
    const gameHistoryLength = await cdp.evaluate("history.length");

    const scrollBeforeEdit = await cdp.evaluate(`(() => {
        window.scrollTo({ top: Math.min(320, document.documentElement.scrollHeight - innerHeight), behavior: "instant" });
        const before = scrollY;
        const edit = document.querySelector("#game-edit-record");
        edit.hidden = false;
        edit.click();
        return before;
    })()`);
    await cdp.waitFor('document.querySelector("#game-inline-editor")?.open');
    const editOpen = await cdp.evaluate(`({ url: location.href, scrollY, open: document.querySelector("#game-inline-editor").open })`);
    assert.equal(editOpen.url, gameUrl);
    assert.equal(editOpen.open, true);
    await cdp.evaluate(`document.querySelector("#game-inline-editor [data-detail-editor-cancel]").click()`);
    await cdp.waitFor('!document.querySelector("#game-inline-editor").open');
    await cdp.waitFor(`Math.abs(scrollY - ${scrollBeforeEdit}) <= 2`);
    const editClosed = await cdp.evaluate(`({ url: location.href, scrollY, historyLength: history.length })`);
    assert.equal(editClosed.url, gameUrl);
    assert.equal(editClosed.historyLength, gameHistoryLength);
    assert.ok(Math.abs(editClosed.scrollY - scrollBeforeEdit) <= 2);

    await cdp.evaluate(`document.querySelector("#game-open-record").click()`);
    await cdp.waitFor('location.pathname.endsWith("/game-record.html") && document.querySelector("#full-game-record")?.hidden === false');
    const characterHref = await cdp.evaluate(`document.querySelector("a.game-character-view")?.href || ""`);
    if (characterHref) {
        await cdp.evaluate(`document.querySelector("a.game-character-view").click()`);
        await cdp.waitFor('location.pathname.endsWith("/character.html") && document.querySelector("#character-detail")?.hidden === false');
        await cdp.evaluate(`document.querySelector("#character-back").click()`);
        await cdp.waitFor('location.pathname.endsWith("/game.html")');
        assert.equal(await cdp.evaluate("location.href"), gameUrl);
        const history = await cdp.send("Page.getNavigationHistory");
        await cdp.send("Page.navigateToHistoryEntry", { entryId: history.entries[history.currentIndex - 1].id });
        await cdp.waitFor('location.pathname.endsWith("/games.html")');
        await cdp.waitFor('document.querySelector("a.game-card, a.game-index-row")');
        assert.equal(await cdp.evaluate("location.href"), listState.listUrl);
        await cdp.waitFor(`Math.abs(scrollY - ${JSON.stringify(listState.scrollY)}) <= 2`, 5000);
        assert.ok(Math.abs((await cdp.evaluate("scrollY")) - listState.scrollY) <= 2);
    }

    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await cdp.navigate(gameUrl);
    await cdp.waitFor('!document.querySelector("#game-detail").hidden');
    await cdp.evaluate(`document.querySelector("#game-edit-record").hidden = false; document.querySelector("#game-edit-record").click()`);
    await cdp.waitFor('document.querySelector("#game-inline-editor")?.open');
    const mobile = await cdp.evaluate(`({ pageWidth: document.documentElement.scrollWidth, viewport: innerWidth, dialogRight: document.querySelector("#game-inline-editor").getBoundingClientRect().right })`);
    assert.ok(mobile.pageWidth <= mobile.viewport + 1, `Mobile overflow: ${mobile.pageWidth} > ${mobile.viewport}`);
    assert.ok(mobile.dialogRight <= mobile.viewport + 1);

    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    await cdp.navigate(`${base}/tests/detail-editor-harness.html`);
    await cdp.waitFor('document.querySelector("#game-edit-record")');
    const saveStart = await cdp.evaluate(`(() => { window.scrollTo({ top: 600, behavior: "instant" }); const before = { url: location.href, historyLength: history.length, scrollY }; document.querySelector("#game-edit-record").click(); return before; })()`);
    await cdp.waitFor('document.querySelector("#game-inline-editor")?.open');
    await cdp.evaluate(`(() => { const input = document.querySelector('#game-inline-editor [name="title"]'); input.value = "After save"; input.dispatchEvent(new Event("input", { bubbles: true })); document.querySelector('#game-inline-editor button[type="submit"]').click(); })()`);
    await cdp.waitFor('!document.querySelector("#game-inline-editor").open && document.querySelector("#game-detail-title").textContent === "After save"');
    await cdp.waitFor(`Math.abs(scrollY - ${saveStart.scrollY}) <= 2`);
    const saveEnd = await cdp.evaluate(`({ url: location.href, historyLength: history.length, scrollY, title: document.querySelector("#game-detail-title").textContent })`);
    assert.equal(saveEnd.url, saveStart.url);
    assert.equal(saveEnd.historyLength, saveStart.historyLength);
    assert.equal(saveEnd.title, "After save");
    assert.ok(Math.abs(saveEnd.scrollY - saveStart.scrollY) <= 2);

    const visualPages = [
        "index.html",
        "about.html",
        "archive.html",
        "games.html",
        "writing.html",
        "study.html",
        "sale.html"
    ];
    const expectedLabels = ["ホーム", "わたしのこと", "アーカイブ", "ゲーム", "ノート", "まなび"];
    const expectedInterfaceText = {
        "index.html": ["最近のノート", "わたしのこと"],
        "about.html": ["いま遊んでいる", "好きな作品"],
        "archive.html": ["おんがく", "保存した曲"],
        "games.html": ["さがす", "ゲーム", "ティア表"],
        "writing.html": ["文章の一覧", "随筆"],
        "study.html": ["カレンダー", "まちがいノート"],
        "sale.html": ["セール", "セールカレンダー"]
    };
    const pageAudit = [];
    for (const viewport of [
        { width: 1365, height: 900, mobile: false },
        { width: 390, height: 844, mobile: true }
    ]) {
        await cdp.send("Emulation.setDeviceMetricsOverride", { ...viewport, deviceScaleFactor: viewport.mobile ? 2 : 1 });
        for (const page of visualPages) {
            await cdp.navigate(`${base}/${page}`);
            await cdp.waitFor('document.readyState === "complete"');
            const audit = await cdp.evaluate(`(() => {
              const heading = document.querySelector(".standalone-page-heading, .games-header, .study-heading, .sale-heading, .about-profile-lead") || document.body;
              return {
                page: location.pathname,
                viewport: innerWidth,
                pageWidth: document.documentElement.scrollWidth,
                popStylesLoaded: Array.from(document.styleSheets).some((sheet) => sheet.href?.includes("kiora-pop.css")),
                japaneseUiLoaded: Array.from(document.scripts).some((script) => script.src?.includes("kiora-ja.js")),
                navLabels: Array.from(document.querySelectorAll(".site-desktop-nav a")).map((link) => link.textContent.trim()),
                mobileMenuDisplay: getComputedStyle(document.querySelector("#site-mobile-menu-button") || document.body).display,
                bodyText: document.body.textContent,
                contrastColor: getComputedStyle(document.body).getPropertyValue("--module-contrast").trim(),
                headingBackground: [null, "::before", "::after"].map(pseudo => getComputedStyle(heading, pseudo).backgroundImage).join(", ")
              };
            })()`);
            assert.ok(audit.popStylesLoaded, `Kiora Pop styles missing: ${page}`);
            assert.ok(audit.japaneseUiLoaded, `Japanese UI layer missing: ${page}`);
            assert.ok(audit.pageWidth <= audit.viewport + 1, `${page} overflow at ${viewport.width}px: ${audit.pageWidth} > ${audit.viewport}`);
            assert.ok(audit.contrastColor, `${page} missing collision accent`);
            if (page !== "index.html") assert.match(audit.headingBackground, /gradient\(/, `${page} missing the heading color surface`);
            expectedInterfaceText[page].forEach((label) => assert.ok(audit.bodyText.includes(label), `${page} missing Japanese UI text: ${label}`));
            if (audit.navLabels.length) {
                if (page === "index.html") assert.deepEqual(audit.navLabels, ["ゲーム", "ノート", "まなび"]);
                else expectedLabels.forEach((label) => assert.ok(audit.navLabels.includes(label), `${page} missing nav label ${label}`));
            }
            if (viewport.mobile && audit.navLabels.length) assert.notEqual(audit.mobileMenuDisplay, "none", `${page} mobile menu trigger hidden`);
            pageAudit.push({ page, width: viewport.width, noOverflow: true });
        }
    }

    await cdp.navigate(`${base}/about.html`);
    await cdp.waitFor('document.readyState === "complete"');
    const authoredContentPreserved = await cdp.evaluate(`(async () => {
        const container = document.querySelector("#free-space-content");
        const probe = document.createElement("p");
        probe.textContent = "FAVORITES";
        container.append(probe);
        await new Promise((resolve) => setTimeout(resolve, 0));
        const value = probe.textContent;
        probe.remove();
        return value;
    })()`);
    assert.equal(authoredContentPreserved, "FAVORITES", "Owner-authored content was translated");

    await cdp.navigate(`${base}/games.html`);
    await cdp.waitFor('document.readyState === "complete"');
    const formValuePreserved = await cdp.evaluate(`(async () => {
        const input = document.querySelector("#game-title");
        input.value = "COMPLETED";
        await new Promise((resolve) => setTimeout(resolve, 0));
        return input.value;
    })()`);
    assert.equal(formValuePreserved, "COMPLETED", "Editor input value was translated");

    const authoredTitlePreserved = await cdp.evaluate(`(async () => {
        const probe = document.createElement("h3");
        const host = document.createElement("a");
        host.className = "game-card";
        probe.textContent = "COMPLETED";
        host.append(probe);
        document.querySelector("#games-list").append(host);
        await new Promise((resolve) => setTimeout(resolve, 0));
        const value = probe.textContent;
        host.remove();
        return value;
    })()`);
    assert.equal(authoredTitlePreserved, "COMPLETED", "Owner-authored title was translated");

    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1365, height: 900, deviceScaleFactor: 1, mobile: false });
    await cdp.navigate(`${base}/games.html`);
    await cdp.waitFor('document.querySelector(".filter-choices button")');
    const filterLayout = await cdp.evaluate(`(() => {
        const groups = Array.from(document.querySelectorAll(".games-control-band #desktop-filters details"));
        return groups.map((group) => {
            group.open = true;
            const summary = group.querySelector("summary").getBoundingClientRect();
            const panel = group.querySelector(".filter-choices").getBoundingClientRect();
            const result = { summaryHeight: summary.height, panelWidth: panel.width, panelRight: panel.right };
            group.open = false;
            return result;
        });
    })()`);
    assert.equal(filterLayout.length, 4);
    assert.ok(filterLayout.every(({ summaryHeight, panelWidth, panelRight }) => summaryHeight >= 44 && panelWidth > 0 && panelRight <= 1280));

    await cdp.navigate(`${base}/write.html`);
    await cdp.waitFor('document.readyState === "complete"');
    const writingEditor = await cdp.evaluate(`(() => {
        document.querySelector("#write-editor").hidden = false;
        const input = document.querySelector("#write-title");
        const upload = document.querySelector("#write-cover-file-label");
        const readingArt = document.querySelector("#write-reading-art-file-label");
        return { titleHeight: input.getBoundingClientRect().height, titleFont: getComputedStyle(input).fontSize, uploadText: upload.textContent.trim(), readingArtText: readingArt.textContent.trim(), pageWidth: document.documentElement.scrollWidth, viewport: innerWidth };
    })()`);
    assert.ok(writingEditor.titleHeight >= 44 && parseFloat(writingEditor.titleFont) >= 20, "Writing title field is too small");
    assert.equal(writingEditor.uploadText, "画像を選ぶ");
    assert.equal(writingEditor.readingArtText, "画像を選ぶ");
    assert.ok(writingEditor.pageWidth <= writingEditor.viewport + 1, "Writing editor overflow");

    console.log(JSON.stringify({
        passed: true,
        listToGame: true,
        inlineEditCancel: true,
        characterHierarchy: Boolean(characterHref),
        listFilterAndScrollRestored: Boolean(characterHref),
        mobileNoOverflow: true,
        inlineEditSave: true,
        pageAudit,
        authoredContentPreserved: true,
        editorValuePreserved: true,
        authoredTitlePreserved: true
    }));
    cdp.ws.close();
})().catch((error) => {
    console.error(error.stack || error);
    process.exitCode = 1;
});
