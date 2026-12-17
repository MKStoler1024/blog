<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

type Tool = { name: string, description?: string, url: string | null, productUrl?: string, downloadUrl?: string, downloadCode?: string, demoUrl?: string, archived?: boolean, featured?: boolean }
type Section = { name: string, tools: Tool[] }

const query = ref('')
const activeSection = ref('全部')
const sections = ref<Section[]>([])
const loading = ref(true)
const loadError = ref(false)

const handleMissingUrl = (tool: Tool) => {
    window.alert(`${tool.name} 暂无可用地址，请等待后续补充。`)
}

/* ------------------------------------------------------------
   论坛可用性探测
   ------------------------------------------------------------
   站点停运/暂停时并不是 5xx，而是所有路径都回 200 + 一张
   「站点已暂停」的 HTML 页（实测 favicon.ico / api 都是 text/html）。
   所以不能只看状态码：
     1. 先请求 /api/discussions，只有 application/json 才算活；
     2. 跨域被拦或接口异常时，退回用站点图标当图片解码——
        真图片才会触发 onload，返回 HTML 会走 onerror。
   两项都失败才判定不可达（宁可放行，也不误伤正常访问）。
   ------------------------------------------------------------ */
const FORUM_ORIGIN = 'https://forum.smart-teach.cn'
const PROBE_TIMEOUT = 5000
const forumDown = ref(false)
const forumChecking = ref(false)

const probeForumApi = async () => {
    const controller = new AbortController()
    const timer = window.setTimeout(() => controller.abort(), PROBE_TIMEOUT)
    try {
        const response = await fetch(`${FORUM_ORIGIN}/api/discussions?page%5Blimit%5D=1`, {
            cache: 'no-store',
            headers: { Accept: 'application/json' },
            signal: controller.signal,
        })
        const type = response.headers.get('content-type') || ''
        return response.ok && type.includes('json')
    } catch {
        return false
    } finally {
        window.clearTimeout(timer)
    }
}

const probeForumIcon = (path: string) => new Promise<boolean>((resolve) => {
    const img = new Image()
    const finish = (ok: boolean) => {
        img.onload = img.onerror = null
        resolve(ok)
    }
    const timer = window.setTimeout(() => finish(false), PROBE_TIMEOUT)
    img.onload = () => { window.clearTimeout(timer); finish(true) }
    img.onerror = () => { window.clearTimeout(timer); finish(false) }
    img.src = `${FORUM_ORIGIN}${path}?probe=${Date.now()}`
})

const checkForum = async () => {
    if (forumChecking.value) return
    forumChecking.value = true
    let alive = await probeForumApi()
    if (!alive) {
        alive = await probeForumIcon('/favicon.ico') || await probeForumIcon('/assets/favicons/favicon.ico')
    }
    forumDown.value = !alive
    forumChecking.value = false
}

const handleForumDown = (tool: Tool) => {
    window.alert(`论坛暂时无法访问，原帖链接已禁用。\n「${tool.name}」的项目 / 下载 / 在线入口仍可使用。`)
}

// 网盘提取码：点一下复制，按钮文字临时变成「已复制」
const copiedKey = ref('')
let copiedTimer: number | undefined
const copyCode = async (tool: Tool) => {
    const code = tool.downloadCode
    if (!code) return
    try {
        await navigator.clipboard.writeText(code)
    } catch {
        const area = document.createElement('textarea')
        area.value = code
        area.setAttribute('readonly', '')
        area.style.position = 'fixed'
        area.style.opacity = '0'
        document.body.appendChild(area)
        area.select()
        document.execCommand('copy')
        document.body.removeChild(area)
    }
    copiedKey.value = `${tool.name}|${code}`
    window.clearTimeout(copiedTimer)
    copiedTimer = window.setTimeout(() => { copiedKey.value = '' }, 1600)
}

