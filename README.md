# Sistema do Salão — Guia de Operação

## Configuração

- Defina `NEXT_PUBLIC_APP_ID` para apontar o namespace de dados no Firestore.
- O app usa Firebase Web; mantenha regras e índices configurados no console do Firebase.

## Datas e Relatórios

- Fichas salvam `dateTs` (Timestamp). Dados antigos com `date` string continuam válidos.
- Fechamento e Financeiro leem ambos formatos e unem os resultados.

## Nuvem

- Semanais: `artifacts/${APP_ID}/public/data/fechamentos_semanais`.
- Mensais: `artifacts/${APP_ID}/public/data/fechamentos_mensais`.
- Exportações: CSV (livro-caixa), PDF (resumo), JSON.

## Manutenção

- Corrigir datas antigas: botão “Corrigir Datas” na aba Fechamento adiciona `dateTs` sem alterar valores.
- Logs/DevTools no Electron ficam desativados em produção.

## Boas práticas

- Use `Timestamp` para novas gravações de data.
- Evite imports não usados; rodar lint antes de deploy.

