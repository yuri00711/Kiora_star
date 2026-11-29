const assert = require("node:assert/strict");
const fs = require("node:fs");
const endpoint = process.env.CDP_ENDPOINT || "http://127.0.0.1:9225";
const base = process.env.SITE_URL || "http://127.0.0.1:8765";

class Cdp {
  constructor(url) { this.id = 0; this.pending = new Map(); this.ws = new WebSocket(url); }
  async open() {
    await new Promise((resolve, reject) => {
      this.ws.addEventListener("open", resolve, { once: true });
      this.ws.addEventListener("error", reject, { once: true });
    });
    this.ws.addEventListener("message", event => {
      const message = JSON.parse(event.data);
      if (!message.id) return;
      const waiter = this.pending.get(message.id);
      this.pending.delete(message.id);
      if (message.error) waiter?.reject(new Error(message.error.message));
      else waiter?.resolve(message.result);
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
  async image(path) {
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
  await cdp.send("Network.enable");
  const results = [];
  for (const [width, height, mobile] of [[1280, 900, false], [390, 844, true]]) {
    await cdp.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile });
    for (const page of ["about", "write"]) {
      await cdp.send("Network.setBlockedURLs", { urls: page === "write" ? ["*://*/write.js*"] : [] });
      await cdp.send("Page.navigate", { url: `${base}/${page}.html` });
      await new Promise(resolve => setTimeout(resolve, 3500));
      if (page === "about") {
        await cdp.eval(`(() => {
          const content = document.querySelector('#profile-content');
          content.classList.remove('hidden');
          if (!document.querySelector('#profile-display-name').textContent.trim()) {
            document.querySelector('#profile-display-name').textContent = '綺音';
            document.querySelector('#profile-display-tagline').textContent = '乙女ゲーム・創作';
            document.querySelector('#profile-current-game').textContent = 'DistortedCode — 生者の残り香 —';
          }
        })()`);
      } else {
        const arrived = await cdp.eval(`({ url: location.href, title: document.title, hasEditor: Boolean(document.querySelector('#write-editor')) })`);
        assert.equal(arrived.hasEditor, true, JSON.stringify(arrived));
        await cdp.eval(`(() => { document.querySelector('#write-editor').hidden = false; document.querySelector('#write-gate-status').hidden = true; return true; })()`);
      }
      const state = await cdp.eval(`(() => {
        const lead = document.querySelector('.about-profile-lead');
        const form = document.querySelector('#write-form');
        return {
          width: innerWidth,
          pageOverflow: document.documentElement.scrollWidth > innerWidth + 1,
          leadHeight: lead?.getBoundingClientRect().height || null,
          formWidth: form?.getBoundingClientRect().width || null,
          detailsClosed: form ? !document.querySelector('.write-advanced').open : null,
          bodyBeforeAdvanced: form ? Boolean(document.querySelector('.body-editor').compareDocumentPosition(document.querySelector('.write-advanced')) & Node.DOCUMENT_POSITION_FOLLOWING) : null
        };
      })()`);
      assert.equal(state.pageOverflow, false, `${page} ${width} overflow`);
      if (page === "about") assert.ok(state.leadHeight < 650, JSON.stringify(state));
      if (page === "write") {
        assert.equal(state.detailsClosed, true);
        assert.equal(state.bodyBeforeAdvanced, true);
        assert.ok(state.formWidth <= width + 1);
        const expanded = await cdp.eval(`(() => {
          const field = document.querySelector('#write-tags');
          field.value = '動作確認';
          document.querySelector('.write-advanced summary').click();
          return { open: document.querySelector('.write-advanced').open, value: field.value, visible: field.getBoundingClientRect().height > 0 };
        })()`);
        assert.deepEqual(expanded, { open: true, value: "動作確認", visible: true });
        if (process.env.SCREENSHOTS) {
          await cdp.eval(`document.querySelector('.write-advanced').scrollIntoView({ block: 'start' })`);
          await cdp.image(`tests/write-${width}-settings.png`);
        }
        await cdp.eval(`document.querySelector('.write-advanced summary').click()`);
      }
      results.push({ page, ...state });
      if (process.env.SCREENSHOTS) await cdp.image(`tests/${page}-${width}-refined.png`);
    }
  }
  console.log(JSON.stringify(results, null, 2));
  cdp.ws.close();
})().catch(error => { console.error(error); process.exitCode = 1; });