onMounted(async () => {
    // 目录和论坛探测并行跑，探测慢不阻塞列表显示
    void checkForum()
    try {
        const response = await fetch('/tools.json')
        if (!response.ok) throw new Error(`tools.json: ${response.status}`)
        sections.value = await response.json() as Section[]
    } catch {
        loadError.value = true
    } finally {
        loading.value = false
    }
})

const sectionNames = computed(() => ['全部', ...sections.value.map(section => section.name)])
const visibleSections = computed(() => sections.value
    .filter(section => activeSection.value === '全部' || section.name === activeSection.value)
    .map(section => ({ ...section, tools: section.tools.filter(tool => `${tool.name} ${tool.description ?? ''}`.toLowerCase().includes(query.value.trim().toLowerCase())) }))
    .filter(section => section.tools.length > 0))
const totalCount = computed(() => sections.value.reduce((total, section) => total + section.tools.length, 0))
const visibleCount = computed(() => visibleSections.value.reduce((total, section) => total + section.tools.length, 0))
</script>

<template>
    <div class="tool-directory">
        <div v-if="loading" class="directory-skeleton" aria-label="正在加载工具目录" role="status">
            <div class="skeleton-toolbar">
                <span class="skeleton-search skeleton-block"></span>
                <span class="skeleton-count skeleton-block"></span>
            </div>
            <div class="skeleton-tabs">
                <span v-for="width in [42, 56, 68, 50]" :key="width" class="skeleton-block" :style="{ width: `${width}px` }"></span>
            </div>
            <section v-for="section in 2" :key="section" class="skeleton-section">
                <span class="skeleton-heading skeleton-block"></span>
                <div class="skeleton-grid">
                    <div v-for="card in 4" :key="card" class="skeleton-card">
                        <span class="skeleton-name skeleton-block"></span>
                        <span class="skeleton-description skeleton-block"></span>
                    </div>
                </div>
            </section>
        </div>
        <div v-else-if="loadError" class="empty">工具目录加载失败，请检查 tools.json。</div>
        <template v-else>
            <div v-if="forumDown" class="forum-notice" role="alert">
                <span class="forum-notice-icon" aria-hidden="true"><i class="fa fa-triangle-exclamation"></i></span>
                <div class="forum-notice-body">
                    <strong class="forum-notice-title">论坛暂时无法访问</strong>
                    <span>站点可能已暂停或正在维护，<b>原帖链接已全部禁用</b>（{{ totalCount }} 项受影响）。卡片上的项目、下载与在线入口仍可正常使用。</span>
                </div>
                <button type="button" class="notice-retry" :disabled="forumChecking" @click="checkForum">
                    {{ forumChecking ? '检测中…' : '重新检测' }}
                </button>
            </div>
            <div class="directory-toolbar">
                <label class="search-box"><i class="fa fa-search" aria-hidden="true"></i><input v-model="query" type="search"
                        placeholder="搜索软件名称或用途" aria-label="搜索工具" /></label>
                <div class="category-filter">
                    <i class="fa fa-filter filter-icon" aria-hidden="true"></i>
                    <select v-model="activeSection" aria-label="按分类筛选工具">
                        <option v-for="name in sectionNames" :key="name" :value="name">{{ name }}</option>
                    </select>
                    <i class="fa fa-chevron-down filter-arrow" aria-hidden="true"></i>
                </div>
                <span class="result-count">{{ visibleCount }} / {{ totalCount }} 项</span>
            </div>
            <div v-if="visibleSections.length" class="directory-sections" :key="activeSection">
                <section v-for="section in visibleSections" :key="section.name" class="directory-section">
                    <h2>{{ section.name }} <small>{{ section.tools.length }}</small></h2>
                    <div class="tool-grid">
                            <template v-for="tool in section.tools" :key="tool.name">
                                <div class="tool-card" :class="{ archived: tool.archived, featured: tool.featured, unavailable: !tool.url, 'forum-off': forumDown && !!tool.url }">
                                    <span v-if="tool.featured" class="ribbon" title="精华推荐">
                                        <i class="fa fa-star" aria-hidden="true"></i>精华
                                    </span>
                                    <!-- 整卡点击热区：铺满卡片，让右侧箭头、卡片留白处点击也能跳转；
                                         它只是热区，对读屏与 Tab 隐藏，真正的链接仍是下面的 tool-copy。
                                         论坛不可达时降级成按钮，避免把用户送进「站点已暂停」的页面 -->
                                    <a v-if="tool.url && !forumDown" class="tool-hit" :href="tool.url" target="_blank" rel="noreferrer"
                                        aria-hidden="true" tabindex="-1"></a>
                                    <button v-else class="tool-hit" type="button" aria-hidden="true" tabindex="-1"
                                        @click="forumDown && tool.url ? handleForumDown(tool) : handleMissingUrl(tool)"></button>
                                    <a v-if="tool.url && !forumDown" class="tool-copy" :href="tool.url" target="_blank" rel="noreferrer">
                                        <strong>{{ tool.name }}</strong><span>{{ tool.description || '查看原帖' }}</span>
                                    </a>
                                    <button v-else class="tool-copy" type="button"
                                        @click="forumDown && tool.url ? handleForumDown(tool) : handleMissingUrl(tool)">
                                        <strong>{{ tool.name }}</strong>
                                        <span>{{ tool.description || (forumDown && tool.url ? '论坛暂不可访问' : '暂无地址') }}</span>
                                    </button>
                                    <span class="tool-side">
                                        <a v-if="tool.productUrl" class="side-link is-project" :href="tool.productUrl"
                                            target="_blank" rel="noreferrer" title="项目地址：源码仓库或项目主页">项目</a>
                                        <a v-if="tool.demoUrl" class="side-link is-demo" :href="tool.demoUrl" target="_blank"
                                            rel="noreferrer" title="在线体验：网页版或在线服务">在线</a>
                                        <a v-if="tool.downloadUrl" class="side-link is-download" :href="tool.downloadUrl"
                                            target="_blank" rel="noreferrer" title="下载地址：安装包或网盘">下载</a>
                                        <button v-if="tool.downloadCode" type="button" class="side-link is-code"
                                            :title="`网盘提取码：${tool.downloadCode}（点击复制）`"
                                            @click="copyCode(tool)">
                                            {{ copiedKey === `${tool.name}|${tool.downloadCode}` ? '已复制' : `提取码 ${tool.downloadCode}` }}
                                        </button>
                                        <span v-if="tool.archived" class="status">已归档</span>
                                        <span v-else-if="!tool.url" class="status">暂无地址</span>
                                        <span v-else-if="forumDown" class="status is-offline">论坛离线</span>
                                        <span v-else class="arrow" aria-hidden="true">↗</span>
                                    </span>
                                </div>
                            </template>
                    </div>
                </section>
            </div>
            <p v-else class="empty">没有找到匹配的软件。</p>
        </template>
    </div>
