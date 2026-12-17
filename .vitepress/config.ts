import { defineConfigWithTheme } from 'vitepress'
import container from 'markdown-it-container'
import githubAlerts from 'markdown-it-github-alerts'
import taskLists from 'markdown-it-task-lists'
import fixKatex from './fix-katex'

const stylesheetRace = (urls: string[]) => `
  (() => {
    const urls = ${JSON.stringify(urls)}
    const links = urls.map(url => {
      const link = document.createElement('link')
      link.rel = 'stylesheet'
      link.media = 'print'
      link.href = url
      document.head.appendChild(link)
      return link
    })
    let settled = false
    const finish = link => {
      if (settled) return
      settled = true
      link.media = 'all'
      links.filter(item => item !== link).forEach(item => item.remove())
    }
    links.forEach(link => {
      link.onload = () => finish(link)
      link.onerror = () => link.remove()
    })
  })()
`

/* 首屏主题引导：站点配色全部挂在 html[data-theme] 上，而 data-theme 原本要等 Header.vue
   挂载后才写入，暗色访客会先看到一帧亮色。这里在样式生效前就把解析结果写进根元素。
   主题名与 localStorage 键必须和 .vitepress/theme/Header.vue 的 applyTheme() 保持一致 */
const themeBootstrap = `
  (() => {
    const mode = localStorage.getItem('theme-mode')
    const dark = window.matchMedia('(prefers-color-scheme: dark)').matches
    document.documentElement.dataset.theme = mode === 'dark' || mode === 'light' ? mode : dark ? 'dark' : 'light'
  })()
`

