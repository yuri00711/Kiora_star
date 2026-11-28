# Kiora 星环改版覆盖清单

第 1 段实施首页、导航、页脚与设计变量。第 2 段覆盖游戏、折扣与分级看板。第 3 段覆盖笔记、阅读、写作、个人档案及音乐归档。第 4 段覆盖学习页和全站 Kiora Dock。第 5 段完成登录、管理入口、公共状态与 404。第 6 段完成全站浏览器复验和首页图片的发布产物修复。清单基于 17 个功能页面、404 页面、运行时弹层与权限分支。

**角色约定**　VIEWER 包括未登录访客。EDITOR 使用现有编辑会话和按动作授权的接口。OWNER 使用现有 Supabase 登录。公开列表和深链接的数据可见性继续由现有逻辑与 RLS 决定。

**验证约定**　“已实测”是浏览器中操作过的路径。“页面已打开”只核对页面加载和四档宽度。“代码核对”表示入口、角色和状态已定位，具体流程留在对应阶段验证。

## 第 1 段已改版的界面

| 页面或组件 | 入口与文件 | 角色与状态 | 当前验证 |
| --- | --- | --- | --- |
| 首页首屏 | / 或 index.html。home-hero-desktop.css、home-ring.js、assets/art/kiora-ring-sky.jpg | 全部角色。标题、无字插画、轨迹、ノート锚点 | 桌面和手机实测，轨迹落点随首篇封面尺寸更新 |
| 首页最近笔记 | index.html#home-notes，由 cms.js 填充。home-journal.css、assets/art/kiora-note-lake.jpg | VIEWER 公开笔记。有权限编辑者沿用现有可见范围。置顶、无封面、加载、空列表、请求失败 | 以站上的公开笔记检查桌面和手机。用本地数据实测点文章进入阅读页。空列表和请求失败也已用本地数据实测 |
| 首页简介 | index.html#home-profile，由 cms.js 填充。home-journal.css | 全部角色。头像、自介、喜欢的作品、收藏、日乙偏好、正在玩。头像回退与加载失败 | 以站上的公开简介实测。资料编辑转第 3 段 |
| 主导航和手机菜单 | 有 #site-top-nav 的页面。site-nav.js、kiora-shell.css | 全部角色。当前项、悬停、焦点、展开、关闭、Escape 返回焦点 | 手机菜单与まなび跳转实测。首页桌面显示ゲーム、ノート、まなび，简介和归档由手机菜单及页脚进入 |
| 页脚与返回入口 | index.html 的页脚链接。其他页面已有 standalone-footer、games-footer、tier-footer | 全部角色。回首页、内容栏目链接、首页回到开头。独立阅读和编辑页沿用各自返回入口 | 首页链接核对，其他页的公共页脚随页面加载检查 |
| 首页登录和登出入口 | index.html 左上星标、#login-modal、script.js、auth.js | VIEWER 打开登录。OWNER 邮件或编辑 ID 登录对应已有流程。OWNER / EDITOR 星标触发退出确认。空字段、失败和会话错误 | 本地 VIEWER 分支实测打开、输入焦点、Escape 和焦点返回。真实账户登录、失败及登出转第 5 段 |
| 设计基础 | theme.css、kiora-shell.css、kiora-pop.css | 浅纸白、晴空蓝、淡紫、奶油黄、杏色、深蓝。衬线标题、无衬线控件、细线、焦点环、44px 基准点按区 | 17 页各四档宽度共 68 项加载检查。首页另通过 1536 / 1440 / 1024 / 768 / 390 / 320px 宽度检查。各模块正文和完整流程待分阶段验证 |

## 第 2 段已改版的界面

所有八个页面均在本地 Chrome 的 1440、1024、768、390 和 320px 视口打开，核对渲染错误与横向溢出。公开游戏目录和详情另外接入真实公开数据，在 1440 和 390px 复查。写入测试采用本地数据和模拟会话。