</template>

<style scoped>
.tool-directory {
    color: var(--color-text);
    font-family: var(--global-font);
    margin: 1.5rem 0 2rem;
}

.directory-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: .65rem;
    margin-bottom: 1rem;
}

/* 论坛不可达警告条：要一眼看得见，滚动时吸在顶栏下方。
   配色走暖橙警示色，亮暗各一套，不跟卡片本身抢主色 */
.forum-notice {
    --notice-ink: #7c3a0d;
    --notice-bg: #fdeeda;
    --notice-border: #d98a3d;
    --notice-solid: #b45309;
    position: sticky;
    top: 66px;
    z-index: 20;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: .55rem .85rem;
    margin-bottom: 1rem;
    border: 1px solid var(--notice-border);
    border-left: 5px solid var(--notice-solid);
    border-radius: 6px;
    padding: .7rem .9rem;
    background: var(--notice-bg);
    box-shadow: 0 4px 14px rgba(120, 60, 10, 0.14);
    color: var(--notice-ink);
    font-size: .86rem;
    line-height: 1.6;
}

html[data-theme='dark'] .forum-notice {
    --notice-ink: #f7cf9e;
    --notice-bg: #2b1b0e;
    --notice-border: #8a5722;
    --notice-solid: #e08a2e;
    box-shadow: 0 4px 14px rgba(0, 0, 0, 0.45);
}

