const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync(require("node:path").join(__dirname, "..", "navigation-state.js"), "utf8");

function storage(shared) {
    return {
        getItem: (key) => shared.has(key) ? shared.get(key) : null,
        setItem: (key, value) => shared.set(key, String(value)),
        removeItem: (key) => shared.delete(key)
    };
}

function loadPage(path, options = {}) {
    const url = new URL(path, "https://kiora.test");
    const calls = [];
    const listeners = {};
    const history = {
        state: options.state || null,
        length: options.length ?? 4,
        scrollRestoration: "auto",
        replaceState(state) { this.state = state; },
        go(delta) { calls.push(["go", delta]); }
    };
    const location = {
        href: url.href,
        origin: url.origin,
        pathname: url.pathname,
        search: url.search,
        hash: url.hash,
        assign(target) { calls.push(["assign", target]); },
        replace(target) { calls.push(["replace", target]); }
    };
    const window = {
        location,
        scrollY: options.scrollY || 0,
        innerHeight: 900,
        addEventListener(type, listener) { listeners[type] = listener; },
        scrollTo() {}
    };
    const document = {
        title: options.title || "Kiora",
        referrer: options.referrer || "",
        documentElement: { scrollHeight: 3000, style: { setProperty() {}, removeProperty() {} } },
        addEventListener(type, listener) { listeners[`document:${type}`] = listener; }
    };
    const context = {
        URL,
        Date,
        JSON,
        Math,
        Object,
        Number,
        String,
        console,
        window,
        location,
        history,
        document,
        sessionStorage: storage(options.session || new Map()),
        performance: { getEntriesByType: () => [{ type: options.navigationType || "navigate" }] },
        requestAnimationFrame: (callback) => callback()
    };
    vm.runInNewContext(source, context, { filename: "navigation-state.js" });
    return { api: window.KioraNavigation, calls, history, listeners, session: options.session };
}

const session = new Map();
const games = loadPage("/games.html?tag=LOVE", { session, scrollY: 512 });
games.api.capture({ label: "Games Archive" });
assert.equal(games.history.state.kioraNavigation.entry.scrollY, 512);

const game = loadPage("/game.html?id=7", {
    session,
    referrer: "https://kiora.test/games.html?tag=LOVE"
});
assert.equal(game.api.peek().href, "/games.html?tag=LOVE");
game.api.back("games.html");
assert.deepEqual(game.calls.at(-1), ["go", -1]);

const directCharacter = loadPage("/character.html?id=8&gameId=7", { session: new Map(), length: 1 });
directCharacter.api.back("game.html?id=7");
assert.deepEqual(directCharacter.calls.at(-1), ["replace", "/game.html?id=7"]);

const hierarchySession = new Map();
const hierarchyGames = loadPage("/games.html", { session: hierarchySession, scrollY: 700 });
hierarchyGames.api.capture({ label: "Games" });
const hierarchyGame = loadPage("/game.html?id=7", { session: hierarchySession, referrer: "https://kiora.test/games.html" });
hierarchyGame.api.capture({ label: "Game" });
const hierarchyRecord = loadPage("/game-record.html?id=7", { session: hierarchySession, referrer: "https://kiora.test/game.html?id=7" });
hierarchyRecord.api.capture({ label: "Record" });
const hierarchyCharacter = loadPage("/character.html?id=8&gameId=7", { session: hierarchySession, referrer: "https://kiora.test/game-record.html?id=7" });
hierarchyCharacter.api.back("game.html?id=7");
assert.deepEqual(hierarchyCharacter.calls.at(-1), ["go", -2]);

const articleSession = new Map();
const writing = loadPage("/writing.html?category=essay", { session: articleSession, scrollY: 860 });
writing.api.capture({ label: "Writing" });
const article = loadPage("/read.html?id=4", {
    session: articleSession,
    referrer: "https://kiora.test/writing.html?category=essay"
});
article.history.state = article.api.markSameDocumentPush({ articleId: "4", page: 2 });
article.api.back("writing.html");
assert.deepEqual(article.calls.at(-1), ["go", -2]);

const same = loadPage("/games.html", { session: new Map() });
assert.equal(same.api.navigate("games.html"), false);
assert.equal(same.calls.length, 0);

console.log("navigation-state tests passed");
