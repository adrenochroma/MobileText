import React, { useEffect, useRef, useState } from 'react'
import { NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react'
import Image from '@tiptap/extension-image'

function ResizableImageView({ node, updateAttributes, deleteNode, editor, getPos }: any) {
  const {
    src,
    alt,
    width = '360px',
    height = 'auto',
    posX = 0,
    posY = 0,
    cropTop = 0,
    cropRight = 0,
    cropBottom = 0,
    cropLeft = 0,
    freeStretch = false,
    caption = '',
    source = '',
    align = 'center', // 'left' | 'center' | 'right'
    flowMode = true   // true = encaixada no corpo do texto (sem cobrir); false = arraste livre
  } = node.attrs

  const [open, setOpen] = useState(false)
  const [activeTab, setActiveTab] = useState<'none' | 'edit' | 'meta' | 'move'>('none')
  const [cropping, setCropping] = useState(false)
  const [editingMeta, setEditingMeta] = useState(false)
  const [draftCaption, setDraftCaption] = useState(caption)
  const [draftSource, setDraftSource] = useState(source)

  const boxRef = useRef<HTMLDivElement | null>(null)
  const imgRef = useRef<HTMLImageElement | null>(null)

  useEffect(() => {
    setDraftCaption(caption)
    setDraftSource(source)
  }, [caption, source])

  // Fecha a barra ao clicar fora e oculta o menu de texto enquanto edita a foto
  useEffect(() => {
    if (!open) return
    document.body.classList.add('mt-img-editing')
    const onOutside = (ev: PointerEvent) => {
      if (boxRef.current && !boxRef.current.contains(ev.target as Node)) {
        setOpen(false)
    setActiveTab('none')
    setCropping(false)
    setEditingMeta(false)
      }
    }
    window.addEventListener('pointerdown', onOutside)
    return () => {
      document.body.classList.remove('mt-img-editing')
      window.removeEventListener('pointerdown', onOutside)
    }
  }, [open])

  const closeAll = (e?: React.MouseEvent) => {
    e?.stopPropagation()
    setOpen(false)
    setActiveTab('none')
    setCropping(false)
    setEditingMeta(false)
  }

  // Arraste livre (translate) — só ativo quando flowMode === false
  const onTouchStartDrag = (e: React.TouchEvent) => {
    if (flowMode) {
      if ((e.target as HTMLElement).closest('button, input, .mt-handle, .mt-crop-panel, .mt-meta-panel, .mt-res-img-toolbar')) {
        return
      }
      const touch = e.touches[0]
      if (!touch || !editor || typeof getPos !== 'function') return

      // Cria a linha guia visual que acompanha o dedo
      const indicator = document.createElement('div')
      indicator.style.cssText = 'position:fixed;left:8%;right:8%;height:3px;background:#6366f1;border-radius:999px;z-index:9999;pointer-events:none;box-shadow:0 0 8px rgba(99,102,241,0.7);display:none;'
      document.body.appendChild(indicator)

      let targetPos: number | null = null

      const onFlowMove = (ev: TouchEvent) => {
        const t = ev.touches[0]
        if (!t) return
        ev.preventDefault()

        // Auto-scroll suave ao chegar perto das bordas
        if (t.clientY < 140) window.scrollBy(0, -14)
        else if (t.clientY > window.innerHeight - 110) window.scrollBy(0, 14)

        // Encontra exatamente qual linha/bloco está embaixo do dedo
        const coords = editor.view.posAtCoords({ left: t.clientX, top: t.clientY })
        if (coords) {
          const { doc } = editor.state
          const $p = doc.resolve(coords.pos)
          const idx = $p.index(0)
          let acc = 0
          for (let i = 0; i < idx; i++) acc += doc.child(i).nodeSize
          targetPos = acc
          indicator.style.display = 'block'
          indicator.style.top = `${t.clientY}px`
        }
      }

      const onFlowEnd = () => {
        window.removeEventListener('touchmove', onFlowMove)
        window.removeEventListener('touchend', onFlowEnd)
        indicator.remove()

        if (targetPos === null) return
        try {
          const fromPos = getPos()
          const { doc, tr } = editor.state
          const nodeAtFrom = doc.nodeAt(fromPos)
          if (!nodeAtFrom || targetPos === fromPos || targetPos === fromPos + nodeAtFrom.nodeSize) return

          if (targetPos < fromPos) {
            tr.delete(fromPos, fromPos + nodeAtFrom.nodeSize)
            tr.insert(targetPos, nodeAtFrom)
          } else {
            tr.insert(targetPos, nodeAtFrom)
            tr.delete(fromPos, fromPos + nodeAtFrom.nodeSize)
          }
          editor.view.dispatch(tr.scrollIntoView())
        } catch {}
      }

      window.addEventListener('touchmove', onFlowMove, { passive: false })
      window.addEventListener('touchend', onFlowEnd)
      return
    }
    if ((e.target as HTMLElement).closest('button, input, .mt-handle, .mt-crop-panel, .mt-meta-panel, .mt-res-img-toolbar')) {
      return
    }
    const touch = e.touches[0]
    if (!touch) return
    e.stopPropagation()
    setOpen(true)

    const box = boxRef.current
    if (!box) return

    const startX = touch.clientX
    const startY = touch.clientY
    const originX = Number(posX) || 0
    const originY = Number(posY) || 0
    let lastX = originX
    let lastY = originY

    const onMove = (ev: TouchEvent) => {
      const t = ev.touches[0]
      if (!t) return
      ev.preventDefault()
      lastX = Math.round(originX + (t.clientX - startX))
      lastY = Math.round(originY + (t.clientY - startY))
      box.style.transform = `translate(${lastX}px, ${lastY}px)`
    }

    const onEnd = () => {
      window.removeEventListener('touchmove', onMove)
      window.removeEventListener('touchend', onEnd)
      if (lastX !== originX || lastY !== originY) {
        updateAttributes({ posX: lastX, posY: lastY })
      }
    }

    window.addEventListener('touchmove', onMove, { passive: false })
    window.addEventListener('touchend', onEnd)
  }

  const onFreeDragStart = (e: React.PointerEvent) => {
    if (flowMode) return
    if ((e.target as HTMLElement).closest('button, input, .mt-handle, .mt-crop-panel, .mt-meta-panel, .mt-res-img-toolbar')) {
      return
    }
    e.preventDefault()
    e.stopPropagation()
    setOpen(true)

    const box = boxRef.current
    if (!box) return
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId) } catch {}

    // Encontra o container que realmente tem barra de rolagem (pode ser um div ou a window)
    let scrollEl: HTMLElement | Window = window
    let parent = box.parentElement
    while (parent) {
      const style = window.getComputedStyle(parent)
      if (/(auto|scroll)/.test(style.overflowY) && parent.scrollHeight > parent.clientHeight) {
        scrollEl = parent
        break
      }
      parent = parent.parentElement
    }
    const getScrollY = () => (scrollEl === window ? window.scrollY : (scrollEl as HTMLElement).scrollTop)

    const startX = e.clientX
    const startY = e.clientY
    const startScrollY = getScrollY()
    const originX = Number(posX) || 0
    const originY = Number(posY) || 0
    let lastClientX = startX
    let lastClientY = startY
    let lastX = originX
    let lastY = originY
    let rafId = 0

    const updatePos = () => {
      const scrollDelta = getScrollY() - startScrollY
      lastX = Math.round(originX + (lastClientX - startX))
      lastY = Math.round(originY + (lastClientY - startY) + scrollDelta)
      box.style.transform = `translate(${lastX}px, ${lastY}px)`
    }

    const doScrollBoth = (dy: number) => {
      window.scrollBy(0, dy)
      if (scrollEl !== window) {
        (scrollEl as HTMLElement).scrollTop += dy
      }
      document.querySelectorAll('main, .editor-scroll, .editor-container, .page-viewport').forEach((el) => {
        const h = el as HTMLElement
        if (h.scrollHeight > h.clientHeight) h.scrollTop += dy
      })
    }

    const autoScrollLoop = () => {
      const topEdge = 180
      const bottomEdge = 120
      if (lastClientY < topEdge) {
        doScrollBoth(-18)
        updatePos()
      } else if (lastClientY > window.innerHeight - bottomEdge) {
        doScrollBoth(18)
        updatePos()
      }
      rafId = requestAnimationFrame(autoScrollLoop)
    }
    rafId = requestAnimationFrame(autoScrollLoop)

    const onMove = (ev: PointerEvent) => {
      lastClientX = ev.clientX
      lastClientY = ev.clientY
      updatePos()
    }

    const onUp = () => {
      cancelAnimationFrame(rafId)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      if (lastX !== originX || lastY !== originY) {
        updateAttributes({ posX: lastX, posY: lastY })
      }
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  // Redimensionamento fluido via DOM direto
  const onResizeStart = (e: React.PointerEvent, dir: 'se' | 'e' | 's') => {
    e.preventDefault()
    e.stopPropagation()
    const box = boxRef.current
    const el = imgRef.current
    if (!box || !el) return

    const rect = el.getBoundingClientRect()
    const startX = e.clientX
    const startY = e.clientY
    const startW = rect.width
    const startH = rect.height
    let nextW = startW
    let nextH = startH

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX
      const dy = ev.clientY - startY
      nextW = Math.max(60, Math.min(680, startW + (dir === 's' ? 0 : dx)))
      nextH = dir === 'e' ? startH : Math.max(40, Math.min(720, startH + dy))
      box.style.width = `${Math.round(nextW)}px`
      if (freeStretch && dir !== 'e') {
        el.style.height = `${Math.round(nextH)}px`
      }
    }

    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      updateAttributes({
        width: `${Math.round(nextW)}px`,
        height: freeStretch && dir !== 'e' ? `${Math.round(nextH)}px` : 'auto'
      })
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const moveBlock = (dir: -1 | 1) => {
    if (!editor || typeof getPos !== 'function') return
    try {
      const pos = getPos()
      const { doc, tr } = editor.state
      const $pos = doc.resolve(pos)
      const index = $pos.index(0)
      const targetIndex = index + dir
      if (targetIndex < 0 || targetIndex >= doc.childCount) return

      const nodeAtPos = doc.child(index)
      const targetNode = doc.child(targetIndex)
      let insertPos = pos

      if (dir === -1) {
        insertPos = pos - targetNode.nodeSize
        tr.delete(pos, pos + nodeAtPos.nodeSize)
        tr.insert(insertPos, nodeAtPos)
      } else {
        const afterTarget = pos + nodeAtPos.nodeSize + targetNode.nodeSize
        tr.insert(afterTarget, nodeAtPos)
        tr.delete(pos, pos + nodeAtPos.nodeSize)
      }
      editor.view.dispatch(tr.scrollIntoView())
    } catch {}
  }

  const cycleAlign = () => {
    const next = align === 'center' ? 'left' : align === 'left' ? 'right' : 'center'
    updateAttributes({ align: next, posX: 0, posY: 0 })
  }

  const toggleFlowMode = () => {
    updateAttributes({ flowMode: !flowMode, posX: 0, posY: 0 })
  }

  const alignLabel = align === 'left' ? 'Esquerda' : align === 'right' ? 'Direita' : 'Centro'

  return (
    <NodeViewWrapper
      className={`mt-res-img align-${align} ${flowMode ? 'is-flow' : 'is-free'} ${open ? 'is-selected' : ''}`}
      onDragStartCapture={(e: React.DragEvent) => {
        if (!flowMode || !e.dataTransfer) return
        const blank = new window.Image()
        blank.src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'
        e.dataTransfer.setDragImage(blank, 0, 0)
      }}
    >
      <div
        ref={boxRef}
        className="mt-res-img-inner" data-drag-handle={flowMode ? "" : undefined}
        onClick={(e) => { e.stopPropagation(); setOpen(true) }}
        onPointerDown={onFreeDragStart} onTouchStart={onTouchStartDrag}
        style={{
          width: width || '360px',
          maxWidth: '100%',
          transform: flowMode ? 'none' : `translate(${posX}px, ${posY}px)`,
          cursor: flowMode ? 'grab' : 'move',
          touchAction: flowMode ? 'auto' : 'none'
        }}
      >
        {open && (
          <div className="mt-res-img-toolbar-wrap" contentEditable={false}>
            <div className="mt-res-img-toolbar">
              <button type="button" onClick={closeAll}>OK</button>
              <button
                type="button"
                className={activeTab === 'edit' ? 'is-active' : ''}
                onClick={() => {
                  const next = activeTab === 'edit' ? 'none' : 'edit'
                  setActiveTab(next)
                  setEditingMeta(false)
                  if (next !== 'edit') setCropping(false)
                }}
              >
                Editar imagem
              </button>
              <button
                type="button"
                className={activeTab === 'meta' ? 'is-active' : ''}
                onClick={() => {
                  const next = activeTab === 'meta' ? 'none' : 'meta'
                  setActiveTab(next)
                  setEditingMeta(next === 'meta')
                  setCropping(false)
                }}
              >
                Título e legenda
              </button>
              <button
                type="button"
                className={activeTab === 'move' ? 'is-active' : ''}
                onClick={() => {
                  const next = activeTab === 'move' ? 'none' : 'move'
                  setActiveTab(next)
                  setEditingMeta(false)
                  setCropping(false)
                }}
              >
                Mover
              </button>
            </div>

            {activeTab === 'edit' && (
              <div className="mt-res-img-subtoolbar">
                <button type="button" onClick={() => setCropping((v) => !v)}>
                  {cropping ? 'Fechar recorte' : 'Recortar'}
                </button>
                <button type="button" onClick={() => updateAttributes({ freeStretch: !freeStretch })}>
                  {freeStretch ? 'Livre' : 'Proporção'}
                </button>
                <button type="button" onClick={() => deleteNode()}>Excluir</button>
              </div>
            )}

            {activeTab === 'move' && (
              <div className="mt-res-img-subtoolbar">
                <button type="button" onClick={() => moveBlock(-1)} title="Subir um parágrafo">▲ Subir</button>
                <button type="button" onClick={() => moveBlock(1)} title="Descer um parágrafo">▼ Descer</button>
                <button type="button" onClick={toggleFlowMode}>
                  {flowMode ? 'Adaptar: ON' : 'Arraste livre'}
                </button>
                <button type="button" onClick={cycleAlign}>{alignLabel}</button>
              </div>
            )}
          </div>
        )}

        {caption && <div className="mt-img-caption" contentEditable={false}>{caption}</div>}

        <img
          ref={imgRef}
          src={src}
          alt={alt || ''}
          draggable={false}

          style={{
            width: '100%',
            height: freeStretch ? (height || 'auto') : 'auto',
            objectFit: freeStretch ? 'fill' : 'contain',
            clipPath: `inset(${cropTop}% ${cropRight}% ${cropBottom}% ${cropLeft}%)`,
            userSelect: 'none'
          }}
        />

        {source && <div className="mt-img-source" contentEditable={false}>Fonte: {source}</div>}

        {open && (
          <>
            <span className="mt-handle se" onPointerDown={(e) => onResizeStart(e, 'se')} />
            <span className="mt-handle e" onPointerDown={(e) => onResizeStart(e, 'e')} />
            <span className="mt-handle s" onPointerDown={(e) => onResizeStart(e, 's')} />
          </>
        )}

        {open && cropping && (
          <div className="mt-crop-panel" contentEditable={false}>
            <label>Cima <input type="range" min={0} max={45} value={cropTop} onChange={(e) => updateAttributes({ cropTop: Number(e.target.value) })} /></label>
            <label>Baixo <input type="range" min={0} max={45} value={cropBottom} onChange={(e) => updateAttributes({ cropBottom: Number(e.target.value) })} /></label>
            <label>Esquerda <input type="range" min={0} max={45} value={cropLeft} onChange={(e) => updateAttributes({ cropLeft: Number(e.target.value) })} /></label>
            <label>Direita <input type="range" min={0} max={45} value={cropRight} onChange={(e) => updateAttributes({ cropRight: Number(e.target.value) })} /></label>
          </div>
        )}

        {open && editingMeta && (
          <div className="mt-meta-panel" contentEditable={false}>
            <input
              type="text"
              placeholder="Título ABNT (ex: Figura 1 – Título da imagem)"
              value={draftCaption}
              onChange={(e) => setDraftCaption(e.target.value)}
            />
            <input
              type="text"
              placeholder="Fonte / Legenda (ex: Elaborado pelo autor, 2026)"
              value={draftSource}
              onChange={(e) => setDraftSource(e.target.value)}
            />
            <button
              type="button"
              onClick={() => {
                updateAttributes({ caption: draftCaption.trim(), source: draftSource.trim() })
                setEditingMeta(false)
              }}
            >
              Salvar título e fonte
            </button>
          </div>
        )}
      </div>
    </NodeViewWrapper>
  )
}

export const ResizableImage = Image.extend({
  draggable: true,
  addAttributes() {
    return {
      ...this.parent?.(),
      width: { default: '360px' },
      height: { default: 'auto' },
      posX: { default: 0 },
      posY: { default: 0 },
      freeStretch: { default: false },
      flowMode: { default: true },
      align: { default: 'center' },
      caption: { default: '' },
      source: { default: '' },
      cropTop: { default: 0 },
      cropRight: { default: 0 },
      cropBottom: { default: 0 },
      cropLeft: { default: 0 }
    }
  },
  addNodeView() {
    return ReactNodeViewRenderer(ResizableImageView)
  }
})