(function () {
    "use strict";

    const SUPABASE_URL = "https://sqgzlaunnmwkulboyems.supabase.co";
    const SUPABASE_KEY = "sb_publishable_B35Zjt_oIOMZw-NCswwVmw_WhWwDzVa";
    const auth = window.KioraAuth;
    const contextBroker = window.KioraContextBroker;
    if (!auth || !contextBroker || !window.supabase) return;

    const client = window.yuriArticles?.getClient?.()
        || window.yuriArchive?.supabaseClient
        || window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
    const UI_STATE_KEY = "kiora_ui_state_v1";
    const DESKTOP_MIN_WIDTH = 320;
    const DESKTOP_MIN_HEIGHT = 360;
    const VIEWPORT_MARGIN = 8;
    let root;
    let panel;
    let entry;
    let messages;
    let composer;
    let input;
    let sendButton;
    let newButton;
    let statusLine;
    let contextLine;
    let budgetLine;
    let closeButton;
    let backdrop;
    let conversationPicker;
    let conversationTitle;
    let retryButton;
    let restoreButton;
    let snapButton;
    let selectionRow;
    let selectionToggle;
    let state = null;
    let historyState = null;
    let conversations = [];
    let failedSend = null;
    let busy = false;
    let historyBusy = false;
    let loadedOwnerIdentity = null;
    let bootstrapPromise = null;
    let bootstrapOwnerIdentity = null;
    let uiState = readUiState();
    let pointerOperation = null;

    const errors = Object.freeze({
        AUTH_REQUIRED: "OWNER session 已失效，请重新登录。",
        OWNER_REQUIRED: "Kiora 只允许 OWNER 使用。",
        OWNER_CHECK_FAILED: "服务端暂时无法确认 OWNER 身份。",
        KIORA_NOT_STARTED: "请先进行 First Boot。",
        BRAIN_NOT_CONFIGURED: "Brain 尚未配置。消息已记录，但 Kiora 现在还无法回答。",
        BRAIN_SECRET_MISSING: "Brain Provider Secret 尚未配置。",
        BRAIN_COST_CONFIG_INVALID: "当前 Brain 缺少有效的费用配置，调用已停止。",
        BRAIN_PROVIDER_UNAVAILABLE: "Brain Provider 暂时无法连接。",
        BRAIN_PROVIDER_FAILED: "Brain Provider 拒绝了本次请求。",
        BUDGET_HARD_LIMIT: "本月预算已达到硬限制。",
        CHAT_BUDGET_LIMIT: "本月聊天预算已达到限制。",
        TURN_IN_PROGRESS: "这条消息仍在处理中，请稍后刷新。",
        ORIGIN_DENIED: "当前域名不允许调用 Kiora Runtime。",
        RUNTIME_ERROR: "Kiora Runtime 暂时无法完成这次请求。"
    });

    function create(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    function readUiState() {
        try {
            const saved = JSON.parse(localStorage.getItem(UI_STATE_KEY) || "null");
            if (!saved || typeof saved !== "object") throw new Error("INVALID");
            const savedNumber = (value) => typeof value === "number" && Number.isFinite(value) ? value : NaN;
            return {
                open: saved.open === true,
                minimized: saved.minimized !== false,
                x: savedNumber(saved.x),
                y: savedNumber(saved.y),
                width: savedNumber(saved.width),
                height: savedNumber(saved.height),
                mobileSnap: [0.4, 0.7, 0.95].includes(Number(saved.mobileSnap)) ? Number(saved.mobileSnap) : 0.7
            };
        } catch (_) {
            return { open: false, minimized: true, x: NaN, y: NaN, width: 420, height: NaN, mobileSnap: 0.7 };
        }
    }

    function saveUiState() {
        try { localStorage.setItem(UI_STATE_KEY, JSON.stringify(uiState)); } catch (_) { /* device storage unavailable */ }
    }

    function isMobile() {
        return window.matchMedia("(max-width: 767px)").matches;
    }

    function clamp(value, min, max) {
        return Math.min(Math.max(value, min), Math.max(min, max));
    }

    function mobileViewport() {
        const viewport = window.visualViewport;
        const height = Math.min(window.innerHeight, viewport?.height || window.innerHeight);
        const lift = Math.max(0, window.innerHeight - height - (viewport?.offsetTop || 0));
        return { height, lift };
    }

    function clampedDesktopState(source = uiState) {
        const width = clamp(Number.isFinite(source.width) ? source.width : 420, DESKTOP_MIN_WIDTH, innerWidth - VIEWPORT_MARGIN * 2);
        const height = clamp(Number.isFinite(source.height) ? source.height : innerHeight - 36, DESKTOP_MIN_HEIGHT, innerHeight - VIEWPORT_MARGIN * 2);
        const defaultX = innerWidth - width - 18;
        const x = clamp(Number.isFinite(source.x) ? source.x : defaultX, VIEWPORT_MARGIN, innerWidth - width - VIEWPORT_MARGIN);
        const y = clamp(Number.isFinite(source.y) ? source.y : 18, VIEWPORT_MARGIN, innerHeight - height - VIEWPORT_MARGIN);
        return { width, height, x, y };
    }

    function applyWindowGeometry() {
        if (!panel) return;
        if (isMobile()) {
            const { height, lift } = mobileViewport();
            panel.style.removeProperty("left");
            panel.style.removeProperty("top");
            panel.style.removeProperty("width");
            panel.style.setProperty("--kiora-sheet-lift", `${Math.round(lift)}px`);
            const keyboardOpen = height < window.innerHeight - 80;
            panel.classList.toggle("kiora-keyboard-open", keyboardOpen);
            panel.style.height = `${Math.round(height * (keyboardOpen ? 0.97 : uiState.mobileSnap))}px`;
            panel.setAttribute("role", "dialog");
            panel.setAttribute("aria-modal", "true");
            return;
        }
        panel.style.removeProperty("--kiora-sheet-lift");
        panel.classList.remove("kiora-keyboard-open");
        panel.removeAttribute("aria-modal");
        panel.removeAttribute("role");
        const next = clampedDesktopState();
        Object.assign(uiState, next);
        panel.style.left = `${next.x}px`;
        panel.style.top = `${next.y}px`;
        panel.style.width = `${next.width}px`;
        panel.style.height = `${next.height}px`;
    }

    function beginPanelPointer(event, mode) {
        if (event.button !== undefined && event.button !== 0) return;
        if (event.target.closest("button, input, textarea, label, select, a, summary")) return;
        event.preventDefault();
        panel.setPointerCapture(event.pointerId);
        pointerOperation = {
            mode,
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            x: uiState.x,
            y: uiState.y,
            width: panel.getBoundingClientRect().width,
            height: panel.getBoundingClientRect().height
        };
    }

    function movePanelPointer(event) {
        if (!pointerOperation || event.pointerId !== pointerOperation.pointerId) return;
        const dx = event.clientX - pointerOperation.startX;
        const dy = event.clientY - pointerOperation.startY;
        if (isMobile()) {
            const viewportHeight = mobileViewport().height;
            const height = clamp(pointerOperation.height - dy, viewportHeight * 0.4, viewportHeight * 0.95);
            panel.style.height = `${height}px`;
            return;
        }
        const draft = { ...uiState };
        if (pointerOperation.mode === "move") {
            draft.x = pointerOperation.x + dx;
            draft.y = pointerOperation.y + dy;
        } else {
            if (pointerOperation.mode.includes("e")) draft.width = pointerOperation.width + dx;
            if (pointerOperation.mode.includes("s")) draft.height = pointerOperation.height + dy;
        }
        Object.assign(uiState, clampedDesktopState(draft));
        applyWindowGeometry();
    }

    function endPanelPointer(event) {
        if (!pointerOperation || event.pointerId !== pointerOperation.pointerId) return;
        if (isMobile()) {
            const ratio = panel.getBoundingClientRect().height / mobileViewport().height;
            uiState.mobileSnap = [0.4, 0.7, 0.95].reduce((best, value) => Math.abs(value - ratio) < Math.abs(best - ratio) ? value : best, 0.7);
            applyWindowGeometry();
        }
        pointerOperation = null;
        saveUiState();
    }

    function build() {
        root = create("div");
        root.id = "kiora-dock-root";
        root.hidden = true;

        entry = create("button", "kiora-star-entry", "✦");
        entry.type = "button";
        entry.setAttribute("aria-label", "打开 Kiora");
        entry.setAttribute("aria-expanded", "false");
        entry.setAttribute("aria-controls", "kiora-panel");
        entry.addEventListener("click", open);

        backdrop = create("div", "kiora-dock-backdrop");
        backdrop.setAttribute("aria-hidden", "true");
        backdrop.addEventListener("click", close);
        panel = create("aside", "kiora-dock-panel");
        panel.id = "kiora-panel";
        panel.setAttribute("aria-label", "Kiora 对话");
        panel.setAttribute("aria-hidden", "true");
        panel.inert = true;

        const header = create("header", "kiora-dock-header");
        header.addEventListener("pointerdown", (event) => beginPanelPointer(event, "move"));
        const heading = create("div", "kiora-dock-heading");
        conversationTitle = create("span", "kiora-conversation-title", "当前会话");
        heading.append(create("strong", "", "Kiora"), conversationTitle);
        const actions = create("div", "kiora-dock-actions");
        newButton = create("button", "", "＋");
        newButton.type = "button";
        newButton.title = "新建会话";
        newButton.setAttribute("aria-label", "新建会话");
        newButton.addEventListener("click", newConversation);
        snapButton = create("button", "kiora-snap", "↕");
        snapButton.type = "button";
        snapButton.setAttribute("aria-label", "调整对话面板高度");
        snapButton.addEventListener("click", () => {
            uiState.mobileSnap = uiState.mobileSnap >= 0.95 ? 0.7 : 0.95;
            applyWindowGeometry();
            saveUiState();
        });
        closeButton = create("button", "kiora-close", "×");
        closeButton.type = "button";
        closeButton.setAttribute("aria-label", "收起 Kiora");
        closeButton.addEventListener("click", close);
        actions.append(newButton, snapButton, closeButton);
        header.append(heading, actions);

        const meta = create("div", "kiora-dock-meta");
        const switchRow = create("div", "kiora-conversation-switch");
        conversationPicker = create("select");
        conversationPicker.setAttribute("aria-label", "切换会话");
        conversationPicker.addEventListener("change", () => switchConversation(conversationPicker.value));
        switchRow.append(conversationPicker);
        contextLine = create("div", "kiora-context-line", "当前页面");
        budgetLine = create("div", "kiora-budget-line");
        meta.append(switchRow, contextLine, budgetLine);

        messages = create("div", "kiora-messages");
        messages.tabIndex = 0;
        messages.setAttribute("aria-label", "会话消息");

        composer = create("form", "kiora-composer");
        selectionRow = create("label", "kiora-context-choice");
        selectionToggle = document.createElement("input");
        selectionToggle.type = "checkbox";
        const selectionLabel = create("span", "", "附上选中的文字");
        selectionRow.append(selectionToggle, selectionLabel);
        selectionRow.hidden = true;
        const composeRow = create("div", "kiora-compose-row");
        input = document.createElement("textarea");
        input.rows = 1;
        input.maxLength = 6000;
        input.placeholder = "说点什么……";
        input.setAttribute("aria-label", "发给 Kiora 的消息");
        sendButton = create("button", "kiora-send", "发送");
        sendButton.type = "submit";
        composeRow.append(input, sendButton);
        const footer = create("div", "kiora-dock-footer");
        const feedback = create("div", "kiora-feedback");
        statusLine = create("div", "kiora-runtime-status");
        statusLine.setAttribute("role", "status");
        retryButton = create("button", "kiora-retry", "重试");
        retryButton.type = "button";
        retryButton.hidden = true;
        retryButton.addEventListener("click", retry);
        restoreButton = create("button", "kiora-restore-message", "取回草稿");
        restoreButton.type = "button";
        restoreButton.hidden = true;
        restoreButton.addEventListener("click", () => {
            if (!failedSend) return;
            input.value = failedSend.content;
            failedSend = null;
            setStatus("");
            render({ scroll: "preserve" });
            input.focus();
        });
        feedback.append(statusLine, retryButton, restoreButton);
        composer.append(selectionRow, composeRow);
        footer.append(feedback, composer);
        composer.addEventListener("submit", send);
        input.addEventListener("keydown", (event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.isComposing && !isMobile()) {
                event.preventDefault();
                composer.requestSubmit();
            }
        });

        const resizeEast = create("div", "kiora-resize-handle kiora-resize-e");
        const resizeSouth = create("div", "kiora-resize-handle kiora-resize-s");
        const resizeCorner = create("div", "kiora-resize-handle kiora-resize-se");
        resizeEast.addEventListener("pointerdown", (event) => beginPanelPointer(event, "e"));
        resizeSouth.addEventListener("pointerdown", (event) => beginPanelPointer(event, "s"));
        resizeCorner.addEventListener("pointerdown", (event) => beginPanelPointer(event, "es"));
        panel.addEventListener("pointermove", movePanelPointer);
        panel.addEventListener("pointerup", endPanelPointer);
        panel.addEventListener("pointercancel", endPanelPointer);
        panel.append(header, meta, messages, footer, resizeEast, resizeSouth, resizeCorner);
        root.append(entry, backdrop, panel);
        document.body.append(root);
        applyWindowGeometry();
        updateContext();
    }

    function setOpen(value) {
        root.classList.toggle("kiora-dock-root-open", value);
        entry.setAttribute("aria-expanded", String(value));
        entry.inert = value;
        panel.setAttribute("aria-hidden", String(!value));
        panel.inert = !value;
        document.documentElement.classList.toggle("kiora-dock-open", value);
    }

    async function open() {
        uiState.open = true;
        uiState.minimized = false;
        saveUiState();
        applyWindowGeometry();
        setOpen(true);
        if (state && Array.isArray(state.messages)) {
            const currentScrollTop = messages.scrollTop;
            render({ scroll: "preserve", previousScrollTop: currentScrollTop });
        } else {
            await load();
        }
        if (!uiState.open || root.hidden) return;
        refreshConversations();
        (isMobile() || input.disabled || composer.hidden ? closeButton : input).focus({ preventScroll: true });
    }

    function close() {
        uiState.open = false;
        uiState.minimized = true;
        saveUiState();
        setOpen(false);
        entry.focus();
    }

    function setBusy(value) {
        busy = value;
        sendButton.disabled = value || historyBusy || !state?.chat_enabled || Boolean(failedSend);
        newButton.disabled = value || historyBusy || !state?.initialized || Boolean(failedSend);
        conversationPicker.disabled = value || historyBusy;
        input.disabled = value || !state?.chat_enabled || Boolean(failedSend);
        retryButton.disabled = value;
        restoreButton.disabled = value;
    }

    function setStatus(text = "") {
        statusLine.textContent = text;
    }

    async function errorCode(error, data) {
        if (data?.code) return data.code;
        const response = error?.context;
        if (response?.clone) {
            try { return (await response.clone().json())?.code || "RUNTIME_ERROR"; } catch (_) { /* no-op */ }
        }
        return "RUNTIME_ERROR";
    }

    async function invoke(action, payload = {}) {
        const token = await auth.getOwnerAccessToken();
        if (!token) throw new Error("AUTH_REQUIRED");
        let result;
        try {
            result = await client.functions.invoke("kiora-runtime", {
                body: { action, ...payload },
                headers: { Authorization: `Bearer ${token}` }
            });
        } catch (_) {
            throw new Error("RUNTIME_ERROR");
        }
        if (result.error || !result.data?.success) throw new Error(await errorCode(result.error, result.data));
        return result.data.data;
    }

    function formatTime(value) {
        if (!value) return "";
        const date = new Date(value);
        return Number.isNaN(date.getTime()) ? "" : new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" }).format(date);
    }

    function messageCursor(message) {
        if (!message?.id || !message?.created_at || String(message.id).startsWith("pending:")) return null;
        return { id: String(message.id), created_at: String(message.created_at) };
    }

    function compareMessages(left, right) {
        const timeDifference = new Date(left.created_at || 0).getTime() - new Date(right.created_at || 0).getTime();
        if (timeDifference) return timeDifference;
        return String(left.id || "").localeCompare(String(right.id || ""));
    }

    function mergeMessages(...groups) {
        const byId = new Map();
        groups.flat().filter(Boolean).forEach((message, index) => {
            const key = message.id ? String(message.id) : `unkeyed:${index}:${message.role}:${message.created_at}`;
            byId.set(key, { ...(byId.get(key) || {}), ...message });
        });
        return [...byId.values()].sort(compareMessages);
    }

    function updateLatestCursor(candidates) {
        const latest = [...candidates].reverse().map(messageCursor).find(Boolean);
        if (latest) state.latest_message_cursor = latest;
    }

    function safeExternalUrl(value) {
        try {
            const url = new URL(String(value || ""));
            return ["http:", "https:"].includes(url.protocol) ? url.href : "";
        } catch (_) {
            return "";
        }
    }

    function messageNode(message) {
        const role = message.role === "owner" ? "owner" : "kiora";
        const node = create("article", `kiora-message kiora-message-${role}`);
        if (message.pending) node.dataset.pending = "true";
        const header = create("div", "kiora-message-meta");
        header.append(create("span", "", role === "owner" ? "你" : "Kiora"));
        const time = create("time", "", formatTime(message.created_at));
        if (time.textContent) {
            time.dateTime = message.created_at;
            header.append(time);
        }
        node.append(header, create("p", "kiora-message-content", String(message.content || "")));
        if (Array.isArray(message.sources) && message.sources.length) {
            const details = create("details", "kiora-message-sources");
            const list = create("div", "kiora-source-list");
            message.sources.forEach((source) => {
                const href = safeExternalUrl(source.url);
                if (!href) return;
                const link = create("a", "kiora-source-link", String(source.title || source.domain || "来源"));
                link.href = href; link.target = "_blank"; link.rel = "noopener noreferrer";
                link.append(create("small", "", String(source.domain || new URL(href).hostname)));
                list.append(link);
            });
            if (list.childElementCount) {
                details.append(create("summary", "", `参考来源 · ${list.childElementCount}`), list);
                node.append(details);
            }
        }
        return node;
    }

    function restoreMessageScroll(mode, previousScrollTop, previousScrollHeight) {
        requestAnimationFrame(() => {
            messages.style.scrollBehavior = "auto";
            if (mode === "preserve-prepend") {
                messages.scrollTop = messages.scrollHeight - previousScrollHeight + previousScrollTop;
            } else if (mode === "preserve") {
                messages.scrollTop = previousScrollTop;
            } else {
                messages.scrollTop = messages.scrollHeight;
            }
            requestAnimationFrame(() => messages.style.removeProperty("scroll-behavior"));
        });
    }

    function render(options = {}) {
        const previousScrollTop = Number(options.previousScrollTop ?? messages.scrollTop) || 0;
        const previousScrollHeight = Number(options.previousScrollHeight ?? messages.scrollHeight) || 0;
        messages.replaceChildren();
        const view = historyState || state;
        const initialized = Boolean(state?.initialized);
        const chatReady = initialized && state?.chat_enabled === true;
        composer.hidden = !chatReady || Boolean(historyState);
        newButton.hidden = !chatReady;
        retryButton.hidden = Boolean(historyState) || !failedSend;
        restoreButton.hidden = retryButton.hidden;
        conversationPicker.closest(".kiora-conversation-switch").hidden = !chatReady || !state?.conversation?.id;
        renderConversationPicker();
        if (!chatReady) {
            const first = create("div", "kiora-first-boot");
            first.append(create("strong", "", initialized ? "启用对话" : "第一次见面"));
            first.append(create("p", "", initialized ? "启用后即可在当前会话发送消息。" : "开始后会建立 Kiora 的初始状态和第一段会话。"));
            const start = create("button", "", initialized ? "启用" : "开始");
            start.type = "button";
            start.disabled = busy;
            start.addEventListener("click", firstBoot);
            first.append(start);
            messages.append(first);
            budgetLine.textContent = "";
            setBusy(busy);
            return;
        }

        const rows = Array.isArray(view.messages) ? view.messages : [];
        const historyControls = create("div", "kiora-history-controls");
        if (view.has_older_messages && view.oldest_message_cursor) {
            const earlier = create("button", "kiora-load-earlier", historyBusy ? "正在读取…" : "查看更早的消息");
            earlier.type = "button";
            earlier.disabled = historyBusy || busy;
            earlier.addEventListener("click", loadEarlierMessages);
            historyControls.append(earlier);
        }
        if (!historyState) {
            const refresh = create("button", "kiora-refresh-latest", "刷新消息");
            refresh.type = "button";
            refresh.disabled = historyBusy || busy;
            refresh.addEventListener("click", () => refreshLatestMessages());
            historyControls.append(refresh);
        }
        messages.append(historyControls);
        if (!rows.length) messages.append(create("p", "kiora-empty", "这段会话还没有消息。"));
        else rows.forEach((message) => messages.append(messageNode(message)));
        if (busy && rows.some((message) => message.pending)) {
            messages.append(create("p", "kiora-pending-reply", "Kiora 正在回复…"));
        }
        const model = state.model;
        budgetLine.textContent = model
            ? `模型 · ${String(model.model_key || model.provider)}`
            : "模型尚未配置";
        setBusy(busy);
        restoreMessageScroll(options.scroll || "bottom", previousScrollTop, previousScrollHeight);
    }

    function renderConversationPicker() {
        const active = state?.conversation;
        const selected = historyState?.conversation?.id || active?.id || "";
        const title = historyState?.conversation?.title || active?.title || "当前会话";
        conversationTitle.textContent = historyState ? "历史会话" : title;
        conversationPicker.replaceChildren();
        if (!active?.id) return;
        const currentTitle = active.title ? `当前 · ${active.title}` : "当前会话";
        conversationPicker.append(new Option(currentTitle, active.id));
        for (const row of conversations) {
            if (row.id === active.id) continue;
            conversationPicker.append(new Option(row.title || `会话 · ${formatTime(row.started_at) || "未命名"}`, row.id));
        }
        conversationPicker.value = selected;
    }

    async function refreshConversations() {
        const owner = loadedOwnerIdentity;
        if (!owner || root.hidden || !state?.conversation?.id) return;
        try {
            const result = await client.from("kiora_conversations").select("id,title,started_at,last_message_at")
                .eq("owner_id", owner)
                .order("last_message_at", { ascending: false, nullsFirst: false })
                .order("started_at", { ascending: false }).limit(30);
            if (!result.error && loadedOwnerIdentity === owner && auth.state.role === "owner") {
                conversations = result.data || [];
                renderConversationPicker();
            }
        } catch (_) { /* the active conversation is already available via bootstrap */ }
    }

    async function switchConversation(id) {
        if (busy || historyBusy || id === (historyState || state)?.conversation?.id) return;
        if (id === state?.conversation?.id) {
            historyState = null;
            setStatus(failedSend ? "这条消息尚未确认，仍可重试。" : "");
            render();
            return;
        }
        const row = conversations.find((item) => item.id === id);
        const owner = loadedOwnerIdentity;
        if (!row || !owner) return;
        setBusy(true);
        setStatus("正在读取历史会话…");
        try {
            const result = await client.from("kiora_messages").select("id,role,content,created_at,reply_to_message_id")
                .eq("owner_id", owner).eq("conversation_id", row.id)
                .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(41);
            if (result.error) throw result.error;
            if (loadedOwnerIdentity !== owner || auth.state.role !== "owner") return;
            const rows = (result.data || []).slice(0, 40).reverse();
            historyState = {
                conversation: row,
                messages: rows,
                has_older_messages: result.data?.length > 40,
                oldest_message_cursor: messageCursor(rows[0])
            };
            setStatus("历史会话可阅读。切回当前会话即可发送。");
        } catch (_) {
            if (loadedOwnerIdentity === owner) setStatus("历史会话暂时无法打开，可以重新选择。");
        } finally {
            if (loadedOwnerIdentity === owner) {
                setBusy(false);
                render();
                conversationPicker.focus({ preventScroll: true });
            }
        }
    }

    async function load(force = false) {
        if (busy) return;
        if (!force && state && Array.isArray(state.messages)) return;
        setBusy(true);
        setStatus("正在读取会话…");
        const owner = loadedOwnerIdentity;
        try {
            const result = await invoke("bootstrap");
            if (owner !== loadedOwnerIdentity || auth.state.role !== "owner") return;
            state = result;
            setStatus("");
            setBusy(false);
            render();
        } catch (error) {
            if (owner !== loadedOwnerIdentity) return;
            setStatus(errors[error.message] || errors.RUNTIME_ERROR);
            setBusy(false);
        }
    }

    async function loadEarlierMessages() {
        const view = historyState || state;
        if (historyBusy || busy || !view?.conversation?.id || !view?.oldest_message_cursor) return;
        historyBusy = true;
        const previousScrollTop = messages.scrollTop;
        const previousScrollHeight = messages.scrollHeight;
        render({ scroll: "preserve", previousScrollTop });
        try {
            const cursor = view.oldest_message_cursor;
            const result = await invoke("load_older_messages", {
                conversation_id: view.conversation.id,
                before_created_at: cursor.created_at,
                before_id: cursor.id,
                limit: 40
            });
            if (view !== (historyState || state)) return;
            view.messages = mergeMessages(result.messages || [], view.messages || []);
            view.has_older_messages = result.has_older_messages === true;
            view.oldest_message_cursor = result.oldest_message_cursor || view.oldest_message_cursor;
            historyBusy = false;
            render({ scroll: "preserve-prepend", previousScrollTop, previousScrollHeight });
        } catch (error) {
            if (view !== (historyState || state)) return;
            historyBusy = false;
            setStatus(errors[error.message] || errors.RUNTIME_ERROR);
            render({ scroll: "preserve", previousScrollTop });
        }
    }

    async function refreshLatestMessages(options = {}) {
        if (historyBusy || busy || historyState || !state?.conversation?.id) return;
        const active = state;
        if (!state.latest_message_cursor) {
            await load(true);
            return;
        }
        historyBusy = true;
        const previousScrollTop = messages.scrollTop;
        const wasNearBottom = messages.scrollHeight - messages.scrollTop - messages.clientHeight < 72;
        if (!options.silent) render({ scroll: "preserve", previousScrollTop });
        try {
            const cursor = state.latest_message_cursor;
            const result = await invoke("load_messages_after", {
                conversation_id: state.conversation.id,
                after_created_at: cursor.created_at,
                after_id: cursor.id,
                limit: 60
            });
            if (state !== active) return;
            state.messages = mergeMessages(state.messages || [], result.messages || []);
            updateLatestCursor(result.messages || []);
            historyBusy = false;
            render({ scroll: wasNearBottom ? "bottom" : "preserve", previousScrollTop });
        } catch (error) {
            if (state !== active) return;
            historyBusy = false;
            if (!options.silent) setStatus(errors[error.message] || errors.RUNTIME_ERROR);
            render({ scroll: "preserve", previousScrollTop });
        }
    }

    async function firstBoot(event) {
        const button = event.currentTarget;
        button.disabled = true;
        setBusy(true);
        setStatus("正在初始化 Kiora…");
        const owner = loadedOwnerIdentity;
        try {
            const result = await invoke("start");
            if (owner !== loadedOwnerIdentity || auth.state.role !== "owner") return;
            state = result;
            setStatus("");
            setBusy(false);
            render();
            if (!isMobile()) input.focus();
        } catch (error) {
            if (owner !== loadedOwnerIdentity) return;
            setStatus(errors[error.message] || errors.RUNTIME_ERROR);
            setBusy(false);
            button.disabled = false;
        }
    }

    async function newConversation() {
        if (busy || historyBusy || failedSend || !state?.initialized) return;
        setBusy(true);
        setStatus("正在新建会话…");
        const owner = loadedOwnerIdentity;
        try {
            const result = await invoke("new_conversation");
            if (owner !== loadedOwnerIdentity || auth.state.role !== "owner") return;
            state = result;
            historyState = null;
            contextBroker.clearSelection();
            selectionToggle.checked = false;
            setStatus("");
            setBusy(false);
            render();
            refreshConversations();
            if (!isMobile()) input.focus();
        } catch (error) {
            if (owner !== loadedOwnerIdentity) return;
            setStatus(errors[error.message] || errors.RUNTIME_ERROR);
            setBusy(false);
        }
    }

    async function send(event) {
        event.preventDefault();
        const content = input.value.trim();
        if (!content || busy || historyBusy || historyState || failedSend || !state?.chat_enabled) return;
        input.value = "";
        await sendAttempt({
            content,
            client_message_key: crypto.randomUUID(),
            page_context: contextBroker.snapshot({ includeSelection: selectionToggle.checked })
        });
    }

    function retry() {
        if (!failedSend || busy || historyBusy || historyState || !state?.chat_enabled) return;
        return sendAttempt(failedSend);
    }

    async function sendAttempt(payload) {
        const active = state;
        const owner = loadedOwnerIdentity;
        const optimistic = {
            id: `pending:${payload.client_message_key}`,
            role: "owner",
            content: payload.content,
            created_at: new Date().toISOString(),
            pending: true
        };
        failedSend = null;
        setBusy(true);
        setStatus("正在等待回复…");
        state.messages = mergeMessages(state.messages || [], [optimistic]);
        render({ scroll: "bottom" });
        try {
            const result = await invoke("send_message", payload);
            if (state !== active || loadedOwnerIdentity !== owner) return;
            state.messages = (state.messages || []).filter((message) => message.id !== optimistic.id);
            const persisted = [];
            if (result.owner_message) persisted.push({ role: "owner", ...result.owner_message });
            if (result.reply) persisted.push({ role: "kiora", ...result.reply, sources: result.sources || [] });
            state.messages = mergeMessages(state.messages, persisted);
            updateLatestCursor(persisted);
            selectionToggle.checked = false;
            contextBroker.clearSelection();
            setStatus("");
            setBusy(false);
            render({ scroll: "bottom" });
        } catch (error) {
            if (state !== active || loadedOwnerIdentity !== owner) return;
            const message = errors[error.message] || errors.RUNTIME_ERROR;
            state.messages = (state.messages || []).filter((item) => item.id !== optimistic.id);
            failedSend = payload;
            setBusy(false);
            setStatus(message);
            render({ scroll: "bottom" });
        }
    }

    function updateContext() {
        if (!contextLine) return;
        const context = contextBroker.snapshot();
        const visible = context.visible || {};
        const entity = String(visible.title || visible.name || "").trim();
        const pages = { home: "首页", about: "个人档案", archive: "音乐归档", games: "游戏库", sale: "折扣", writing: "笔记", read: "阅读", write: "写作", study: "学习" };
        contextLine.textContent = `当前页面 · ${pages[context.page] || context.page}${entity ? ` / ${entity.slice(0, 48)}` : ""}`;
        const selection = contextBroker.selection();
        selectionRow.hidden = !selection;
        selectionRow.querySelector("span").textContent = selection ? `附上选中的文字 · ${selection.slice(0, 54)}` : "附上选中的文字";
        if (!selection) selectionToggle.checked = false;
    }

    async function syncVisibility(nextState = auth.state) {
        const ownerSession = nextState?.role === "owner";
        root.hidden = true;
        if (!ownerSession) {
            setOpen(false);
            state = null;
            historyState = null;
            conversations = [];
            failedSend = null;
            historyBusy = false;
            setBusy(false);
            setStatus("");
            input.value = "";
            selectionToggle.checked = false;
            loadedOwnerIdentity = null;
            bootstrapPromise = null;
            bootstrapOwnerIdentity = null;
            messages.replaceChildren();
            return;
        }
        const ownerIdentity = String(nextState?.identity?.id || "owner");
        if (loadedOwnerIdentity !== ownerIdentity) {
            state = null;
            historyState = null;
            conversations = [];
            failedSend = null;
            historyBusy = false;
            input.value = "";
            selectionToggle.checked = false;
            messages.replaceChildren();
            setBusy(false);
            setStatus("");
        }
        try {
            if (loadedOwnerIdentity !== ownerIdentity || !state) {
                loadedOwnerIdentity = ownerIdentity;
                if (!bootstrapPromise || bootstrapOwnerIdentity !== ownerIdentity) {
                    bootstrapOwnerIdentity = ownerIdentity;
                    bootstrapPromise = invoke("bootstrap");
                }
                const pendingBootstrap = bootstrapPromise;
                const nextBootstrap = await pendingBootstrap;
                if (loadedOwnerIdentity !== ownerIdentity || pendingBootstrap !== bootstrapPromise) return;
                state = nextBootstrap;
                bootstrapPromise = null;
                bootstrapOwnerIdentity = null;
            }
            root.hidden = false;
            applyWindowGeometry();
            setOpen(uiState.open === true);
            if (uiState.open) {
                render({ scroll: "bottom" });
                refreshConversations();
            }
        } catch (_) {
            if (loadedOwnerIdentity !== ownerIdentity) return;
            setOpen(false);
            state = null;
            bootstrapPromise = null;
            bootstrapOwnerIdentity = null;
            messages.replaceChildren();
        }
    }

    build();
    window.addEventListener("kiora:contextchange", updateContext);
    window.addEventListener("kiora:authchange", (event) => syncVisibility(event.detail));
    document.addEventListener("keydown", (event) => {
        if (root.hidden || !uiState.open) return;
        if (event.key === "Escape" && (panel.contains(document.activeElement) || isMobile())) {
            event.preventDefault();
            close();
        }
        if (event.key !== "Tab" || !isMobile()) return;
        const controls = [...panel.querySelectorAll("button:not(:disabled), select:not(:disabled), input:not(:disabled), textarea:not(:disabled), a[href], summary, [tabindex='0']")]
            .filter((node) => node.getClientRects().length);
        const first = controls[0];
        const last = controls.at(-1);
        if (!panel.contains(document.activeElement) || (event.shiftKey && document.activeElement === first) || (!event.shiftKey && document.activeElement === last)) {
            event.preventDefault();
            (event.shiftKey ? last : first)?.focus();
        }
    });
    window.addEventListener("resize", () => { applyWindowGeometry(); saveUiState(); });
    window.visualViewport?.addEventListener("resize", applyWindowGeometry);
    window.visualViewport?.addEventListener("scroll", applyWindowGeometry);
    window.addEventListener("beforeunload", saveUiState);
    auth.initialize(client).then(syncVisibility).catch(() => syncVisibility({ role: "viewer" }));
})();