| 页面 / 文件 | 真实入口 | 改版内容与权限 | 已验证状态 |
| --- | --- | --- | --- |
| 游戏目录 / games.html、games.js、games-catalogue.css | 主导航。q、sort、view、status、platform、tag、favorite 参数 | 封面网格、列表、平台与状态、排序、可移除条件、手机筛选抽屉。游戏新增与编辑入口沿用现有权限 | 真实公开目录已截图。模拟 OWNER 实测筛选、清除搜索、排序、无结果、返回后恢复滚动、对应游戏编辑弹层。基础信息、游戏感想、角色弹层通过现有桌面和手机检查 |
| 游戏详情 / game.html、game.js、detail-editors.js | 目录、关联笔记、game.html?id=… | 封面与标题、平台、官网、商店、简评、相关笔记。按权限就地编辑及添加角色 | 真实公开详情已截图。模拟 OWNER 验证保存和取消、URL 和滚动位置。VIEWER 验证公开详情隐藏编辑入口 |
| 完整游戏记录 / game-record.html、game-record.js、game-repo.js | 从详情点完整记录，game-record.html?id=… | 正文、角色、链接、相关笔记、现有价格表中的近期折扣历史。游戏记录导出编辑器与布局、预览、PNG/PDF 入口 | 模拟 OWNER 验证折扣历史、进入角色深链接、打开独立游戏记录的导出编辑器。完整记录 PNG/PDF 输出本轮只核对现有入口 |
| 角色详情 / character.html、character.js、detail-editors.js | 从游戏完整记录进入。id 与可选 gameId | 角色印象和内联编辑表单，缺图和无评价沿用占位状态 | 模拟 OWNER 打开对应角色并取消。手机编辑弹窗已截图，VIEWER 路径代码核对 |
| 折扣总览 / sale.html、sale.js、sale-refined.css | 游戏目录顶部与折扣导航 | 月历、日期展开、确切折扣与预测、跨日、重叠、当天、切月、JP/HK 入口 | 浏览器实测重叠三条记录、同日 JPY/HKD、预测标签、跨日范围、下一月和回到今天。桌面和手机已截图 |
| 日本折扣 / sale-jp.html、sale-region.js、sale-refined.css | 月历页首、当日详情、HK 页地区切换 | JPY 列表、选择合计、OWNER 余额与价格记录弹窗 | 模拟 OWNER 选中 ¥190、计算购买后 ¥810、清除。390 和 320px 的合计栏与 Dock 留出间距。实测余额弹窗与价格弹窗的打开和关闭、搜索游戏、输入 ¥400 和 25% 后算出 ¥300。余额与价格的线上保存待有权限环境 |
| 香港折扣 / sale-hk.html、sale-region.js、sale-refined.css | 月历页首、当日详情、JP 页地区切换 | HKD 列表与独立余额，访客可勾选并计算合计 | 从 JP 页切入并实测 HK$190、清除。打开余额与价格弹窗，实测搜索游戏与折后计算。模拟 VIEWER 验证合计可见、钱包隐藏 |
| 分级看板 / tier-board.html、tier-board.js、tier-board-refined.css | 游戏目录顶部。tier-board.html?id=… | 看板、分组、拖拽、可点按的移动目标、移出与删除、创建和编辑弹窗 | 模拟 OWNER 实测创建遇到权限拒绝、弹窗内修正并重试、新增段、修改看板和段的标题、移入移出、桌面拖拽事件和 Chrome 触摸事件。VIEWER 只读已实测。OWNER 的破坏性删除和真实 EDITOR 会话未实测 |
| 看板 PNG / tier-export.js、tier-board.js | 看板的「画像を書き出す」 | 预览、作品名开关、长标题换行、缺封面替代、空分组、空看板的下载禁用状态 | 实际下载 2560 × 1940 PNG，逐项检查四条游戏记录、长标题、三张封面、缺图占位和三个分组。空看板与隐藏作品名通过现有导出测试 |