.forum-notice-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 auto;
    width: 34px;
    height: 34px;
    border-radius: 50%;
    background: var(--notice-solid);
    color: #fff7e8;
    font-size: 1rem;
}

.forum-notice-body {
    display: flex;
    flex: 1 1 220px;
    flex-direction: column;
    gap: .1rem;
    min-width: 0;
}

.forum-notice-title {
    color: var(--notice-ink);
    font-size: 1rem;
    letter-spacing: .02em;
}

.forum-notice-body b {
    color: var(--notice-ink);
    font-weight: 700;
}

.forum-notice .notice-retry {
    margin-left: auto;
    flex: 0 0 auto;
    border: 1px solid var(--notice-solid);
    border-radius: 4px;
    padding: .3rem .75rem;
    background: var(--notice-solid);
    color: #fff7e8;
    font: inherit;
    font-size: .8rem;
    font-weight: 600;
    cursor: pointer;
    transition: filter .2s ease;
}

.forum-notice .notice-retry:hover:not(:disabled) {
    filter: brightness(1.08);
}

.forum-notice .notice-retry:disabled {
    opacity: .6;
    cursor: default;
}

@media (max-width: 640px) {
    .forum-notice {
        top: 62px;
        padding: .6rem .7rem;
        gap: .5rem .6rem;
    }

    .forum-notice-icon {
        width: 28px;
        height: 28px;
        font-size: .85rem;
    }

    /* 第一行：图标 + 标题正文；「重新检测」落到下一行靠右 */
    .forum-notice-body {
        flex: 1 1 calc(100% - 40px);
    }

    .forum-notice .notice-retry {
        margin-left: auto;
    }
}

/* 论坛离线时卡片仍可点开项目/下载/在线，但整体不暗示「能进原帖」 */
.tool-card.forum-off .tool-copy {
    cursor: default;
}

.tool-card.forum-off:hover {
    border-color: var(--color-border);
    background: var(--color-surface);
}

.status.is-offline {
    border: 1px dashed var(--color-border);
    background: transparent;
}

.search-box {
    display: flex;
    flex: 1;
    align-items: center;
    gap: .6rem;
    /* 与右侧分类选择器同高（都 44px）：用固定高度而不是 min-height + 上下内边距，
       否则输入框会被行高撑高两三像素，两个控件并排时肉眼可见不齐 */
    height: 44px;
    box-sizing: border-box;
    border: 1px solid var(--color-border);
    border-radius: 6px;
    padding: 0 .9rem;
    background: var(--color-surface);
    transition: border-color .2s ease, box-shadow .2s ease;
}

.search-box:focus-within {
    border-color: var(--color-accent);
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--color-accent) 14%, transparent);
}

.search-box i {
    color: var(--color-accent);
    font-size: .95rem;
}

.search-box input {
    width: 100%;
    border: 0;
    outline: 0;
    background: transparent;
    color: var(--color-text);
    font: inherit;
}

.search-box input::placeholder {
    color: var(--color-gray);
    opacity: .8;
}

.result-count {
    flex: 0 0 auto;
    color: var(--color-gray);
    white-space: nowrap;
    font-size: .85rem;
}

/* 分类筛选：与搜索框同族的圆角选择器，左侧图标、右侧箭头，
   原生 select 隐去外观后铺满控件，这样选项文字多长都不会把旁边的标签挤扁 */
.category-filter {
    position: relative;
    display: inline-flex;
    align-items: center;
    flex: 0 0 auto;
    min-height: 44px;
    border: 1px solid var(--color-border);
    border-radius: 6px;
    padding: 0 2rem 0 .8rem;
    background: var(--color-surface);
    color: var(--color-gray);
    transition: border-color .2s ease, box-shadow .2s ease;
}

.category-filter:hover {
    border-color: color-mix(in srgb, var(--color-accent) 35%, var(--color-border));
}

