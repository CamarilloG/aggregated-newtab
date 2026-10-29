import { useState } from 'react'
import type { WidgetRenderProps } from '../kit'
import './hash.css'

type Algorithm = 'SHA-1' | 'SHA-256' | 'SHA-384' | 'SHA-512'

function formatSize(size: number) { return size < 1024 * 1024 ? `${(size / 1024).toFixed(1)} KB` : `${(size / 1024 / 1024).toFixed(2)} MB` }

export function Tile({ expand }: WidgetRenderProps) {
  return <button className="tile tile-hash hash-tile" onClick={expand}><span className="hash-symbol">#</span><span><b>文件校验</b><small>SHA-1 · SHA-256</small></span><span className="hash-arrow">→</span></button>
}

export function Panel() {
  const [file, setFile] = useState<File | null>(null)
  const [algorithm, setAlgorithm] = useState<Algorithm>('SHA-256')
  const [digest, setDigest] = useState('')
  const [message, setMessage] = useState('选择文件后计算哈希，文件不会上传。')
  const calculate = async (nextFile = file, selectedAlgorithm = algorithm) => {
    if (!nextFile) return
    setFile(nextFile); setDigest(''); setMessage('正在本地计算……')
    try {
      const buffer = await crypto.subtle.digest(selectedAlgorithm, await nextFile.arrayBuffer())
      const hex = Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('')
      setDigest(hex); setMessage(`${formatSize(nextFile.size)} · ${selectedAlgorithm} 计算完成。`)
    } catch { setMessage('当前浏览器不支持该哈希算法。') }
  }
  const copy = async () => { if (digest) { await navigator.clipboard?.writeText(digest); setMessage('校验值已复制。') } }
  return <div className="hash-panel"><input type="file" onChange={(e) => void calculate(e.target.files?.[0])} /><div className="hash-controls"><label>算法 <select value={algorithm} onChange={(e) => { const next = e.target.value as Algorithm; setAlgorithm(next); if (file) void calculate(file, next) }}><option>SHA-1</option><option>SHA-256</option><option>SHA-384</option><option>SHA-512</option></select></label>{file && <span className="hash-file">{file.name}</span>}</div><div className="hash-output">{digest || '校验值会显示在这里'}</div><div className="hash-actions"><button className="primary" disabled={!file} onClick={() => void calculate()}>重新计算</button><button disabled={!digest} onClick={copy}>复制</button></div><small className="hash-message">{message}</small></div>
}
