(function () {
    "use strict";

    const auth = window.KioraAuth;
    const archive = window.yuriArchive;
    const entry = document.querySelector("[data-login-entry]");
    const modal = document.getElementById("login-modal");
    const form = document.getElementById("login-form");
    const panel = document.getElementById("account-panel");
    const title = document.getElementById("login-title");
    const username = document.getElementById("login-username");
    const password = document.getElementById("login-password");
    const message = document.getElementById("login-message");
    const logout = document.getElementById("account-logout");
    const params = new URLSearchParams(location.search);
    let busy = false;

    function returnTo() {
        const raw = params.get("return");
        if (!raw) return "";
        try {
            const url = new URL(raw, location.href);
            const allowed = /^\/(?:write|export-profile|currently-playing)\.html$/;
            return url.origin === location.origin && allowed.test(url.pathname) ? url.pathname + url.search + url.hash : "";
        } catch (_) {
            return "";
        }
    }

    function status(text, error = false) {
        message.textContent = text;
        message.dataset.state = error ? "error" : "";
    }

    function syncAccountView() {
        const { role, identity } = auth.state;
        const signedIn = role !== "viewer";
        entry.setAttribute("aria-label", signedIn ? "アカウントを開く" : "管理者ログイン");
        form.hidden = signedIn;
        panel.hidden = !signedIn;
        title.textContent = signedIn ? "アカウント" : "ログイン";
        document.getElementById("account-role").textContent = role === "owner" ? "サイト所有者" : "編集者";
        document.getElementById("account-identity").textContent = signedIn
            ? (typeof identity === "string" ? identity : identity?.name || identity?.username || identity?.email || "")
            : "";
    }

    function setBusy(next) {
        busy = next;
        modal.toggleAttribute("data-busy", next);
        modal.querySelector(".login-card").setAttribute("aria-busy", String(next));
        modal.querySelectorAll("input, button").forEach(control => { control.disabled = next; });
    }

    function openAccount() {
        syncAccountView();
        status("");
        archive.openModal(modal);
        (form.hidden ? panel.querySelector("button") : username).focus({ preventScroll: true });
    }

    entry.addEventListener("click", openAccount);
    modal.addEventListener("kiora:modalclose", () => { form.reset(); status(""); });
    window.addEventListener("kiora:authchange", syncAccountView);
    syncAccountView();

    form.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (busy || form.hidden) return;
        const name = username.value.trim();
        const owner = name.includes("@");
        if (!name || !password.value) {
            status("メールアドレスまたは ID と、パスワードを入力してください。", true);
            return;
        }
        setBusy(true);
        status("ログインしています…");
        let succeeded = false;
        try {
            const result = owner ? await auth.loginOwner(name, password.value) : await auth.loginEditor(name, password.value);
            if (result.error || !result.data) {
                const code = result.error?.code;
                const descriptions = {
                    RATE_LIMITED: "試行回数が上限に達しました。時間をおいてお試しください。",
                    over_request_rate_limit: "試行回数が上限に達しました。時間をおいてお試しください。",
                    INVALID_CREDENTIALS: "ID またはパスワードが正しくありません。",
                    invalid_credentials: "メールアドレスまたはパスワードが正しくありません。"
                };
                status(descriptions[code] || "ログインできませんでした。入力内容を確認して、もう一度お試しください。", true);
                return;
            }
            succeeded = true;
        } catch (_) {
            status("ログインサービスに接続できませんでした。時間をおいてお試しください。", true);
        } finally {
            setBusy(false);
            password.value = "";
            if (!succeeded) password.focus({ preventScroll: true });
        }
        const destination = returnTo();
        if (destination) location.replace(destination);
        else {
            archive.closeModal(modal);
            void archive.reloadGames();
        }
    });

    logout.addEventListener("click", async () => {
        if (busy || auth.role === "viewer") return;
        setBusy(true);
        status("ログアウトしています…");
        let succeeded = false;
        try {
            await auth.logout();
            succeeded = true;
        } catch (_) {
            status("ログアウトできませんでした。もう一度お試しください。", true);
        } finally {
            setBusy(false);
        }
        if (succeeded) archive.closeModal(modal);
        else logout.focus({ preventScroll: true });
    });

    if (params.get("login") === "1") {
        auth.initialize(archive.supabaseClient).then(openAccount).catch(openAccount);
    }
})();
