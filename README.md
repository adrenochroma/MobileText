# MobileText — versão 0.3 (personalização)

Editor de documentos local para Android, desenvolvido com React, TypeScript, Vite, Capacitor e Tiptap.

## Recursos desta versão
- Interface minimalista em tema claro ou escuro.
- Cor de destaque personalizável.
- Papel de parede da interface com controle de intensidade; não interfere no papel do documento.
- Escolha de fonte para o texto do documento.
- Barra de ferramentas no topo, embaixo ou nas laterais (nas telas pequenas, as opções laterais se adaptam a uma barra horizontal).
- Documentos e preferências armazenados localmente no dispositivo.

## Aplicar a atualização
Substitua os arquivos `src/App.tsx`, `src/styles.css` e `src/editor/Editor.tsx` pelos arquivos deste pacote. Não apague os demais arquivos do projeto.

Depois, na pasta do projeto:

```bash
npm run build
npx cap sync android
npx cap open android
```

## Observações
O papel de parede é redimensionado e convertido para JPEG no próprio aparelho antes de ser salvo nas preferências locais. O documento continua com fundo branco. A exportação PDF/DOCX, sincronização e posicionamento livre de imagens ainda não fazem parte desta etapa.