导航状态、导航浏览器回归、游戏编辑器、折扣及看板布局、看板导出测试均通过。Kiora 评估套件 13 项通过，Study PDF 的用例仍断言旧的 `study.css?v=20260923-1`，当前页面引用的是 `-2`。

## 第 3 段已改版的界面

| 页面 / 文件 | 真实入口 | 改版内容和权限 | 验证结果 |
| --- | --- | --- | --- |
| 笔记目录 / writing.html、cms.js、kiora-editorial.css | 主导航ノート、首页ノート一覧。category、q 深链接 | 真实封面、置顶笔记、细线列表、时间和摘要、分类与搜索。OWNER / EDITOR 依原权限新增、编辑、置顶和删除 | 真实公开目录桌面和手机截图。模拟 OWNER 实测筛选、关键词、无结果和解除搜索。VIEWER 验证私密分类空结果 |
| 阅读 / read.html、read.js、kiora-editorial.css | 首页笔记、目录、游戏相关笔记。id、from、gameId、page | 纸白阅读面、行宽、图注、引用、字号和行距、前后篇标题。按权限打开对应笔记编辑 | 真实公开文章桌面和手机截图。模拟 OWNER 实测长篇三页、中日文混排、图注、字号、浏览器回退、读转写再取消。VIEWER 验证私密文章与编辑入口 |
| 写作 / write.html、write.js、kiora-editorial.css | 笔记目录新增、阅读页编辑、游戏感想。id、type、gameId | 正文与预览共用阅读层级，移动工具栏、分类和上传、公开状态、恢复草稿。OWNER / EDITOR 沿用写入权限 | 模拟 OWNER 实测指定文章、手机预览、空白内容、保存失败、选择封面、保存后回到该文章、离开确认和恢复草稿。VIEWER 拒绝。生产上传和真实 EDITOR 未实测 |
| 个人档案 / about.html、cms.js、kiora-editorial.css | 首页简介、页脚、其他页面导航 | 头像与介绍、正在玩、喜欢的作品、推角、雷点、日乙属性、自由内容。资料与各条目编辑弹窗 | 真实访客内容已在桌面和手机检查。模拟 OWNER 实测资料、坑、推角、雷点和日乙属性编辑弹窗打开及关闭。实际条目写入沿用原逻辑 |
| 个人档案导出 / about.html、cms.js、kiora-editorial.css | 个人档案「プロフィールを書き出す」 | OWNER 预览与导出。用渲染后的文字边界选择 PDF 分页点，保持段落、头像和表格间距 | VIEWER 无入口。模拟 OWNER 通过界面下载 PNG 和 9 页 A4 PDF。检查光栅化后的中日文、头像、换页和末尾内容 |
| 正在玩设置 / currently-playing.html、currently-playing.js、kiora-editorial.css | 个人档案正在玩的编辑按钮、直接访问 | 表单、与游戏库关联、标签和保存状态。OWNER / EDITOR 依既有权限 | 模拟 OWNER 从个人档案打开，验证保存后的展示标题回到档案生效。带数据检查桌面与手机 |
| 档案导出设置 / export-profile.html、export-profile.js、kiora-editorial.css | 个人档案导出设置、直接访问 | OWNER 的显示开关、覆盖字段、实时预览、草稿和重置 | 模拟 OWNER 修改显示名并保存，在个人档案的实际导出预览中验证覆盖。线上配置未操作 |
| 归档与音乐 / archive.html、music-archive.js、kiora-editorial.css | 首页页脚、移动菜单、其他页面导航 | 曲目表、当前选择、官方嵌入和外链、滚动歌词、播放高亮、加载失败、编辑弹窗 | 手机预览中的真实网易云曲目触发浏览器媒体播放事件。模拟提供方回调实测歌词定位和独立滚动、切换歌曲和错误回退。模拟 OWNER 打开曲目编辑。其他提供方音频和音量未实听 |

第 3 段共七个页面。Chrome 检查视口为 1440、1024、768、390 和 320px。写作、编辑、档案导出和歌词同步使用本地测试数据。公开笔记、档案与曲目另用真实公开数据打开。导航状态、浏览器导航回归及档案／写作布局检查通过。评估套件仍有第 2 段记录的 Study 资源版本断言失败。

