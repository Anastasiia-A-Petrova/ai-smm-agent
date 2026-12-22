# Calendar-driven SMM Multi-Agent System

![Node.js](https://img.shields.io/badge/Node.js-24.x-339933?logo=node.js&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-ES_Modules-F7DF1E?logo=javascript&logoColor=black)
![Gemini](https://img.shields.io/badge/AI-Gemini-4285F4?logo=google&logoColor=white)
![Groq](https://img.shields.io/badge/AI-Groq-F55036?logo=groq&logoColor=white)
![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)

**An AI-powered content assistant for social media communities focused on holidays, observances, commemorative dates, and calendar-based topics.**

[Русская версия](README.ru.md)

## Overview

This project is a multi-agent SMM assistant designed to support the content workflow of social media communities built around calendar events: public holidays, cultural and historical dates, religious observances, seasonal occasions, and other тематические поводы.

Instead of relying on a single AI prompt, the system uses specialized agents that handle different stages of content preparation — from researching calendar events and planning topics to writing, editing, fact-checking, and preparing visual content.

The system was developed and tested in the context of a real social media community, **«ЕСТЬ ПОВОД!»**, and is designed to be adaptable to other communities with similar editorial needs.

## Screenshots

### Dashboard

![Dashboard](screenshots/dashboard.png)

### Approval Queue

![Approval Queue](screenshots/approval-queue.png)

## Key Features

- **Calendar research** — discovers and analyzes upcoming holidays, observances, and commemorative dates.
- **Content planning** — turns calendar events into structured content ideas and publication plans.
- **AI-assisted writing** — creates social media drafts based on audience, brand identity, and editorial guidelines.
- **Editorial review** — improves drafts for clarity, consistency, tone, and content requirements.
- **Fact-checking** — provides an additional review stage for factual claims.
- **Content revision** — supports iterative improvements based on editorial feedback.
- **Approval workflow** — organizes drafts and their review status.
- **Visual content preparation** — generates image prompts and manages visual-generation tasks.
- **Dashboard** — provides a local interface for working with content and monitoring the workflow.

## Multi-Agent Architecture

The system separates content responsibilities between specialized agents:

| Agent | Responsibility |
|---|---|
| Calendar Researcher | Researches calendar events and potential content topics |
| Content Planner | Builds content plans from relevant events |
| Copywriter | Creates publication drafts |
| Editor | Reviews and improves text |
| Fact Checker | Performs an additional factual review |
| Revision Agent | Revises content based on feedback |
| Approval Manager | Manages the content approval workflow |
| Visual Prompt Generator | Prepares prompts for visual content |
| Visual Generator | Handles visual-generation tasks |

A daily orchestration script coordinates the workflow and connects its stages.

## Technology Stack

- **Node.js**
- **JavaScript (CommonJS)**
- **Google Gemini** via `@google/genai`
- **Groq** via `groq-sdk`
- **Cloudflare** integration for visual-generation workflows
- **HTML, CSS, and JavaScript** for the local dashboard

The project uses an AI routing layer to work with supported model providers.

## Project Structure

```text
.
├── prompts/             # Audience, brand, and agent instructions
├── scripts/             # Workflow entry points and utility scripts
├── src/
│   ├── agents/          # Specialized AI agents
│   ├── ai/              # AI routing and provider integrations
│   ├── dashboard/       # Local dashboard
│   └── sources/         # External data sources
├── data/                # Runtime research data
├── approvals/           # Approval workflow data
├── drafts/              # Generated content drafts
├── history/             # Execution history
├── plans/               # Content plans
├── research/            # Research outputs
└── visuals/             # Visual-generation queues and outputs
```

Runtime data and generated content are excluded from version control.

## Getting Started

### Requirements

- Node.js
- npm
- API credentials for the AI providers you intend to use

### Installation

Clone the repository and install dependencies:

```bash
git clone <repository-url>
cd est-povod-smm-agent
npm install
```

### Environment Configuration

Create your local environment file from the example:

```bash
cp .env.example .env
```

On Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

Configure the required API credentials and model settings in `.env`.

Available configuration variables:

```env
GEMINI_API_KEY=
GEMINI_MODEL=
GROQ_API_KEY=
GROQ_MODEL=
CLOUDFLARE_API_TOKEN=
CLOUDFLARE_ACCOUNT_ID=
```

Keep your actual `.env` file private. Never commit API keys or access tokens.

### Running the Workflow

The project provides standalone scripts for different workflow stages. For example:

```bash
node scripts/run-daily.js
```

Other scripts support calendar research, content planning, draft creation, review, approval, and revision.

The local dashboard is implemented in `src/dashboard/`.

Refer to individual scripts and their command-line options before running a specific workflow.

## Customization

The system is designed to be adapted to different calendar-based communities.

The `prompts/` directory contains configuration for:

- Target audience
- Brand identity and positioning
- Writing style
- Calendar research
- Content planning
- Visual content creation

These instructions can be adjusted to match a community's subject, audience, tone of voice, and editorial policy.

## Human-in-the-Loop

The system is designed to assist content production, not to replace editorial responsibility.

AI-generated research and drafts should be reviewed before publication. The approval workflow provides an additional control stage.

The project does not claim fully autonomous or automatic social media publishing.

## Project Status

This is an evolving personal development project built around practical SMM needs.

It has been used in a real community workflow, but it should be considered an experimental tool rather than a finished commercial product. Some components and workflows may require additional configuration or adaptation.

## Future Improvements

Potential areas for further development include:

- More calendar and research sources
- Improved factual verification
- Expanded platform-specific content formatting
- More flexible workflow configuration
- Better monitoring and reporting

