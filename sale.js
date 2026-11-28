(async function () {

    "use strict";


    const common =
        window.yuriArticles;


    if (!common) {
        console.error(
            "yuriArticles is unavailable."
        );
        return;
    }


    const db =
        common.getClient();


    const auth =
        window.KioraAuth;


    const $ =
        (selector, root = document) =>
            root.querySelector(selector);


    const esc =
        (value) =>
            common.escapeHtml(
                String(value ?? "")
            );


    const state = {

        games: [],

        prices: [],

        forecasts: [],

        wallets: [],

        calendarDate:
            new Date()

    };



    /* ==========================================
       HELPERS
    ========================================== */


    function setStatus(
        message = "",
        error = false
    ) {

        const node =
            $("#sale-status");

        if (!node) {
            return;
        }


        node.textContent =
            message;


        node.hidden =
            !message;


        node.style.color =
            error
                ? "#95616b"
                : "";

    }



    function gameTitle(
        game
    ) {

        return (
            game?.title ||
            game?.name ||
            game?.game_title ||
            game?.jp_title ||
            game?.cn_title ||
            `GAME #${game?.id ?? "?"}`
        );

    }



    function gameById(
        id
    ) {

        return state.games.find(
            (game) =>
                Number(game.id) ===
                Number(id)
        );

    }



    function currencySymbol(
        currency
    ) {

        if (
            currency === "HKD"
        ) {
            return "HK$";
        }


        if (
            currency === "JPY"
        ) {
            return "¥";
        }


        return "";

    }



    function formatMoney(
        value,
        currency
    ) {

        if (
            value === null ||
            value === undefined ||
            value === ""
        ) {
            return "—";
        }


        const number =
            Number(value);


        if (
            !Number.isFinite(number)
        ) {
            return "—";
        }


        if (
            currency === "JPY"
        ) {

            return (
                "¥" +
                Math.round(number)
                    .toLocaleString(
                        "ja-JP"
                    )
            );

        }


        return (
            "HK$" +
            number.toLocaleString(
                "en-HK",
                {
                    maximumFractionDigits:
                        2
                }
            )
        );

    }



    function dateOnly(
        value
    ) {

        if (!value) {
            return "";
        }


        return String(value)
            .slice(0, 10);

    }



    function todayString() {

        const date =
            new Date();


        return (
            date.getFullYear() +
            "-" +
            String(
                date.getMonth() + 1
            ).padStart(2, "0") +
            "-" +
            String(
                date.getDate()
            ).padStart(2, "0")
        );

    }



    function isLiveSale(
        item
    ) {

        const today =
            todayString();


        const start =
            dateOnly(
                item.sale_starts_at
            );


        const end =
            dateOnly(
                item.sale_ends_at
            );


        if (
            start &&
            start > today
        ) {
            return false;
        }


        if (
            end &&
            end < today
        ) {
            return false;
        }


        return true;

    }



    function currentSales() {

        /*
         * 一个游戏可能留下很多历史记录。
         *
         * 首页只取每个 game + region
         * 最新的一条。
         */

        const newest =
            new Map();


        const sorted =
            [...state.prices]
                .sort(
                    (a, b) =>
                        String(
                            b.observed_at ||
                            b.created_at ||
                            ""
                        )
                        .localeCompare(
                            String(
                                a.observed_at ||
                                a.created_at ||
                                ""
                            )
                        )
                );


        for (
            const item of sorted
        ) {

            const key =
                `${item.game_id}:${item.region}`;


            if (
                newest.has(key)
            ) {
                continue;
            }


            newest.set(
                key,
                item
            );

        }


        return Array
            .from(
                newest.values()
            )
            .filter(
                isLiveSale
            );

    }



    function upcomingForecasts() {

        const today =
            todayString();


        return state.forecasts
            .filter(
                (item) =>
                    !item.predicted_start ||
                    item.predicted_start >=
                        today
            )
            .sort(
                (a, b) =>
                    String(
                        a.predicted_start ||
                        ""
                    )
                    .localeCompare(
                        String(
                            b.predicted_start ||
                            ""
                        )
                    )
            );

    }



    /* ==========================================
       LOAD
    ========================================== */


    async function loadData() {

        setStatus(
            "Reading sale constellation…"
        );


        try {

            if (auth) {

                await auth.initialize(
                    db
                );

            }


            const [
                gamesResult,
                priceResult,
                forecastResult
            ] =
                await Promise.all([

                    db
                        .from(
                            "games"
                        )
                        .select("*")
                        .limit(1000),

                    db
                        .from(
                            "game_price_history"
                        )
                        .select("*")
                        .order(
                            "observed_at",
                            {
                                ascending:
                                    false
                            }
                        )
                        .limit(2000),

                    db
                        .from(
                            "game_sale_forecasts"
                        )
                        .select("*")
                        .order(
                            "predicted_start",
                            {
                                ascending:
                                    true
                            }
                        )
                        .limit(1000)

                ]);


            if (
                gamesResult.error
            ) {
                throw gamesResult.error;
            }


            if (
                priceResult.error
            ) {
                throw priceResult.error;
            }


            if (
                forecastResult.error
            ) {
                throw forecastResult.error;
            }


            state.games =
                gamesResult.data ||
                [];


            state.prices =
                priceResult.data ||
                [];


            state.forecasts =
                forecastResult.data ||
                [];


            /*
             * 钱包不是公开信息。
             *
             * OWNER 登录时再读取。
             */

            if (
                auth?.role ===
                "owner"
            ) {

                const walletResult =
                    await db
                        .from(
                            "game_sale_wallets"
                        )
                        .select("*");


                if (
                    !walletResult.error
                ) {

                    state.wallets =
                        walletResult.data ||
                        [];

                }

            }


            setStatus("");

            renderAll();

        } catch (
            error
        ) {

            console.error(
                error
            );


            setStatus(
                `セール情報を読み込めません：${
                    error?.message ||
                    error
                }`,
                true
            );

        }

    }



    /* ==========================================
       SUMMARY
    ========================================== */


    function renderSummary() {

        const live =
            currentSales();


        const forecasts =
            upcomingForecasts();


        $("#sale-game-count")
            .textContent =
            state.games.length;


        $("#sale-live-count")
            .textContent =
            live.length;


        $("#sale-forecast-count")
            .textContent =
            forecasts.length;

    }



    /* ==========================================
       REGION
    ========================================== */


    function renderRegion(
        region
    ) {

        const lower =
            region.toLowerCase();


        const live =
            currentSales()
                .filter(
                    (item) =>
                        item.region ===
                        region
                );


        const forecasts =
            upcomingForecasts()
                .filter(
                    (item) =>
                        item.region ===
                        region
                );


        $(
            `#sale-${lower}-live`
        ).textContent =
            live.length;


        $(
            `#sale-${lower}-forecast`
        ).textContent =
            forecasts.length;



        const wallet =
            state.wallets.find(
                (item) =>
                    item.region ===
                    region
            );


        const balanceNode =
            $(
                `#sale-${lower}-balance`
            );


        if (wallet) {

            balanceNode.textContent =
                formatMoney(
                    wallet.balance,
                    wallet.currency
                );

        } else {

            balanceNode.textContent =
                auth?.role ===
                "owner"
                    ? "0"
                    : "PRIVATE";

        }



        const preview =
            $(
                `#sale-${lower}-preview`
            );


        /*
         * 优先显示真实折扣。
         */

        if (
            live.length
        ) {

            preview.innerHTML =
                live
                    .slice(0, 4)
                    .map(
                        (item) => {

                            const game =
                                gameById(
                                    item.game_id
                                );


                            return `
                                <div
                                    class="sale-preview-item"
                                >
                                    <span>
                                        ${esc(
                                            gameTitle(
                                                game
                                            )
                                        )}
                                    </span>

                                    <strong>
                                        ${
                                            item.discount_percent
                                                ? `-${esc(
                                                      item.discount_percent
                                                  )}% · `
                                                : ""
                                        }

                                        ${esc(
                                            formatMoney(
                                                item.sale_price,
                                                item.currency
                                            )
                                        )}
                                    </strong>
                                </div>
                            `;

                        }
                    )
                    .join("");

            return;

        }



        /*
         * 没有实时折扣时显示预测。
         */

        if (
            forecasts.length
        ) {

            preview.innerHTML =
                forecasts
                    .slice(0, 4)
                    .map(
                        (item) => {

                            const game =
                                gameById(
                                    item.game_id
                                );


                            return `
                                <div
                                    class="sale-preview-item"
                                >
                                    <span>
                                        ${esc(
                                            gameTitle(
                                                game
                                            )
                                        )}
                                    </span>

                                    <strong>
                                        FORECAST ·
                                        ${esc(
                                            item.predicted_start ||
                                            "—"
                                        )}
                                    </strong>
                                </div>
                            `;

                        }
                    )
                    .join("");

            return;

        }



        preview.innerHTML = `
            <p
                class="sale-preview-empty"
            >
                No sale data yet.<br>
                等第一次价格记录进入之后，
                这里会自动出现。
            </p>
        `;

    }



    /* ==========================================
       CALENDAR
    ========================================== */


    const calendarLabel = new Intl.DateTimeFormat("ja-JP", { year: "numeric", month: "long" });
    const dayLabel = new Intl.DateTimeFormat("ja-JP", { month: "long", day: "numeric", weekday: "short" });
    let selectedDate = "";

    function calendarEvents() {
        const observed = new Set();
        const confirmed = state.prices.filter((row) => {
            if (!row.sale_starts_at) return false;
            const key = [row.region, row.game_id, dateOnly(row.sale_starts_at), dateOnly(row.sale_ends_at)].join("|");
            if (observed.has(key)) return false;
            observed.add(key);
            return true;
        }).map((row) => ({
            start: dateOnly(row.sale_starts_at),
            end: dateOnly(row.sale_ends_at || row.sale_starts_at),
            kind: "live",
            region: row.region,
            title: gameTitle(gameById(row.game_id)),
            text: [
                row.sale_price == null ? "" : formatMoney(row.sale_price, row.currency || (row.region === "JP" ? "JPY" : "HKD")),
                row.discount_percent ? `−${row.discount_percent}%` : ""
            ].filter(Boolean).join(" · ")
        }));
        const forecasts = state.forecasts.filter((row) => row.predicted_start).map((row) => ({
            start: dateOnly(row.predicted_start),
            end: dateOnly(row.predicted_end || row.predicted_start),
            kind: "forecast",
            region: row.region,
            title: gameTitle(gameById(row.game_id)),
            text: row.predicted_discount_percent ? `約 ${row.predicted_discount_percent}% OFF` : ""
        }));
        return [...confirmed, ...forecasts];
    }

    function eventsOn(events, date) {
        return events.filter((event) => event.start <= date && date <= event.end);
    }

    function showCalendarDay(date, events) {
        selectedDate = date;
        const [year, month, day] = date.split("-").map(Number);
        $("#sale-day-heading").textContent = dayLabel.format(new Date(year, month - 1, day));
        $("#sale-day-count").textContent = `${events.length} 件`;
        $("#sale-day-events").innerHTML = events.length ? events.map((event) => {
            const period = event.start === event.end ? event.start : `${event.start} 〜 ${event.end}`;
            const regionHref = event.region === "HK" ? "sale-hk.html" : "sale-jp.html";
            return `<li class="${event.kind}">
                <span class="sale-kind">${event.kind === "forecast" ? "予測" : "確定"}</span>
                <div><strong>${esc(event.title)}</strong>
                <span class="sale-period">${esc(period)}${event.text ? ` · ${esc(event.text)}` : ""}</span></div>
                <a href="${regionHref}" aria-label="${esc(event.region)} のセールへ">${esc(event.region)} ↗</a>
            </li>`;
        }).join("") : '<li class="sale-day-empty">この日のセールはありません。</li>';
        $("#sale-calendar").querySelectorAll("[data-date]").forEach((cell) => {
            cell.setAttribute("aria-pressed", String(cell.dataset.date === date));
        });
    }

    function renderCalendar() {
        const root = $("#sale-calendar");
        if (!root) return;
        const year = state.calendarDate.getFullYear();
        const month = state.calendarDate.getMonth();
        const first = new Date(year, month, 1);
        const leading = (first.getDay() + 6) % 7;
        const days = new Date(year, month + 1, 0).getDate();
        const prefix = `${year}-${String(month + 1).padStart(2, "0")}-`;
        const today = todayString();
        const events = calendarEvents();
        const emptyCell = '<span class="sale-day is-empty" aria-hidden="true"></span>';
        const cells = Array(leading).fill(emptyCell);
        const daysWithEvents = [];
        $("#sale-calendar-title").textContent = calendarLabel.format(first);

        for (let day = 1; day <= days; day++) {
            const date = prefix + String(day).padStart(2, "0");
            const dayEvents = eventsOn(events, date);
            if (dayEvents.length) daysWithEvents.push(date);
            const confirmed = dayEvents.some((event) => event.kind === "live");
            const forecast = dayEvents.some((event) => event.kind === "forecast");
            const label = `${dayLabel.format(new Date(year, month, day))}、${dayEvents.length}件`;
            cells.push(`<button type="button" class="sale-day ${date === today ? "is-today" : ""}" data-date="${date}" aria-label="${label}" aria-pressed="false" aria-controls="sale-calendar-day-detail" ${date === today ? 'aria-current="date"' : ""}>
                <span class="sale-day-number">${day}</span>
                <span class="sale-day-markers" aria-hidden="true">${confirmed ? '<i class="live"></i>' : ""}${forecast ? '<i class="forecast"></i>' : ""}</span>
                ${dayEvents.length ? `<span class="sale-day-count">${dayEvents.length}件</span>` : ""}
                ${dayEvents.slice(0, 2).map((event) =>
                    `<span class="sale-calendar-event ${event.kind}">${esc(event.region)} · ${esc(event.title)}</span>`
                ).join("")}
            </button>`);
        }
        while (cells.length % 7) cells.push(emptyCell);

        root.innerHTML = cells.join("");
        const date = selectedDate.startsWith(prefix) ? selectedDate
            : today.startsWith(prefix) ? today : (daysWithEvents[0] || prefix + "01");
        showCalendarDay(date, eventsOn(events, date));
        root.onclick = (event) => {
            const button = event.target.closest("[data-date]");
            if (!button) return;
            showCalendarDay(button.dataset.date, eventsOn(events, button.dataset.date));
            if (matchMedia("(max-width: 640px)").matches) {
                const detail = $("#sale-calendar-day-detail");
                detail.focus({ preventScroll: true });
                detail.scrollIntoView({ block: "nearest" });
            }
        };
    }

    /* ==========================================
       EVENTS
    ========================================== */


    $("#sale-prev-month")
        ?.addEventListener(
            "click",
            () => {

                state.calendarDate =
                    new Date(
                        state.calendarDate
                            .getFullYear(),

                        state.calendarDate
                            .getMonth() -
                            1,

                        1
                    );


                renderCalendar();

            }
        );


    $("#sale-next-month")
        ?.addEventListener(
            "click",
            () => {

                state.calendarDate =
                    new Date(
                        state.calendarDate
                            .getFullYear(),

                        state.calendarDate
                            .getMonth() +
                            1,

                        1
                    );


                renderCalendar();

            }
        );


    $("#sale-today")
        ?.addEventListener(
            "click",
            () => {

                state.calendarDate =
                    new Date();


                renderCalendar();

            }
        );



    /* ==========================================
       RENDER
    ========================================== */


    function renderAll() {

        renderSummary();

        renderRegion(
            "HK"
        );

        renderRegion(
            "JP"
        );

        renderCalendar();

    }



    /* ==========================================
       START
    ========================================== */


    await loadData();


})();