## 第 4 段已改版的界面

| 页面或组件 | 真实入口 | 改版内容与权限 | 验证结果 |
| --- | --- | --- | --- |
| まなび首页、日历、见直し、メモ / study.html、study.js、study-workbook.css | 主导航まなび；#home、#calendar、#revisions、#notes | 学习活动日期、进度、记录列表、表单与空状态。既有 OWNER、EDITOR 和公开记录访问条件 | 1440 / 390px 打开全套子视图，验证切月、回到今天、打开和关闭笔记表单。访客能打开公开学习首页 |
| 适性练习和 PDF / study.js、study-workbook.css | #practice → 适性试验 | 原始比例 PDF 与独立滚动、页码、适宽、125% / 150%、答题进度、题号、A–D 和解答一覧。手机答题栏在文档下方并可快捷跳转 | 真实 PDF.js 渲染三种页面比例，两档宽度实测跳页和缩放、原始比例、答题和判分。390px 实测 DPR 2、上/下一题、清除答案和解答列表。桌面验证自动下一题 |
| 错题和申论框选 / study.js、study-workbook.css | #mistakes → 错题卡片；#practice → 申论 → 添加问题 | 纸白框选界面、当前页、加载反馈、触控选区和跨页区域列表，保存使用实际已渲染页 | 1440px 鼠标和 390px CDP 触控。从第 2 页框选，模拟保存失败再重试，并确认记录关联第 2 页。申论选定第 1、2 页的范围后返回表单复核 |
| Kiora Dock / kiora/kiora-dock.js、kiora/kiora-dock.css | 17 个生产 HTML 入口。OWNER 星标 | 桌面可拖动和缩放，手机底部面板和安全区。当前会话发送、历史会话只读、分页、引用、等待回复、失败重试或取回草稿 | 1440 / 390px 从 Study 发消息、查看历史、重试并检查引用，切到个人档案后恢复面板和消息，再新建会话。验证选中文字授权、桌面拖动缩放、手机触控拖动和高度切换及模拟键盘。访客无面板入口，也未发起 Dock 初始化 |

Study 和 Dock 的写入、会话与失败均使用本地测试数据，PDF 渲染使用站点的真实 PDF.js。生产 OWNER 和 EDITOR、真实模型回复、复盘 AI 点评、文件上传与手机真机键盘未实测。现有 Dock 接口一次返回整条回复，前端在请求期间显示等待状态。

Kiora 评估和导航状态测试共 15 项通过。已修正移动 PDF 测试的固定资源版本断言，并更新 Dock 历史消息测试以核对新的控件和读写路径。既有浏览器导航回归通过。

## 第 5 段已改版的界面