.category-filter:focus-within {
    border-color: var(--color-accent);
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--color-accent) 14%, transparent);
}

.category-filter .filter-icon {
    margin-right: .5rem;
    color: var(--color-accent);
    font-size: .85rem;
    pointer-events: none;
}

.category-filter .filter-arrow {
    position: absolute;
    right: .75rem;
    color: var(--color-gray);
    font-size: .75rem;
    pointer-events: none;
}

.category-filter select {
    max-width: 12.5rem;
    border: 0;
    padding: 0;
    background: transparent;
    color: var(--color-text);
    font: inherit;
    font-size: .85rem;
    text-overflow: ellipsis;
    cursor: pointer;
    appearance: none;
    -webkit-appearance: none;
}

.category-filter select:focus {
    outline: none;
}

.category-filter select option {
    background: var(--color-surface);
    color: var(--color-text);
}

.category-filter select:focus-visible,
.tool-card .tool-copy:focus-visible,
.side-link:focus-visible {
    outline: 3px solid color-mix(in srgb, var(--color-accent) 28%, transparent);
    outline-offset: 2px;
}

.directory-section {
    margin: 1.75rem 0 2rem;
}

.directory-section:last-child {
    margin-bottom: .25rem;
}

.directory-section h2 {
    display: flex;
    align-items: center;
    gap: .55rem;
    margin-top: 0;
    margin-bottom: .9rem;
    border-bottom: 1px solid var(--color-border);
    padding-bottom: .5rem;
    color: var(--color-text);
    font-size: 1.2rem;
}

.directory-section h2 small {
    color: var(--color-gray);
    font: .75rem sans-serif;
    font-weight: normal;
}

/* 瀑布流：列数用 column-count 控制，不写死列宽——
   固定列宽在窄屏/高 DPI 下很容易算出「只够一列」或「挤成三列」，
   列数配合断点才是可预期的；卡片高度仍随名称/描述行数自然参差 */
.tool-grid {
    column-count: 2;
    column-gap: .65rem;
}

.tool-card {
    position: relative;
    display: flex;
    min-height: 72px;
    align-items: center;
    gap: .7rem;
    overflow: hidden;
    border: 1px solid var(--color-border);
    border-radius: 7px;
    padding: .8rem;
    background: var(--color-surface);
    color: inherit;
    /* 多列布局里卡片必须整块移动，否则会被拦腰截断到下一列 */
    break-inside: avoid;
    margin-bottom: .65rem;
    /* 建立层叠上下文，让 .tool-hit 热区正好落在卡片背景之上、正文之下
       （正文仍可拖选，留白处点击也能触发跳转） */
    isolation: isolate;
    transition: border-color .2s ease, background-color .2s ease;
}

.tool-card:hover {
    border-color: var(--color-accent);
    background: var(--color-surface-muted);
}

.tool-copy {
    display: flex;
    min-width: 0;
    flex: 1;
    flex-direction: column;
    gap: .2rem;
    border: 0;
    padding: 0;
    background: none;
    color: inherit;
    text-align: left;
    font: inherit;
    text-decoration: none;
    cursor: pointer;
}

/* 整卡点击热区：铺满卡片，使箭头、卡片留白等非文字区域点击也能跳转
   （窄屏换行后右侧同样是可点区域），与「整卡可点」的视觉预期一致 */
.tool-hit {
    position: absolute;
    inset: 0;
    z-index: -1;
    border: 0;
    padding: 0;
    background: none;
    cursor: pointer;
}

.tool-copy strong {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    overflow-wrap: anywhere;
    -webkit-box-orient: vertical;
    overflow: hidden;
    color: var(--color-text);
    font-size: .96rem;
}

