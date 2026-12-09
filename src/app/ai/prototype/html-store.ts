import { useLocalStorage } from '@vueuse/core'
import { compact } from 'es-toolkit'
import { ref } from 'vue'

import { recordDiagnostic } from '@/app/diagnostics/recorder'
import { resolveLiveDesignSystemContract } from '@/app/ai/uiux-packs/contract'
import { BUILT_IN_UIUX_PACKS } from '@/app/ai/uiux-packs/catalog'
import { enabledUIUXPacks } from '@/app/ai/uiux-packs/preferences'
import type { EditorStore } from '@/app/editor/active-store'

export type HTMLInteractionTrigger = 'click' | 'hover' | 'keydown' | 'hold' | 'scroll' | 'load'

export interface HTMLInteractionSpec {
  target: string
  selector?: string
  trigger: HTMLInteractionTrigger
  effect: string
  timing: string
  sourceKind: 'library' | 'custom'
  packName?: string
  componentName?: string
}

export interface HTMLPrototypeRecord {
  version: number
  title: string
  html: string
  summary: string
  librariesUsed: string[]
  interactions?: HTMLInteractionSpec[]
  updatedAt: number
}

export interface HTMLPrototypeLogEntry {
  id: number
  level: 'info' | 'warning' | 'error'
  message: string
  source: string
  timestamp: number
}

