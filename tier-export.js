(function () {
    "use strict";

    const PAGE_WIDTH = 1280;
    const PADDING = 54;
    const CARD_WIDTH = 153;
    const COVER_WIDTH = 112;
    const COVER_HEIGHT = 148;
    const COLUMNS = 6;
    const COLORS = ["#92bddf", "#ecb6c4", "#f5cc94", "#b0aedc", "#addcd5"];
    const theme = getComputedStyle(document.documentElement);
    const FONT = theme.getPropertyValue("--font-body").trim() || "sans-serif";
    const TITLE_FONT = theme.getPropertyValue("--font-editorial").trim() || "serif";
    const japanese = theme.getPropertyValue("--font-cjk-ja").trim();
    const chinese = theme.getPropertyValue("--font-cjk-zh").trim();

    function localizedFont(value, font) {
        return japanese && chinese && window.KioraText?.isChinese(value)
            ? font.replace(japanese, chinese)
            : font;
    }

    function sorted(rows) {
        return [...rows].sort((a, b) => (a.sort_order ?? 999999) - (b.sort_order ?? 999999) || String(a.id).localeCompare(String(b.id)));
    }

    function layout(board, sections, items, games, showNames) {
        const gameMap = new Map(games.map((game) => [String(game.id), game]));
        const ordered = sorted(sections).map((section) => ({
            section,
            games: sorted(items.filter((item) => String(item.section_id) === String(section.id)))
                .map((item) => gameMap.get(String(item.game_id))).filter(Boolean)
        }));
        const gameCount = ordered.reduce((total, row) => total + row.games.length, 0);
        if (!board || !gameCount) return { rows: ordered, gameCount: 0, height: 0 };
        const measure = document.createElement("canvas").getContext("2d");
        const linesFor = (value, width, font) => {
            measure.font = localizedFont(value, font);
            return wrapText(measure, value, width);
        };
        const title = linesFor(board.title || "タイトル未設定", 920, `600 43px ${TITLE_FONT}`);
        const description = linesFor(board.description, 920, `16px ${FONT}`);
        const headerHeight = 140 + title.length * 56 + description.length * 24;
        ordered.forEach((row) => {
            row.title = linesFor(row.section.title || "名前のない段", 178, `600 24px ${TITLE_FONT}`);
            row.description = linesFor(row.section.description, 178, `13px ${FONT}`);
            row.cards = row.games.map((game) => ({
                game,
                title: showNames ? linesFor(game.title || "タイトル未設定", COVER_WIDTH, `13px ${FONT}`) : []
            }));
            let offset = 20;
            for (let index = 0; index < row.cards.length; index += COLUMNS) {
                const band = row.cards.slice(index, index + COLUMNS);
                for (const card of band) card.offset = offset;
                offset += COVER_HEIGHT + 19 + Math.max(...band.map((card) => card.title.length)) * 18;
            }
            row.height = Math.max(152, offset + 4, 89 + row.title.length * 33 + row.description.length * 19);
        });
        return {
            rows: ordered,
            gameCount,
            title,
            description,
            headerHeight,
            height: headerHeight + ordered.reduce((total, row) => total + row.height + 10, 0) + 78
        };
    }

    function loadImage(url) {
        return new Promise((resolve) => {
            if (!url) return resolve(null);
            const image = new Image();
            let settled = false;
            const complete = (result) => {
                if (settled) return;
                settled = true;
                clearTimeout(timeout);
                resolve(result);
            };
            const timeout = setTimeout(() => complete(null), 8000);
            image.crossOrigin = "anonymous";
            image.onload = () => complete(image);
            image.onerror = () => complete(null);
            image.src = url;
        });
    }

    function roundRect(ctx, x, y, width, height, radius) {
        const r = Math.min(radius, width / 2, height / 2);
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + width, y, x + width, y + height, r);
        ctx.arcTo(x + width, y + height, x, y + height, r);
        ctx.arcTo(x, y + height, x, y, r);
        ctx.arcTo(x, y, x + width, y, r);
        ctx.closePath();
    }

    function wrapText(ctx, value, maxWidth) {
        const lines = [];
        let line = "";
        const text = String(value || "").trim();
        const letters = typeof Intl.Segmenter === "function"
            ? Array.from(new Intl.Segmenter("ja").segment(text), ({ segment }) => segment)
            : Array.from(text);
        for (const letter of letters) {
            if (line && ctx.measureText(line + letter).width > maxWidth) {
                lines.push(line.trimEnd());
                line = "";
            }
            if (line || letter.trim()) line += letter;
        }
        if (line) lines.push(line.trimEnd());
        return lines;
    }

    function drawLines(ctx, lines, x, y, spacing) {
        lines.forEach((line, index) => ctx.fillText(line, x, y + index * spacing));
    }

    function drawCover(ctx, game, image, x, y, showNames) {
        ctx.save();
        roundRect(ctx, x, y, COVER_WIDTH, COVER_HEIGHT, 7);
        ctx.clip();
        ctx.fillStyle = "#f1e9f2";
        ctx.fillRect(x, y, COVER_WIDTH, COVER_HEIGHT);
        if (image?.naturalWidth && image?.naturalHeight) {
            const scale = Math.max(COVER_WIDTH / image.naturalWidth, COVER_HEIGHT / image.naturalHeight);
            const sourceWidth = COVER_WIDTH / scale;
            const sourceHeight = COVER_HEIGHT / scale;
            ctx.drawImage(image, (image.naturalWidth - sourceWidth) / 2, (image.naturalHeight - sourceHeight) / 2, sourceWidth, sourceHeight, x, y, COVER_WIDTH, COVER_HEIGHT);
        } else {
            ctx.fillStyle = "#a687af";
            ctx.font = `600 23px ${FONT}`;
            ctx.textAlign = "center";
            ctx.fillText("✦", x + COVER_WIDTH / 2, y + (showNames ? 79 : 31));
            if (!showNames) {
                ctx.fillStyle = "#78687c";
                ctx.font = localizedFont(game.title, `12px ${FONT}`);
                const lines = wrapText(ctx, game.title || "タイトル未設定", COVER_WIDTH - 14);
                drawLines(ctx, lines.slice(0, 7), x + COVER_WIDTH / 2, y + 54, 13);
            }
        }
        ctx.restore();
        ctx.strokeStyle = "#ded6e2";
        ctx.lineWidth = 1;
        roundRect(ctx, x + .5, y + .5, COVER_WIDTH - 1, COVER_HEIGHT - 1, 7);
        ctx.stroke();
    }

    async function render({ board, sections = [], items = [], games = [], showNames = true, pixelRatio = 1, safeUrl = (value) => value }) {
        if (document.fonts) {
            await Promise.allSettled([
                document.fonts.load('16px "Kiora Latin"', "Kiora"),
                document.fonts.load('16px "Kiora Japanese"', "順位表"),
                document.fonts.load('16px "Kiora Chinese"', "中文")
            ]);
        }
        const plan = layout(board, sections, items, games, showNames);
        if (!plan.gameCount) return { canvas: null, gameCount: 0, missingCovers: 0 };
        const ratio = Math.max(1, Math.min(2, Number(pixelRatio) || 1));
        const canvas = document.createElement("canvas");
        canvas.width = Math.ceil(PAGE_WIDTH * ratio);
        canvas.height = Math.ceil(plan.height * ratio);
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("画像の描画を開始できませんでした。");
        ctx.scale(ratio, ratio);

        const uniqueGames = [...new Map(plan.rows.flatMap((row) => row.games).map((game) => [String(game.id), game])).values()];
        const loaded = await Promise.all(uniqueGames.map(async (game) => [String(game.id), await loadImage(safeUrl(game.cover_url))]));
        const images = new Map(loaded);
        const missingCovers = loaded.filter(([, image]) => !image).length;

        ctx.fillStyle = "#fbfafc";
        ctx.fillRect(0, 0, PAGE_WIDTH, plan.height);
        const wash = ctx.createLinearGradient(0, 0, PAGE_WIDTH, 190);
        wash.addColorStop(0, "#edf6fd");
        wash.addColorStop(.62, "#efebfa");
        wash.addColorStop(1, "#fff3dd");
        ctx.fillStyle = wash;
        ctx.fillRect(0, 0, PAGE_WIDTH, plan.headerHeight - 22);
        ctx.fillStyle = "#e9a98d";
        ctx.fillRect(PADDING, 30, 3, 24);
        ctx.fillStyle = "#526680";
        ctx.font = `700 15px ${FONT}`;
        ctx.fillText("Kiora / ゲームの順位表", PADDING + 15, 48);
        ctx.fillStyle = "#223653";
        ctx.font = localizedFont(board.title, `600 43px ${TITLE_FONT}`);
        drawLines(ctx, plan.title, PADDING, 112, 56);
        ctx.fillStyle = "#526680";
        ctx.font = localizedFont(board.description, `16px ${FONT}`);
        drawLines(ctx, plan.description, PADDING, 86 + plan.title.length * 56, 24);
        ctx.textAlign = "right";
        ctx.fillStyle = "#526680";
        ctx.font = `700 16px ${FONT}`;
        ctx.fillText(`${plan.gameCount} 作品`, PAGE_WIDTH - PADDING, 104);
        ctx.textAlign = "left";
        ctx.fillStyle = "#c4cede";
        ctx.fillRect(PADDING, plan.headerHeight - 22, PAGE_WIDTH - PADDING * 2, 1);

        let y = plan.headerHeight;
        plan.rows.forEach((row, index) => {
            const accent = COLORS[index % COLORS.length];
            ctx.fillStyle = index % 2 ? "#f6f1fa" : "#edf6fd";
            ctx.fillRect(PADDING, y, PAGE_WIDTH - PADDING * 2, row.height);
            ctx.fillStyle = accent;
            roundRect(ctx, PADDING, y, 7, row.height, 3);
            ctx.fill();
            ctx.fillStyle = "#526680";
            ctx.font = `700 13px ${FONT}`;
            ctx.fillText(`段 ${String(index + 1).padStart(2, "0")}`, PADDING + 25, y + 36);
            ctx.fillStyle = "#223653";
            ctx.font = localizedFont(row.section.title, `600 24px ${TITLE_FONT}`);
            drawLines(ctx, row.title, PADDING + 25, y + 73, 33);
            ctx.fillStyle = "#526680";
            ctx.font = localizedFont(row.section.description, `13px ${FONT}`);
            drawLines(ctx, row.description, PADDING + 25, y + 67 + row.title.length * 33, 19);
            if (!row.games.length) {
                ctx.fillStyle = "#526680";
                ctx.font = `13px ${FONT}`;
                ctx.fillText("まだ作品がありません", 310, y + 75);
            }
            row.cards.forEach(({ game, title, offset }, gameIndex) => {
                const x = 300 + (gameIndex % COLUMNS) * CARD_WIDTH;
                const cardY = y + offset;
                drawCover(ctx, game, images.get(String(game.id)), x, cardY, showNames);
                if (showNames) {
                    ctx.fillStyle = "#223653";
                    ctx.font = localizedFont(game.title, `13px ${FONT}`);
                    drawLines(ctx, title, x, cardY + COVER_HEIGHT + 17, 18);
                }
            });
            y += row.height + 10;
        });

        ctx.strokeStyle = "#e6dce6";
        ctx.beginPath();
        ctx.moveTo(PADDING, plan.height - 65);
        ctx.lineTo(PAGE_WIDTH - PADDING, plan.height - 65);
        ctx.stroke();
        ctx.fillStyle = "#746b7c";
        ctx.font = `13px ${FONT}`;
        ctx.fillText("Kiora · ゲームの記録", PADDING, plan.height - 37);
        ctx.textAlign = "right";
        ctx.fillText(new Date().toLocaleDateString("ja-JP").replaceAll("/", "."), PAGE_WIDTH - PADDING, plan.height - 37);
        return { canvas, gameCount: plan.gameCount, missingCovers };
    }

    window.KioraTierExport = { render, layout };
})();
