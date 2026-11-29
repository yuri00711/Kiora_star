(function () {
    "use strict";

    const bridge = window.yuriArchive;
    if (!bridge?.supabaseClient) {
        console.error("CMS could not start: the main archive script is unavailable.");
        return;
    }

    const db = bridge.supabaseClient;
    const auth = window.KioraAuth;
    const articles = window.yuriArticles;
    const categoryLabels = {
        game_review: "ゲーム感想",
        essay: "随筆",
        dream: "夢の文章"
    };
    const categoryMeta = {
        game_review: {
            index: "01 / ゲーム感想"
        },
        essay: {
            index: "02 / 随筆"
        },
        dream: {
            index: "03 / 夢の文章"
        }
    };
    const itemTables = {
        fandom: "profile_fandoms",
        favorite: "profile_favorites",
        boundary: "profile_boundaries"
    };
    const writingParams = new URLSearchParams(window.location.search);
    const requestedWritingFilter = writingParams.get("category");
    const writingSearch = document.getElementById("writing-search");
    const state = {
        profile: {},
        fandoms: [],
        favorites: [],
        boundaries: [],
        otome: { axes: [], play_styles: [], favorite_elements: [], not_my_type: [] },
        writings: [],
        games: [],
        settings: {},
        writingFilter: ["game_review", "essay", "dream"].includes(requestedWritingFilter) ? requestedWritingFilter : "all"
    };

    const byId = (id) => document.getElementById(id);
    const media = window.KioraMedia;
    const isAdmin = () => auth.role !== "viewer";
    const isOwner = () => auth.role === "owner";
    const value = (id) => byId(id)?.value ?? "";
    const optional = (text) => text.trim() || null;
    const numberOrNull = (text) => text === "" ? null : Number(text);
    const splitTags = (text) => text
        .split(/[,，]/)
        .map((tag) => tag.trim())
        .filter(Boolean);

    async function refreshAtSameScroll(loader) {
        const scrollY = window.scrollY;
        await loader();
        bridge.restorePageScroll?.(scrollY);
    }

    function escapeHtml(text) {
        return String(text ?? "")
            .replaceAll("&", "&amp;")
            .replaceAll("<", "&lt;")
            .replaceAll(">", "&gt;")
            .replaceAll('"', "&quot;")
            .replaceAll("'", "&#039;");
    }

    function safeUrl(url) {
        return bridge.safeImageUrl(String(url ?? "").trim());
    }

    function inlineMarkup(text) {
        let html = escapeHtml(text);
        html = html.replace(/!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)/g, (_match, alt, url) =>
            `<img src="${url}" alt="${alt}" loading="lazy">`
        );
        html = html.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_match, label, url) =>
            `<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`
        );
        html = html.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
        html = html.replace(/(^|[^*])\*([^*]+)\*/g, "$1<em>$2</em>");
        return html;
    }

    function markdownToHtml(source) {
        const lines = String(source ?? "").replaceAll("\r\n", "\n").split("\n");
        const output = [];
        let paragraph = [];
        const flush = () => {
            if (!paragraph.length) return;
            output.push(`<p>${paragraph.map(inlineMarkup).join("<br>")}</p>`);
            paragraph = [];
        };

        for (const line of lines) {
            if (!line.trim()) {
                flush();
                continue;
            }
            const heading = line.match(/^(#{1,3})\s+(.+)$/);
            if (heading) {
                flush();
                const level = heading[1].length + 1;
                output.push(`<h${level}>${inlineMarkup(heading[2])}</h${level}>`);
                continue;
            }
            const quote = line.match(/^>\s?(.*)$/);
            if (quote) {
                flush();
                output.push(`<blockquote>${inlineMarkup(quote[1])}</blockquote>`);
                continue;
            }
            paragraph.push(line);
        }
        flush();
        return output.join("");
    }

    function formatDate(date) {
        if (!date) return "";
        return new Intl.DateTimeFormat("zh-CN", {
            year: "numeric",
            month: "long",
            day: "numeric",
            timeZone: "Asia/Tokyo"
        }).format(new Date(date));
    }

    function formatCompactDate(date) {
        if (!date) return "";
        const parts = new Intl.DateTimeFormat("ja-JP", {
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
            timeZone: "Asia/Tokyo"
        }).formatToParts(new Date(date));
        const value = (type) => parts.find((part) => part.type === type)?.value || "";
        return [value("year"), value("month"), value("day")].filter(Boolean).join(".");
    }

    function formatYear(date) {
        if (!date) return "日付なし";
        return new Intl.DateTimeFormat("en", {
            year: "numeric",
            timeZone: "Asia/Tokyo"
        }).format(new Date(date));
    }

    function create(tag, className, text) {
        const element = document.createElement(tag);
        if (className) element.className = className;
        if (text !== undefined) element.textContent = text;
        return element;
    }

    function emptyState(text) {
        return create("p", "cms-empty", text);
    }

    function showMessage(id, text, isError = false) {
        const element = byId(id);
        if (!element) return;
        element.textContent = text;
        element.classList.toggle("error", isError);
    }

    function errorMessage(error) {
        const missingTable = error?.code === "42P01" || error?.code === "PGRST205";
        return missingTable
            ? "CMS 数据表尚未创建。请先在 Supabase 执行 supabase-cms-migration.sql。"
            : `读取失败：${error?.message || "Unknown error"}`;
    }

    async function uploadImage(inputId, folder, fallbackUrl) {
        const file = byId(inputId)?.files?.[0];
        if (!file) return optional(fallbackUrl || "");
        if (!file.type.startsWith("image/")) throw new Error("请选择图片文件。");
        if (file.size > 5 * 1024 * 1024) throw new Error("图片不能超过 5MB。");
        const extension = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
        const path = `${folder}/${crypto.randomUUID()}.${extension}`;
        const { data, error } = await bridge.uploadSiteMedia(file, path);
        if (error) throw error;
        return data.publicUrl;
    }

    function managedStoragePath(url) {
        if (!url) return null;
        try {
            const parsed = new URL(url);
            const marker = "/storage/v1/object/public/site-media/";
            const index = parsed.pathname.indexOf(marker);
            return index === -1 ? null : decodeURIComponent(parsed.pathname.slice(index + marker.length));
        } catch (_) {
            return null;
        }
    }

    async function removeReplacedImage(oldUrl, newUrl) {
        if (!isOwner()) return;
        if (!oldUrl || oldUrl === newUrl) return;
        const path = managedStoragePath(oldUrl);
        if (!path) return;
        const { error } = await db.storage.from("site-media").remove([path]);
        if (error) console.warn("Could not remove replaced site image:", error.message);
    }

    function updateAdminControls() {
        const controls = document.querySelector("[data-profile-admin-controls]");
        const slots = document.querySelectorAll("[data-admin-slot]");
        controls?.replaceChildren();
        slots.forEach((slot) => slot.replaceChildren());

        if (isAdmin()) {
            const makeButton = (text, attributes) => {
                const button = create("button", "cms-admin-button", text);
                button.type = "button";
                Object.entries(attributes).forEach(([key, value]) => { button.dataset[key] = value; });
                return button;
            };
            controls?.append(makeButton("プロフィールを編集", { editProfile: "" }));
            if (isOwner()) {
                controls?.append(
                    makeButton("プロフィールを書き出す", { exportProfileOpen: "" }),
                    makeButton("書き出し設定を編集", { editExportProfile: "" })
                );
            }
            document.querySelector('[data-admin-slot="add-fandom"]')?.append(makeButton("＋ 追加", { addItem: "fandom" }));
            document.querySelector('[data-admin-slot="add-favorite"]')?.append(makeButton("＋ 追加", { addItem: "favorite" }));
            document.querySelector('[data-admin-slot="edit-otome"]')?.append(makeButton("編集", { editOtome: "" }));
            document.querySelector('[data-admin-slot="add-boundary"]')?.append(makeButton("＋ 追加", { addItem: "boundary" }));
            document.querySelector('[data-admin-slot="edit-currently-playing"]')?.append(makeButton("編集", { editCurrentlyPlaying: "" }));
            ["game_review", "essay", "dream"].forEach((category) => {
                document.querySelector(`[data-admin-slot="add-writing-${category}"]`)
                    ?.append(makeButton("＋ 書く", { addWriting: category }));
            });
        }
        renderProfileCollections();
        renderWritings();
    }

    function loadExternalScript(source, ready) {
        if (ready()) return Promise.resolve();
        return new Promise((resolve, reject) => {
            const existing = document.querySelector(`script[src="${source}"]`);
            if (existing) {
                existing.addEventListener("load", resolve, { once: true });
                existing.addEventListener("error", reject, { once: true });
                return;
            }
            const script = document.createElement("script");
            script.src = source;
            script.onload = resolve;
            script.onerror = () => {
                script.remove();
                reject(new Error("書き出し用のライブラリを読み込めませんでした。"));
            };
            document.head.append(script);
        });
    }

    function exportText(value) {
        const content = document.createElement("div");
        content.innerHTML = markdownToHtml(value || "");
        content.querySelectorAll("br").forEach((line) => line.replaceWith("\n"));
        return Array.from(content.children, (block) => block.textContent.trim()).filter(Boolean).join("\n\n");
    }

    function exportRows(value) {
        return String(value || "").split("\n").map((line) => line.trim()).filter(Boolean).map((line) => {
            const [name, ...description] = line.split("|");
            return { name: name.trim(), description: description.join("|").trim() };
        });
    }

    function buildProfileExportSheet() {
        const sheet = byId("profile-export-sheet");
        sheet.replaceChildren();

        const exportSettings = state.settings.export_profile_settings || {};
        const overrides = exportSettings.overrides || {};
        const visibility = {
            avatar: true, name: true, subtitle: true, bio: true, fandoms: true,
            favorites: true, boundaries: true, otome_profile: true,
            currently_playing: true, free_space: true, updated: true,
            ...(exportSettings.visibility || {})
        };
        const resolved = (override, fallback) => String(overrides[override] || "").trim() || fallback || "";
        const displayName = resolved("display_name", state.profile.nickname);
        const subtitleText = resolved("subtitle", state.profile.tagline);
        const bioText = resolved("bio", state.profile.summary);
        const aboutText = resolved("about", state.profile.about_text);
        const exportAvatar = resolved("avatar_url", state.profile.avatar_url);

        const issueDate = formatCompactDate(new Date());
        const masthead = create("header", "profile-sheet-masthead");
        masthead.append(
            create("span", "profile-sheet-publication", "KIORA.SPACE"),
            create("span", "profile-sheet-edition", "わたしの記録"),
            create("span", "profile-sheet-issue", `発行日 ${issueDate}`)
        );
        sheet.append(masthead);

        const spread = create("div", "profile-sheet-spread");
        const portraitColumn = create("aside", "profile-sheet-portrait-column");
        const portraitFrame = create("figure", "profile-sheet-portrait-frame");
        const avatarUrl = visibility.avatar ? safeUrl(exportAvatar) : "";
        if (visibility.avatar && avatarUrl) {
            const image = create("img", "profile-sheet-avatar");
            image.crossOrigin = "anonymous";
            image.alt = "";
            image.addEventListener("error", () => {
                portraitFrame.replaceChildren(create("div", "profile-sheet-avatar profile-sheet-avatar-placeholder", "✦"));
            }, { once: true });
            image.src = avatarUrl;
            portraitFrame.append(image);
        } else if (visibility.avatar) {
            portraitFrame.append(create("div", "profile-sheet-avatar profile-sheet-avatar-placeholder", "✦"));
        }
        if (visibility.avatar) portraitColumn.append(portraitFrame);

        const identity = create("div", "profile-sheet-identity");
        if (visibility.name) identity.append(create("h1", "", displayName || "プロフィール"));
        if (visibility.subtitle && subtitleText) identity.append(create("p", "profile-sheet-tagline", subtitleText));
        if (visibility.bio && bioText) identity.append(create("p", "profile-sheet-summary", exportText(bioText)));
        portraitColumn.append(identity);
        spread.append(portraitColumn);

        const editorial = create("main", "profile-sheet-editorial");
        const editorialLead = create("section", "profile-sheet-lead");
        if (visibility.bio && aboutText) {
            editorialLead.append(create("p", "profile-sheet-prose", exportText(aboutText)));
            editorial.append(editorialLead);
        }

        const columns = create("div", "profile-sheet-columns");
        const collection = (title, items, describe) => {
            if (!items.length) return;
            const section = create("section", "profile-sheet-section");
            section.append(create("h2", "", title));
            items.forEach((item) => {
                const row = create("article", "profile-sheet-row");
                row.append(create("h3", "", item.name || item.label || ""));
                const description = describe(item);
                if (description) row.append(create("p", "", description));
                section.append(row);
            });
            columns.append(section);
        };
        if (visibility.fandoms) {
            const custom = exportRows(overrides.fandoms);
            collection("好きな作品", custom.length ? custom : state.fandoms, (item) => item.description || [item.status].filter(Boolean).join(" / "));
        }
        if (visibility.favorites) {
            const custom = exportRows(overrides.favorites);
            collection("お気に入り", custom.length ? custom : state.favorites, (item) => item.description || [item.work_name, item.favorite_level, item.note].filter(Boolean).join(" / "));
        }
        if (visibility.boundaries) {
            const custom = exportRows(overrides.boundaries);
            collection("NG", custom.length ? custom : state.boundaries, (item) => item.description || item.kind || "");
        }

        const hasOtomeTags = state.otome.play_styles?.length || state.otome.favorite_elements?.length || state.otome.not_my_type?.length;
        if (visibility.otome_profile && (overrides.otome_profile || hasOtomeTags || state.otome.axes?.length)) {
            const otome = create("section", "profile-sheet-section profile-sheet-otome");
            otome.append(create("h2", "", "乙女ゲームの好み"));
            if (overrides.otome_profile) {
                otome.append(create("p", "", exportText(overrides.otome_profile)));
            } else (state.otome.axes || []).forEach((axis) => {
                const numericValue = Math.min(5, Math.max(1, Number(axis.value) || 3));
                const percentage = ((numericValue - 1) / 4) * 100;
                const axisRow = create("div", "profile-sheet-axis");
                const labels = create("div", "profile-sheet-axis-labels");
                labels.append(create("span", "", axis.left || ""), create("span", "", axis.right || ""));
                const track = create("div", "profile-sheet-axis-track");
                const fill = create("span", "profile-sheet-axis-fill");
                const marker = create("span", "profile-sheet-axis-marker");
                fill.style.width = `${percentage}%`;
                marker.style.left = `${percentage}%`;
                track.append(fill, marker);
                axisRow.append(labels, track);
                otome.append(axisRow);
            });
            const tagGroups = [
                ["プレイスタイル", state.otome.play_styles],
                ["好きな要素", state.otome.favorite_elements],
                ["苦手な要素", state.otome.not_my_type]
            ];
            if (!overrides.otome_profile) tagGroups.forEach(([label, values]) => {
                if (!values?.length) return;
                const row = create("p", "profile-sheet-tags");
                row.append(create("b", "", label), document.createTextNode(values.join(" ・ ")));
                otome.append(row);
            });
            columns.append(otome);
        }

        const currently = state.settings.currently_playing || {};
        if (visibility.currently_playing && (overrides.currently_playing || currently.title || currently.game_id)) {
            const current = create("section", "profile-sheet-section");
            current.append(create("h2", "", "いま遊んでいる"));
            const linked = (bridge.games || []).find((game) => String(game.id) === String(currently.game_id));
            current.append(create("p", "", resolved("currently_playing", [currently.title || linked?.title, currently.subtitle, currently.status, currently.note].filter(Boolean).join(" / "))));
            columns.append(current);
        }

        const freeSpace = resolved("free_space", state.profile.free_space_content);
        if (visibility.free_space && freeSpace) {
            const free = create("section", "profile-sheet-section profile-sheet-free");
            free.append(create("h2", "", state.profile.free_space_title || "自由帳"));
            free.append(create("p", "", exportText(freeSpace)));
            columns.append(free);
        }
        editorial.append(columns);
        spread.append(editorial);
        sheet.append(spread);

        const footer = create("footer", "profile-sheet-footer");
        footer.append(create("span", "", "Kiora"));
        footer.append(create("span", "", visibility.updated ? (byId("profile-updated")?.textContent || "") : ""));
        sheet.append(footer);
        return sheet;
    }

    async function renderProfileCanvas() {
        await loadExternalScript(
            "https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js",
            () => typeof window.html2canvas === "function"
        );
        const sheet = buildProfileExportSheet();
        sheet.classList.add("is-rendering");
        await Promise.all(Array.from(sheet.querySelectorAll("img")).map((image) => image.decode?.().catch(() => {})));
        await document.fonts?.ready;
        const sheetRect = sheet.getBoundingClientRect();
        const occupied = [];
        const range = document.createRange();
        const textNodes = document.createTreeWalker(sheet, NodeFilter.SHOW_TEXT);
        const addRect = (rect) => {
            if (rect.height && rect.width) occupied.push([rect.top - sheetRect.top, rect.bottom - sheetRect.top]);
        };
        while (textNodes.nextNode()) {
            if (!textNodes.currentNode.textContent.trim()) continue;
            range.selectNodeContents(textNodes.currentNode);
            Array.from(range.getClientRects()).forEach(addRect);
        }
        sheet.querySelectorAll(".profile-sheet-portrait-frame, .profile-sheet-axis").forEach((item) => addRect(item.getBoundingClientRect()));
        try {
            const canvas = await window.html2canvas(sheet, {
                backgroundColor: "#fbfafc",
                scale: Math.min(2, 15000 / sheetRect.height),
                useCORS: true,
                logging: false
            });
            const scale = canvas.height / sheetRect.height;
            canvas.profileOccupied = occupied.map(([top, bottom]) => [Math.floor(top * scale), Math.ceil(bottom * scale)]).sort(([a], [b]) => b - a);
            return canvas;
        } finally {
            sheet.classList.remove("is-rendering");
        }
    }

    let profilePreviewObserver;
    function showProfileExportPreview() {
        const host = byId("profile-export-preview");
        const sheet = buildProfileExportSheet();
        const preview = sheet.cloneNode(true);
        preview.removeAttribute("id");
        preview.removeAttribute("aria-hidden");
        preview.classList.add("is-preview");
        preview.querySelectorAll("img").forEach((image) => image.addEventListener("error", () => {
            image.replaceWith(create("div", "profile-sheet-avatar profile-sheet-avatar-placeholder", "✦"));
        }, { once: true }));
        host.replaceChildren(preview);
        const scale = () => {
            if (host.clientWidth) preview.style.zoom = String(Math.min(1, host.clientWidth / sheet.offsetWidth));
        };
        profilePreviewObserver?.disconnect();
        profilePreviewObserver = new ResizeObserver(scale);
        profilePreviewObserver.observe(host);
        scale();
    }

    function downloadBlob(blob, filename) {
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = filename;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    async function exportProfile(format) {
        if (!isOwner()) return;
        const buttons = Array.from(document.querySelectorAll("[data-profile-export]"));
        if (buttons.some((button) => button.disabled)) return;
        buttons.forEach((button) => { button.disabled = true; });
        showMessage("profile-export-message", "画像を作成しています…");
        try {
            const canvas = await renderProfileCanvas();
            if (format === "png") {
                const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
                if (!blob) throw new Error("画像を生成できませんでした。");
                downloadBlob(blob, `kiora-profile-${formatCompactDate(new Date())}.png`);
            } else {
                await loadExternalScript(
                    "https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js",
                    () => Boolean(window.jspdf?.jsPDF)
                );
                const { jsPDF } = window.jspdf;
                const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
                const margin = 9;
                const pageWidth = 297 - margin * 2;
                const pageHeight = 210 - margin * 2;
                const pageHeightPixels = Math.floor(canvas.width * pageHeight / pageWidth);
                let offset = 0;
                let page = 0;
                while (offset < canvas.height) {
                    if (page > 0) pdf.addPage();
                    let sliceHeight = Math.min(pageHeightPixels, canvas.height - offset);
                    if (offset + sliceHeight < canvas.height) {
                        let end = offset + sliceHeight;
                        for (const [top, bottom] of canvas.profileOccupied) {
                            if (top - 2 <= end && bottom + 2 >= end) end = top - 3;
                        }
                        if (end > offset + pageHeightPixels * 0.48) sliceHeight = end - offset;
                    }
                    const slice = document.createElement("canvas");
                    slice.width = canvas.width;
                    slice.height = sliceHeight;
                    slice.getContext("2d").drawImage(canvas, 0, offset, canvas.width, sliceHeight, 0, 0, canvas.width, sliceHeight);
                    pdf.addImage(slice.toDataURL("image/jpeg", 0.94), "JPEG", margin, margin, pageWidth, sliceHeight * pageWidth / canvas.width);
                    offset += sliceHeight;
                    page += 1;
                }
                pdf.save(`kiora-profile-${formatCompactDate(new Date())}.pdf`);
            }
            showMessage("profile-export-message", "ファイルを保存しました。");
        } catch (error) {
            byId("profile-export-sheet")?.classList.remove("is-rendering");
            showMessage("profile-export-message", `書き出せませんでした：${error.message}`, true);
        } finally {
            buttons.forEach((button) => { button.disabled = false; });
        }
    }

    // Profile loading and rendering
    async function loadProfile() {
        if (!byId("profile-content") && !byId("home-profile")) return;
        byId("profile-status")?.classList.remove("hidden");
        showMessage("profile-status", "Loading profile…");
        showMessage("home-profile-status", "Reading profile…");
        const queries = await Promise.all([
            db.from("site_profile").select("*").eq("id", 1).maybeSingle(),
            db.from("profile_fandoms").select("*").order("sort_order", { ascending: true, nullsFirst: false }).order("created_at"),
            db.from("profile_favorites").select("*").order("sort_order", { ascending: true, nullsFirst: false }).order("created_at"),
            db.from("profile_boundaries").select("*").order("sort_order", { ascending: true, nullsFirst: false }).order("created_at"),
            db.from("otome_profile").select("*").eq("id", 1).maybeSingle(),
            db.from("site_settings").select("*").eq("id", 1).maybeSingle()
        ]);

        const firstError = queries.slice(0, 5).find((result) => result.error)?.error;
        if (firstError) {
            showMessage("profile-status", errorMessage(firstError), true);
            showMessage("home-profile-status", errorMessage(firstError), true);
            byId("profile-content")?.classList.add("hidden");
            return;
        }

        state.profile = queries[0].data || {};
        state.fandoms = queries[1].data || [];
        state.favorites = queries[2].data || [];
        state.boundaries = queries[3].data || [];
        state.otome = queries[4].data || state.otome;
        state.settings = queries[5].error ? {} : (queries[5].data || {});
        if (queries[5].error) console.warn("site_settings is unavailable; run supabase-site-settings-migration.sql.", queries[5].error);
        showMessage("profile-status", "");
        showMessage("home-profile-status", "");
        byId("profile-status")?.classList.add("hidden");
        byId("profile-content")?.classList.remove("hidden");
        renderProfile();
    }

    function renderProfile() {
        if (byId("profile-content")) {
            renderProfileIdentity();
            byId("free-space-content").innerHTML = state.profile.free_space_content
                ? markdownToHtml(state.profile.free_space_content)
                : `<p class="cms-empty">${isAdmin() ? "ここにはまだ文章がありません。" : ""}</p>`;
            setOptionalProfileSection("free-space", !state.profile.free_space_content);
            renderProfileCollections();
            renderOtome();
            renderProfileSidebarMeta();
        }
        renderHomeProfile();
    }

    function renderHomeProfile() {
        if (!byId("home-profile")) return;
        const avatar = byId("home-profile-avatar");
        const placeholder = byId("home-profile-avatar-placeholder");
        const avatarUrl = safeUrl(state.profile.avatar_url);
        if (avatar && placeholder) {
            const showAvatar = (visible) => {
                avatar.hidden = !visible;
                placeholder.hidden = visible;
            };
            showAvatar(false);
            avatar.onload = () => showAvatar(true);
            avatar.onerror = () => showAvatar(false);
            avatar.alt = state.profile.nickname ? `${state.profile.nickname}のプロフィール画像` : "プロフィール画像";
            if (avatarUrl) {
                avatar.src = avatarUrl;
                if (avatar.complete && avatar.naturalWidth) showAvatar(true);
            } else {
                avatar.removeAttribute("src");
            }
        }
        byId("home-profile-name").textContent = state.profile.nickname || "Kiora";
        byId("home-profile-tagline").textContent = state.profile.tagline || "";
        byId("home-profile-summary").innerHTML = state.profile.summary ? markdownToHtml(state.profile.summary) : "";
        byId("home-profile-fandoms").textContent = state.fandoms.slice(0, 3).map((item) => item.name).filter(Boolean).join(" / ") || "—";
        byId("home-profile-favorites").textContent = state.favorites.slice(0, 3).map((item) => item.name).filter(Boolean).join(" / ") || "—";
        const otome = [...(state.otome.play_styles || []), ...(state.otome.favorite_elements || [])].slice(0, 3);
        byId("home-profile-otome").textContent = otome.join(" / ") || "—";
        const current = state.settings.currently_playing || {};
        const linked = (bridge.games || []).find((game) => String(game.id) === String(current.game_id));
        byId("home-profile-current").textContent = current.title || linked?.title || "—";
    }

    function renderProfileIdentity() {
        media?.showImage(byId("profile-hero-image"), state.profile.hero_background_url);
        const avatar = byId("profile-display-avatar");
        const placeholder = byId("profile-display-avatar-placeholder");
        const avatarUrl = safeUrl(state.profile.avatar_url);
        if (avatar) {
            avatar.hidden = !avatarUrl;
            avatar.onerror = () => {
                avatar.hidden = true;
                if (placeholder) placeholder.hidden = false;
            };
            if (avatarUrl) {
                avatar.src = avatarUrl;
                avatar.alt = state.profile.nickname ? `${state.profile.nickname} avatar` : "Profile avatar";
            } else {
                avatar.removeAttribute("src");
                avatar.alt = "";
            }
        }
        if (placeholder) placeholder.hidden = Boolean(avatarUrl);

        const name = byId("profile-display-name");
        const tagline = byId("profile-display-tagline");
        const summary = byId("profile-display-summary");
        const about = byId("profile-display-about");
        if (name) name.textContent = state.profile.nickname || "KIORA";
        if (tagline) {
            tagline.textContent = state.profile.tagline || "";
            tagline.hidden = !state.profile.tagline;
        }
        if (summary) {
            summary.innerHTML = state.profile.summary ? markdownToHtml(state.profile.summary) : "";
            summary.hidden = !state.profile.summary;
        }
        if (about) {
            about.innerHTML = state.profile.about_text ? markdownToHtml(state.profile.about_text) : "";
            about.hidden = !state.profile.about_text;
        }
    }

    function renderProfileSidebarMeta() {
        const legacyTags = [
            ...(state.otome.play_styles || []),
            ...(state.otome.favorite_elements || []),
            ...state.favorites.map((item) => item.name)
        ].filter((tag, index, all) => tag && all.indexOf(tag) === index).slice(0, 10);
        const current = state.settings.currently_playing || {};
        const tags = Object.prototype.hasOwnProperty.call(current, "tags")
            ? (Array.isArray(current.tags) ? current.tags : [])
            : legacyTags;
        renderTags("profile-sidebar-tags", tags, false);
        const tagSection = byId("about-tags");
        if (tagSection) tagSection.hidden = !tags.length;

        renderUpdatedDate();
        renderCurrentGame(bridge.games || []);
    }

    function renderUpdatedDate() {
        const updated = byId("profile-updated");
        if (!updated) return;

        const manual = state.settings.manual_updated_at;
        const automaticCandidates = [
            state.settings.content_updated_at,
            state.profile.updated_at,
            state.otome.updated_at,
            ...state.fandoms.map((item) => item.updated_at || item.created_at),
            ...state.favorites.map((item) => item.updated_at || item.created_at),
            ...state.boundaries.map((item) => item.updated_at || item.created_at),
            ...state.writings.map((item) => item.updated_at || item.published_at || item.created_at),
            ...(bridge.games || []).map((item) => item.updated_at || item.created_at)
        ].filter(Boolean)
            .map((date) => new Date(date))
            .filter((date) => !Number.isNaN(date.getTime()))
            .sort((a, b) => b - a);
        const finalDate = manual || automaticCandidates[0];
        updated.textContent = finalDate ? `更新 / ${formatCompactDate(finalDate)}` : "";
        updated.dataset.updateMode = manual ? "manual" : "automatic";
    }

    function renderCurrentGame(games) {
        const setting = state.settings.currently_playing || {};
        const linked = games?.find((game) => String(game.id) === String(setting.game_id));
        const hasCurrentGame = Boolean(setting.title || linked?.title);
        const current = byId("profile-current-game");
        const currentLink = byId("profile-current-game-link");
        const coverLink = byId("profile-current-cover-link");
        const subtitle = byId("profile-current-subtitle");
        const status = byId("profile-current-status");
        const note = byId("profile-current-note");
        if (current) current.textContent = setting.title || linked?.title || (isAdmin() ? "未設定" : "");
        setOptionalProfileSection("current", !hasCurrentGame);
        if (currentLink) {
            const targetGame = linked || null;
            currentLink.href = targetGame?.id ? `game.html?id=${encodeURIComponent(targetGame.id)}` : "games.html";
            currentLink.classList.toggle("is-linked", Boolean(targetGame?.id));
            currentLink.onclick = () => window.KioraNavigation?.capture({ label: "About" });
        }
        if (coverLink) {
            const preferred = safeUrl(state.profile.current_game_image_url);
            const cover = safeUrl(linked?.cover_url);
            const image = coverLink.querySelector("img");
            coverLink.hidden = !(preferred || cover);
            coverLink.href = currentLink.href;
            coverLink.setAttribute("aria-label", `${current.textContent}のゲーム記録を開く`);
            coverLink.onclick = currentLink.onclick;
            media.showImage(image, preferred, cover, () => { coverLink.hidden = true; });
        }
        if (subtitle) {
            subtitle.textContent = setting.subtitle || "";
            subtitle.hidden = !setting.subtitle;
        }
        if (status) {
            status.textContent = setting.status ? String(setting.status).toUpperCase() : "";
            status.hidden = !setting.status;
        }
        if (note) {
            note.textContent = setting.note || "";
            note.hidden = !setting.note;
        }
    }

    window.addEventListener("yuri:gameschange", (event) => {
        renderCurrentGame(event.detail?.games || []);
        renderUpdatedDate();
        renderHomeProfile();
    });

    function adminEditButton(kind, item) {
        if (!isAdmin()) return null;
        const button = create("button", "cms-mini-button", "編集");
        button.type = "button";
        button.dataset.editItem = kind;
        button.dataset.itemId = item.id;
        return button;
    }

    function renderProfileCollections() {
        renderFandoms();
        renderFavorites();
        renderBoundaries();
    }

    function setOptionalProfileSection(name, empty) {
        const section = document.querySelector(`[data-profile-optional="${name}"]`);
        if (!section) return;
        section.hidden = Boolean(empty && !isAdmin());
        document.querySelectorAll("[data-profile-row]").forEach((row) => {
            const optionalSections = [...row.querySelectorAll("[data-profile-optional]")];
            row.hidden = Boolean(optionalSections.length && !isAdmin() && optionalSections.every((item) => item.hidden));
        });
    }

    function renderFandoms() {
        const container = byId("profile-fandoms");
        if (!container) return;
        container.replaceChildren();
        setOptionalProfileSection("fandoms", !state.fandoms.length);
        if (!state.fandoms.length) {
            container.append(emptyState(isAdmin() ? "好きな作品を追加できます。" : "まだ記録がありません。"));
            return;
        }
        state.fandoms.forEach((item) => {
            const card = create("article", "fandom-card");
            const imageUrl = safeUrl(item.image_url);
            if (imageUrl) {
                const image = create("img", "fandom-image");
                image.src = imageUrl;
                image.alt = "";
                image.loading = "lazy";
                card.append(image);
            }
            const copy = create("div", "fandom-copy");
            copy.append(create("span", "collection-status", item.status));
            copy.append(create("h4", "", item.name));
            if (item.description) copy.append(create("p", "", item.description));
            card.append(copy);
            const edit = adminEditButton("fandom", item);
            if (edit) card.append(edit);
            container.append(card);
        });
    }

    function renderFavorites() {
        const container = byId("profile-favorites");
        if (!container) return;
        container.replaceChildren();
        setOptionalProfileSection("favorites", !state.favorites.length);
        if (!state.favorites.length) {
            container.append(emptyState(isAdmin() ? "お気に入りを追加できます。" : "まだ記録がありません。"));
            return;
        }
        state.favorites.forEach((item) => {
            const card = create("article", "favorite-card");
            const imageUrl = safeUrl(item.image_url);
            const visual = create("div", "favorite-visual");
            if (imageUrl) {
                const image = create("img", "");
                image.src = imageUrl;
                image.alt = item.name;
                image.loading = "lazy";
                visual.append(image);
            } else {
                visual.append(create("span", "", item.symbol || "✦"));
            }
            const copy = create("div", "favorite-copy");
            const top = create("div", "favorite-topline");
            top.append(create("span", "collection-status", item.favorite_level));
            if (item.symbol) top.append(create("span", "favorite-symbol", item.symbol));
            copy.append(top, create("h4", "", item.name));
            if (item.work_name) copy.append(create("p", "favorite-work", item.work_name));
            if (item.note) copy.append(create("p", "favorite-note", item.note));
            card.append(visual, copy);
            const edit = adminEditButton("favorite", item);
            if (edit) card.append(edit);
            container.append(card);
        });
    }

    function renderBoundaries() {
        const container = byId("profile-boundaries");
        if (!container) return;
        container.replaceChildren();
        setOptionalProfileSection("boundaries", !state.boundaries.length);
        if (!state.boundaries.length) {
            container.append(emptyState(isAdmin() ? "NGの項目はまだありません。" : "まだ記録がありません。"));
            return;
        }
        state.boundaries.forEach((item) => {
            const chip = create("div", "boundary-chip");
            chip.append(create("span", "boundary-kind", item.kind), create("p", "", item.label));
            const edit = adminEditButton("boundary", item);
            if (edit) chip.append(edit);
            container.append(chip);
        });
    }

    function renderTags(containerId, tags, showEmpty = true) {
        const container = byId(containerId);
        if (!container) return;
        container.replaceChildren();
        (tags || []).forEach((tag) => container.append(create("span", "", tag)));
        if (showEmpty && !tags?.length) container.append(emptyState("—"));
        if (container.closest(".standalone-about .otome-tag-groups")) {
            container.parentElement.hidden = Boolean(!tags?.length && !isAdmin());
        }
    }

    function renderOtome() {
        const container = byId("otome-axes");
        if (!container) return;
        container.replaceChildren();
        const axes = Array.isArray(state.otome.axes) ? state.otome.axes : [];
        const hasOtomeProfile = Boolean(
            axes.length
            || state.otome.play_styles?.length
            || state.otome.favorite_elements?.length
            || state.otome.not_my_type?.length
        );
        setOptionalProfileSection("otome", !hasOtomeProfile);
        if (!axes.length) {
            container.append(emptyState(isAdmin() ? "編集から好みの軸を追加できます。" : "まだ記録がありません。"));
        } else {
            axes.forEach((axis) => {
                const row = create("div", "otome-axis");
                const labels = create("div", "otome-axis-labels");
                labels.append(create("span", "", axis.left || ""), create("span", "", axis.right || ""));
                const track = create("div", "otome-axis-track");
                const dot = create("span", "otome-axis-dot");
                const numericValue = Math.min(5, Math.max(1, Number(axis.value) || 3));
                dot.style.left = `${((numericValue - 1) / 4) * 100}%`;
                dot.title = `${numericValue} / 5`;
                track.append(dot);
                row.append(labels, track);
                container.append(row);
            });
        }
        renderTags("otome-play-styles", state.otome.play_styles);
        renderTags("otome-favorite-elements", state.otome.favorite_elements);
        renderTags("otome-not-my-type", state.otome.not_my_type);
    }

    // Profile editors
    const profileImages = byId("profile-avatar-editor") ? [
        ["avatar_url", media.picker(byId("profile-avatar-editor"), {
            id: "profile-edit-avatar", label: "アイコン画像", folder: "profile",
            hint: "円形で表示"
        })],
        ["hero_background_url", media.picker(byId("profile-hero-editor"), {
            id: "profile-edit-hero", label: "プロフィールの背景", folder: "profile",
            hint: "横長の画像。未設定の場合はサイトの背景画像を使用"
        })],
        ["current_game_image_url", media.picker(byId("profile-current-image-editor"), {
            id: "profile-edit-current-image", label: "いま遊んでいるゲームの画像", folder: "profile", portrait: true,
            hint: "未設定の場合は、関連づけたゲームの表紙を使用"
        })]
    ] : [];

    function openProfileEditor() {
        if (!isAdmin()) return;
        byId("profile-edit-nickname").value = state.profile.nickname || "";
        byId("profile-edit-tagline").value = state.profile.tagline || "";
        profileImages.forEach(([key, picker]) => picker.reset(state.profile[key]));
        byId("profile-edit-summary").value = state.profile.summary || "";
        byId("profile-edit-about").value = state.profile.about_text || "";
        byId("profile-edit-free-title").value = state.profile.free_space_title || "";
        byId("profile-edit-free-content").value = state.profile.free_space_content || "";
        byId("site-manual-updated-at").value = state.settings.manual_updated_at || "";
        const updatedSettings = byId("site-manual-updated-at")?.closest("fieldset");
        if (updatedSettings) updatedSettings.hidden = !isOwner();
        const automatic = byId("profile-updated")?.textContent?.replace("更新 / ", "") || "—";
        byId("site-updated-mode").textContent = state.settings.manual_updated_at
            ? `当前使用手动日期：${formatCompactDate(state.settings.manual_updated_at)}`
            : `当前为自动更新：${automatic}`;
        showMessage("profile-form-message", "");
        bridge.openModal(byId("profile-modal"));
    }

    window.KioraUi.onSubmit(byId("profile-form"), async () => {
        if (!isAdmin()) return;
        showMessage("profile-form-message", "Saving…");
        const images = {};
        try {
            for (const [key, picker] of profileImages) {
                if (picker.dirty) images[key] = await picker.save();
            }
        } catch (error) {
            showMessage("profile-form-message", `上传失败：${error.message}`, true);
            return;
        }
        const payload = {
            id: 1,
            nickname: optional(value("profile-edit-nickname")),
            tagline: optional(value("profile-edit-tagline")),
            ...images,
            summary: optional(value("profile-edit-summary")),
            about_text: optional(value("profile-edit-about")),
            free_space_title: optional(value("profile-edit-free-title")),
            free_space_content: optional(value("profile-edit-free-content"))
        };
        const { error } = await bridge.write(
            "profile_update",
            { data: payload },
            () => db.from("site_profile").upsert(payload, { onConflict: "id" })
        );
        if (error) {
            showMessage("profile-form-message", `保存失败：${error.message}`, true);
            return;
        }
        if (isOwner()) {
            const { error: settingsError } = await db.from("site_settings").upsert({
                id: 1,
                manual_updated_at: optional(value("site-manual-updated-at"))
            }, { onConflict: "id" });
            if (settingsError) {
                showMessage("profile-form-message", `更新时间保存失败：${settingsError.message}。请先运行 supabase-site-settings-migration.sql。`, true);
                return;
            }
        }
        byId("profile-modal").dataset.dirty = "false";
        bridge.closeModal(byId("profile-modal"));
        await refreshAtSameScroll(loadProfile);
    });

    byId("restore-auto-updated")?.addEventListener("click", async () => {
        if (!isOwner()) return;
        showMessage("profile-form-message", "正在恢复自动更新时间…");
        const { error } = await db.from("site_settings").upsert({
            id: 1,
            manual_updated_at: null
        }, { onConflict: "id" });
        if (error) {
            showMessage("profile-form-message", `恢复失败：${error.message}。请先运行 supabase-site-settings-migration.sql。`, true);
            return;
        }
        state.settings.manual_updated_at = null;
        byId("site-manual-updated-at").value = "";
        await loadProfile();
        byId("site-updated-mode").textContent = `自動更新に戻しました：${byId("profile-updated")?.textContent?.replace("更新 / ", "") || "—"}`;
        showMessage("profile-form-message", "已恢复自动更新时间。");
    });

    function itemConfig(kind) {
        return {
            fandom: {
                kicker: "好きな作品のコレクション",
                name: "名前",
                description: "説明",
                choice: "状態",
                options: [["CURRENT", "いま夢中"], ["LONG TERM", "ずっと好き"], ["OCCASIONAL", "ときどき"], ["CLOSED", "ひと区切り"]]
            },
            favorite: {
                kicker: "お気に入りのコレクション",
                name: "キャラクター名",
                description: "メモ",
                choice: "好きの種類",
                options: [["最推", "最推"], ["推", "推"], ["好感", "好感"]]
            },
            boundary: {
                kicker: "NG / 苦手なもの",
                name: "内容",
                description: "",
                choice: "種類",
                options: [["雷点", "雷点"], ["苦手", "苦手"], ["不太感兴趣", "あまり興味がない"]]
            }
        }[kind];
    }

    function itemsFor(kind) {
        const stateKey = {
            fandom: "fandoms",
            favorite: "favorites",
            boundary: "boundaries"
        }[kind];
        return state[stateKey] || [];
    }

    function openItemEditor(kind, item = null) {
        if (!isAdmin() || !itemConfig(kind)) return;
        const config = itemConfig(kind);
        byId("profile-item-form").reset();
        byId("profile-item-id").value = item?.id || "";
        byId("profile-item-kind").value = kind;
        byId("profile-item-kicker").textContent = config.kicker;
        byId("profile-item-title").textContent = item ? "項目を編集" : "新しい項目";
        byId("profile-item-name-label").textContent = config.name;
        byId("profile-item-description-label").textContent = config.description;
        byId("profile-item-choice-label").textContent = config.choice;
        document.querySelectorAll("[data-visible-for]").forEach((field) => {
            field.classList.toggle("hidden", !field.dataset.visibleFor.split(" ").includes(kind));
        });
        const choice = byId("profile-item-choice");
        choice.replaceChildren(...config.options.map(([optionValue, optionLabel]) => {
            const element = create("option", "", optionLabel);
            element.value = optionValue;
            return element;
        }));
        byId("profile-item-name").value = item?.name || item?.label || "";
        byId("profile-item-secondary").value = item?.work_name || "";
        byId("profile-item-image").value = item?.image_url || "";
        byId("profile-item-choice").value = item?.status || item?.favorite_level || item?.kind || config.options[0][0];
        byId("profile-item-symbol").value = item?.symbol || "";
        byId("profile-item-description").value = item?.description || item?.note || "";
        byId("profile-item-sort").value = item?.sort_order ?? "";
        byId("profile-item-delete").classList.toggle("hidden", !item || !isOwner());
        showMessage("profile-item-message", "");
        bridge.openModal(byId("profile-item-modal"));
    }

    window.KioraUi.onSubmit(byId("profile-item-form"), async () => {
        if (!isAdmin()) return;
        const kind = value("profile-item-kind");
        const id = value("profile-item-id");
        const previousItem = id ? itemsFor(kind).find((item) => String(item.id) === String(id)) : null;
        let imageUrl = null;
        if (kind !== "boundary") {
            try {
                imageUrl = await uploadImage("profile-item-image-file", "collections", value("profile-item-image"));
            } catch (error) {
                showMessage("profile-item-message", `上传失败：${error.message}`, true);
                return;
            }
        }
        let payload;
        if (kind === "fandom") {
            payload = {
                name: value("profile-item-name").trim(),
                image_url: imageUrl,
                description: optional(value("profile-item-description")),
                status: value("profile-item-choice"),
                sort_order: numberOrNull(value("profile-item-sort"))
            };
        } else if (kind === "favorite") {
            payload = {
                name: value("profile-item-name").trim(),
                work_name: optional(value("profile-item-secondary")),
                image_url: imageUrl,
                favorite_level: value("profile-item-choice"),
                note: optional(value("profile-item-description")),
                symbol: optional(value("profile-item-symbol")),
                sort_order: numberOrNull(value("profile-item-sort"))
            };
        } else {
            payload = {
                label: value("profile-item-name").trim(),
                kind: value("profile-item-choice"),
                sort_order: numberOrNull(value("profile-item-sort"))
            };
        }
        showMessage("profile-item-message", "Saving…");
        const { error } = await bridge.write(
            id ? "profile_item_update" : "profile_item_create",
            id ? { kind, id, data: payload } : { kind, data: payload },
            () => id
                ? db.from(itemTables[kind]).update(payload).eq("id", id)
                : db.from(itemTables[kind]).insert(payload)
        );
        if (error) {
            showMessage("profile-item-message", `保存失败：${error.message}`, true);
            return;
        }
        await removeReplacedImage(previousItem?.image_url, imageUrl);
        byId("profile-item-modal").dataset.dirty = "false";
        bridge.closeModal(byId("profile-item-modal"));
        await refreshAtSameScroll(loadProfile);
    });

    byId("profile-item-delete")?.addEventListener("click", async () => {
        if (!isOwner()) return;
        const kind = value("profile-item-kind");
        const id = value("profile-item-id");
        if (!id || !await window.KioraUi.confirm("このプロフィール項目を削除しますか？", { accept: "削除する", danger: true })) return;
        const { error } = await db.from(itemTables[kind]).delete().eq("id", id);
        if (error) {
            showMessage("profile-item-message", `删除失败：${error.message}`, true);
            return;
        }
        const deletedItem = itemsFor(kind).find((item) => String(item.id) === String(id));
        await removeReplacedImage(deletedItem?.image_url, null);
        byId("profile-item-modal").dataset.dirty = "false";
        bridge.closeModal(byId("profile-item-modal"));
        await refreshAtSameScroll(loadProfile);
    });

    function addAxisEditor(axis = {}) {
        const row = create("div", "otome-axis-edit-row");
        const left = create("input");
        left.type = "text";
        left.placeholder = "左侧属性";
        left.value = axis.left || "";
        left.dataset.axisLeft = "";
        const range = create("input");
        range.type = "range";
        range.min = "1";
        range.max = "5";
        range.step = "1";
        range.value = String(axis.value || 3);
        range.dataset.axisValue = "";
        const right = create("input");
        right.type = "text";
        right.placeholder = "右侧属性";
        right.value = axis.right || "";
        right.dataset.axisRight = "";
        const remove = create("button", "cms-axis-remove", "×");
        remove.type = "button";
        remove.setAttribute("aria-label", "删除属性轴");
        remove.addEventListener("click", () => row.remove());
        row.append(left, range, right, remove);
        byId("otome-axis-editor").append(row);
    }

    function openOtomeEditor() {
        if (!isAdmin()) return;
        byId("otome-axis-editor").replaceChildren();
        (Array.isArray(state.otome.axes) ? state.otome.axes : []).forEach(addAxisEditor);
        byId("otome-edit-play-styles").value = (state.otome.play_styles || []).join(", ");
        byId("otome-edit-favorite-elements").value = (state.otome.favorite_elements || []).join(", ");
        byId("otome-edit-not-my-type").value = (state.otome.not_my_type || []).join(", ");
        showMessage("otome-form-message", "");
        bridge.openModal(byId("otome-modal"));
    }

    byId("add-otome-axis")?.addEventListener("click", () => addAxisEditor());
    window.KioraUi.onSubmit(byId("otome-form"), async () => {
        if (!isAdmin()) return;
        const axes = [...document.querySelectorAll(".otome-axis-edit-row")].map((row) => ({
            left: row.querySelector("[data-axis-left]").value.trim(),
            right: row.querySelector("[data-axis-right]").value.trim(),
            value: Number(row.querySelector("[data-axis-value]").value)
        })).filter((axis) => axis.left && axis.right);
        const payload = {
            id: 1,
            axes,
            play_styles: splitTags(value("otome-edit-play-styles")),
            favorite_elements: splitTags(value("otome-edit-favorite-elements")),
            not_my_type: splitTags(value("otome-edit-not-my-type"))
        };
        showMessage("otome-form-message", "Saving…");
        const { error } = await bridge.write(
            "otome_update",
            { data: payload },
            () => db.from("otome_profile").upsert(payload, { onConflict: "id" })
        );
        if (error) {
            showMessage("otome-form-message", `保存失败：${error.message}`, true);
            return;
        }
        byId("otome-modal").dataset.dirty = "false";
        bridge.closeModal(byId("otome-modal"));
        await refreshAtSameScroll(loadProfile);
    });

    // Writings
    async function loadWritings() {
        if (!document.querySelector("[data-writing-list]") && !byId("home-writing-featured") && !byId("writing-page-list")) return;
        document.querySelectorAll("[data-writing-list]").forEach((list) => {
            list.replaceChildren(emptyState("Loading…"));
        });
        showMessage("home-writing-status", "Reading the latest pages…");
        showMessage("writing-page-status", "Reading the archive…");
        let data;
        let error;
        const gamesPromise = db.from("games").select("id,title").order("title");
        if (auth.role === "editor") {
            const result = await bridge.readForEditor("writing_list");
            data = (result.data || []).filter((item) => item.category !== "archive");
            error = result.error;
        } else {
            let query = db.from("writings")
                .select("*")
                .neq("category", "archive")
                .order("is_pinned", { ascending: false })
                .order("sort_order", { ascending: true, nullsFirst: false })
                .order("published_at", { ascending: false });
            if (!isAdmin()) query = query.eq("is_public", true);
            const result = await query;
            data = result.data;
            error = result.error;
        }
        if (error) {
            renderHomeArticleHero(null);
            document.querySelectorAll("[data-writing-list]").forEach((list) => {
                list.replaceChildren(emptyState(errorMessage(error)));
            });
            showMessage("home-writing-status", errorMessage(error), true);
            showMessage("writing-page-status", errorMessage(error), true);
            return;
        }
        const gamesResult = await gamesPromise;
        if (!gamesResult.error) state.games = gamesResult.data || [];
        state.writings = data || [];
        showMessage("home-writing-status", "");
        showMessage("writing-page-status", "");
        renderWritings();
        renderUpdatedDate();
    }

    function writingAction(label, action, id) {
        const button = create("button", "cms-mini-button", label);
        button.type = "button";
        button.dataset.writingAction = action;
        button.dataset.writingId = id;
        return button;
    }

    function writingPinAction(writing) {
        const button = writingAction(writing.is_pinned ? "ホームの固定を外す" : "ホームに固定", "pin", writing.id);
        button.disabled = !writing.is_pinned && !articles.isHomeWriting(writing);
        if (button.disabled) button.title = "公開済みのノートを固定できます";
        return button;
    }

    function writingDate(writing) {
        return formatCompactDate(writing.published_at || writing.created_at || writing.updated_at);
    }

    function relatedGameFor(writing) {
        if (!writing?.game_id) return null;
        return state.games.find((game) => String(game.id) === String(writing.game_id)) || null;
    }

    function relatedGameLink(writing, className = "writing-related-game") {
        const game = relatedGameFor(writing);
        if (!game) return null;
        const link = create("a", className, `ゲーム / ${game.title || "タイトル未設定"} →`);
        link.href = `game.html?id=${encodeURIComponent(game.id)}`;
        link.addEventListener("click", () => window.KioraNavigation?.capture({ label: writing.title }));
        return link;
    }

    function featuredWriting(items) {
        return items.find((item) => item.is_pinned) || items[0] || null;
    }

    function latestPublicWritings(items) {
        const now = Date.now();
        return items.filter((item) => articles.isHomeWriting(item, now))
            .sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at));
    }

    const defaultNoteCover = "assets/art/kiora-note-lake.jpg";

    function setWritingCover(image, cover, fallback) {
        const source = cover || fallback;
        if (!source || image.dataset.coverSource === source) return;
        image.dataset.coverSource = source;
        image.hidden = false;
        const onError = () => {
            if (fallback && image.getAttribute("src") !== fallback) {
                image.src = fallback;
                return;
            }
            image.onerror = null;
            image.hidden = true;
            image.parentElement?.classList.add("is-missing");
        };
        image.onload = () => image.parentElement?.classList.remove("is-missing");
        image.onerror = onError;
        if (image.getAttribute("src") !== source) image.src = source;
        else if (image.complete && !image.naturalWidth) onError();
    }

    function writingCoverLink(writing, featured = false) {
        const cover = safeUrl(writing.cover_url);
        if (!cover && !featured) return null;
        const link = create("a", "writing-directory-cover");
        link.href = readingHref(writing);
        link.setAttribute("aria-label", `${writing.title || "ノート"}を読む`);
        link.addEventListener("click", () => window.KioraNavigation?.capture({ label: "ノート" }));
        const image = create("img");
        image.alt = "";
        image.loading = featured ? "eager" : "lazy";
        link.append(image);
        setWritingCover(image, cover, featured ? defaultNoteCover : null);
        return link;
    }

    function updateWritingDirectory() {
        const url = new URL(window.location.href);
        if (state.writingFilter === "all") url.searchParams.delete("category");
        else url.searchParams.set("category", state.writingFilter);
        const query = writingSearch?.value.trim();
        if (query) url.searchParams.set("q", query);
        else url.searchParams.delete("q");
        history.replaceState(history.state, "", url);
        renderWritingMagazine();
    }

    if (writingSearch) {
        writingSearch.value = writingParams.get("q") || "";
        writingSearch.addEventListener("input", updateWritingDirectory);
        const tabs = Array.from(document.querySelectorAll("[data-writing-filter]"));
        tabs[0]?.parentElement.addEventListener("keydown", (event) => {
            const index = tabs.indexOf(document.activeElement);
            if (index < 0) return;
            const destination = {
                ArrowRight: (index + 1) % tabs.length,
                ArrowLeft: (index + tabs.length - 1) % tabs.length,
                Home: 0,
                End: tabs.length - 1
            }[event.key];
            if (destination === undefined) return;
            event.preventDefault();
            tabs[destination].click();
            tabs[destination].focus();
        });
    }

    function renderHomeWriting() {
        const featuredHost = byId("home-writing-featured");
        const recentHost = byId("home-writing-recent");
        if (!featuredHost || !recentHost) return;
        const cover = byId("home-writing-cover");
        const image = cover?.querySelector("img");
        featuredHost.replaceChildren();
        recentHost.replaceChildren();
        const items = latestPublicWritings(state.writings);
        const pinned = items.find((item) => item.is_pinned);
        renderHomeArticleHero(pinned);
        const featured = pinned || items[0];
        if (cover && image) {
            const coverUrl = safeUrl(featured?.cover_url);
            cover.href = featured ? readingHref(featured) : "writing.html";
            cover.setAttribute("aria-label", featured?.title || "ノート一覧");
            cover.onclick = () => window.KioraNavigation?.capture({ label: "ノート" });
            setWritingCover(image, coverUrl, defaultNoteCover);
        }
        if (!featured) {
            featuredHost.append(create("p", "home-journal-empty", "表示できるノートはまだありません。"));
            return;
        }

        featuredHost.append(homeWritingRow(featured));
        const recent = items.filter((item) => String(item.id) !== String(featured.id)).slice(0, 4);
        recentHost.append(...recent.map(homeWritingRow));
    }

    function renderHomeArticleHero(writing) {
        const hero = byId("home-article-hero");
        if (!hero) return;
        const image = byId("home-article-art");
        hero.hidden = !writing;
        if (!writing) {
            image.onload = image.onerror = null;
            image.removeAttribute("src");
            image.hidden = true;
            hero.classList.remove("has-image");
            delete image.dataset.sources;
            return;
        }

        byId("home-title").textContent = writing.title || "タイトル未設定";
        const link = byId("home-article-link");
        link.href = readingHref(writing);
        link.onclick = () => window.KioraNavigation?.capture({ label: "ノート" });
        const images = [...new Set([
            ...articles.writingBodyImages(writing.body),
            articles.safeUrl(writing.cover_url),
            articles.safeUrl(writing.reading_art_url)
        ].filter(Boolean))];
        const preferred = articles.safeUrl(writing.home_hero_image_url);
        const sources = images.includes(preferred) ? [preferred, ...images.filter((url) => url !== preferred)] : images;
        const key = JSON.stringify(sources);
        if (image.dataset.sources === key) return;
        image.dataset.sources = key;
        image.hidden = true;
        hero.classList.remove("has-image");
        image.onload = () => {
            image.hidden = false;
            hero.classList.add("has-image");
        };
        let index = 0;
        function nextImage() {
            const url = sources[index++];
            if (url) {
                if (image.getAttribute("src") === url) {
                    if (image.complete && image.naturalWidth) image.onload();
                    else if (image.complete) nextImage();
                } else {
                    image.src = url;
                }
            } else {
                image.removeAttribute("src");
            }
        }
        image.onerror = nextImage;
        nextImage();
    }

    function homeWritingRow(writing) {
        const row = create("article", "home-note-row");
        const link = create("a", "home-note-link");
        link.href = readingHref(writing);
        link.addEventListener("click", () => window.KioraNavigation?.capture({ label: "ノート" }));
        const date = create("time", "home-note-date", writingDate(writing));
        const dateValue = writing.published_at || writing.created_at || writing.updated_at;
        if (dateValue) date.dateTime = dateValue;
        const title = create("h3", "home-note-title", writing.title || "タイトル未設定");
        const arrow = create("span", "home-note-arrow", "→");
        arrow.setAttribute("aria-hidden", "true");
        link.append(date, title, arrow);
        row.append(link);
        const game = relatedGameLink(writing, "home-note-game");
        if (game) row.append(game);
        return row;
    }

    function renderWritingMagazine() {
        const featuredHost = byId("writing-page-featured");
        const list = byId("writing-page-list");
        if (!featuredHost || !list) return;
        document.querySelectorAll("[data-writing-filter]").forEach((button) => {
            const selected = button.dataset.writingFilter === state.writingFilter;
            button.setAttribute("aria-selected", String(selected));
            button.tabIndex = selected ? 0 : -1;
        });
        const all = state.writings.filter((item) => isAdmin() || item.is_public);
        const needle = writingSearch?.value.trim().normalize("NFKC").toLowerCase() || "";
        const items = all.filter((item) => {
            if (state.writingFilter !== "all" && item.category !== state.writingFilter) return false;
            return !needle || [item.title, item.subtitle, item.excerpt, ...(item.tags || [])]
                .join(" ").normalize("NFKC").toLowerCase().includes(needle);
        });
        const featured = needle ? null : featuredWriting(latestPublicWritings(items));
        featuredHost.replaceChildren();
        featuredHost.hidden = !featured && Boolean(items.length);
        list.replaceChildren();
        byId("writing-page-count").textContent = `${items.length} 篇`;

        const admin = byId("writing-page-admin");
        admin?.replaceChildren();
        if (admin && isAdmin()) {
            const write = create("button", "", "＋ 書く");
            write.type = "button";
            write.dataset.addWriting = state.writingFilter === "all" ? "essay" : state.writingFilter;
            admin.append(write);
        }

        if (!items.length) {
            featuredHost.append(create("p", "writing-magazine-empty", needle ? "検索条件に合うノートはありません。" : "この分類には、まだノートがありません。"));
            if (needle) {
                const clear = create("button", "cms-mini-button", "検索を解除");
                clear.type = "button";
                clear.addEventListener("click", () => {
                    writingSearch.value = "";
                    updateWritingDirectory();
                    writingSearch.focus();
                });
                featuredHost.append(clear);
            }
            return;
        }
        if (featured) {
            const featuredCopy = create("div", "writing-featured-copy");
            const coverLink = writingCoverLink(featured, true);
            if (coverLink) featuredHost.append(coverLink);
            featuredHost.append(featuredCopy);
            featuredCopy.append(create("p", "writing-featured-label", `${featured.is_pinned ? "固定したノート / " : ""}${categoryLabels[featured.category] || "ノート"}`));
            const featuredGame = relatedGameLink(featured);
            if (featuredGame) featuredCopy.append(featuredGame);
            const heading = create("h2");
            const title = create("a", "writing-directory-title", featured.title || "タイトル未設定");
            title.href = readingHref(featured);
            title.addEventListener("click", () => window.KioraNavigation?.capture({ label: "ノート" }));
            heading.append(title);
            featuredCopy.append(heading);
            if (!featured.is_public) featuredCopy.append(create("span", "writing-draft", "非公開"));
            if (featured.subtitle) featuredCopy.append(create("p", "writing-featured-subtitle", featured.subtitle));
            if (featured.excerpt) featuredCopy.append(create("p", "writing-featured-excerpt", featured.excerpt));
            const featuredFooter = create("div", "writing-featured-footer");
            const readLink = create("a", "writing-featured-read", "読む →");
            readLink.href = title.href;
            readLink.addEventListener("click", () => window.KioraNavigation?.capture({ label: "ノート" }));
            featuredFooter.append(create("time", "", writingDate(featured)), readLink);
            if (isAdmin()) {
                const actions = create("div", "writing-flow-admin");
                actions.append(writingAction("編集", "edit", featured.id), writingPinAction(featured));
                if (isOwner()) actions.append(writingAction("削除", "delete", featured.id));
                featuredFooter.append(actions);
            }
            featuredCopy.append(featuredFooter);
        }

        items.filter((item) => String(item.id) !== String(featured?.id)).forEach((writing) => {
            const row = create("article", "writing-flow-item");
            row.dataset.category = writing.category;
            const coverLink = writingCoverLink(writing);
            if (coverLink) {
                row.append(coverLink);
            } else {
                const thumbnail = create("span", "writing-flow-placeholder");
                thumbnail.setAttribute("aria-hidden", "true");
                row.append(thumbnail);
            }
            const copy = create("div", "writing-flow-copy");
            const heading = create("h3");
            const title = create("a", "writing-directory-title", writing.title || "タイトル未設定");
            title.href = readingHref(writing);
            title.addEventListener("click", () => window.KioraNavigation?.capture({ label: "ノート" }));
            heading.append(title);
            copy.append(heading);
            if (!writing.is_public) copy.append(create("span", "writing-draft", "非公開"));
            if (writing.subtitle) copy.append(create("p", "writing-flow-subtitle", writing.subtitle));
            if (writing.excerpt) copy.append(create("p", "writing-flow-excerpt", writing.excerpt));
            const relatedGame = relatedGameLink(writing);
            if (relatedGame) copy.append(relatedGame);
            if (writing.tags?.length) {
                const tags = create("div", "writing-flow-tags");
                writing.tags.forEach((tag) => tags.append(create("span", "", `#${tag}`)));
                copy.append(tags);
            }
            const meta = create("div", "writing-flow-meta");
            const info = create("div", "writing-flow-details");
            info.append(create("time", "", writingDate(writing)), create("span", "writing-flow-index", categoryLabels[writing.category] || "ノート"));
            meta.append(info);
            if (isAdmin()) {
                const actions = create("div", "writing-flow-admin");
                actions.append(writingAction("編集", "edit", writing.id), writingPinAction(writing));
                if (isOwner()) actions.append(writingAction("削除", "delete", writing.id));
                meta.append(actions);
            }
            row.append(copy, meta);
            list.append(row);
        });
    }

    function createWritingEntry(writing, archiveView = false) {
        const article = create("article", archiveView ? "writing-entry writing-archive-entry" : "writing-entry");
        if (!writing.is_public) article.classList.add("is-private");
        const coverUrl = safeUrl(writing.cover_url);
        if (coverUrl) {
            article.classList.add("has-cover");
            const image = create("img", "writing-entry-cover");
            image.src = coverUrl;
            image.alt = "";
            image.loading = "lazy";
            article.append(image);
        }

        const copy = create("div", "writing-entry-copy");
        const meta = create("div", "writing-entry-meta");
        const publishedDate = writing.published_at || writing.created_at;
        const time = create("time", "writing-date", formatDate(publishedDate));
        if (publishedDate) {
            time.dateTime = publishedDate;
            time.dataset.desktopDate = formatCompactDate(publishedDate);
        }
        meta.append(time);
        if (writing.is_pinned) meta.append(create("span", "writing-pin", "✦ 固定"));
        if (!writing.is_public && isAdmin()) meta.append(create("span", "writing-draft", "非公開"));
        copy.append(meta, create("h4", "", writing.title));
        const relatedGame = relatedGameLink(writing);
        if (relatedGame) copy.insertBefore(relatedGame, copy.querySelector("h4"));
        if (writing.subtitle) copy.append(create("p", "writing-entry-subtitle", writing.subtitle));
        if (writing.excerpt) copy.append(create("p", "writing-entry-excerpt", writing.excerpt));

        const tags = create("div", "writing-entry-tags");
        (writing.tags || []).forEach((tag) => tags.append(create("span", "", `# ${tag}`)));
        if (tags.childElementCount) copy.append(tags);

        const footer = create("div", "writing-entry-footer");
        const read = writingAction("読む →", "read", writing.id);
        read.className = "writing-read-button";
        footer.append(read);
        if (isAdmin()) {
            const actions = create("div", "writing-admin-actions");
            actions.append(writingAction("編集", "edit", writing.id), writingPinAction(writing));
            if (isOwner()) actions.append(writingAction("削除", "delete", writing.id));
            footer.append(actions);
        }
        copy.append(footer);
        article.append(copy);
        return article;
    }

    function renderWritings() {
        document.querySelectorAll("[data-writing-list]").forEach((container) => {
            const category = container.dataset.writingList;
            const writings = state.writings.filter((item) => item.category === category && (isAdmin() || item.is_public));
            container.replaceChildren();
            const viewAll = document.querySelector(`[data-view-writing-category="${category}"]`);
            if (viewAll) {
                viewAll.classList.toggle("has-stories", writings.length > 0);
                viewAll.textContent = `すべて見る / ${writings.length} 篇 →`;
            }
            if (!writings.length) {
                container.append(emptyState(isAdmin() ? "这个分区还没有文章。" : "文字正在慢慢抵达这里。"));
                return;
            }
            writings.forEach((writing) => {
                container.append(createWritingEntry(writing));
            });
        });
        renderHomeWriting();
        renderWritingMagazine();
    }

    function openWritingArchive(category) {
        const meta = categoryMeta[category];
        if (!meta) return;

        byId("writing-archive-index").textContent = meta.index;
        byId("writing-archive-title").textContent = categoryLabels[category];
        byId("writing-archive-description").textContent = "";
        const years = byId("writing-archive-years");
        years.replaceChildren();

        const writings = state.writings
            .filter((item) => item.category === category && (isAdmin() || item.is_public))
            .sort((a, b) => new Date(b.published_at || b.created_at || 0) - new Date(a.published_at || a.created_at || 0));

        if (!writings.length) {
            years.append(emptyState("文字正在慢慢抵达这里。"));
        } else {
            const groups = new Map();
            writings.forEach((writing) => {
                const year = formatYear(writing.published_at || writing.created_at);
                if (!groups.has(year)) groups.set(year, []);
                groups.get(year).push(writing);
            });
            groups.forEach((items, year) => {
                const group = create("section", "writing-archive-year");
                const heading = create("div", "writing-archive-year-heading");
                heading.append(create("h4", "", year), create("span", "", `${items.length} 篇`));
                const list = create("div", "writing-archive-list");
                items.forEach((writing) => list.append(createWritingEntry(writing, true)));
                group.append(heading, list);
                years.append(group);
            });
        }

        byId("writing-archive-modal").dataset.category = category;
        bridge.openModal(byId("writing-archive-modal"));
    }

    function findWriting(id) {
        return state.writings.find((item) => String(item.id) === String(id));
    }

    async function deleteWriting(writing) {
        if (!isOwner() || !writing?.id) return;
        if (!await window.KioraUi.confirm(`「${writing.title || "タイトル未設定"}」を削除しますか？`, { accept: "削除する", danger: true })) return;
        const { error } = await db.from("writings").delete().eq("id", writing.id);
        if (error) window.KioraUi.notify("ノートを削除できませんでした。もう一度お試しください。");
        else await refreshAtSameScroll(loadWritings);
    }

    function openWritingEditor(category, writing = null) {
        if (!isAdmin()) return;
        const query = writing?.id
            ? `id=${encodeURIComponent(writing.id)}`
            : `type=${encodeURIComponent(category || "essay")}`;
        if (window.KioraNavigation) window.KioraNavigation.navigate(`write.html?${query}`, { label: "Writing" });
        else window.location.assign(`write.html?${query}`);
    }

    function readingHref(writing) {
        const target = new URL("read.html", window.location.href);
        target.searchParams.set("id", String(writing.id));
        target.searchParams.set("from", writing.category || "");
        if (writing.game_id) target.searchParams.set("gameId", String(writing.game_id));
        return `${target.pathname.split("/").pop()}${target.search}`;
    }

    function openReading(writing) {
        const href = readingHref(writing);
        if (window.KioraNavigation) window.KioraNavigation.navigate(href, { label: "Writing" });
        else window.location.assign(href);
    }

    document.addEventListener("click", async (event) => {
        const filter = event.target.closest("[data-writing-filter]");
        if (filter) {
            state.writingFilter = filter.dataset.writingFilter || "all";
            updateWritingDirectory();
            return;
        }
        if (event.target.closest("[data-edit-currently-playing]")) {
            if (!isAdmin()) return;
            if (window.KioraNavigation) window.KioraNavigation.navigate("currently-playing.html", { label: "About" });
            else window.location.assign("currently-playing.html");
            return;
        }

        if (event.target.closest("[data-edit-export-profile]")) {
            if (!isOwner()) return;
            if (window.KioraNavigation) window.KioraNavigation.navigate("export-profile.html", { label: "About" });
            else window.location.assign("export-profile.html");
            return;
        }

        if (event.target.closest("[data-export-profile-open]")) {
            if (!isOwner()) return;
            showMessage("profile-export-message", "");
            bridge.openModal(byId("profile-export-modal"));
            showProfileExportPreview();
            return;
        }

        const exportAction = event.target.closest("[data-profile-export]");
        if (exportAction) return exportProfile(exportAction.dataset.profileExport);

        const viewCategory = event.target.closest("[data-view-writing-category]");
        if (viewCategory) return openWritingArchive(viewCategory.dataset.viewWritingCategory);

        const profileEdit = event.target.closest("[data-edit-profile]");
        if (profileEdit) return openProfileEditor();

        const addItem = event.target.closest("[data-add-item]");
        if (addItem) return openItemEditor(addItem.dataset.addItem);

        const editItem = event.target.closest("[data-edit-item]");
        if (editItem) {
            const item = itemsFor(editItem.dataset.editItem)
                .find((entry) => String(entry.id) === editItem.dataset.itemId);
            return openItemEditor(editItem.dataset.editItem, item);
        }

        if (event.target.closest("[data-edit-otome]")) return openOtomeEditor();

        const addWriting = event.target.closest("[data-add-writing]");
        if (addWriting) return openWritingEditor(addWriting.dataset.addWriting);

        const action = event.target.closest("[data-writing-action]");
        if (!action) return;
        const writing = findWriting(action.dataset.writingId);
        if (!writing) return;
        const archiveModal = byId("writing-archive-modal");
        if (archiveModal?.classList.contains("active")) bridge.closeModal(archiveModal);
        if (action.dataset.writingAction === "read") {
            return openReading(writing);
        }
        if (action.dataset.writingAction === "edit") return openWritingEditor(writing.category, writing);
        if (action.dataset.writingAction === "delete" && isOwner()) return deleteWriting(writing);
        if (action.dataset.writingAction === "pin" && isAdmin()) {
            if (action.disabled || (!writing.is_pinned && !articles.isHomeWriting(writing))) return;
            action.disabled = true;
            try {
                const is_pinned = !writing.is_pinned;
                const { error } = await bridge.write("writing_pin", { id: writing.id, is_pinned },
                    () => db.rpc("save_writing", { p_id: writing.id, p_changes: { is_pinned } }).single());
                if (error) throw error;
                await refreshAtSameScroll(loadWritings);
            } catch (_) {
                window.KioraUi.notify("ホームの固定表示を変更できませんでした。");
            } finally {
                action.disabled = false;
            }
        }
    });

    window.addEventListener("yuri:authchange", () => {
        updateAdminControls();
        loadWritings();
    });

    updateAdminControls();
    if (byId("note-page-media-button")) {
        window.KioraPageMedia.mount({ db, button: byId("note-page-media-button"), image: byId("note-page-header-image") });
    }
    Promise.all([loadProfile(), loadWritings()]).then(() => {
        window.KioraNavigation?.restore();
    });
})();