.tool-copy span {
    overflow: hidden;
    color: var(--color-gray);
    font-size: .78rem;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.tool-side {
    display: flex;
    flex: 0 0 auto;
    align-items: center;
    gap: .35rem;
    /* 装饰性元素不拦截点击，让点击落到整卡热区上；仅下方的地址按钮例外 */
    pointer-events: none;
}

/* 卡片右下角的三种地址入口：项目（仓库/主页）、在线（网页版/在线服务）、下载（安装包或网盘）。
   三者样式同族、只用色彩区分，避免卡片本身被按钮挤得过宽 */
.side-link {
    display: inline-flex;
    align-items: center;
    pointer-events: auto;
    border: 1px solid var(--color-border);
    border-radius: 4px;
    padding: .15rem .4rem;
    color: var(--color-gray);
    background: transparent;
    font-size: .68rem;
    text-decoration: none;
    white-space: nowrap;
    transition: border-color .2s ease, color .2s ease;
}

.side-link:hover {
    border-color: color-mix(in srgb, var(--color-accent) 45%, transparent);
    color: var(--color-accent-strong);
}

.side-link.is-project:hover {
    border-color: color-mix(in srgb, var(--color-accent) 45%, transparent);
}

.side-link.is-demo:hover {
    border-color: color-mix(in srgb, var(--color-featured) 55%, var(--color-border));
}

.side-link.is-download:hover {
    border-color: color-mix(in srgb, var(--color-border) 40%, var(--color-gray));
    color: var(--color-text);
}

/* 网盘提取码：可点，等宽字体便于抄写；复制后短暂变成「已复制」 */
.side-link.is-code {
    border-style: dashed;
    color: var(--color-text);
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    letter-spacing: .01em;
    cursor: copy;
}

.side-link.is-code:hover {
    border-color: color-mix(in srgb, var(--color-accent) 45%, transparent);
    color: var(--color-accent-strong);
}

.arrow {
    color: var(--color-accent);
    font: 1.1rem sans-serif;
    transition: transform .2s ease;
}

/* 整卡可点，hover 时箭头轻微外推，强化「点哪儿都能打开」的反馈 */
.tool-card:hover .arrow {
    transform: translate(2px, -2px);
}

.status {
    border-radius: 4px;
    padding: .15rem .35rem;
    color: var(--color-gray);
    background: var(--color-surface-muted);
    font-size: .68rem;
    white-space: nowrap;
}

/* 精华彩带：斜跨卡片右上角，由卡片圆角裁切，形成缎带效果
   尺寸与位置经过像素采样校准：彩带内沿必须落在右上角空白区（徽章/箭头之上），
   这样卡片无需额外 padding，同排卡片的盒高与文字基线才能完全一致 */
.ribbon {
    position: absolute;
    top: 5px;
    right: -46px;
    z-index: 1;
    width: 120px;
    padding: .06rem 0;
    transform: rotate(45deg);
    background: var(--color-featured);
    color: var(--color-featured-ink);
    font-size: .58rem;
    font-weight: 700;
    line-height: 1.25;
    letter-spacing: .1em;
    text-align: center;
    text-indent: .1em;
    white-space: nowrap;
    pointer-events: none;
}

.ribbon i {
    margin-right: .12rem;
    font-size: .52rem;
}

.tool-card.archived {
    background: var(--color-surface-muted);
    opacity: .8;
}

.tool-card.archived:hover {
    opacity: 1;
}

.tool-card.featured {
    border-color: color-mix(in srgb, var(--color-featured) 45%, var(--color-border));
    background: var(--color-surface);
}

.tool-card.featured:hover {
    border-color: var(--color-featured);
    background: var(--color-surface-muted);
}

.empty {
    padding: 2rem 1rem;
    text-align: center;
    color: var(--color-gray);
    border: 1px dashed var(--color-border);
    border-radius: 6px;
}

.directory-skeleton {
    display: grid;
    gap: 1rem;
}

.skeleton-toolbar {
    display: flex;
    align-items: center;
    gap: 1rem;
}

.skeleton-search,
.skeleton-count,
.skeleton-tabs span,
.skeleton-heading,
.skeleton-card span {
    display: block;
}

.skeleton-search {
    height: 44px;
    flex: 1;
    border: 1px solid var(--color-border);
    border-radius: 6px;
}

.skeleton-count {
    width: 68px;
    height: .85rem;
    flex: 0 0 auto;
    border-radius: 4px;
}

.skeleton-tabs {
    display: flex;
    gap: .4rem;
    padding-bottom: .75rem;
    border-bottom: 1px solid var(--color-border);
}

.skeleton-tabs span {
    height: 30px;
    border-radius: 5px;
}

.skeleton-section {
    display: grid;
    gap: .9rem;
    margin-top: .75rem;
}

.skeleton-heading {
    width: 28%;
    height: 1.2rem;
    border-radius: 4px;
}

.skeleton-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
    gap: .65rem;
}

