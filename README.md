<div align="center">

<img src="public/favicon.svg" alt="Agência de IA logo" width="88" height="88" />

# Agência de IA

**Your AI agents. Your virtual office.**

Eight AI agents working in a 3D office, in real time — each one in its own role,
producing leads, copy, proposals and reports as drafts for you to approve.

[![License: MIT](https://img.shields.io/badge/license-MIT-77DD77.svg)](LICENSE)
[![Node >= 20.19](https://img.shields.io/badge/node-%3E%3D20.19-77DD77?logo=node.js&logoColor=white)](https://nodejs.org/)

**English** · [Português (BR)](README.pt-BR.md)

[Hosted version](https://agent-office-agentes.onrender.com) ·
[Quick start](#quick-start) ·
[Turning the agents on](LEIA-ME-AGENTES.md)

</div>

---

## What it is

**Agência de IA** ("AI Agency") is a virtual 3D office with a team of 8 AI agents.
You watch each agent at its desk, really working: the character changes state because
the agent's cycle actually ran — nothing is a fake animation. With no AI key
configured, the agents stay truly stopped.

## The 8 agents

| Agent | Role |
| --- | --- |
| Caçador | Finds clients and opportunities |
| Redator | Writes outreach and copy |
| Propostas | Builds quotes and proposals |
| Garimpo | Hunts jobs and freelance gigs |
| Clipe | Works on video editing |
| Social | Creates social media content |
| Follow-up | Tracks leads and replies |
| Analista | Reports and strategy |

Each agent has its own mission and tools (web search, page reading and a work board
persisted on disk) and can hand tasks to colleagues. Names and instructions can be
adjusted in `~/.agent-office-3d/agents.json`.

## Safety rule

**The agents never send messages to anyone.** Everything an agent produces becomes
a draft on the Panel board, for you to approve, copy and send. That keeps your
accounts safe from spam blocks.

## Quick start

Requires Node.js 20.19 or newer.

```bash
npm install
npm run build
npm start
```

Open in the browser: <http://127.0.0.1:4317/#/office>

The 8 agents show up at their desks, idle, waiting for the AI configuration.

## Configuring the AI

Click **Painel** (top right corner) → **Configuração** tab. Pick the provider, paste
the key and save. Accepted providers: Google Gemini, OpenAI, Groq, OpenRouter,
DeepSeek and local providers (Ollama, LM Studio), or any OpenAI-compatible API.

The key stays only on the machine running the service, in
`~/.agent-office-3d/ai.json` (mode 0600), and never comes back to the screen.
Environment variables also work: `AI_PROVIDER`, `AI_API_KEY`, `AI_MODEL`,
`AI_BASE_URL`.

In the Panel you can also:

- **Agents:** assign a task or trigger an agent's cycle ("Run now");
- **Board:** see leads, drafts and reports, and approve/reject each item;
- **Chat:** click an agent to talk to it (in first-person mode, walk up and use
  **V** to see what it is doing and **E** to chat).

## Automatic cycles

With the AI configured, agents run periodic cycles: Caçador 30 min, Redator 20 min,
Garimpo 45 min, Social 60 min, Follow-up 90 min, Analista 120 min. Propostas and
Clipe work on demand. Each cycle uses your AI provider quota — adjust the intervals
in `agents.json` if your plan is pay-per-use.

## Running hosted (server)

To keep the agency running on a server, reachable from the browser:

```bash
npm start -- --host 0.0.0.0 --port $PORT --allow-remote --allowed-host your-address.example.com
```

In this mode the agent engine, the Panel and the agent chat also work on the hosted
version. Host protection stays on: only allowed names (`--allowed-host`, loopback
names and IPs) are accepted.

## Tech

React 19 + Three.js on the frontend, a custom Node server (HTTP + WebSocket),
TypeScript and Vite. Agency data (configuration, board and agents) lives in
`~/.agent-office-3d/`.

## License

[MIT](LICENSE)
