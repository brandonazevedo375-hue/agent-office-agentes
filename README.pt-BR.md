<div align="center">

<img src="public/favicon.svg" alt="Logo da Agência de IA" width="88" height="88" />

# Agência de IA

**Seus agentes de IA. Seu escritório virtual.**

Oito agentes de IA trabalhando em um escritório 3D, em tempo real — cada um na sua
função, gerando leads, textos, propostas e relatórios como rascunhos para você aprovar.

[![Licença: MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-77DD77.svg)](LICENSE)
[![Node >= 20.19](https://img.shields.io/badge/node-%3E%3D20.19-77DD77?logo=node.js&logoColor=white)](https://nodejs.org/)

[English](README.md) · **Português (BR)**

[Versão hospedada](https://agent-office-agentes.onrender.com) ·
[Início rápido](#início-rápido) ·
[Como ligar os agentes](LEIA-ME-AGENTES.md)

</div>

---

## O que é

A **Agência de IA** é um escritório virtual 3D com uma equipe de 8 agentes de IA.
Você acompanha cada agente sentado na sua mesa, trabalhando de verdade: o bonequinho
muda de estado porque o ciclo do agente rodou — nada é animação fingida. Sem chave de
IA configurada, os agentes ficam parados de verdade.

## Os 8 agentes

| Agente | Função |
| --- | --- |
| Caçador | Acha clientes e oportunidades |
| Redator | Escreve abordagens e textos |
| Propostas | Monta orçamentos e propostas |
| Garimpo | Busca vagas e trabalhos freelance |
| Clipe | Trabalha com edição de vídeo |
| Social | Cria conteúdo para redes sociais |
| Follow-up | Acompanha leads e retornos |
| Analista | Relatórios e estratégia |

Cada agente tem missão e ferramentas próprias (busca na web, leitura de páginas e um
quadro de trabalho salvo em disco) e pode passar tarefas para os colegas. Nomes e
instruções podem ser ajustados em `~/.agent-office-3d/agents.json`.

## Regra de segurança

**Os agentes nunca enviam mensagem para ninguém.** Tudo que um agente produz vira
rascunho no quadro do Painel, para você aprovar, copiar e enviar. Isso protege suas
contas de bloqueios por spam.

## Início rápido

Precisa do Node.js 20.19 ou mais novo.

```bash
npm install
npm run build
npm start
```

Abra no navegador: <http://127.0.0.1:4317/#/office>

Os 8 agentes aparecem nas mesas, ociosos, esperando a configuração da IA.

## Configurar a IA

Clique em **Painel** (canto superior direito) → aba **Configuração**. Escolha o
provedor, cole a chave e salve. Provedores aceitos: Google Gemini, OpenAI, Groq,
OpenRouter, DeepSeek e provedores locais (Ollama, LM Studio), ou qualquer API
compatível com o formato da OpenAI.

A chave fica só na máquina onde o serviço roda, em `~/.agent-office-3d/ai.json`
(permissão 0600), e nunca volta para a tela. Também funciona por variáveis de
ambiente: `AI_PROVIDER`, `AI_API_KEY`, `AI_MODEL`, `AI_BASE_URL`.

No Painel você também:

- **Agentes:** pede uma tarefa ou dispara o ciclo de um agente ("Rodar agora");
- **Quadro:** vê leads, rascunhos e relatórios, e aprova/rejeita cada item;
- **Conversa:** clica em um agente para falar com ele (no modo em primeira pessoa,
  aproxime-se e use as teclas **V** para ver o que ele faz e **E** para conversar).

## Ciclos automáticos

Com a IA configurada, os agentes rodam ciclos periódicos: Caçador 30 min,
Redator 20 min, Garimpo 45 min, Social 60 min, Follow-up 90 min, Analista 120 min.
Propostas e Clipe trabalham quando alguém pede. Cada ciclo usa a cota do seu
provedor de IA — ajuste os tempos em `agents.json` se o plano for pago por uso.

## Rodando hospedado (servidor)

Para deixar a agência rodando em um servidor, com acesso pelo navegador:

```bash
npm start -- --host 0.0.0.0 --port $PORT --allow-remote --allowed-host seu-endereco.exemplo.com
```

Nesse modo o motor dos agentes, o Painel e a conversa com os agentes funcionam
também pela versão hospedada. A proteção de host continua ativa: só os nomes
liberados (`--allowed-host`, endereços locais e IPs) são aceitos.

## Tecnologia

React 19 + Three.js no frontend, servidor Node próprio (HTTP + WebSocket), TypeScript
e Vite. Os dados da agência (configuração, quadro e agentes) ficam em
`~/.agent-office-3d/`.

## Licença

[MIT](LICENSE)