.skeleton-card {
    display: grid;
    gap: .6rem;
    min-height: 72px;
    align-content: center;
    border: 1px solid var(--color-border);
    border-radius: 7px;
    padding: .8rem;
    background: var(--color-surface);
}

.skeleton-card span {
    height: .8rem;
    border-radius: 3px;
}

.skeleton-card .skeleton-name {
    width: 62%;
    height: .95rem;
}

.skeleton-card .skeleton-description {
    width: 86%;
}

@media (max-width: 640px) {
    /* 工具目录沿用正文的 20px 左右内边距：文章背景可以铺满屏幕，
       但搜索、筛选和工具卡片不能贴着设备边缘。 */

    /* 手机上：搜索框独占一行，分类选择器与计数并排第二行。
       不再给「分类」留文字标签，所以高 DPI / 极窄屏下也不会被挤成两行 */
    .directory-toolbar {
        align-items: stretch;
        gap: .5rem;
    }

    .search-box {
        flex: 1 1 100%;
    }

    .category-filter {
        flex: 1 1 auto;
        min-width: 0;
    }

    .category-filter select {
        width: 100%;
        max-width: none;
    }

    .result-count {
        align-self: center;
        margin-left: auto;
    }

    .tool-grid {
        column-gap: .5rem;
    }

    .tool-card {
        flex-wrap: wrap;
        gap: .3rem;
        margin-bottom: .5rem;
        padding: .5rem .55rem;
    }

    /* 文字占满整行，地址入口落到卡片底部一行 */
    .tool-copy {
        flex: 1 1 100%;
    }

    .tool-side {
        flex: 1 1 100%;
        flex-wrap: wrap;
        justify-content: flex-start;
        margin-top: .15rem;
    }

    /* 窄卡里可能出现「项目 + 下载 + 提取码」三枚入口，收紧一点并允许换行 */
    .side-link {
        padding: .12rem .3rem;
        font-size: .64rem;
    }

    .tool-side .arrow {
        margin-left: auto;
        font-size: 1rem;
    }

    /* 窄屏换行后 tool-copy 会占满整行，长名称可能伸到右上角彩带之下 */
    .tool-card.featured .tool-copy {
        padding-right: 2.9rem;
    }

    .skeleton-toolbar {
        align-items: stretch;
        flex-direction: column;
        gap: .55rem;
    }

    .skeleton-count {
        align-self: flex-end;
    }

    .skeleton-grid {
        display: block;
        column-count: 2;
        column-gap: .5rem;
    }

    .skeleton-card {
        margin-bottom: .5rem;
    }

    .directory-section {
        margin: 1.5rem 0;
    }

    .tool-copy strong,
    .tool-copy span {
        white-space: normal;
    }

    /* 两列时卡片只有 140px 左右：字号与字距收紧，让 AdvancedTimeIsland
       这类长驼峰名尽量一行放下；放不下才断字（overflow-wrap 兜底），
       绝不靠省略号把名称截掉 */
    .tool-copy strong {
        overflow-wrap: anywhere;
        text-overflow: clip;
        font-size: .84rem;
        letter-spacing: -.01em;
        line-height: 1.3;
    }

    /* 描述最多两行，既保证高度随内容变化，又不至于把卡片拉太长 */
    .tool-copy span {
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
    }

    .status {
        flex: 0 0 auto;
    }
}
</style>
