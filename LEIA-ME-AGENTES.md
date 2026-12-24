# Agência de IA — como ligar

## 1. Instalar (uma vez)
Precisa do Node 20 ou mais novo.
    npm install
    npm run build

## 2. Ligar
    npm start
Abra no navegador: http://127.0.0.1:4317/#/office
Os 12 agentes aparecem sentados nas mesas, ociosos.

## 3. Colocar a IA (Gemini, OpenAI, Groq, OpenRouter, Ollama ou qualquer API compativel)
Clique em "Painel" (canto superior direito) > aba Configuracao.
Escolha o provedor, cole a chave e salve. A chave fica so no seu computador,
em ~/.agent-office-3d/ai.json, e nunca volta para a tela.
Tambem funciona por variavel de ambiente: AI_PROVIDER, AI_API_KEY, AI_MODEL, AI_BASE_URL.

## 4. Os 12 agentes (na ordem da empresa)
Diretor (coordena todos e entrega o relatorio "pronto para aprovacao").
Estrategia: Espiao de mercado (leads de negocios sem site + vagas e freelas),
Estrategista (estrategia, funil e prioridades), Copywriter (abordagens, legendas
e textos de venda).
Criacao: Editor de video (roteiros e pacotes de edicao), Motion designer
(roteiros de animacao quadro a quadro), Designer de carrossel (carrossel
completo, slide a slide), Designer de pagina (blueprint de pagina/site pronto
para montar no Wix).
Operacao: Social media (calendario e pacotes de conteudo), Gestor de trafego
(planos de campanha), Comercial (propostas, fechamento e follow-ups),
Cara da TI (diagnostico tecnico da operacao).
Cada um fica na sua funcao e passa trabalho ao proximo da esteira com assign_task.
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
Diretor 45 min, Espiao 30 min, Copywriter 20 min, Social media 60 min,
Paginas 60 min, Trafego 60 min, Motion 90 min, Carrossel 90 min,
Estrategista 120 min, TI 120 min. Comercial e Editor de video so quando
alguem pede (ou quando o Diretor atribui uma tarefa).
Cada ciclo usa sua cota de IA: ajuste o tempo em agents.json se o plano for pago por uso.