| 页面或组件 | 真实入口与文件 | 改版内容 | 实测角色和状态 |
| --- | --- | --- | --- |
| 登录与账户 | 首页星标，或被限制的写作及设置页的登录链接。index.html、account.js、auth.js、script.js | 纸白桌面弹层、手机底部面板、凭据错误、处理中、账户角色、退出失败及重试。从登录入口返回时保留页面及记录 ID | 模拟 OWNER 在 1440 / 390px 检查无效密码、连续提交、Tab 顺序、正确登录回原笔记、账户菜单及退出失败后重试。模拟 EDITOR 在 390px 登录后进入「いま遊んでいる」 |
| 管理设置 | 个人档案中的「いま遊んでいる」「書き出し設定」。currently-playing.js、export-profile.js | 页面内权限提示、草稿恢复、设置解除确认、提交期间锁定、保存成功和失败。导出设置沿用 OWNER 权限 | OWNER 两端修改并保存导出显示名。EDITOR 手机测试关联游戏、标签、取消重置、连续提交、保存失败并重试。EDITOR 访问导出设置时显示权限提示。编辑会话过期后保留草稿并出现登录入口 |
| 写作与详情编辑 | 笔记详情、write.html?id=…、游戏详情、个人档案。write.js、detail-editors.js、cms.js、script.js | 正确打开已有记录、未保存变更确认、焦点恢复、待处理和错误反馈。保留原有浏览和保存目标 | OWNER 两端实测访客门禁、登录回到指定笔记、取消离开、保存失败保留输入、重试回到阅读。游戏内联编辑的 Escape 保留改动和确认放弃。资料表单的重复提交被合并，失败后保留输入 |
| 删除、通知和可复用控件 | 看板、游戏、角色、资料、音乐、笔记、学习的已有操作。kiora-ui.js、kiora-ui.css 和各页面脚本 | 站内确认弹层与失败通知，保留确认项、处理期间锁和键盘焦点。原生日期与上传控件沿用共享边线和焦点态 | OWNER 两端取消删除看板时未发起删除。模拟服务拒绝后显示失败通知并保留看板。其他删除入口核对原调用和权限。上传、筛选、分页、表格和图片占位结合各模块已有实测记录 |
| 404 和无效深链接 | 404.html；游戏、全记录、角色、笔记和看板的无效 ID。tests/local-server.js 和各详情脚本 | 统一缺失页面、列表返回和请求失败时的重试入口 | 390 / 320px 测试未知路径的 HTTP 404、无效 ID 与游戏数据加载失败。线上宿主的 404 回退规则待部署环境验证 |

17 个功能入口和 404 已核对本地脚本及样式引用。检查了现有页面中的英文主标题、旧样式、内联布局和提示入口。项目使用现有状态文本、浏览器原生日期及选择器。旧 Tooltip 样式仅匹配已退役的首页标记，仓库未发现单独运行的骨架屏。真实生产账号、生产写入和浏览器外部服务未用于本轮角色测试。

15 项评估与导航状态测试、47 个脚本的语法检查通过。浏览器导航回归使用同一套本地数据，覆盖游戏目录、记录及角色返回、编辑保存和七个主要页面的桌面与手机加载。

## 第 6 段全站验收

Chrome 在 1440、1024、768、390、320px 检查 18 个入口，最终 90 项全部通过。截图总览包含每个入口的桌面及手机截图，以及 PDF 和 Dock 实际交互。五档检查开启减少动态效果，用长标题测试正文溢出、装载错误和可见交互区域。另实测手机导航焦点回到菜单按钮，以及打开、关闭和菜单项的点按高度。

