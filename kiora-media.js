(function () {
    "use strict";

    const extensions = new Map([
        ["image/jpeg", "jpg"], ["image/png", "png"], ["image/webp", "webp"], ["image/gif", "gif"]
    ]);
    const limit = 5 * 1024 * 1024;
    const safeUrl = (value) => window.yuriArticles.safeUrl(value);
    const validFile = (file) => extensions.has(file.type) && file.size > 0 && file.size <= limit;

    async function uploadImage(file, folder) {
        if (!validFile(file)) throw new Error("5MB以下の JPG・PNG・WEBP・GIF を選んでください。");
        const path = `${folder}/${crypto.randomUUID()}.${extensions.get(file.type)}`;
        const { data, error } = await window.KioraAuth.uploadSiteMedia(file, path);
        if (error || !safeUrl(data?.publicUrl)) throw error || new Error("画像の保存先を確認できませんでした。");
        return data.publicUrl;
    }

    function picker(host, { id, label, hint, folder, portrait = false }) {
        host.classList.add("media-picker");
        if (portrait) host.classList.add("media-picker-portrait");
        host.innerHTML = `
            <div class="media-picker-preview">
                <img id="${id}-preview" alt="" hidden>
                <span>画像なし</span>
            </div>
            <div class="media-picker-controls">
                <strong></strong>
                <div class="media-picker-actions">
                    <label class="media-picker-file">
                        <input id="${id}-file" type="file" accept="${Array.from(extensions.keys()).join(",")}" aria-describedby="${id}-help">
                        <span id="${id}-file-label">画像を選ぶ</span>
                    </label>
                    <button id="${id}-remove" type="button" hidden>画像を外す</button>
                    <button id="${id}-reset" type="button" hidden>保存済みに戻す</button>
                </div>
                <small id="${id}-help"></small>
                <label>画像URL<input id="${id}" type="url" placeholder="https://..."></label>
                <p id="${id}-message" role="status"></p>
            </div>`;
        const field = (suffix = "") => host.querySelector(`#${id}${suffix}`);
        const input = field();
        const fileInput = field("-file");
        const preview = field("-preview");
        const empty = preview.nextElementSibling;
        const status = field("-message");
        let stored = "";
        let objectUrl = "";
        let uploaded;
        let failed = false;
        host.querySelector("strong").textContent = label;
        host.setAttribute("aria-label", label);
        preview.alt = `${label}のプレビュー`;
        field("-help").textContent = [hint, "JPG / PNG / WEBP / GIF、最大 5MB"].filter(Boolean).join(" · ");

        function message(text, error = false) {
            status.textContent = text;
            status.classList.toggle("error", error);
        }

        function release() {
            if (objectUrl) URL.revokeObjectURL(objectUrl);
            objectUrl = "";
            uploaded = undefined;
            fileInput.value = "";
        }

        function render() {
            const source = objectUrl || safeUrl(input.value.trim());
            preview.hidden = !source || failed;
            empty.hidden = !preview.hidden;
            if (source && preview.getAttribute("src") !== source) preview.src = source;
            if (!source) preview.removeAttribute("src");
            field("-remove").hidden = !objectUrl && !input.value.trim();
            field("-reset").hidden = !objectUrl && input.value.trim() === stored;
            field("-file-label").textContent = source ? "画像を変更" : "画像を選ぶ";
        }

        function setValue(url) {
            release();
            failed = false;
            input.value = url || "";
            message("");
            render();
        }

        function changed() {
            host.dispatchEvent(new Event("input", { bubbles: true }));
        }

        preview.addEventListener("error", () => {
            if (!preview.getAttribute("src")) return;
            failed = true;
            message("画像を読み込めませんでした。別の画像を選んでください。", true);
            render();
        });
        fileInput.addEventListener("change", () => {
            const file = fileInput.files[0];
            if (objectUrl) URL.revokeObjectURL(objectUrl);
            objectUrl = "";
            uploaded = undefined;
            failed = false;
            message("");
            if (file && !validFile(file)) {
                fileInput.value = "";
                message("5MB以下の JPG・PNG・WEBP・GIF を選んでください。", true);
            } else if (file) {
                objectUrl = URL.createObjectURL(file);
                message(file.name);
            }
            render();
            changed();
        });
        input.addEventListener("change", () => {
            setValue(input.value);
            changed();
        });
        field("-remove").addEventListener("click", () => {
            setValue("");
            changed();
            fileInput.focus();
        });
        field("-reset").addEventListener("click", () => {
            setValue(stored);
            changed();
            fileInput.focus();
        });

        return {
            reset(url) {
                stored = url || "";
                setValue(stored);
            },
            restore: setValue,
            get value() { return input.value.trim(); },
            get previewSource() { return objectUrl || safeUrl(input.value.trim()); },
            get dirty() { return Boolean(fileInput.files.length) || input.value.trim() !== stored; },
            async save() {
                const file = fileInput.files[0];
                if (!file) {
                    const value = input.value.trim();
                    if (value && !safeUrl(value)) throw new Error(`${label}には HTTP または HTTPS の URL を入力してください。`);
                    return value || null;
                }
                if (failed) throw new Error(`${label}を読み込めませんでした。`);
                if (uploaded?.file === file) return uploaded.url;
                try {
                    await preview.decode();
                } catch (_) {
                    throw new Error(`${label}を読み込めませんでした。`);
                }
                message("アップロード中…");
                try {
                    uploaded = { file, url: await uploadImage(file, folder) };
                } catch (_) {
                    message("アップロードできませんでした。保存済みの画像はそのままです。", true);
                    throw new Error(`${label}のアップロードに失敗しました。`);
                }
                message(file.name);
                return uploaded.url;
            }
        };
    }

    function showImage(image, url, fallback = "", onMissing) {
        if (!image) return;
        const secondary = safeUrl(fallback);
        const source = safeUrl(url) || secondary;
        image.onerror = () => {
            if (secondary && image.getAttribute("src") !== secondary) {
                image.src = secondary;
            } else {
                image.hidden = true;
                onMissing?.();
            }
        };
        image.hidden = !source;
        if (!source) {
            image.removeAttribute("src");
            onMissing?.();
        } else if (image.getAttribute("src") !== source) {
            image.src = source;
        } else if (image.complete && !image.naturalWidth) {
            image.onerror();
        }
    }

    window.KioraMedia = Object.freeze({ picker, showImage, uploadImage, validFile });
})();
