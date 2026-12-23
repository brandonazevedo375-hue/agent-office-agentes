# Escritorio de Agentes - como ligar

## 1. Instalar (uma vez)
Precisa do Node 20 ou mais novo.
    npm install
    npm run build

## 2. Ligar
    npm start
Abra no navegador: http://127.0.0.1:4317/#/office
Os 8 agentes aparecem sentados nas mesas, ociosos.

## 3. Colocar a IA (Gemini, OpenAI, Groq, OpenRouter, Ollama ou qualquer API compativel)
Clique em "Painel" (canto superior direito) > aba Configuracao.
Escolha o provedor, cole a chave e salve. A chave fica so no seu computador,
em ~/.agent-office-3d/ai.json, e nunca volta para a tela.
Tambem funciona por variavel de ambiente: AI_PROVIDER, AI_API_KEY, AI_MODEL, AI_BASE_URL.

## 4. Os 8 agentes
Cacador (acha clientes), Redator (escreve abordagens), Propostas (orcamentos),
Garimpo (vagas e freelas), Clipe (edicao de video), Social (conteudo),
Follow-up (acompanha leads), Analista (relatorios e estrategia).
Cada um fica na sua funcao e passa trabalho aos colegas com assign_task.
Para mudar nomes e instrucoes: crie ~/.agent-office-3d/agents.json.

## 5. Como voce controla
- Painel > Agentes: pedir uma tarefa ou "Rodar agora".
- Painel > Quadro: leads, rascunhos e relatorios. Voce APROVA cada rascunho.
- Clique num bonequinho e use Conversar para falar com ele.

## Regra de seguranca importante
Os agentes NUNCA enviam mensagem para ninguem. Tudo que vai para cliente
vira rascunho para voce aprovar, copiar e enviar. Isso protege seu WhatsApp,
Instagram e Messenger de bloqueio por spam.

## Ciclos automaticos
Cacador 30 min, Redator 20 min, Garimpo 45 min, Social 60 min,
Follow-up 90 min, Analista 120 min. Propostas e Clipe so quando alguem pede.
Cada ciclo usa sua cota de IA: ajuste o tempo em agents.json se o plano for pago por uso.
