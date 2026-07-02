import type { ReactNode } from 'react'

/**
 * 极简 Markdown 渲染（自实现，零依赖）。
 * 安全策略：全程用 React 元素输出，绝不使用 dangerouslySetInnerHTML，
 * 因此用户输入天然被 React 转义，杜绝 XSS。
 *
 * 支持语法：
 * - # / ## / ### 标题（1~3 级）
 * - - [ ] / - [x] 任务清单（渲染为只读勾选框样式）
 * - - / * 无序清单
 * - > 引用
 * - --- 分隔线
 * - 行内：**粗体**、*斜体*、`行内代码`
 */

type Inline = { text: string; onToggleTask?: (line: number) => void }

/** 解析一行文本中的行内标记，返回 React 节点数组。顺序：代码 > 粗体 > 斜体。 */
function renderInline(text: string, keyBase: string): ReactNode[] {
  // 先按行内代码切分（代码内不再解析其它标记）
  const out: ReactNode[] = []
  const codeParts = text.split(/(`[^`]+`)/g)
  codeParts.forEach((part, ci) => {
    if (!part) return
    if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
      out.push(
        <code key={`${keyBase}-c${ci}`} className="wx-memo-code">
          {part.slice(1, -1)}
        </code>,
      )
      return
    }
    renderBoldItalic(part, `${keyBase}-b${ci}`, out)
  })
  return out
}

/** 递归解析 **粗体** 与 *斜体*。 */
function renderBoldItalic(text: string, keyBase: string, out: ReactNode[]): void {
  const boldParts = text.split(/(\*\*[^*]+\*\*)/g)
  boldParts.forEach((part, bi) => {
    if (!part) return
    if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
      out.push(<strong key={`${keyBase}-s${bi}`}>{part.slice(2, -2)}</strong>)
      return
    }
    // 斜体（单个 *，避免吞掉列表符号：此处 part 已不含列表前缀）
    const italicParts = part.split(/(\*[^*]+\*)/g)
    italicParts.forEach((ip, ii) => {
      if (!ip) return
      if (ip.startsWith('*') && ip.endsWith('*') && ip.length >= 2) {
        out.push(<em key={`${keyBase}-i${bi}-${ii}`}>{ip.slice(1, -1)}</em>)
      } else {
        out.push(<span key={`${keyBase}-t${bi}-${ii}`}>{ip}</span>)
      }
    })
  })
}

export interface MarkdownProps extends Inline {
  /** 勾选任务时回调（传入源文本中该行的行号），用于把 - [ ] 与 - [x] 互转。 */
  onToggleTask?: (line: number) => void
}

/** 把纯文本按行解析为块级元素。 */
export function Markdown({ text, onToggleTask }: MarkdownProps): ReactNode {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const blocks: ReactNode[] = []
  let listBuf: { node: ReactNode }[] = []
  let listType: 'ul' | 'task' | null = null

  const flushList = () => {
    if (listBuf.length === 0) return
    blocks.push(
      <ul key={`ul-${blocks.length}`} className={listType === 'task' ? 'wx-memo-tasks' : 'wx-memo-ul'}>
        {listBuf.map((it, i) => (
          <li key={i}>{it.node}</li>
        ))}
      </ul>,
    )
    listBuf = []
    listType = null
  }

  lines.forEach((raw, idx) => {
    const line = raw

    // 任务清单： - [ ] xxx / - [x] xxx
    const task = /^\s*[-*]\s+\[([ xX])\]\s?(.*)$/.exec(line)
    if (task) {
      if (listType && listType !== 'task') flushList()
      listType = 'task'
      const checked = task[1].toLowerCase() === 'x'
      const content = task[2]
      listBuf.push({
        node: (
          <label className={`wx-memo-task${checked ? ' done' : ''}`}>
            <input
              type="checkbox"
              checked={checked}
              onChange={() => onToggleTask?.(idx)}
              disabled={!onToggleTask}
            />
            <span>{renderInline(content, `tk${idx}`)}</span>
          </label>
        ),
      })
      return
    }

    // 无序清单： - xxx / * xxx
    const ul = /^\s*[-*]\s+(.*)$/.exec(line)
    if (ul) {
      if (listType && listType !== 'ul') flushList()
      listType = 'ul'
      listBuf.push({ node: renderInline(ul[1], `ul${idx}`) })
      return
    }

    // 非列表行：先收尾列表
    flushList()

    // 分隔线
    if (/^\s*---+\s*$/.test(line)) {
      blocks.push(<hr key={`hr-${idx}`} className="wx-memo-hr" />)
      return
    }

    // 引用
    const quote = /^\s*>\s?(.*)$/.exec(line)
    if (quote) {
      blocks.push(
        <blockquote key={`q-${idx}`} className="wx-memo-quote">
          {renderInline(quote[1], `q${idx}`)}
        </blockquote>,
      )
      return
    }

    // 标题 # / ## / ###
    const h = /^(#{1,3})\s+(.*)$/.exec(line)
    if (h) {
      const level = h[1].length
      const content = renderInline(h[2], `h${idx}`)
      const cls = `wx-memo-h${level}`
      if (level === 1) blocks.push(<h1 key={`h-${idx}`} className={cls}>{content}</h1>)
      else if (level === 2) blocks.push(<h2 key={`h-${idx}`} className={cls}>{content}</h2>)
      else blocks.push(<h3 key={`h-${idx}`} className={cls}>{content}</h3>)
      return
    }

    // 空行
    if (line.trim() === '') {
      blocks.push(<div key={`sp-${idx}`} className="wx-memo-spacer" />)
      return
    }

    // 普通段落
    blocks.push(
      <p key={`p-${idx}`} className="wx-memo-p">
        {renderInline(line, `p${idx}`)}
      </p>,
    )
  })

  flushList()
  return <div className="wx-memo-md">{blocks}</div>
}

/** 切换源文本第 line 行的任务勾选状态（- [ ] <-> - [x]）。 */
export function toggleTaskLine(text: string, line: number): string {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  if (line < 0 || line >= lines.length) return text
  lines[line] = lines[line].replace(/^(\s*[-*]\s+\[)([ xX])(\])/, (_m, pre, mark, post) =>
    `${pre}${mark.toLowerCase() === 'x' ? ' ' : 'x'}${post}`,
  )
  return lines.join('\n')
}