export interface HTMLStaticAuditResult {
  hasInteractivePath: boolean
  usesHardDisplayNoneSwitch: boolean
  warnings: string[]
  motionProvenance: {
    libraryCount: number
    customCount: number
    driftWarnings: string[]
  }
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
const MAX_PROTOTYPE_LOGS = 80
const DOWNLOAD_REVOKE_DELAY_MS = 1000
let nextLogId = 1

export const htmlPrototypeLogs = ref<HTMLPrototypeLogEntry[]>([])

export function pushHTMLPrototypeLog(
  level: HTMLPrototypeLogEntry['level'],
  message: string,
  source = 'player'
): void {
  const cleanMessage = message.trim().slice(0, 500)
  if (!cleanMessage) return
  const entry: HTMLPrototypeLogEntry = {
    id: nextLogId++,
    level,
    message: cleanMessage,
    source,
    timestamp: Date.now()
  }
  htmlPrototypeLogs.value = [...htmlPrototypeLogs.value.slice(-(MAX_PROTOTYPE_LOGS - 1)), entry]
  recordDiagnostic({
    category: 'prototype',
    level,
    name: 'runtime.error',
    attributes: {
      errorName: `PrototypePlayer(${source})`,
      message: cleanMessage
    }
  })
}

export function clearHTMLPrototypeLogs(): void {
  htmlPrototypeLogs.value = []
}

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

const PLAYER_HEAD_RUNTIME_SCRIPT = `<script>
(function(){
  if (window.__opRuntimeInstalled) return;
  window.__opRuntimeInstalled = true;
  function sendLog(level, args, source) {
    try {
      var text = Array.prototype.map.call(args, function(item) {
        if (typeof item === 'string') return item;
        if (item instanceof Error) return item.message || String(item);
        try { return JSON.stringify(item); } catch (_) { return String(item); }
      }).join(' ');
      window.parent.postMessage({ type: 'openpencil:log', level: level, message: text, source: source || 'console' }, '*');
    } catch (_) {}
  }
  var origLog = console.log;
  var origWarn = console.warn;
  var origError = console.error;
  console.log = function() { sendLog('info', arguments, 'console.log'); origLog && origLog.apply(console, arguments); };
  console.warn = function() { sendLog('warning', arguments, 'console.warn'); origWarn && origWarn.apply(console, arguments); };
  console.error = function() { sendLog('error', arguments, 'console.error'); origError && origError.apply(console, arguments); };
  window.addEventListener('error', function(e) {
    var msg = (e && e.message) ? (e.message + (e.lineno ? ' (line ' + e.lineno + ')' : '')) : 'Resource or script error';
    sendLog('error', [msg], 'window.onerror');
  }, true);
  window.addEventListener('unhandledrejection', function(e) {
    var reason = e && e.reason ? (e.reason.message || String(e.reason)) : 'Unhandled promise rejection';
    sendLog('error', [reason], 'unhandledrejection');
  });
  function notifyReady() {
    window.parent.postMessage({ type: 'openpencil:ready', title: document.title || '' }, '*');
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', notifyReady, { once: true });
  } else {
    notifyReady();
  }
})();
</script>`

const ELEMENT_PICKER_SCRIPT = `<style data-op-runtime>
[data-op-screen]{transition:opacity 220ms cubic-bezier(.22,1,.36,1),transform 240ms cubic-bezier(.22,1,.36,1);}
[data-op-screen]:not([data-active="true"]){opacity:0;pointer-events:none;position:absolute;inset:0;visibility:hidden;transform:translateY(6px) scale(.99);}
[data-op-screen][data-active="true"]{opacity:1;pointer-events:auto;visibility:visible;transform:none;}
</style><script>
(function(){
  if (window.__opPickerInstalled) return;
  window.__opPickerInstalled = true;
  let active = false;
  let box = null;
  let label = null;
  let flashBox = null;
  let flashTimer = null;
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
  function highlightSelector(selector, fallbackText) {
    var target = null;
    if (selector) {
      try { target = document.querySelector(selector); } catch (_) {}
    }
    if (!target && fallbackText) {
      var nodes = document.querySelectorAll('button,a,[role="tab"],[role="button"],input,section,article,div');
      for (var i = 0; i < nodes.length; i++) {
        var txt = (nodes[i].innerText || '').trim();
        if (txt && txt.indexOf(fallbackText) !== -1 && nodes[i].getBoundingClientRect().width > 0) {
          target = nodes[i];
          break;
        }
      }
    }
    if (!target) return;
    target.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
    setTimeout(function() {
      var r = target.getBoundingClientRect();
      if (!flashBox) {
        flashBox = document.createElement('div');
        flashBox.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483645;border:2px solid #6366f1;background:#6366f124;border-radius:10px;box-shadow:0 0 0 4px #6366f130;transition:opacity 240ms ease;';
        document.documentElement.appendChild(flashBox);
      }
      flashBox.style.left = Math.max(2, r.left - 4) + 'px';
      flashBox.style.top = Math.max(2, r.top - 4) + 'px';
      flashBox.style.width = (r.width + 8) + 'px';
      flashBox.style.height = (r.height + 8) + 'px';
      flashBox.style.opacity = '1';
      flashBox.style.display = 'block';
      clearTimeout(flashTimer);
      flashTimer = setTimeout(function() {
        if (flashBox) flashBox.style.opacity = '0';
      }, 1500);
    }, 180);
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
  // Built-in declarative state/screen primitives (data-op-go, data-op-toggle, data-op-tab)
  document.addEventListener('click', function(e) {
    if (active) return;
    var goEl = e.target && e.target.closest ? e.target.closest('[data-op-go]') : null;
    if (goEl) {
      var dest = goEl.getAttribute('data-op-go');
      var screens = document.querySelectorAll('[data-op-screen]');
      if (screens.length > 0 && dest) {
        screens.forEach(function(s) {
          s.setAttribute('data-active', s.getAttribute('data-op-screen') === dest ? 'true' : 'false');
        });
      }
    }
    var toggleEl = e.target && e.target.closest ? e.target.closest('[data-op-toggle]') : null;
    if (toggleEl) {
      var sel = toggleEl.getAttribute('data-op-toggle');
      var pane = sel ? document.getElementById(sel) || document.querySelector(sel) : null;
      if (pane) {
        var open = pane.getAttribute('data-open') === 'true';
        pane.setAttribute('data-open', open ? 'false' : 'true');
      }
    }
    var tabEl = e.target && e.target.closest ? e.target.closest('[data-op-tab]') : null;
    if (tabEl) {
      var group = tabEl.getAttribute('data-op-group') || 'default';
      var tabVal = tabEl.getAttribute('data-op-tab');
      document.querySelectorAll('[data-op-tab]').forEach(function(t) {
        if ((t.getAttribute('data-op-group') || 'default') === group) {
          t.setAttribute('data-active', t === tabEl ? 'true' : 'false');
        }
      });
      document.querySelectorAll('[data-op-panel]').forEach(function(p) {
        if ((p.getAttribute('data-op-group') || 'default') === group) {
          p.setAttribute('data-active', p.getAttribute('data-op-panel') === tabVal ? 'true' : 'false');
        }
      });
    }
  });
  window.addEventListener('message', function(e) {
    if (!e.data) return;
    if (e.data.type === 'openpencil:picker') {
      active = Boolean(e.data.enabled);
      document.documentElement.style.cursor = active ? 'crosshair' : '';
      if (!active) hideUI();
    } else if (e.data.type === 'openpencil:highlight') {
      highlightSelector(e.data.selector || '', e.data.target || '');
    }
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
  document.addEventListener('pointerdown', function(e) {
    if (!active) return;
    const el = document.elementFromPoint(e.clientX, e.clientY) || e.target;
    if (!el || el === box || el === label) return;
    e.preventDefault();
    e.stopPropagation();
  }, true);
  document.addEventListener('click', function(e) {
    if (!active) return;
    const el = document.elementFromPoint(e.clientX, e.clientY) || e.target;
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

/** Injects runtime log bridge, declarative screen/tab primitives, highlight & pick-to-edit into live preview HTML. */
export function buildPreviewHTMLWithPicker(html: string): string {
  let out = html
  if (/<head[^>]*>/i.test(out)) {
    out = out.replace(/<head[^>]*>/i, (match) => `${match}\n${PLAYER_HEAD_RUNTIME_SCRIPT}`)
  } else {
    out = `${PLAYER_HEAD_RUNTIME_SCRIPT}\n${out}`
  }
  const lower = out.toLowerCase()
  const lastBodyClose = lower.lastIndexOf('</body>')
  if (lastBodyClose !== -1) {
    return `${out.slice(0, lastBodyClose)}${ELEMENT_PICKER_SCRIPT}\n${out.slice(lastBodyClose)}`
  }
  return `${out}\n${ELEMENT_PICKER_SCRIPT}`
}

/**
 * Static audit for HTML prototypes: verifies clickability/interaction paths, warns against
 * transition-killing `display:none` screen switches, and cross-checks motion provenance against
 * the local UI/UX library specs.
 */
export function auditHTMLPrototypeStatic(
  html: string,
  interactions: readonly HTMLInteractionSpec[] = []
): HTMLStaticAuditResult {
  const hasInteractivePath =
    /\b(?:addEventListener|onclick|onchange|oninput|data-op-go|data-op-toggle|data-op-tab)\b/i.test(
      html
    ) || /<(?:details|dialog)\b/i.test(html)

  const usesHardDisplayNoneSwitch =
    /\.style\.display\s*=\s*['"]none['"]/i.test(html) &&
    !/data-op-screen|@starting-style/i.test(html)

  const warnings: string[] = []
  if (!hasInteractivePath) {
    warnings.push(
      'No interactive triggers detected (addEventListener / onclick / data-op-go / details / dialog). Prototype may be static.'
    )
  }
  if (usesHardDisplayNoneSwitch) {
    warnings.push(
      'Detected `.style.display = "none"` view toggling, which skips CSS transitions. Prefer `[data-op-screen]` / `data-active` opacity+transform or `@starting-style`.'
    )
  }

  let libraryCount = 0
  let customCount = 0
  const driftWarnings: string[] = []
  const packMap = new Map(BUILT_IN_UIUX_PACKS.map((pack) => [pack.name.toLowerCase(), pack]))

  for (const item of interactions) {
    if (item.sourceKind === 'library') {
      libraryCount += 1
      const pack = item.packName ? packMap.get(item.packName.toLowerCase()) : undefined
      if (!pack) {
        driftWarnings.push(
          `"${item.target}" cites unknown library "${item.packName ?? ''}" — verify pack name or mark as custom.`
        )
        continue
      }
      if (
        pack.name.toLowerCase().includes('coss') &&
        item.trigger === 'hover' &&
        /translateY|上浮|位移|lift/i.test(`${item.effect} ${item.timing}`)
      ) {
        driftWarnings.push(
          `"${item.target}" cites COSS UI on hover with translate/lift, which violates COSS UI's zero-displacement hover spec.`
        )
      }
    } else {
      customCount += 1
    }
  }

  return {
    hasInteractivePath,
    usesHardDisplayNoneSwitch,
    warnings,
    motionProvenance: {
      libraryCount,
      customCount,
      driftWarnings
    }
  }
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
    interactions: input.interactions ? [...input.interactions] : [],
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
