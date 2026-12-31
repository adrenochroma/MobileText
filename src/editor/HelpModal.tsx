import { useState } from 'react'
import { BookOpen, ChevronDown, ChevronUp, FilePlus2, GraduationCap, Sparkles, Wrench, X } from 'lucide-react'
import { ACADEMIC_GUIDE_TOPICS, DOCUMENT_TEMPLATES, type DocumentTemplate } from '../data/templates'

type HelpTab = 'abnt' | 'app' | 'examples'

type Props = {
  onClose: () => void
  onCreateTemplate?: (template: DocumentTemplate) => void
}

export default function HelpModal({ onClose, onCreateTemplate }: Props) {
  const [tab, setTab] = useState<HelpTab>('abnt')
  const [openTopicId, setOpenTopicId] = useState<string>('generos')

  return (
    <div className="abnt-modal-backdrop" onClick={onClose}>
      <div className="abnt-modal help-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="help-modal-title">
        <div className="abnt-modal-header">
          <div className="help-title-lockup">
            <GraduationCap size={18} />
            <strong id="help-modal-title">Guia Acadêmico e Ajuda</strong>
          </div>
          <button type="button" className="plain-icon" aria-label="Fechar ajuda" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="help-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'abnt'}
            className={`help-tab${tab === 'abnt' ? ' is-active' : ''}`}
            onClick={() => setTab('abnt')}
          >
            <BookOpen size={14} />
            <span>O que é cada parte</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'examples'}
            className={`help-tab${tab === 'examples' ? ' is-active' : ''}`}
            onClick={() => setTab('examples')}
          >
            <Sparkles size={14} />
            <span>Exemplos prontos</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'app'}
            className={`help-tab${tab === 'app' ? ' is-active' : ''}`}
            onClick={() => setTab('app')}
          >
            <Wrench size={14} />
            <span>Usar o app</span>
          </button>
        </div>

        <div className="help-scroll-area">
          {tab === 'abnt' && (
            <div className="help-topic-list">
              <p className="help-intro">
                Não sabe por onde começar um artigo, ensaio ou resenha? Toque em qualquer parte abaixo para entender na prática para que ela serve e como montar.
              </p>
              {ACADEMIC_GUIDE_TOPICS.map((topic) => {
                const isOpen = openTopicId === topic.id
                return (
                  <article key={topic.id} className={`help-topic-card${isOpen ? ' is-open' : ''}`}>
                    <button
                      type="button"
                      className="help-topic-trigger"
                      aria-expanded={isOpen}
                      onClick={() => setOpenTopicId(isOpen ? '' : topic.id)}
                    >
                      <div className="help-topic-head">
                        <div className="help-topic-title-row">
                          <strong>{topic.title}</strong>
                          {topic.norm && <span className="help-norm-pill">{topic.norm}</span>}
                        </div>
                        <small>{topic.summary}</small>
                      </div>
                      {isOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                    </button>

                    {isOpen && (
                      <div className="help-topic-body">
                        <p>{topic.whatIsIt}</p>
                        <ul className="help-bullets">
                          {topic.howToWrite.map((step, i) => (
                            <li key={i}>{step}</li>
                          ))}
                        </ul>
                        <div className="help-callout is-norm">
                          <strong>Padrão ABNT:</strong> {topic.abntRule}
                        </div>
                        <div className="help-callout is-tip">
                          <strong>No MobileText:</strong> {topic.inAppTip}
                        </div>
                      </div>
                    )}
                  </article>
                )
              })}
            </div>
          )}

          {tab === 'examples' && (
            <div className="help-examples-wrap">
              <p className="help-intro">
                Crie uma página de exemplo pronta e editável — o próprio texto funciona como um tutorial visual mostrando a formatação real na folha A4. Seu documento atual continua salvo separadamente.
              </p>
              <div className="template-list">
                {DOCUMENT_TEMPLATES.map((tpl) => (
                  <article key={tpl.id} className="template-card">
                    <div className="template-card-head">
                      <strong>{tpl.name}</strong>
                      <span className="template-badge">{tpl.badge}</span>
                    </div>
                    <p>{tpl.subtitle}</p>
                    <div className="template-tags">
                      {tpl.tags.map((tag) => (
                        <span key={tag}>{tag}</span>
                      ))}
                    </div>
                    {onCreateTemplate && (
                      <button
                        type="button"
                        className="template-use-btn"
                        onClick={() => {
                          onClose()
                          onCreateTemplate(tpl)
                        }}
                      >
                        <FilePlus2 size={15} />
                        <span>Abrir página de exemplo</span>
                      </button>
                    )}
                  </article>
                ))}
              </div>
            </div>
          )}

          {tab === 'app' && (
            <div className="abnt-help-body">
              <div className="help-tool-item">
                <strong>Sumário dinâmico (NBR 6027)</strong>
                <p>Insira pelo botão <strong>+</strong>. Sempre que adicionar ou renomear seções, toque no bloco do Sumário e clique em <strong>Atualizar sumário</strong>. Ali você também escolhe <em>Pontilhado</em>, <em>Tracejado</em>, <em>Linha reta</em> ou <em>Em branco</em>.</p>
              </div>
              <div className="help-tool-item">
                <strong>Seções e Subseções automáticas</strong>
                <p>Ao usar <strong>+ → Seção Primária</strong> ou <strong>Subseção</strong>, o aplicativo continua a numeração automaticamente (<code>1 → 2 → 3</code> e <code>1.1 → 1.2 → 2.1</code>). O <strong>Título do artigo</strong> fica fora do sumário automaticamente.</p>
              </div>
              <div className="help-tool-item">
                <strong>Régua Magnética ABNT</strong>
                <p>Toque no ícone de <strong>Régua</strong> na barra para alternar entre <em>0 cm · Sem recuo</em>, <em>1,25 cm · ABNT</em> e <em>4 cm · Citação</em> em 1 toque, ou arraste as alças <strong>1ª</strong> (primeira linha) e <strong>B</strong> (bloco) nos marcadores verdes.</p>
              </div>
              <div className="help-tool-item">
                <strong>Tabelas e Imagens</strong>
                <p>Toque em qualquer célula da tabela para abrir o menu colado a ela (adicionar linhas/colunas, cor, esticar/reduzir largura ou arrastar a alça lateral). Toque em uma imagem para recortar, alinhar e colocar Título/Fonte ABNT.</p>
              </div>
              <div className="help-tool-item">
                <strong>Zoom na folha e Exportação</strong>
                <p>Use o gesto de pinça com dois dedos sobre a página (ou os botões <strong>− / % / +</strong> no canto inferior direito). Em <strong>Exportar</strong>, escolha <em>Documento A4</em> (folha branca acadêmica) ou <em>Aparência do editor</em>.</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
