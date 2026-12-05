<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

type Tool = { name: string, description?: string, url: string | null, productUrl?: string, downloadUrl?: string, demoUrl?: string, archived?: boolean, featured?: boolean }
type Section = { name: string, tools: Tool[] }

const query = ref('')
const activeSection = ref('全部')
const sections = ref<Section[]>([])
const loading = ref(true)
const loadError = ref(false)

const handleMissingUrl = (tool: Tool) => {
    window.alert(`${tool.name} 暂无可用地址，请等待后续补充。`)
}

onMounted(async () => {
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
            <div class="directory-toolbar">
                <label class="search-box"><i class="fa fa-search" aria-hidden="true"></i><input v-model="query" type="search"
                        placeholder="搜索软件名称或用途" aria-label="搜索工具" /></label>
                <span class="result-count">{{ visibleCount }} / {{ totalCount }} 项</span>
            </div>
            <label class="category-filter">
                <span>分类</span>
                <select v-model="activeSection" aria-label="按分类筛选工具">
                    <option v-for="name in sectionNames" :key="name" :value="name">{{ name }}</option>
                </select>
            </label>
            <div v-if="visibleSections.length" class="directory-sections" :key="activeSection">
                <section v-for="section in visibleSections" :key="section.name" class="directory-section">
                    <h2>{{ section.name }} <small>{{ section.tools.length }}</small></h2>
                    <div class="tool-grid">
                            <template v-for="tool in section.tools" :key="tool.name">
                                <div class="tool-card" :class="{ archived: tool.archived, featured: tool.featured, unavailable: !tool.url }">
                                    <span v-if="tool.featured" class="ribbon" title="精华推荐">
                                        <i class="fa fa-star" aria-hidden="true"></i>精华
                                    </span>
                                    <!-- 整卡点击热区：铺满卡片，让右侧箭头、卡片留白处点击也能跳转；
                                         它只是热区，对读屏与 Tab 隐藏，真正的链接仍是下面的 tool-copy -->
                                    <a v-if="tool.url" class="tool-hit" :href="tool.url" target="_blank" rel="noreferrer"
                                        aria-hidden="true" tabindex="-1"></a>
                                    <button v-else class="tool-hit" type="button" aria-hidden="true" tabindex="-1"
                                        @click="handleMissingUrl(tool)"></button>
                                    <a v-if="tool.url" class="tool-copy" :href="tool.url" target="_blank" rel="noreferrer">
                                        <strong>{{ tool.name }}</strong><span>{{ tool.description || '查看原帖' }}</span>
                                    </a>
                                    <button v-else class="tool-copy" type="button" @click="handleMissingUrl(tool)">
                                        <strong>{{ tool.name }}</strong><span>{{ tool.description || '暂无地址' }}</span>
                                    </button>
                                    <span class="tool-side">
                                        <a v-if="tool.productUrl" class="side-link is-project" :href="tool.productUrl"
                                            target="_blank" rel="noreferrer" title="项目地址：源码仓库或项目主页">项目</a>
                                        <a v-if="tool.demoUrl" class="side-link is-demo" :href="tool.demoUrl" target="_blank"
                                            rel="noreferrer" title="在线体验：网页版或在线服务">在线</a>
                                        <a v-if="tool.downloadUrl" class="side-link is-download" :href="tool.downloadUrl"
                                            target="_blank" rel="noreferrer" title="下载地址：安装包或网盘">下载</a>
                                        <span v-if="tool.archived" class="status">已归档</span>
                                        <span v-else-if="!tool.url" class="status">暂无地址</span>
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
    align-items: center;
    gap: 1rem;
    margin-bottom: 1rem;
}

.search-box {
    display: flex;
    flex: 1;
    align-items: center;
    gap: .6rem;
    min-height: 44px;
    border: 1px solid var(--color-border);
    border-radius: 6px;
    padding: .65rem .9rem;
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

.category-filter {
    display: flex;
    align-items: center;
    gap: .65rem;
    margin-bottom: 1.75rem;
    color: var(--color-gray);
    font-size: .85rem;
}

.category-filter select {
    width: min(100%, 360px);
    min-width: 0;
    border: 1px solid var(--color-border);
    border-radius: 5px;
    padding: .55rem .7rem;
    background: var(--color-surface);
    color: var(--color-text);
    cursor: pointer;
    font: inherit;
    transition: border-color .2s ease, box-shadow .2s ease;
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

.tool-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
    gap: .65rem;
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
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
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
    .directory-toolbar {
        align-items: stretch;
        flex-direction: column;
        gap: .55rem;
    }

    .result-count {
        align-self: flex-end;
    }

    .tool-grid {
        grid-template-columns: 1fr;
    }

    .tool-card {
        flex-wrap: wrap;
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
        grid-template-columns: 1fr;
    }

    .directory-section {
        margin: 1.5rem 0;
    }

    .tool-copy strong,
    .tool-copy span {
        white-space: normal;
    }

    .status {
        flex: 0 0 auto;
    }
}
</style>
