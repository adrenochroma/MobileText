import { useCallback, useRef } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Image from '@tiptap/extension-image'
import Underline from '@tiptap/extension-underline'
import TextAlign from '@tiptap/extension-text-align'
import Placeholder from '@tiptap/extension-placeholder'
import {
  AlignCenter, AlignLeft, AlignRight, Bold, Heading1, Heading2,
  ImagePlus, Italic, List, ListOrdered, Quote, Redo2, Strikethrough,
  Underline as UnderlineIcon, Undo2,
} from 'lucide-react'

type Props = {
  content: Record<string, unknown>
  onChange: (content: Record<string, unknown>) => void
  toolbarPosition?: string
  documentTextColor?: string
}

export default function Editor({ content, onChange, toolbarPosition = 'top', documentTextColor = 'auto' }: Props) {
  const fileInput = useRef<HTMLInputElement>(null)
  const editor = useEditor({
    extensions: [
      StarterKit,
      Underline,
      Image.configure({ inline: false, allowBase64: true }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Placeholder.configure({ placeholder: 'Comece a escrever seu documento...' }),
    ],
    content,
    editorProps: {
      attributes: { class: 'document-content', spellcheck: 'true' },
    },
    onUpdate: ({ editor }) => onChange(editor.getJSON() as Record<string, unknown>),
  })

  const addImage = useCallback((file?: File) => {
    if (!file || !editor) return
    if (!file.type.startsWith('image/')) return
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        editor.chain().focus().setImage({ src: reader.result, alt: file.name }).run()
      }
    }
    reader.readAsDataURL(file)
  }, [editor])

  if (!editor) return null

  const tools = [
    { label: 'Desfazer', icon: Undo2, action: () => editor.chain().focus().undo().run(), disabled: !editor.can().undo() },
    { label: 'Refazer', icon: Redo2, action: () => editor.chain().focus().redo().run(), disabled: !editor.can().redo() },
    { label: 'Título 1', icon: Heading1, action: () => editor.chain().focus().toggleHeading({ level: 1 }).run(), active: editor.isActive('heading', { level: 1 }) },
    { label: 'Título 2', icon: Heading2, action: () => editor.chain().focus().toggleHeading({ level: 2 }).run(), active: editor.isActive('heading', { level: 2 }) },
    { label: 'Negrito', icon: Bold, action: () => editor.chain().focus().toggleBold().run(), active: editor.isActive('bold') },
    { label: 'Itálico', icon: Italic, action: () => editor.chain().focus().toggleItalic().run(), active: editor.isActive('italic') },
    { label: 'Sublinhado', icon: UnderlineIcon, action: () => editor.chain().focus().toggleUnderline().run(), active: editor.isActive('underline') },
    { label: 'Tachado', icon: Strikethrough, action: () => editor.chain().focus().toggleStrike().run(), active: editor.isActive('strike') },
    { label: 'Lista', icon: List, action: () => editor.chain().focus().toggleBulletList().run(), active: editor.isActive('bulletList') },
    { label: 'Lista numerada', icon: ListOrdered, action: () => editor.chain().focus().toggleOrderedList().run(), active: editor.isActive('orderedList') },
    { label: 'Citação', icon: Quote, action: () => editor.chain().focus().toggleBlockquote().run(), active: editor.isActive('blockquote') },
    { label: 'Alinhar à esquerda', icon: AlignLeft, action: () => editor.chain().focus().setTextAlign('left').run() },
    { label: 'Centralizar', icon: AlignCenter, action: () => editor.chain().focus().setTextAlign('center').run() },
    { label: 'Alinhar à direita', icon: AlignRight, action: () => editor.chain().focus().setTextAlign('right').run() },
  ]

  return (
    <div className={`editor-shell toolbar-${toolbarPosition}`}>
      <div className="toolbar" role="toolbar" aria-label="Formatação do texto">
        {tools.map(({ label, icon: Icon, action, active, disabled }) => (
          <button key={label} className={`tool-button ${active ? 'active' : ''}`} title={label} aria-label={label} disabled={disabled} onClick={action}>
            <Icon size={18} />
          </button>
        ))}
        <button className="tool-button" title="Inserir imagem" aria-label="Inserir imagem" onClick={() => fileInput.current?.click()}>
          <ImagePlus size={18} />
        </button>
        <input ref={fileInput} hidden type="file" accept="image/*" onChange={(event) => { addImage(event.target.files?.[0]); event.target.value = '' }} />
      </div>
      <div className="page-viewport">
        <div className="paper" style={{ '--document-text-color': documentTextColor === 'auto' ? 'var(--editor-auto-text)' : documentTextColor } as React.CSSProperties}>
          <EditorContent editor={editor} />
        </div>
      </div>
    </div>
  )
}
