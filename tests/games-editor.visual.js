const assert = require("node:assert/strict");
const fs = require("node:fs");
const endpoint = process.env.CDP_ENDPOINT || "http://127.0.0.1:9224";
const base = process.env.SITE_URL || "http://127.0.0.1:8765";

class Cdp {
  constructor(url) { this.id = 0; this.pending = new Map(); this.events = new Map(); this.ws = new WebSocket(url); }
  async open() {
    await new Promise((resolve, reject) => {
      this.ws.addEventListener("open", resolve, { once: true });
      this.ws.addEventListener("error", reject, { once: true });
    });
    this.ws.addEventListener("message", event => {
      const message = JSON.parse(event.data);
      if (message.id) {
        const waiter = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) waiter?.reject(new Error(message.error.message));
        else waiter?.resolve(message.result);
      } else if (this.events.has(message.method)) this.events.get(message.method)(message.params);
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
    const result = await this.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
    return result.result.value;
  }
  async screenshot(path) {
    const result = await this.send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path, Buffer.from(result.data, "base64"));
  }
}

(async () => {
  const targets = await fetch(`${endpoint}/json/list`).then(r => r.json());
  const cdp = new Cdp(targets.find(t => t.type === "page").webSocketDebuggerUrl);
  await cdp.open();
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  const states = [];
  for (const [width, height, mobile] of [[1280, 900, false], [390, 844, true]]) {
    await cdp.send("Emulation.setDeviceMetricsOverride", { width, height, mobile, deviceScaleFactor: mobile ? 2 : 1 });
    await cdp.send("Page.navigate", { url: `${base}/games.html` });
    await new Promise(resolve => setTimeout(resolve, 2500));
    const ready = await cdp.eval(`document.styleSheets.length && Boolean(document.querySelector('#game-modal'))`);
    assert.ok(ready);
    for (const mode of ["overview", "afterglow", "character"]) {
      const state = await cdp.eval(`(() => {
        document.querySelectorAll('.archive-modal').forEach(el => el.classList.remove('active'));
        const isCharacter = ${JSON.stringify(mode)} === 'character';
        const modal = document.querySelector(isCharacter ? '#character-modal' : '#game-modal');
        modal.classList.add('active');
        if (!isCharacter) document.querySelector('[data-game-editor-tab="${mode}"]').click();
        const card = modal.querySelector('.archive-modal-card');
        card.scrollTop = 0;
        const primary = modal.querySelector('.editor-actions .modal-primary-button');
        const actions = modal.querySelector('.editor-actions');
        return {viewport: innerWidth, cardWidth: card.getBoundingClientRect().width,
          pageOverflow: document.documentElement.scrollWidth > innerWidth,
          cardOverflow: card.scrollWidth > card.clientWidth,
          actionDirection: getComputedStyle(actions).flexDirection,
          primaryWidth: primary.getBoundingClientRect().width,
          primaryHeight: primary.getBoundingClientRect().height,
          imageHidden: isCharacter ? getComputedStyle(document.querySelector('.character-editor-preview')).display === 'none' : null,
          reviewHeight: !isCharacter && ${JSON.stringify(mode)} === 'afterglow' ? document.querySelector('#game-review').getBoundingClientRect().height : null};
      })()`);
      states.push({ width, mode, ...state });
      if (process.env.SCREENSHOTS) await cdp.screenshot(`tests/games-editor-${width}-${mode}.png`);
      assert.equal(state.pageOverflow, false, `${width} ${mode} page overflow`);
      assert.equal(state.cardOverflow, false, `${width} ${mode} card overflow`);
      assert.equal(state.actionDirection, "row");
      assert.ok(state.primaryWidth > 130 && state.primaryHeight < 60, `${width} ${mode} primary button size`);
      if (mode === "character") assert.equal(state.imageHidden, true);
      if (mode === "afterglow") assert.ok(state.reviewHeight < 500, JSON.stringify(state));
      if (mode === "character") {
        await cdp.eval(`(() => {
          const input = document.querySelector('#character-image-url');
          input.value = '${base}/tests/character-preview.svg';
          input.dispatchEvent(new Event('input', { bubbles: true }));
        })()`);
        await new Promise(resolve => setTimeout(resolve, 350));
        assert.equal(await cdp.eval(`document.querySelector('.character-editor-layout').classList.contains('has-character-image')`), true);
        await cdp.eval(`(() => {
          const input = document.querySelector('#character-image-url');
          input.value = '';
          input.dispatchEvent(new Event('input', { bubbles: true }));
        })()`);
        assert.equal(await cdp.eval(`document.querySelector('.character-editor-layout').classList.contains('has-character-image')`), false);
      }
    }
  }
  console.log(JSON.stringify(states, null, 2));
  cdp.ws.close();
})().catch(error => { console.error(error); process.exitCode = 1; });