| 页面或组件 | 入口 | 本轮修复和复验 | 已验证角色与状态 |
| --- | --- | --- | --- |
| 首页与最近笔记 | /、index.html#home-notes | 保留星环、真实标题、金色轨迹和首篇笔记布局。新增静态产物并纳入两张 JPEG。默认封面失败时保留占位区域 | 公开数据和本地有图、无图、坏图三种状态，硬刷新后两张图均显示 |
| 游戏目录 / 详情 / 全记录 / 角色 | games.html、game.html、game-record.html、character.html | 窄屏全记录索引允许换行，避免「セール履歴」被裁切。复验筛选、排序、搜索清除、浏览位置、对应记录编辑、角色取消和折扣历史 | 模拟 OWNER 浏览与保存、访客加载与导航。缺失记录见 404 行 |
| 折扣日历和地区列表 | sale.html、sale-jp.html、sale-hk.html | 复验跨日、重叠、预测、切月、回到今日、地区切换、合计和清除。确认底部合计与 Dock 入口留有间距 | 模拟 OWNER，JP ¥190 和 HK HK$190 |
| 看板及导出 | tier-board.html?id=… | 创建失败后重试、分组、桌面拖移、手机触控拖移、移出、预览和实际下载 | 模拟 OWNER 下载 2560 × 1940 PNG。只读与删除确认沿用第 2、5 段记录 |
| 笔记 / 阅读 / 写作 | writing.html、read.html?id=…、write.html?id=… | 筛选、插图、分页、浏览器返回、对记录打开编辑、封面选择、保存失败和重试、离开确认、草稿恢复 | 模拟 OWNER 做完整流程。访客可读公开笔记，私密笔记与编辑显示相应限制 |
| 个人档案和管理设置 | about.html、currently-playing.html、export-profile.html | 资料及各条目弹窗、当前游戏设置路径、导出覆盖预览。实际下载 PNG 及 PDF | 模拟 OWNER 导出 2240 × 12752 PNG 和 9 页 A4 PDF。访客可读档案，无导出入口。编辑会话和保存边界见第 5 段 |
| 音乐档案 | archive.html | 手机 OWNER 视图为 Dock 留出侧边距，防止遮住播放器和切曲按钮。网易云公开曲目触发 Chrome 播放事件。模拟提供方验证滚动歌词、当前行、切曲与外链回退 | 公开曲目和模拟 OWNER；播放事件由浏览器记录，其他提供方音频未实听 |
| 学习 | study.html 的练习、日历、复盘、笔记、错题等 | 三种原始页型、适宽、150%、页跳转、答题、判分和错题框选保存重试。申论在两页上选择范围 | 模拟 OWNER 用真实 PDF.js 在桌面和手机验证。查看访客公开学习入口 |
| Dock 和账户 | 各功能页 OWNER 星标；首页账户星标 | 分页历史、选区授权、发送及重试、引用、拖动缩放、手机高度与模拟键盘、跨页恢复 | 模拟 OWNER 和访客。真实登录、模型和手机真机键盘依赖生产环境 |
| 404 与缺失记录 | 未知路径，游戏、角色、笔记、看板的无效 ID | 本地静态 404、详情缺失和加载失败返回入口；320px 与 390px 无溢出 | 访客已操作。线上宿主的 404 回退仍依赖生产发布 |

本轮构建命令为 `node scripts/build-static.cjs`。Vercel 配置将实际静态发布目录设为 `dist`，构建检查图片的真实文件名、大小写和 JPEG 首尾标记。两张图片从源码复制到产物后逐字节一致。15 项现有评估和导航状态测试通过，48 个 JS、MJS、CJS 文件语法检查通过，现有浏览器导航回归通过。

### 首页图片 Network 证据

| 位置 | 线上实际请求 | 线上响应 | 新产物响应 | 原因 |
| --- | --- | --- | --- | --- |
| 首屏插画 | `https://www.kiora.space/assets/art/kiora-ring-sky.jpg` | 404 · text/html; charset=utf-8 | 200 · image/jpeg · 1983 × 793 | 原独立插画存在于工作区，大小写与 URL 一致。当前 Vercel 部署在同一路径没有提供这个文件 |
| 最近笔记左图 | `https://www.kiora.space/assets/art/kiora-note-lake.jpg` | 404 · text/html; charset=utf-8 | 200 · image/jpeg · 960 × 480 | 线上置顶公开笔记 id=9 无自带封面，已进入默认湖景图分支。默认图也未在当前 Vercel 部署提供 |

生产站点与本地请求的路径一致。线上 Network 记录确认缺图。当前工作区没有已关联的 Vercel 项目和可用的发布会话，无法进一步核对当前部署内部的文件清单，也未发布新产物。新产物已通过本地浏览器实测并保留实际响应、截图、PNG 和 PDF。

## 跨页组件与异常分支

| 页面或组件 | 入口与文件 | 权限与待核对 |
| --- | --- | --- |
| Kiora Dock | 全部生产页引入 kiora/kiora-dock.js、kiora-dock.css、context-broker.js、page-adapters.js | 第 4 段完成改版。静态核对 17 个入口均引用新版样式与脚本，主要浏览器流程见上表 |
| 账户状态和通用访问限制 | auth.js、account.js、script.js、详情与独立编辑器的门禁 | 第 5 段已实测模拟 OWNER、EDITOR 与访客的入口、失败、过期和返回路径 |
| 列表、过滤器、上传、状态 | 游戏筛选抽屉、写作与详情表单、Study / Sale 原生弹层和共享状态组件 | 已按各模块记录实测和代码核对状态。第 6 段复查五档视口和交互覆盖 |
| 404 与无效深链接 | 404.html、已存在页面的缺失 ID 分支 | 第 5 段在本地实测。沿用仓库的独立管理设置和各内容管理入口 |
| 端到端验收 | tests/local-server.js、tests/navigation-state.test.js、tests/browser-navigation.e2e.js、各 visual 检查和 kiora/evals | 五档宽度及各模块验证记录见第 6 段。写入、私密记录和角色流程使用本地测试数据 |

