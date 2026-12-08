import { useLocalStorage } from '@vueuse/core'
import { compact } from 'es-toolkit'
import { ref } from 'vue'

import { resolveLiveDesignSystemContract } from '@/app/ai/uiux-packs/contract'
import { enabledUIUXPacks } from '@/app/ai/uiux-packs/preferences'
import type { EditorStore } from '@/app/editor/active-store'

export interface HTMLPrototypeRecord {
  version: number
  title: string
  html: string
  summary: string
  librariesUsed: string[]
  updatedAt: number
}

export interface HTMLPrototypeHistory {
  activeVersion: number
  versions: HTMLPrototypeRecord[]
}

export interface HTMLPickedElementPayload {
  tag: string
  text: string
  selector: string
  classes: string
}

const STORAGE_KEY = 'open-pencil:html-prototype:v2'
const MAX_HTML_VERSIONS = 10
const DOWNLOAD_REVOKE_DELAY_MS = 1000

const histories = useLocalStorage<Partial<Record<string, HTMLPrototypeHistory>>>(
  STORAGE_KEY,
  {},
  { mergeDefaults: true }
)

/** Global state for the embedded HTML Interactive Prototype player modal. */
export const htmlPrototypeModalState = ref<{
  open: boolean
  docId: string | null
}>({
  open: false,
  docId: null
})

/** Pending element-pick draft from the HTML prototype player, consumed by the chat composer. */
export const pendingHTMLPickPrompt = ref<string | null>(null)

