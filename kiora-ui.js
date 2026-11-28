(function () {
    "use strict";

    function element(tag, text, className) {
        const node = document.createElement(tag);
        if (text) node.textContent = text;
        if (className) node.className = className;
        return node;
    }

    function button(text, className, value) {
        const node = element("button", text, className);
        node.type = "submit";
        node.value = value;
        return node;
    }

    let promptDialog;
    function confirmAction(message, options = {}) {
        if (promptDialog?.open) return Promise.resolve(false);
        const previousFocus = document.activeElement;
        const dialog = element("dialog", "", "kiora-confirm");
        dialog.setAttribute("aria-labelledby", "kiora-confirm-title");
        dialog.setAttribute("aria-describedby", "kiora-confirm-copy");
        const form = element("form");
        form.method = "dialog";
        const heading = element("h2", options.title || "操作の確認");
        heading.id = "kiora-confirm-title";
        const copy = element("p", message);
        copy.id = "kiora-confirm-copy";
        const actions = element("div", "", "kiora-action-row");
        const cancel = button(options.cancel || "キャンセル", "kiora-action", "cancel");
        cancel.autofocus = true;
        const accept = button(options.accept || "続ける", options.danger ? "kiora-action is-danger" : "kiora-action is-primary", "accept");
        actions.append(cancel, accept);
        form.append(heading, copy, actions);
        dialog.append(form);
        dialog.addEventListener("keydown", event => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            event.stopPropagation();
            dialog.close("cancel");
        });
        document.body.append(dialog);
        promptDialog = dialog;
        dialog.showModal();
        return new Promise(resolve => {
            dialog.addEventListener("close", () => {
                const approved = dialog.returnValue === "accept";
                dialog.remove();
                promptDialog = null;
                if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
                resolve(approved);
            }, { once: true });
        });
    }

    function loginLink() {
        const params = new URLSearchParams({
            login: "1",
            return: location.pathname + location.search + location.hash
        });
        return `index.html?${params}`;
    }

    function showState(target, { title, message, kind = "error", actions = [] }) {
        if (!target) return;
        const heading = element("strong", title, "kiora-state-title");
        const detail = element("span", message, "kiora-state-copy");
        const links = element("span", "", "kiora-action-row");
        for (const { label, href, run, primary } of actions) {
            const action = element(href ? "a" : "button", label, primary ? "kiora-action is-primary" : "kiora-action");
            if (href) action.href = href;
            else {
                action.type = "button";
                action.addEventListener("click", run);
            }
            links.append(action);
        }
        target.hidden = false;
        target.classList.add("kiora-state");
        target.dataset.state = kind;
        target.setAttribute("role", "status");
        target.removeAttribute("aria-busy");
        target.replaceChildren(heading, detail);
        if (links.childElementCount) target.append(links);
    }

    function denied(target, role, back) {
        const toolbarState = document.getElementById("settings-save-state") || document.getElementById("save-state");
        if (toolbarState) toolbarState.textContent = "";
        const actions = [{ label: back.label, href: back.href }];
        if (role === "viewer") actions.unshift({ label: "ログインする", href: loginLink(), primary: true });
        showState(target, {
            title: "このページを編集できません",
            message: role === "viewer" ? "編集権限のあるアカウントでログインしてください。" : "この設定の編集にはサイト所有者の権限が必要です。",
            kind: "restricted",
            actions
        });
    }

    function unavailable(target, { error, title, message, back }) {
        const actions = [{ label: back.label, href: back.href }];
        if (error) actions.unshift({ label: "再読み込み", run: () => location.reload(), primary: true });
        showState(target, {
            title: error ? "読み込めませんでした" : title,
            message: error ? "時間をおいてもう一度お試しください。" : message,
            kind: error ? "error" : "missing",
            actions
        });
    }

    async function withFormBusy(form, actions, operation) {
        if (form.getAttribute("aria-busy") === "true") return;
        const controls = [...form.querySelectorAll("input, button, textarea, select"), ...actions]
            .filter(control => control && !control.disabled);
        form.setAttribute("aria-busy", "true");
        controls.forEach(control => { control.disabled = true; });
        try {
            await operation();
        } finally {
            controls.forEach(control => { control.disabled = false; });
            form.removeAttribute("aria-busy");
        }
    }

    function onSubmit(form, operation) {
        form?.addEventListener("submit", event => {
            event.preventDefault();
            void withFormBusy(form, [], () => operation(event))
                .catch(() => notify("保存できませんでした。もう一度お試しください。"));
        });
    }

    let toastTimer;
    function notify(text, kind = "error") {
        let toast = document.getElementById("kiora-notice");
        if (!toast) {
            toast = element("div", "", "kiora-notice");
            toast.id = "kiora-notice";
            toast.setAttribute("role", "status");
            document.body.append(toast);
        }
        toast.hidden = false;
        toast.dataset.state = kind;
        toast.textContent = text;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => { toast.hidden = true; }, 8500);
    }

    window.KioraUi = Object.freeze({ confirm: confirmAction, denied, unavailable, withFormBusy, onSubmit, notify });
})();
