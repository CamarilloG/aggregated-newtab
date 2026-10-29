import { useRef, useState } from 'react'
import type { WidgetRenderProps } from '../kit'
import './qrcode.css'

export function Tile({ expand }: WidgetRenderProps) {
  return <button className="tile tile-qrcode qrcode-tile" onClick={expand}><span className="qrcode-symbol">▦</span><span><b>二维码</b><small>网址 / 文本生成</small></span><span className="qrcode-arrow">→</span></button>
}

export function Panel() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [value, setValue] = useState('https://')
  const [size, setSize] = useState('256')
  const [level, setLevel] = useState('M')
  const [message, setMessage] = useState('输入网址或文本，生成本地二维码。')
  const generate = async () => {
    if (!value.trim() || !canvasRef.current) return
    try {
      const QRCode = await import('qrcode')
      await QRCode.toCanvas(canvasRef.current, value.trim(), { width: Number(size), margin: 2, errorCorrectionLevel: level as 'L' | 'M' | 'Q' | 'H' })
      setMessage('二维码已生成，可复制或下载。')
    } catch { setMessage('二维码生成失败，请检查输入内容。') }
  }
  const download = () => {
    const canvas = canvasRef.current
    if (!canvas) return
    const a = document.createElement('a'); a.href = canvas.toDataURL('image/png'); a.download = 'qrcode.png'; a.click()
  }
  const copy = async () => {
    const canvas = canvasRef.current
    if (!canvas || !navigator.clipboard?.write) { setMessage('当前浏览器不支持复制图片，请使用下载。'); return }
    canvas.toBlob(async (blob) => { if (blob) { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); setMessage('二维码图片已复制。') } })
  }
  return <div className="qrcode-panel"><div className="qrcode-preview"><canvas ref={canvasRef} width="256" height="256" /></div><textarea value={value} onChange={(e) => setValue(e.target.value)} placeholder="输入网址、文本或联系方式" rows={3} /><div className="qrcode-options"><label>尺寸 <select value={size} onChange={(e) => setSize(e.target.value)}><option value="192">192px</option><option value="256">256px</option><option value="384">384px</option><option value="512">512px</option></select></label><label>纠错 <select value={level} onChange={(e) => setLevel(e.target.value)}><option value="L">低</option><option value="M">中</option><option value="Q">高</option><option value="H">最高</option></select></label></div><div className="qrcode-actions"><button className="primary" onClick={generate}>生成二维码</button><button onClick={copy}>复制图片</button><button onClick={download}>下载 PNG</button></div><small className="qrcode-message">{message}</small></div>
}
