(function () {
    "use strict";

    /* Interface-only localization. Values, article bodies, game/character names
       and other owner-authored content are intentionally excluded. */
    const textMap = new Map(Object.entries({
        "HOME": "ホーム",
        "ABOUT": "わたしのこと",
        "ARCHIVE": "アーカイブ",
        "GAMES": "ゲーム",
        "WRITING": "かきもの",
        "STUDY": "おべんきょう",
        "SALE": "セール",
        "PROFILE": "わたしのこと",
        "MENU": "メニュー",
        "KIORA.SPACE / ABOUT": "KIORA.SPACE / わたしのこと",
        "KIORA.SPACE / ARCHIVE": "KIORA.SPACE / アーカイブ",
        "KIORA.SPACE / WRITING": "KIORA.SPACE / かきもの",
        "KIORA.SPACE / PRIVATE LEARNING ARCHIVE": "KIORA.SPACE / まなびの記録",
        "PRIVATE CELESTIAL INDEX / 03": "わたしのゲーム棚 / 03",
        "PRIVATE GAME ARCHIVE": "わたしのゲーム記録",
        "PRIVATE CELESTIAL ARCHIVE": "わたしの小さなアーカイブ",
        "Kiora's little universe": "Kioraの小さな宇宙",
        "Kiora's learning constellation": "Kioraの学びの星座",
        "PRIVATE ARCHIVE": "プライベートアーカイブ",
        "KIORA / PRIVATE ARCHIVE": "KIORA / プライベートアーカイブ",
        "KIORA / KIORA.SPACE": "KIORA / KIORA.SPACE",
        "A quiet catalogue of stories once held close.": "好きだった物語を静かに並べた記録。",
        "A portrait made of little things I love.": "好きなもののかけらでできた、わたしの記録。",
        "Sounds kept in a small constellation.": "小さな星座にしまっておく音たち。",
        "Learning Constellation": "学びの星座",
        "Discount Constellation": "セールの星座",
        "A QUIETER": "もっと静かで",
        "KINDER WORLD": "やさしい世界",
        "A LITTLE UNIVERSE": "好きなものを集めた",
        "OF THINGS I LOVE.": "小さな宇宙。",
        "a little universe": "好きなものを集めた",
        "made of things I love": "小さな宇宙",
        "scroll ↓": "下へ ↓",
        "PERSONAL RECORD / 02": "わたしの記録 / 02",
        "RECENT PAGES / 01": "最近のかきもの / 01",
        "VIEW ALL WRITING →": "かきものを全部見る →",
        "VIEW FULL PROFILE →": "プロフィールを全部見る →",
        "FANDOMS": "好きな作品",
        "FAVORITES": "お気に入り",
        "OTOME PROFILE": "乙女ゲームの好み",
        "CURRENTLY PLAYING": "いま遊んでいる",
        "TAGS / KEYWORDS": "タグ / キーワード",
        "OPEN GAME →": "ゲームを開く →",
        "FREE SPACE": "自由帳",
        "PROFILE EDITOR": "プロフィール編集",
        "Edit profile": "プロフィールを編集",
        "PROFILE COLLECTION": "プロフィールのコレクション",
        "New item": "新しい項目",
        "OTOME PROFILE EDITOR": "乙女ゲーム設定の編集",
        "Edit player card": "プレイヤーカードを編集",
        "PROFILE EXPORT": "プロフィールを書き出す",
        "Export profile sheet": "プロフィールシートを書き出す",
        "PROFILE / CURRENT NOTE": "プロフィール / いま遊んでいる",
        "PROFILE / EXPORT SETTINGS": "プロフィール / 書き出し設定",
        "IDENTITY OVERRIDES": "プロフィール表示の上書き",
        "SECTION TEXT OVERRIDES": "各項目の表示文",
        "VISIBLE SECTIONS": "表示する項目",
        "DISPLAY NAME": "表示名",
        "SHORT BIO": "短い紹介文",
        "EXPORT AVATAR URL": "書き出し用アイコンURL",
        "OR UPLOAD EXPORT AVATAR": "書き出し用アイコンをアップロード",
        "EXPORT AVATAR": "書き出し用アイコン",
        "ABOUT ME": "わたしについて",
        "NICKNAME": "呼び名",
        "TAGLINE": "ひとこと",
        "AVATAR IMAGE URL": "アイコン画像URL",
        "OR UPLOAD AVATAR": "アイコン画像をアップロード",
        "SHORT INTRO": "短い自己紹介",
        "FREE SPACE TITLE": "自由帳のタイトル",
        "FREE SPACE CONTENT": "自由帳の内容",
        "UPDATED DATE": "更新日",
        "SAVE PROFILE": "プロフィールを保存",
        "SAVE PLAYER CARD": "プレイヤーカードを保存",
        "ATTRIBUTE AXES": "属性バランス",
        "＋ ADD AXIS": "＋ 軸を追加",
        "WORK / TITLE": "作品 / タイトル",
        "NAME": "名前",
        "IMAGE URL": "画像URL",
        "OR UPLOAD IMAGE": "画像をアップロード",
        "SYMBOL": "シンボル",
        "DESCRIPTION": "説明",
        "SORT ORDER": "並び順",
        "CURRENT": "いま夢中",
        "LONG TERM": "ずっと好き",
        "OCCASIONAL": "ときどき",
        "CLOSED": "ひと区切り",
        "FAVORITE TYPE": "好きの種類",
        "CONTENT": "内容",
        "TYPE": "種類",
        "MUSIC / NOW PLAYING": "おんがく / 再生中",
        "ARCHIVED TRACKS": "保存した曲",
        "MUSIC RECORD": "音楽の記録",
        "New music": "新しい曲",
        "TITLE": "タイトル",
        "ARTIST": "アーティスト",
        "PROVIDER": "再生サービス",
        "MUSIC URL": "音楽URL",
        "COVER IMAGE URL": "ジャケット画像URL",
        "MY NOTE": "ひとこと",
        "LYRIC EXCERPT": "歌詞の抜粋",
        "LRC DATA": "LRCデータ",
        "Only text you have the right to display": "表示する権利のある歌詞だけを入力してください",
        "Loading music archive…": "音楽の記録を読み込んでいます…",
        "SAVE MUSIC": "音楽を保存",
        "SEARCH": "さがす",
        "TITLE / TAG": "タイトル / タグ",
        "FILTER": "絞り込み",
        "GRID": "カード",
        "INDEX": "一覧",
        "CATALOGUE": "ゲーム棚",
        "All records": "すべてのゲーム",
        "CLEAR SELECTIONS": "選択をクリア",
        "SELECT ACROSS SECTIONS TO NARROW THE CONSTELLATION.": "条件を組み合わせてゲームを絞り込めます。",
        "RETURN HOME ↑": "ホームへ戻る ↑",
        "ARCHIVE INDEX": "アーカイブの索引",
        "Filter records": "ゲームを絞り込む",
        "CLEAR": "クリア",
        "VIEW RECORDS": "結果を見る",
        "CREATE MODE": "新規作成",
        "EDIT MODE": "編集",
        "New record": "新しい記録",
        "Create a new archive entry.": "新しいゲーム記録を作ります。",
        "Edit this archive entry.": "このゲーム記録を編集します。",
        "OVERVIEW": "基本情報",
        "AFTERGLOW": "余韻",
        "CHARACTERS": "キャラクター",
        "BASIC": "基本情報",
        "NO COVER": "画像なし",
        "UPLOAD IMAGE": "画像をアップロード",
        "RATING": "評価",
        "PLAYED DATE": "プレイした日",
        "STARTED": "開始日",
        "COMPLETED": "クリア済み",
        "STATUS": "状態",
        "FAVORITE LEVEL": "お気に入り度",
        "NONE / UNFILED": "未設定",
        "FAVORITE": "お気に入り",
        "BELOVED": "とても大切",
        "LOVE": "大好き",
        "LIKE": "好き",
        "NEUTRAL": "ふつう",
        "NOT FOR ME": "好みではない",
        "PLATFORM": "機種",
        "MOBILE": "モバイル",
        "OTHER": "その他",
        "TAGS": "タグ",
        "＋ ADD TAG": "＋ タグを追加",
        "OFFICIAL SITE URL": "公式サイトURL",
        "STORE LINKS": "ストアリンク",
        "ONE PER LINE: LABEL | URL": "1行ずつ：名前 | URL",
        "AFTERGLOW / PERSONAL NOTE": "余韻 / ゲーム感想",
        "GAME IMPRESSION": "ゲームの感想",
        "CHARACTER ARCHIVE": "キャラクター記録",
        "CHARACTER IMPRESSIONS": "キャラクターの印象",
        "New character": "新しいキャラクター",
        "NO IMAGE": "画像なし",
        "＋ ADD CHARACTER": "＋ キャラクターを追加",
        "SAVE RECORD": "記録を保存",
        "CANCEL": "キャンセル",
        "DELETE RECORD": "記録を削除",
        "CHARACTER IMPRESSION": "キャラクターの印象",
        "MY IMPRESSION": "わたしの感想",
        "WHAT REMAINED AFTER THIS ROUTE": "このルートを終えて心に残ったこと",
        "UNTITLED": "タイトル未設定",
        "SUBTITLE / ROUTE NOTE": "サブタイトル / ルートメモ",
        "SAVE CHARACTER": "キャラクターを保存",
        "DELETE CHARACTER": "キャラクターを削除",
        "← BACK TO ARCHIVE": "← ゲーム一覧へ",
        "← BACK TO GAME": "← ゲームへ戻る",
        "← RETURN TO GAME": "← ゲームへ戻る",
        "CHARACTER RECORD": "キャラクター記録",
        "GAME ARCHIVE": "ゲーム記録",
        "FROM": "関連ゲーム",
        "MY RATING": "わたしの評価",
        "EDIT IMPRESSION": "印象を編集",
        "PERSONAL RECORD": "わたしの記録",
        "INTRODUCTION": "ゲームについて",
        "PLAYED": "プレイした日",
        "FULL RECORD": "全記録",
        "KEYWORDS": "キーワード",
        "OPEN FULL RECORD →": "記録を全部見る →",
        "EDIT RECORD": "記録を編集",
        "WRITING / AFTERGLOW": "かきもの / 余韻",
        "STORIES LINKED TO THIS GAME": "このゲームに結びついた文章",
        "GAME NOTE / PRIVATE IMPRESSION": "ゲームメモ / 個人的な感想",
        "ROUTES IN THIS CONSTELLATION": "このゲームのキャラクターたち",
        "LINKS": "リンク",
        "OFFICIAL / STORE": "公式サイト / ストア",
        "OFFICIAL SITE": "公式サイト",
        "STORE": "ストア",
        "READ →": "読む →",
        "VIEW IMPRESSION →": "感想を見る →",
        "No character records in this constellation.": "キャラクター記録はまだありません。",
        "← BACK": "← 戻る",
        "RELATED GAME / GAMES ARCHIVE": "関連ゲーム / ゲーム記録",
        "OPEN GAME RECORD": "ゲーム記録を開く",
        "VIEW ARCHIVE →": "アーカイブを見る →",
        "BACK TO JOURNAL": "かきもの一覧へ",
        "WRITING EDITOR": "かきもの編集",
        "New writing": "新しい文章",
        "SHORT EXCERPT": "短い抜粋",
        "DATE": "日付",
        "CATEGORY": "分類",
        "NOT LINKED / 暂不关联": "関連づけない",
        "COVER URL": "カバー画像URL",
        "OR UPLOAD COVER": "カバー画像をアップロード",
        "PINNED / 置顶": "上に固定",
        "PUBLIC / 公开": "公開する",
        "QUOTE": "引用",
        "LIST": "リスト",
        "LINK": "リンク",
        "CODE": "コード",
        "EDIT": "編集",
        "SUBTITLE / SUMMARY": "サブタイトル / あらすじ",
        "RELATED GAME": "関連ゲーム",
        "PREVIEW": "プレビュー",
        "SAVE / 保存": "保存",
        "DELETE / 删除": "削除",
        "VIEW": "見る",
        "SAVE": "保存",
        "ARTICLE INDEX": "文章の一覧",
        "stories, notes and dreams collected here.": "物語と日々のこと、夢のかけらを集めています。",
        "AFTERGLOW": "ゲーム感想",
        "MOON NOTES": "随筆",
        "DREAM LETTERS": "夢の文章",
        "Reading the archive…": "アーカイブを読み込んでいます…",
        "Loading profile…": "プロフィールを読み込んでいます…",
        "Reading the latest pages…": "最近の文章を読み込んでいます…",
        "Reading profile…": "プロフィールを読み込んでいます…",
        "Loading character record…": "キャラクター記録を読み込んでいます…",
        "Loading full record…": "ゲームの全記録を読み込んでいます…",
        "Checking administrator session…": "編集権限を確認しています…",
        "CHECKING…": "確認中…",
        "READY": "準備完了",
        "UNSAVED": "未保存",
        "DRAFT SAVED": "下書きを保存しました",
        "DRAFT RESTORED": "下書きを復元しました",
        "SAVING…": "保存中…",
        "SAVED": "保存しました",
        "SAVE FAILED": "保存できませんでした",
        "Saving…": "保存中…",
        "Saved / 已保存": "保存しました",
        "INDEX": "一覧",
        "CALENDAR": "カレンダー",
        "PRACTICE": "練習",
        "MISTAKES": "まちがいノート",
        "REVISIONS": "答案の見直し",
        "NOTES": "メモ",
        "CURRENT MONTH / CALENDAR PREVIEW": "今月 / カレンダー",
        "VIEW CALENDAR →": "カレンダーを見る →",
        "TIME INDEX": "学びの時間",
        "Calendar": "カレンダー",
        "TODAY": "今日",
        "SELECT A DAY": "日付を選んでください",
        "RAW LEARNING RECORDS": "学習の記録",
        "Practice": "練習",
        "＋ NEW PRACTICE": "＋ 練習を追加",
        "APTITUDE ARCHIVE": "まちがいの記録",
        "Mistakes": "まちがいノート",
        "＋ QUICK MISTAKE": "＋ まちがいを追加",
        "ALL": "すべて",
        "LEARNING": "学習中",
        "REVIEW": "復習",
        "MASTERED": "習得済み",
        "CARD": "カード",
        "SHENLUN ARCHIVE": "申論の記録",
        "Revisions": "答案の見直し",
        "LEARNING FRAGMENTS": "学びのかけら",
        "Notes": "メモ",
        "＋ NEW NOTE": "＋ メモを追加",
        "STUDY EDITOR": "学習記録の編集",
        "TYPE": "種類",
        "PRACTICE DATE": "練習日",
        "SOURCE": "出典",
        "SUBJECT": "科目",
        "TOTAL QUESTIONS": "問題数",
        "BODY": "本文",
        "KNOWLEDGE TAG": "知識タグ",
        "MY ANSWER": "自分の答え",
        "CORRECT ANSWER": "正しい答え",
        "REASON": "間違えた理由",
        "QUESTION / optional text": "問題文（任意）",
        "IMAGE / paste or upload": "画像を貼り付ける、またはアップロード",
        "NOTE": "メモ",
        "CHECKING…": "確認中…",
        "← BACK TO PROFILE": "← プロフィールへ",
        "LINK TO GAME": "ゲームと関連づける",
        "DISPLAY TITLE": "表示タイトル",
        "SUBTITLE": "サブタイトル",
        "SHORT NOTE": "ひとことメモ",
        "＋ ADD TAG": "＋ タグを追加",
        "New tag": "新しいタグ",
        "SAVE CURRENTLY PLAYING": "現在のゲームを保存",
        "CLEAR SETTING": "設定をクリア",
        "SAVE EXPORT PROFILE": "書き出し設定を保存",
        "RESET TO PROFILE DEFAULTS": "プロフィールの初期値に戻す",
        "EXPORT PREVIEW": "書き出しプレビュー",
        "PROFILE SHEET": "プロフィールシート",
        "PERSONAL ARCHIVE": "わたしの記録",
        "UPDATED / PREVIEW": "更新 / プレビュー",
        "ABOUT TEXT": "自己紹介文",
        "PLAYING": "プレイ中",
        "REPLAYING": "再プレイ中",
        "PAUSED": "休止中",
        "DROPPED": "中断",
        "WISHLIST": "気になる",
        "UNFILED": "未分類",
        "TIER BOARD →": "ティア表 →",
        "SALE →": "セール →",
        "GAME SALE OBSERVATORY": "ゲームセール観測所",
        "KIORA.SPACE / GAME SALE OBSERVATORY": "KIORA.SPACE / ゲームセール観測所",
        "DISCOUNT CALENDAR": "セールカレンダー",
        "REGION OVERVIEW": "地域別の一覧",
        "LIVE SALES": "開催中のセール",
        "CONFIRMED SALE": "確認済みセール",
        "OPEN HK STORE": "香港ストアを開く",
        "OPEN JP STORE": "日本ストアを開く",
        "← SALE OBSERVATORY": "← セール一覧へ",
        "EDIT BALANCE": "予算を編集",
        "OVERVIEW →": "概要を見る →",
        "SELECTED PURCHASE": "選択したゲーム",
        "SELECTED": "選択中",
        "GAMES": "ゲーム",
        "CURRENT PRICE": "現在価格",
        "SELECT GAMES TO CALCULATE": "ゲームを選ぶと合計を計算します",
        "ADD SALE DIALOG": "セールを追加",
        "GAME": "ゲーム",
        "PRICE": "価格",
        "REGULAR PRICE": "通常価格",
        "DISCOUNT": "割引率",
        "SALE PRICE": "セール価格",
        "SALE PERIOD": "セール期間",
        "SAVE SALE": "セールを保存",
        "TIER ARCHIVE": "ティア記録",
        "UNFILED GAMES": "未分類のゲーム",
        "Drag a cover into any tier.": "表紙を好きな段へ移動できます。",
        "CELESTIAL CLASSIFICATION": "好きの星座を並べる",
        "Personal constellations, arranged freely.": "好きなゲームを、自由に並べる場所。",
        "Reading the boards…": "ティア表を読み込んでいます…",
        "＋ NEW BOARD": "＋ 新しいボード",
        "EDIT BOARD": "ボードを編集",
        "＋ ADD TIER": "＋ 段を追加",
        "EXPORT TIER IMAGE": "ティア画像を書き出す",
        "DELETE BOARD": "ボードを削除",
        "SHOW GAME NAMES": "ゲーム名を表示",
        "DROP A GAME HERE": "ここにゲームを置く",
        "ALL GAMES ARE FILED": "すべてのゲームを分類しました",
        "GAMES ARCHIVE": "ゲーム一覧",
        "PRIVATE GAME ARCHIVE": "ひみつのゲーム記録",
        "EXPORT REPO": "ゲーム記録を書き出す",
        "CONTENT": "内容",
        "LAYOUT": "レイアウト",
        "SNAP": "吸着",
        "RESET LAYOUT": "配置をリセット",
        "UPLOAD COVER": "表紙をアップロード",
        "PLAY TIME": "プレイ時間",
        "LANGUAGE": "言語",
        "COMPLETE": "クリア状況",
        "PLAYED BECAUSE": "遊んだきっかけ",
        "GAME PROFILE / RADAR": "ゲームの印象 / レーダー",
        "FAVORITE CHARACTER": "好きなキャラクター",
        "FAVORITE END": "好きなエンディング",
        "FAVORITE SCENE": "好きな場面",
        "FAVORITE QUOTE": "好きな言葉",
        "MY FAVORITE": "いちばん好きなもの",
        "SHOW MY FAVORITE": "いちばん好きなものを表示",
        "IMAGE SOURCE": "画像の種類",
        "IMAGE POSITION": "画像の位置",
        "PERSONAL NOTE": "ひとこと",
        "LONG REVIEW": "長い感想",
        "ARTICLE TITLE": "文章タイトル",
        "WORK / ROUTE": "作品 / ルート",
        "＋ ADD": "＋ 追加",
        "TEXT PAGE": "文章ページ",
        "GAME REPO": "ゲーム記録",
        "DELETE": "削除",
        "CLOSE": "閉じる"
    }));

    const placeholderMap = new Map(Object.entries({
        "TITLE / TAG": "タイトル / タグ",
        "Title or tag": "タイトルやタグ",
        "Type a tag": "タグを入力",
        "Official music page URL": "公式の音楽ページURL",
        "Only text you have the right to display": "表示する権利のある歌詞だけを入力してください",
        "留空时使用关联游戏标题": "空欄なら関連ゲームのタイトルを使います",
        "输入中文、日文或英文标签": "タグを入力",
        "留空使用 Profile 名字": "空欄ならプロフィール名を使用",
        "留空使用 Profile Tagline": "空欄ならプロフィールのひとことを使用",
        "留空使用 Short Intro": "空欄なら短い紹介文を使用",
        "留空使用 About 内容": "空欄なら自己紹介文を使用",
        "留空使用当前头像": "空欄なら現在のアイコンを使用",
        "每行：名称 | 说明；留空使用 Profile": "1行ずつ：名前 | 説明。空欄ならプロフィールを使用",
        "留空使用现有属性轴": "空欄なら現在の属性バランスを使用",
        "留空使用 Profile Free Space": "空欄ならプロフィールの自由帳を使用",
        "留空使用 Currently Playing 设置": "空欄なら現在のゲーム設定を使用"
    }));

    const titleMap = new Map(Object.entries({
        "Character Record · Kiora": "キャラクター記録 · Kiora",
        "Full Game Record · Kiora": "ゲームの全記録 · Kiora",
        "Game Archive · Kiora": "ゲーム記録 · Kiora",
        "Reading · Kiora": "読む · Kiora",
        "Write · Kiora": "かきもの編集 · Kiora",
        "Tier Board · Kiora": "ゲーム・ティア · Kiora",
        "Currently Playing · Kiora": "いま遊んでいる · Kiora",
        "Profile Export · Kiora": "プロフィールを書き出す · Kiora",
        "JP Sale · Kiora": "日本のセール · Kiora",
        "HK Sale · Kiora": "香港のセール · Kiora"
    }));

    const monthNames = {
        JANUARY: "1月", FEBRUARY: "2月", MARCH: "3月", APRIL: "4月",
        MAY: "5月", JUNE: "6月", JULY: "7月", AUGUST: "8月",
        SEPTEMBER: "9月", OCTOBER: "10月", NOVEMBER: "11月", DECEMBER: "12月"
    };

    function patternedTranslation(key) {
        let match = key.match(/^ARCHIVE\s+(\d+)$/);
        if (match) return `記録 ${match[1]}`;
        match = key.match(/^ARCHIVE\s+(\d+)\s*\/\s*FULL RECORD$/);
        if (match) return `記録 ${match[1]} / 全記録`;
        match = key.match(/^CHARACTER\s+(\d+)$/);
        if (match) return `キャラクター ${match[1]}`;
        match = key.match(/^TIER\s+(\d+)$/);
        if (match) return `ティア ${match[1]}`;
        match = key.match(/^ATTEMPT\s+(\d+)$/);
        if (match) return `${match[1]}回目`;
        match = key.match(/^(\d+)\s*\/\s*(\d+)\s+RECORDS$/);
        if (match) return `${match[1]} / ${match[2]} 件`;
        match = key.match(/^UPDATED\s*\/\s*(.+)$/);
        if (match) return `更新 / ${match[1]}`;
        match = key.match(/^(\d+)\s+GAMES$/);
        if (match) return `${match[1]} 本`;
        match = key.match(/^(\d+)\s+ROUTES?$/);
        if (match) return `${match[1]} 人`;
        match = key.match(/^(\d+)\s+STOR(?:Y|IES)$/);
        if (match) return `${match[1]} 篇`;
        match = key.match(/^(\d+)\s+CHARACTERS$/);
        if (match) return `${match[1]} 字`;
        match = key.match(/^GAME\s+(\d+)$/);
        if (match) return `ゲーム ${match[1]}`;
        match = key.match(/^(PLAYING|COMPLETED|PAUSED|DROPPED|WISHLIST)(\s*[·•]\s*.+)?$/);
        if (match) return `${textMap.get(match[1]) || match[1]}${match[2] || ""}`;
        match = key.match(/^([A-Z]+)\s+(\d{4})$/);
        if (match && monthNames[match[1]]) return `${match[2]}年${monthNames[match[1]]}`;
        return "";
    }

    const contentExclusions = [
        ".rich-reading",
        ".article-body",
        "#article-content",
        "#article-title",
        "#article-subtitle",
        "#article-related-game-title",
        "#free-space-content",
        "#profile-display-name",
        "#profile-display-summary",
        "#profile-display-about",
        "#profile-current-game",
        "#profile-current-subtitle",
        "#profile-current-note",
        "#profile-fandoms",
        "#profile-favorites",
        "#home-profile-name",
        "#home-profile-tagline",
        "#home-profile-summary",
        "#home-profile-fandoms",
        "#home-profile-favorites",
        "#home-profile-current",
        "#game-detail-title",
        "#record-title",
        "#character-name",
        "#character-subtitle",
        "#character-review",
        "#board-title",
        "#board-description",
        ".game-detail-reading",
        ".game-character-review",
        ".game-note-preview",
        ".game-card-title",
        "a.game-card h3",
        ".game-list-title",
        ".writing-flow-title",
        ".writing-flow-summary",
        ".profile-current-note",
        ".fandom-card",
        ".favorite-card",
        ".study-record h3",
        ".study-note h3",
        ".study-note > p:not(.study-kicker)",
        "[data-game-id] h2",
        "[data-game-id] h3",
        "[data-game-id] strong",
        "[data-writing-id] h2",
        "[data-writing-id] h3",
        "[data-character-id] h2",
        "[data-character-id] h3",
        "[data-music-id] h2",
        "[data-music-id] h3",
        "#currently-game option:not([value=''])",
        ".music-lyric-lines",
        "textarea",
        "[contenteditable='true']"
    ].join(",");

    const uiSelectors = [
        "button", "label", "legend", "option", "th", "dt", "nav", "header", "footer", "dialog", "summary",
        "[role='tab']", "[role='button']", ".modal-label", ".game-detail-label", ".study-kicker",
        ".games-status", ".settings-save-state", ".writing-flow-heading", ".music-library-heading",
        ".home-profile-index", ".home-profile-more", ".home-writing-all", ".index-footnote",
        ".site-home-tail", ".hero-desktop-epigraph", ".subtitle", ".scroll", ".games-heading-copy",
        ".game-card-number", ".game-card-meta", ".game-card-foot", "#games-count",
        ".profile-current-game-link", ".profile-sidebar-meta-row", ".profile-updated", "#study-current-month", "#study-calendar-title",
        ".writing-flow-meta", ".writing-featured-label", ".writing-flow-index",
        ".repo-tabs", ".repo-fields", ".repo-editor-head", ".repo-page-nav", ".detail-inline-editor",
        ".settings-eyebrow", ".settings-save-state", ".export-preview-title", ".study-empty",
        "[class*='heading']", "[class*='kicker']", "[class*='label']", "[class*='toolbar']", "[class*='actions']", "[class*='status']"
    ].join(",");

    function isInterfaceText(node) {
        const parent = node.parentElement;
        if (!parent || parent.closest(contentExclusions)) return false;
        return Boolean(parent.closest(uiSelectors) || /^H[1-4]$/.test(parent.tagName));
    }

    function isChinese(value) {
        // Shared Han glyphs are inconclusive. Keep the page's locale unless
        // there is a distinctive Chinese form and no Japanese kana.
        return !/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(value)
            && /[你您这们让说话该请谢刚难读写过还现间时为从图启开关闭联动变务输选栏页类签际进简归观觉资练录档测验试发实爱无乐妈吗麼體戲這們說讀寫關驗灣]/u.test(value);
    }

    function applyTextLanguage(element, value) {
        if (!element || element.closest("[lang]:not(html), script, style, pre, code")) return;
        if (isChinese(value)) element.dataset.kioraLanguage = "zh";
        else if (element.hasAttribute("data-kiora-language")) delete element.dataset.kioraLanguage;
    }

    function translateTextNode(node) {
        const parent = node.parentElement;
        if (!parent) return;
        const raw = node.nodeValue || "";
        if (!raw.trim()) return;
        if (isInterfaceText(node)) {
            const key = raw.trim().replace(/\s+/g, " ");
            const translated = textMap.get(key) || patternedTranslation(key);
            if (translated && translated !== key) node.nodeValue = translated;
        }
        const textContainer = parent.closest("p, li, dt, dd, h1, h2, h3, h4, blockquote, figcaption, option");
        if (textContainer && !textContainer.querySelector("p, li, dt, dd, h1, h2, h3, h4, blockquote, figcaption")) {
            applyTextLanguage(textContainer, textContainer.textContent);
        } else {
            applyTextLanguage(parent, parent.textContent);
        }
    }

    function translateAttributes(element) {
        if (element.closest(contentExclusions)) return;
        const placeholder = element.getAttribute("placeholder");
        if (placeholder && placeholderMap.has(placeholder)) element.setAttribute("placeholder", placeholderMap.get(placeholder));
        const ariaLabel = element.getAttribute("aria-label");
        if (ariaLabel && textMap.has(ariaLabel)) element.setAttribute("aria-label", textMap.get(ariaLabel));
    }

    function translateElement(element) {
        if (!(element instanceof Element) || element.matches("script, style")) return;
        translateAttributes(element);
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        const nodes = [];
        while (walker.nextNode()) nodes.push(walker.currentNode);
        nodes.forEach(translateTextNode);
        element.querySelectorAll("[placeholder], [aria-label]").forEach(translateAttributes);
    }

    function run() {
        if (titleMap.has(document.title)) document.title = titleMap.get(document.title);
        translateElement(document.body);

        const observer = new MutationObserver((mutations) => {
            for (const mutation of mutations) {
                if (mutation.type === "characterData") translateTextNode(mutation.target);
                mutation.addedNodes.forEach((node) => {
                    if (node.nodeType === Node.TEXT_NODE) translateTextNode(node);
                    else if (node.nodeType === Node.ELEMENT_NODE) translateElement(node);
                });
            }
        });
        observer.observe(document.body, { childList: true, characterData: true, subtree: true });
        const updateInputLanguage = ({ target, isComposing }) => {
            if (!isComposing && target.matches?.('textarea, input[type="text"], input[type="search"], input:not([type])')) {
                applyTextLanguage(target, target.value);
            }
        };
        document.addEventListener("input", updateInputLanguage);
        document.addEventListener("focusin", updateInputLanguage);
    }

    window.KioraText = { isChinese };

    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", run, { once: true });
    else run();
})();