const uplImagePreview = (state: any, silent: boolean) => {
  const source = state.src.slice(state.pos)
  const match = source.match(/^\[upl-image-preview\s+([^\]]+)\]/)
  if (!match) return false

  const attributes: Record<string, string> = {}
  const attributePattern = /(\w+)=((?:"[^"]*")|(?:'[^']*')|(?:\{[^}]*\})|(?:\S+))/g
  for (const attribute of match[1].matchAll(attributePattern)) {
    attributes[attribute[1]] = attribute[2].replace(/^("|'|\{|)(.*?)("|'|\})$/, '$2')
  }
    if (!attributes.url || !/^https?:\/\//i.test(attributes.url)) return false

  if (!silent) {
    const token = state.push('image', 'img', 0)
    token.children = []
    token.content = attributes.alt === '{TEXT?}' ? '' : attributes.alt || ''
    token.attrSet('src', attributes.url)
    token.attrSet('alt', attributes.alt === '{TEXT?}' ? '' : attributes.alt || '')
    token.attrSet('class', 'upl-image-preview')
    token.attrSet('loading', 'lazy')
    token.attrSet('decoding', 'async')
    if (attributes.uuid) token.attrSet('data-uuid', attributes.uuid)
  }
  state.pos += match[0].length
  return true
}

const rubyAnnotation = (state: any, silent: boolean) => {
  const source = state.src.slice(state.pos)
  const match = source.match(/^\[([^\]\n]+)\]\{([^{}\n]+)\}/)
  if (!match) return false

  if (!silent) {
    const annotation = state.push('annotation_open', 'span', 1)
    annotation.attrSet('class', 'markdown-annotation')
    annotation.attrSet('tabindex', '0')
    state.push('annotation_base_open', 'span', 1)
    const baseTokens: any[] = []
    state.md.inline.parse(match[1], state.md, state.env, baseTokens)
    state.tokens.push(...baseTokens)
    state.push('annotation_base_close', 'span', -1)
    state.push('annotation_text_open', 'span', 1).attrSet('class', 'annotation-tooltip')
    const annotationTokens: any[] = []
    state.md.inline.parse(match[2], state.md, state.env, annotationTokens)
    state.tokens.push(...annotationTokens)
    state.push('annotation_text_close', 'span', -1)
    state.push('annotation_close', 'span', -1)
  }
  state.pos += match[0].length
  return true
}

const bilibiliVideo = (state: any, startLine: number, endLine: number, silent: boolean) => {
  const start = state.bMarks[startLine] + state.tShift[startLine]
  const end = state.eMarks[startLine]

  // Indented lines belong to code blocks and must not be converted.
  if (state.sCount[startLine] - state.blkIndent >= 4) return false

  const line = state.src.slice(start, end).trim()
  const match = line.match(/^https?:\/\/(?:www\.)?bilibili\.com\/video\/(BV[0-9A-Za-z]+)(?:\/?(?:\?[^\s]*)?)?$/i)
  if (!match) return false
  if (silent) return true

  let page = '1'
  try {
    const requestedPage = new URL(line).searchParams.get('p')
    if (requestedPage && /^\d+$/.test(requestedPage)) page = requestedPage
  } catch {}

  const token = state.push('bilibili_video', 'div', 0)
  token.block = true
  token.map = [startLine, startLine + 1]
  token.meta = { bvid: match[1], page }
  state.line = startLine + 1
  return true
}

/* Flarum 的剧透语法：一行 `>!内容!<`。
   不处理的话会被当成普通引用块，把 `>!` 和 `!<` 原样露出来。
   这里转成 <details> 折叠块：默认收起、点击展开。 */
const spoilerBlock = (state: any, startLine: number, endLine: number, silent: boolean) => {
  const start = state.bMarks[startLine] + state.tShift[startLine]
  const end = state.eMarks[startLine]

  // 缩进四格以上属于代码块，不转换
  if (state.sCount[startLine] - state.blkIndent >= 4) return false

  const line = state.src.slice(start, end).trim()
  const match = line.match(/^>!([\s\S]*?)!<$/)
  if (!match) return false
  if (silent) return true

  const token = state.push('spoiler', 'details', 0)
  token.block = true
  token.content = match[1].trim()
  token.map = [startLine, startLine + 1]
  token.markup = '>!'
  state.line = startLine + 1
  return true
}

/* 行内剧透：段子里夹的 `>!内容!<`，渲染成可点开的小块（CSS 负责遮住文字） */
const inlineSpoiler = (state: any, silent: boolean) => {
  const src = state.src.slice(state.pos)
  const match = src.match(/^>!([\s\S]*?)!</)
  if (!match) return false

  if (!silent) {
    const open = state.push('spoiler_inline_open', 'span', 1)
    open.attrSet('class', 'markdown-spoiler')
    open.attrSet('tabindex', '0')
    open.attrSet('title', '剧透内容，点击或聚焦显示')
    const inner: any[] = []
    state.md.inline.parse(match[1], state.md, state.env, inner)
    state.tokens.push(...inner)
    state.push('spoiler_inline_close', 'span', -1)
  }
  state.pos += match[0].length
  return true
}

export interface ThemeConfig {
  name?: string,
  cover?: string,
  bannerCover?: string,
  bannerDarkCover?: string,
  hello?: string,
  motto?: string | string[],
}
export default defineConfigWithTheme<ThemeConfig>({
  lang: 'zh-CN',
  title: 'MKStoler1024\'s Blog',
  base: '/',
  ignoreDeadLinks: ['/feed.rss'],
  vite: {
    css: {
      preprocessorOptions: {
        scss: {
          silenceDeprecations: ['legacy-js-api'],
        },
      },
    },
  },
  // from https://codybontecou.com/tailwindcss-with-vitepress.html
  head: [
    ['meta', { name: 'referrer', content: 'strict-origin-when-cross-origin' }],
    ['script', {}, themeBootstrap],
    ['script', { defer: true, src: 'https://vercount.one/js' }],
    ['link', { rel: 'preconnect', href: 'https://cdn.jsdelivr.net' }],
    ['link', { rel: 'preconnect', href: 'https://s4.zstatic.net' }],
    ['link', { rel: 'preconnect', href: 'https://fonts.googleapis.com' }],
    ['link', { rel: 'preconnect', href: 'https://google.fonts.ihwx.cn' }],
    ['script', {}, stylesheetRace([
      'https://cdn.jsdelivr.net/npm/@fortawesome/fontawesome-free@6.0.0/css/all.min.css',
      'https://s4.zstatic.net/npm/@fortawesome/fontawesome-free@6.0.0/css/all.min.css',
    ])],
    ['script', {}, stylesheetRace([
      'https://fonts.googleapis.com/css?family=Noto+Serif+SC',
      'https://google.fonts.ihwx.cn/css?family=Noto+Serif+SC',
    ])],
  ],
  markdown: {
    // 双主题高亮：shiki 会同时输出 --shiki-light / --shiki-dark 与明暗底色变量，
    // 由下面的 CSS 按 html[data-theme] 切换（只用单主题时暗色下会拿亮色配色，代码块会花）
    theme: {
      light: 'github-light',
      dark: 'github-dark',
    },
    lineNumbers: true,
    breaks: true,
    headers: true,
    config: md => {
      md.block.ruler.before('blockquote', 'spoiler', spoilerBlock)
      md.renderer.rules.spoiler = (tokens, index) =>
        `<details class="spoiler"><summary>剧透内容 · 点击展开</summary><div class="spoiler-body">${md.renderInline(tokens[index].content)}</div></details>\n`
      md.block.ruler.before('paragraph', 'bilibili-video', bilibiliVideo)
      md.renderer.rules.bilibili_video = (tokens, index) => {
        const { bvid, page } = tokens[index].meta
        const playerUrl = `https://player.bilibili.com/player.html?isOutside=true&bvid=${encodeURIComponent(bvid)}&p=${encodeURIComponent(page)}&high_quality=1&danmaku=0&autoplay=0&loop=0`
        return `<div class="bilibili-video-card"><div class="bilibili-video-wrapper"><iframe src="${playerUrl}" title="哔哩哔哩视频 ${md.utils.escapeHtml(bvid)}" scrolling="no" frameborder="0" allow="fullscreen; picture-in-picture" allowfullscreen loading="lazy"></iframe></div></div>\n`
      }
      md.inline.ruler.before('link', 'upl-image-preview', uplImagePreview)
      md.inline.ruler.before('link', 'ruby-annotation', rubyAnnotation)
      md.inline.ruler.before('link', 'spoiler', inlineSpoiler)
      md.use(container, 'navbox')
      md.use(githubAlerts)
      md.use(taskLists)
      md.use(fixKatex)

      // 表格外面套一层滚动容器（样式见 article.css 的 .table-wrap）：
      // 窄屏上宽表格自己横向滚动，而不是把整页撑宽；
      // 也不能只给 table 加 overflow（table 的 display 一改，格子会被挤成一列一个字）
      const renderToken = (tokens, index, options, env, self) => self.renderToken(tokens, index, options)
      const tableOpen = md.renderer.rules.table_open || renderToken
      const tableClose = md.renderer.rules.table_close || renderToken
      md.renderer.rules.table_open = (tokens, index, options, env, self) =>
        `<div class="table-wrap">${tableOpen(tokens, index, options, env, self)}`
      md.renderer.rules.table_close = (tokens, index, options, env, self) =>
        `${tableClose(tokens, index, options, env, self)}</div>`
    }
  },
  themeConfig: {
    name: 'MKStoler1024',
    motto: [
      '浮霞掠影，归胜于人。',
      '岁月不居，时节如流。',
      '博观而约取，厚积而薄发。',
    ],
    hello: 'MKStoler1024\'s Blog',
    // 文章默认头图继续使用原来的随机图片；首页 Banner 单独使用昼/夜两张水彩图
    cover: 'https://bing.biturl.top/?resolution=1920&format=image&index=0&mkt=zh-CN',
    bannerCover: '/banner.webp',
    bannerDarkCover: '/banner-night.webp',
  }
})
