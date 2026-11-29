const assert = require("node:assert/strict");
const fs = require("node:fs");
const endpoint = process.env.CDP_ENDPOINT || "http://127.0.0.1:9227";
const base = process.env.SITE_URL || "http://127.0.0.1:8765";

class Cdp {
    constructor(url) { this.id = 0; this.pending = new Map(); this.ws = new WebSocket(url); }
    async open() {
        await new Promise((resolve, reject) => {
            this.ws.addEventListener("open", resolve, { once: true });
            this.ws.addEventListener("error", reject, { once: true });
        });
        this.ws.addEventListener("message", (event) => {
            const message = JSON.parse(event.data);
            if (!message.id) return;
            const pending = this.pending.get(message.id);
            this.pending.delete(message.id);
            if (message.error) pending?.reject(new Error(message.error.message));
            else pending?.resolve(message.result);
        });
    }
    send(method, params = {}) {
        const id = ++this.id;
        return new Promise((resolve, reject) => {
            this.pending.set(id, { resolve, reject });
            this.ws.send(JSON.stringify({ id, method, params }));
        });
    }
    async eval(expression) {
        const reply = await this.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
        if (reply.exceptionDetails) throw new Error(reply.exceptionDetails.text);
        return reply.result.value;
    }
}

(async () => {
    const targets = await fetch(`${endpoint}/json/list`).then((response) => response.json());
    let cdp = new Cdp(targets.find((target) => target.type === "page").webSocketDebuggerUrl);
    await cdp.open();
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Network.enable");
    await cdp.send("Network.setBlockedURLs", { urls: ["*://*/tier-board.js*", "*://*/kiora-dock.js*", "*://cdn.jsdelivr.net/*"] });
    await cdp.send("Page.navigate", { url: `${base}/tier-board.html` });
    await new Promise((resolve) => setTimeout(resolve, 3000));
    const result = await cdp.eval(`(async () => {
        const exporter = window.KioraTierExport;
        if (!exporter) throw new Error('Tier exporter did not load');
        const board = { id: 1, title: '日乙喜好榜', description: '好きな物語と、また会いたい人たち' };
        const sections = [{ id: 10, title: '大好き', sort_order: 0 }, { id: 11, title: '好き', sort_order: 1 }];
        const empty = await exporter.render({ board, sections, items: [], games: [] });
        const cover = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="160"><rect width="120" height="160" fill="#99cddb"/><circle cx="60" cy="58" r="30" fill="#f5c1d6"/></svg>');
        const games = Array.from({ length: 8 }, (_, i) => ({ id: i + 1, title: '物語とキャラクター ' + (i + 1), cover_url: i === 0 ? cover : null }));
        const items = games.map((game, i) => ({ id: i + 1, game_id: game.id, section_id: i < 7 ? 10 : 11, sort_order: i }));
        const preview = await exporter.render({ board, sections, items, games });
        const png = await exporter.render({ board, sections, items, games, pixelRatio: 2 });
        const noNames = await exporter.render({ board, sections, items, games, showNames: false });
        const blob = await new Promise((resolve) => png.canvas.toBlob(resolve, 'image/png'));
        window.__tierPreview = preview.canvas;
        document.querySelector('#tier-export-dialog').hidden = false;
        document.querySelector('#tier-export-preview').append(preview.canvas);
        const previewWidth = document.querySelector('#tier-export-preview').getBoundingClientRect().width;
        const canvasWidth = preview.canvas.getBoundingClientRect().width;
        return {
            emptyCanvas: empty.canvas === null,
            gameCount: preview.gameCount,
            missingCovers: preview.missingCovers,
            previewSize: [preview.canvas.width, preview.canvas.height],
            exportSize: [png.canvas.width, png.canvas.height],
            compactHeight: noNames.canvas.height,
            blobBytes: blob.size,
            pngData: preview.canvas.toDataURL('image/png'),
            previewWidth, canvasWidth,
            viewportOverflow: document.documentElement.scrollWidth > innerWidth + 1
        };
    })()`);
    assert.equal(result.emptyCanvas, true);
    assert.equal(result.gameCount, 8);
    assert.equal(result.missingCovers, 7);
    assert.equal(result.previewSize[0], 1280);
    assert.equal(result.exportSize[0], 2560);
    assert.equal(result.exportSize[1], result.previewSize[1] * 2);
    assert.ok(result.previewSize[1] > 650);
    assert.ok(result.compactHeight < result.previewSize[1]);
    assert.ok(result.blobBytes > 15000);
    assert.ok(result.canvasWidth <= result.previewWidth);
    assert.equal(result.viewportOverflow, false);
    if (process.env.SCREENSHOTS) fs.writeFileSync("tests/tier-export-preview-check.png", Buffer.from(result.pngData.split(",")[1], "base64"));
    console.log(JSON.stringify({ ...result, pngData: "[omitted]" }, null, 2));

    const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
    cdp.ws.close();
    const flowTargets = await fetch(`${endpoint}/json/list`).then((response) => response.json());
    cdp = new Cdp(flowTargets.find((target) => target.id === targetId).webSocketDebuggerUrl);
    await cdp.open();
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Network.enable");
    await cdp.send("Network.setBlockedURLs", { urls: [
        "*://cdn.jsdelivr.net/*", "*://*/auth.js*", "*://*/article-common.js*",
        "*://*/navigation-state.js*", "*://*/kiora/context-broker.js*",
        "*://*/kiora/page-adapters.js*", "*://*/kiora/kiora-dock.js*"
    ] });
    await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: `
        const populated = new URLSearchParams(location.search).get('fixture') === 'filled';
        const fixtures = {
            games: populated ? [{id: 1, title: '物語A', cover_url: null, sort_order: 0}] : [],
            tier_boards: [{id: 1, title: '日乙喜好榜', description: '', sort_order: 0}],
            tier_sections: populated ? [{id: 10, board_id: 1, title: '大好き', sort_order: 0}] : [],
            tier_items: populated ? [{id: 20, board_id: 1, section_id: 10, game_id: 1, sort_order: 0}] : []
        };
        window.yuriArticles = {
            safeUrl: (value) => value,
            getClient: () => ({ from: (name) => {
                const query = { filter: null, select() { return this; }, order() { return this; },
                    eq(key, value) { this.filter = [key, value]; return this; },
                    then(resolve, reject) {
                        const rows = (fixtures[name] || []).filter(row => !this.filter || String(row[this.filter[0]]) === String(this.filter[1]));
                        return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
                    }
                };
                return query;
            } })
        };
        window.KioraAuth = { role: 'owner', initialize: async () => {}, can: () => true };
        window.addEventListener('unhandledrejection', event => { window.__testError = String(event.reason?.stack || event.reason); });
        window.addEventListener('error', event => { window.__testError = String(event.error?.stack || event.message); });
    ` });
    for (const [fixture, expectedEmpty] of [["", true], ["?fixture=filled", false]]) {
        await cdp.send("Page.navigate", { url: `${base}/tier-board.html${fixture}` });
        await new Promise((resolve) => setTimeout(resolve, 1800));
        const flow = await cdp.eval(`(async () => {
            const trigger = document.querySelector('#board-editor-actions .export-button');
            if (!trigger) throw new Error('Export button missing: ' + JSON.stringify({ url: location.href, status: document.querySelector('#tier-status')?.textContent, actions: document.querySelector('#board-editor-actions')?.innerHTML, auth: window.KioraAuth?.role, exporter: Boolean(window.KioraTierExport), error: window.__testError, scripts: performance.getEntriesByType('resource').filter(item => item.name.includes('tier-board.js')).map(item => item.name) }));
            trigger.click();
            await new Promise(resolve => setTimeout(resolve, 450));
            const dialog = document.querySelector('#tier-export-dialog');
            const button = document.querySelector('#tier-export-download');
            const state = { open: !dialog.hidden, disabled: button.disabled,
                preview: Boolean(document.querySelector('#tier-export-preview canvas')),
                status: document.querySelector('#tier-export-status').textContent,
                pageStatus: document.querySelector('#tier-status').textContent,
                rows: document.querySelectorAll('#tier-sections .tier-section').length,
                assignedTiles: document.querySelectorAll('#tier-sections .tier-game').length };
            if (!button.disabled) {
                HTMLAnchorElement.prototype.click = function () { window.__downloadName = this.download; };
                button.click();
                await new Promise(resolve => setTimeout(resolve, 700));
                state.downloadName = window.__downloadName;
                state.afterDownload = document.querySelector('#tier-export-status').textContent;
            }
            return state;
        })()`);
        console.log(JSON.stringify({ fixture, ...flow }, null, 2));
        assert.equal(flow.open, true);
        assert.equal(flow.disabled, expectedEmpty);
        assert.equal(flow.preview, !expectedEmpty);
        if (expectedEmpty) assert.match(flow.status, /まだ作品がありません/);
        else {
            assert.match(flow.downloadName, /^kiora-tier-.*\.png$/);
            assert.match(flow.afterDownload, /保存しました/);
        }
    }
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await cdp.send("Page.navigate", { url: `${base}/tier-board.html?fixture=filled&mobile=1` });
    await new Promise((resolve) => setTimeout(resolve, 1800));
    const mobile = await cdp.eval(`(async () => {
        document.querySelector('#board-editor-actions .export-button').click();
        await new Promise(resolve => setTimeout(resolve, 500));
        const panel = document.querySelector('.tier-export-panel').getBoundingClientRect();
        const canvas = document.querySelector('#tier-export-preview canvas').getBoundingClientRect();
        return { panelLeft: panel.left, panelRight: panel.right, canvasWidth: canvas.width,
            previewWidth: document.querySelector('#tier-export-preview').clientWidth,
            pageWidth: document.documentElement.scrollWidth, viewportWidth: innerWidth };
    })()`);
    assert.ok(mobile.panelLeft >= 0 && mobile.panelRight <= mobile.viewportWidth + 1);
    assert.ok(mobile.canvasWidth <= mobile.previewWidth);
    assert.ok(mobile.pageWidth <= mobile.viewportWidth + 1);
    console.log(JSON.stringify({ mobile }, null, 2));
    cdp.ws.close();
})().catch((error) => { console.error(error); process.exit(1); });