export function normalizeHTMLDocument(rawHTML: string, title: string): string {
  const trimmed = rawHTML.trim()
  const hasHTMLShell = /<!doctype\s+html|<html[\s>]/i.test(trimmed)
  if (hasHTMLShell) return trimmed
  const safeTitle = title.replace(/[<>&"]/g, '')
  return [
    '<!doctype html>',
    '<html lang="zh-CN">',
    '<head>',
    '<meta charset="utf-8" />',
    '<meta name="viewport" content="width=device-width, initial-scale=1" />',
    `<title>${safeTitle || 'Interactive Prototype'}</title>`,
    '</head>',
    '<body>',
    trimmed,
    '</body>',
    '</html>'
  ].join('\n')
}

const ELEMENT_PICKER_SCRIPT = `<script>
(function(){
  if (window.__opPickerInstalled) return;
  window.__opPickerInstalled = true;
  let active = false;
  let box = null;
  let label = null;
  function ensureUI() {
    if (box) return;
    box = document.createElement('div');
    box.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483646;border:2px solid #6366f1;background:#6366f120;border-radius:6px;display:none;transition:all 60ms ease-out;';
    label = document.createElement('div');
    label.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483647;background:#18181b;color:#fff;font:600 11px/1.2 system-ui,sans-serif;padding:3px 7px;border-radius:5px;display:none;white-space:nowrap;box-shadow:0 4px 12px #00000040;';
    document.documentElement.appendChild(box);
    document.documentElement.appendChild(label);
  }
  function hideUI() {
    if (box) box.style.display = 'none';
    if (label) label.style.display = 'none';
  }
  function describe(el) {
    const tag = (el.tagName || 'div').toLowerCase();
    const id = el.id ? '#' + el.id : '';
    const cls = typeof el.className === 'string'
      ? el.className.trim().split(/\\s+/).filter(Boolean).slice(0, 3).map((c) => '.' + c).join('')
      : '';
    const text = (el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 60);
    return { tag, text, selector: tag + id + cls, classes: cls };
  }
  window.addEventListener('message', function(e) {
    if (!e.data || e.data.type !== 'openpencil:picker') return;
    active = Boolean(e.data.enabled);
    document.documentElement.style.cursor = active ? 'crosshair' : '';
    if (!active) hideUI();
  });
  document.addEventListener('mousemove', function(e) {
    if (!active) return;
    const el = document.elementFromPoint(e.clientX, e.clientY);
    if (!el || el === box || el === label || el === document.documentElement || el === document.body) {
      hideUI();
      return;
    }
    ensureUI();
    const r = el.getBoundingClientRect();
    box.style.display = 'block';
    box.style.left = r.left + 'px';
    box.style.top = r.top + 'px';
    box.style.width = r.width + 'px';
    box.style.height = r.height + 'px';
    const info = describe(el);
    label.textContent = info.text ? info.tag + ' · ' + info.text.slice(0, 24) : info.selector;
    label.style.display = 'block';
    label.style.left = Math.max(8, r.left) + 'px';
    label.style.top = Math.max(8, r.top - 24) + 'px';
  }, true);
  document.addEventListener('click', function(e) {
    if (!active) return;
    const el = document.elementFromPoint(e.clientX, e.clientY);
    if (!el || el === box || el === label) return;
    e.preventDefault();
    e.stopPropagation();
    active = false;
    document.documentElement.style.cursor = '';
    hideUI();
    window.parent.postMessage({ type: 'openpencil:picked', payload: describe(el) }, '*');
  }, true);
})();
</script>`

/** Injects the lightweight pick-to-edit bridge only into the live preview Blob (never into exports). */
export function buildPreviewHTMLWithPicker(html: string): string {
  if (/<\/body>/i.test(html)) {
    return html.replace(/<\/body>/i, `${ELEMENT_PICKER_SCRIPT}\n</body>`)
  }
  return `${html}\n${ELEMENT_PICKER_SCRIPT}`
}

export function getHTMLPrototypeHistory(
  docId: string | null | undefined
): HTMLPrototypeHistory | null {
  if (!docId) return null
  return histories.value[docId] ?? null
}

export function getHTMLPrototype(docId: string | null | undefined): HTMLPrototypeRecord | null {
  const history = getHTMLPrototypeHistory(docId)
  if (!history) return null
  return (
    history.versions.find((v) => v.version === history.activeVersion) ??
    history.versions.at(-1) ??
    null
  )
}

export function setHTMLPrototype(
  docId: string,
  input: Omit<HTMLPrototypeRecord, 'version' | 'updatedAt'>
): HTMLPrototypeRecord {
  const existing = getHTMLPrototypeHistory(docId)
  const nextVersion = (existing?.versions.at(-1)?.version ?? 0) + 1
  const title = input.title.trim() || 'Interactive Prototype'
  const record: HTMLPrototypeRecord = {
    version: nextVersion,
    title,
    html: normalizeHTMLDocument(input.html, title),
    summary: input.summary.trim(),
    librariesUsed: input.librariesUsed.filter((item) => item.trim().length > 0),
    updatedAt: Date.now()
  }
  const versions = [...(existing?.versions ?? []), record].slice(-MAX_HTML_VERSIONS)
  histories.value = {
    ...histories.value,
    [docId]: {
      activeVersion: record.version,
      versions
    }
  }
  return record
}

export function selectHTMLPrototypeVersion(docId: string, version: number): void {
  const existing = getHTMLPrototypeHistory(docId)
  if (!existing || !existing.versions.some((v) => v.version === version)) return
  histories.value = {
    ...histories.value,
    [docId]: {
      ...existing,
      activeVersion: version
    }
  }
}

export function clearHTMLPrototype(docId: string): void {
  if (docId in histories.value) {
    histories.value = Object.fromEntries(
      Object.entries(histories.value).filter(([key]) => key !== docId)
    )
  }
  if (htmlPrototypeModalState.value.docId === docId) {
    htmlPrototypeModalState.value = { open: false, docId: null }
  }
}

export function openHTMLPrototypeModal(docId: string): void {
  htmlPrototypeModalState.value = { open: true, docId }
}

export function closeHTMLPrototypeModal(): void {
  htmlPrototypeModalState.value = { open: false, docId: htmlPrototypeModalState.value.docId }
}

export function queueHTMLPickPrompt(payload: HTMLPickedElementPayload): void {
  const snippet = payload.text ? `「${payload.text}」` : ''
  const target = `<${payload.tag}>${snippet}（${payload.selector}）`
  pendingHTMLPickPrompt.value = `针对 HTML 交互原型中的元素 ${target}，请局部修改为：`
}

export function downloadHTMLPrototype(record: HTMLPrototypeRecord): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return
  const slug =
    record.title
      .replace(/[\\/:*?"<>|]/g, '-')
      .replace(/\s+/g, '-')
      .slice(0, 60) || 'openpencil-prototype'
  const blob = new Blob([record.html], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${slug}-v${record.version}.html`
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), DOWNLOAD_REVOKE_DELAY_MS)
}

export function buildGenerateHTMLPrototypePrompt(store: EditorStore): string {
  const contract = resolveLiveDesignSystemContract(store)
  const page = store.graph.getNode(store.state.currentPageId)
  const screenNames = (page?.childIds ?? [])
    .map((id) => store.graph.getNode(id))
    .filter(
      (node): node is NonNullable<typeof node> =>
        node?.type === 'FRAME' && !node.name.toLowerCase().includes('design system')
    )
    .map((node) => node.name)
    .slice(0, 8)
  const packs = enabledUIUXPacks.value.map((p) => p.name)

  const lines = compact([
    '请基于当前已锁定的 Design System 和画面内容，生成一份 100% 纯净真实界面（零设计术语、零说明书废话）、可直接点击把玩的单文件 HTML 交互原型，并调用 `publish_html_prototype` 发布打开。',
    contract
      ? `请严格沿用已锁定的 Design System（${contract.title}，${contract.theme} 主题）的 :root CSS Variables、圆角与字体层次。`
      : '请沿用当前画布的当代视觉风格、配色与信息架构。',
    screenNames.length > 0 ? `需要覆盖并串联当前核心界面：${screenNames.join('、')}。` : null,
    packs.length > 0
      ? `请用真实的 CSS 物理弹簧过渡与原生 JS 状态机落地现代微交互（${packs.slice(0, 8).join('、')}），并覆盖真实交互状态（如空搜索态、加载骨架态、Sonner 撤销提示）。`
      : null,
    '要求：单文件自包含（内联 CSS + 原生 JS，不依赖外部 CDN 脚本）。'
  ])

  return lines.join('\n')
}
