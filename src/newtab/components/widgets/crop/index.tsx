import { useEffect, useRef, useState } from 'react'
import type { WidgetRenderProps } from '../kit'
import './crop.css'

export function Tile({ expand }: WidgetRenderProps) {
  return <button className="tile tile-crop crop-tile" onClick={expand}><span className="crop-symbol">✂️</span><span><b>图片裁剪</b><small>坐标 · 尺寸 · 导出</small></span><span className="crop-arrow">→</span></button>
}

export function Panel() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [source, setSource] = useState<HTMLImageElement | null>(null)
  const [url, setUrl] = useState('')
  const [x, setX] = useState('0'); const [y, setY] = useState('0')
  const [width, setWidth] = useState(''); const [height, setHeight] = useState('')
  const [message, setMessage] = useState('选择图片后输入裁剪区域。')
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])
  const choose = (file?: File) => {
    if (!file) return
    const nextUrl = URL.createObjectURL(file); const image = new Image()
    image.onload = () => { setSource(image); setUrl(nextUrl); setWidth(String(image.naturalWidth)); setHeight(String(image.naturalHeight)); setMessage(`${image.naturalWidth} × ${image.naturalHeight}，可调整裁剪区域。`) }
    image.src = nextUrl
  }
  const preview = () => {
    if (!source || !canvasRef.current) return
    const cropWidth = Math.max(1, Math.min(Number(width) || source.naturalWidth, source.naturalWidth - (Number(x) || 0)))
    const cropHeight = Math.max(1, Math.min(Number(height) || source.naturalHeight, source.naturalHeight - (Number(y) || 0)))
    const canvas = canvasRef.current; canvas.width = cropWidth; canvas.height = cropHeight
    canvas.getContext('2d')?.drawImage(source, Number(x) || 0, Number(y) || 0, cropWidth, cropHeight, 0, 0, cropWidth, cropHeight)
    setMessage(`预览区域：${cropWidth} × ${cropHeight}`)
  }
  const download = () => { preview(); const canvas = canvasRef.current; if (!canvas) return; const a = document.createElement('a'); a.href = canvas.toDataURL('image/png'); a.download = 'cropped.png'; a.click() }
  return <div className="crop-panel"><input type="file" accept="image/*" onChange={(e) => choose(e.target.files?.[0])} /><div className="crop-preview">{source ? <canvas ref={canvasRef} /> : <small>预览区域</small>}</div><div className="crop-fields"><label>X <input type="number" min="0" value={x} onChange={(e) => setX(e.target.value)} /></label><label>Y <input type="number" min="0" value={y} onChange={(e) => setY(e.target.value)} /></label><label>宽 <input type="number" min="1" value={width} onChange={(e) => setWidth(e.target.value)} /></label><label>高 <input type="number" min="1" value={height} onChange={(e) => setHeight(e.target.value)} /></label></div><div className="crop-actions"><button onClick={preview} disabled={!source}>预览</button><button className="primary" onClick={download} disabled={!source}>下载 PNG</button></div><small className="crop-message">{message}</small></div>
}
