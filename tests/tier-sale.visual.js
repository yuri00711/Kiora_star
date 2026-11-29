const assert = require("node:assert/strict");
const fs = require("node:fs");
const endpoint = process.env.CDP_ENDPOINT || "http://127.0.0.1:9226";
const base = process.env.SITE_URL || "http://127.0.0.1:8765";

class Cdp {
  constructor(url) { this.next = 0; this.pending = new Map(); this.ws = new WebSocket(url); }
  async open() {
    await new Promise((resolve, reject) => {
      this.ws.addEventListener("open", resolve, { once: true });
      this.ws.addEventListener("error", reject, { once: true });
    });
    this.ws.addEventListener("message", event => {
      const message = JSON.parse(event.data);
      if (!message.id) return;
      const pending = this.pending.get(message.id);
      this.pending.delete(message.id);
      if (message.error) pending?.reject(new Error(message.error.message));
      else pending?.resolve(message.result);
    });
  }
  send(method, params = {}) {
    const id = ++this.next;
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
    const result = await this.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
    fs.writeFileSync(path, Buffer.from(result.data, "base64"));
  }
}

(async () => {
  const targets = await fetch(`${endpoint}/json/list`).then(response => response.json());
  const cdp = new Cdp(targets.find(target => target.type === "page").webSocketDebuggerUrl);
  await cdp.open();
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Network.enable");
  const results = [];
  for (const width of [1280, 390]) {
    await cdp.send("Emulation.setDeviceMetricsOverride", { width, height: 850, deviceScaleFactor: 1, mobile: width < 600 });
    for (const page of ["tier-board", "sale"]) {
      await cdp.send("Network.setBlockedURLs", { urls: [`*://*/${page === "sale" ? "sale.js" : "tier-board.js"}*`] });
      await cdp.send("Page.navigate", { url: `${base}/${page}.html` });
      await new Promise(resolve => setTimeout(resolve, 1200));
      if (page === "tier-board") {
        await cdp.eval(`(() => {
          document.querySelector('#tier-status').hidden = true;
          document.querySelector('#tier-board').hidden = false;
          document.querySelector('#board-title').textContent = 'わたしの好きな作品';
          document.querySelector('#board-tabs').innerHTML = '<button aria-current="page"><span>01</span>わたしの好きな作品</button>';
          document.querySelector('#tier-sections').innerHTML = '<section class="tier-section"><header><div><p>ティア 01</p><h3>大好き</h3><span>何度でも思い出したい</span></div></header><div class="tier-dropzone">' + Array.from({length:5},(_,i)=>'<div class="tier-game"><div class="tier-game-cover">✦</div><p>作品 '+(i+1)+'</p></div>').join('') + '</div></section>';
          document.querySelector('#unassigned-section').hidden = false;
          document.querySelector('#unassigned-games').innerHTML = Array.from({length:12},(_,i)=>'<div class="tier-game"><div class="tier-game-cover">✦</div><p>未分類 '+(i+1)+'</p></div>').join('');
        })()`);
      } else {
        await cdp.eval(`(() => {
          document.querySelector('#sale-game-count').textContent = '184';
          document.querySelector('#sale-live-count').textContent = '0';
          document.querySelector('#sale-forecast-count').textContent = '2';
          document.querySelector('#sale-calendar-title').textContent = '2026年11月';
          document.querySelector('#sale-calendar').innerHTML = Array.from({length:35},(_,i)=>'<div class="sale-day"><span class="sale-day-number">'+(i+1)+'</span></div>').join('');
        })()`);
      }
      const state = await cdp.eval(`({ pageWidth: innerWidth, scrollWidth: document.documentElement.scrollWidth, headingHeight: document.querySelector('${page === "sale" ? ".sale-heading" : ".tier-page-heading"}').getBoundingClientRect().height, contentWidth: document.querySelector('${page === "sale" ? ".sale-shell" : ".tier-shell"}').getBoundingClientRect().width })`);
      assert.ok(state.scrollWidth <= width + 1, `${page} at ${width}px overflowed: ${JSON.stringify(state)}`);
      assert.ok(state.headingHeight < (width < 600 ? 260 : 200), `${page} heading too tall: ${JSON.stringify(state)}`);
      results.push({ page, width, ...state });
      if (process.env.SCREENSHOTS) await cdp.image(`tests/${page}-${width}-check.png`);
    }
  }
  console.log(JSON.stringify(results, null, 2));
  cdp.ws.close();
})().catch(error => { console.error(error); process.exitCode = 1; });