## 第 1 段验证结果

- Chrome 使用站点公开数据加载首页的真实笔记及简介，并从首页打开首篇公开笔记。保存了 1536px 桌面及 390px 手机截图。
- 浏览器本地数据覆盖首页六档宽度、手机菜单焦点及学习入口、阅读锚点、登录弹层键盘开关、笔记空列表和载入错误。
- 17 个生产页在 1440 / 820 / 390 / 320px 下完成 68 项加载检查。导航和详情返回位置浏览器回归通过，均使用本地测试数据。
- 导航状态测试及 45 个 JS/MJS 文件语法检查通过。现有评估套件 13 通过，Study 的 PDF 测试在固定资源版本断言处失败。测试要求 study.css?v=20260923-1，基线页面引用 study.css?v=20260923-2。第 4 段继续验证 PDF 与答题交互。

## 第 1 段素材

两项资产均由内置 ImageGen 以附件为参考生成。项目内使用压缩后的 JPEG，文字、按钮、链接及轨迹由页面单独绘制。文章真实封面优先。默认湖面图用于缺封面或载入失败时的替代。站点自己的头像优先，湖面图也用作头像占位。


- `assets/art/kiora-ring-sky.jpg` — 首页星环图
- `assets/art/kiora-note-lake.jpg` — 笔记默认封面

<details>
<summary>素材生成提示词</summary>

```text
Use the attached Kiora website mockup ONLY as an art direction reference for the illustrated sky strip. Generate a newly painted, independent full-bleed text-free landscape illustration, ultra-wide aspect ratio around 2.5:1, for the top banner of that website. Image contains ONLY the sky illustration, absolutely no title, lettering, UI, navigation, cards or screenshot edges. Japanese airy painterly editorial illustration, pale paper grain. Composition very close to the supplied mockup's sky: at x 0–26% a calm very pale powder-blue haze with open space for a real ink-navy heading; an inviting bright clean azure sky at right, pearl-pink and lilac sunlit cumulus around the low edge and right-hand border; a softly textured pale lavender moon centered at x 81%, y 25%, radius about 7.5% of image width (keep small); a huge thin translucent pale aqua glass-like planetary ring sweeping diagonally with a bright but very delicate luminous edge, angled upward to the right, the near edge looping around around x 34%, y 70%; a single small warm apricot five-pointed star floating around x 60%, y 41%, soft volume, width about 5.5% of frame. Tiny stars are sparse. Within the illustration use one subtle semi-transparent diagonal glass inset of warm backlit cherry petals near x 30–44%, and a small angled pale translucent cloud inset in the lower right. Soft luminosity, buoyant color, gracefully delicate impasto clouds, no sharp geometric blocks. Keep foreground art subtle enough for clean text on the far left. Avoid thick yellow trails (the site will render an independent connecting trajectory); no mountains, buildings or water in this asset.
```

```text
Reference the attached website design only for the style of its small lake illustration in the lower left. Paint a new independent wide landscape 2:1 with NO words, UI, frame, borders, people or logos. A Japanese quiet editorial illustration of peach and soft lilac sunlit billowing clouds reflected by calm blue water, a very low distant bluish-purple mountain ridge at lower right, a few muted peaches and pale cream glints on the lake. Pale sunny blue sky, restrained brush texture, light airy anime background feel consistent with the attached image. A brief calm moment at the edge of a clear lake, horizontal composition, use as default editorial art for notes that lack a cover.
```

</details>
