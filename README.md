<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="frontend/public/siamsil-lockup-white.svg">
    <img src="frontend/public/siamsil-lockup-navy.svg" alt="Siamsil" width="340">
  </picture>

  <h1>Siamsil Literature</h1>
  <p><strong>Preserve the language. Empower the future.</strong></p>
  <p>Language · Literature · Knowledge · Learning · Intelligence</p>

  <p>
    <a href="https://siamsil.org"><strong>Explore Siamsil</strong></a> ·
    <a href="#platform">Platform</a> ·
    <a href="#quick-start">Quick start</a> ·
    <a href="#architecture">Architecture</a> ·
    <a href="#documentation">Documentation</a>
  </p>

  <p>
    <img alt="Next.js" src="https://img.shields.io/badge/Next.js-183153?style=flat-square&logo=next.js&logoColor=white">
    <img alt="FastAPI" src="https://img.shields.io/badge/FastAPI-183153?style=flat-square&logo=fastapi&logoColor=white">
    <img alt="PostgreSQL" src="https://img.shields.io/badge/PostgreSQL-183153?style=flat-square&logo=postgresql&logoColor=white">
    <img alt="MIT source code license" src="https://img.shields.io/badge/Code-MIT-D4AF37?style=flat-square">
  </p>
</div>

---

Siamsil Literature is the language and publishing platform of **Siamsil Technologies**, built initially for the Zomi community. It brings reference tools, scripture, cultural resources and learning together in one web-first, API-first experience.

> [!NOTE]
> **Release 1 — Language MVP.** The existing language tools are implemented; translation primarily retrieves stored matches and Siamsil Intelligence provides source-grounded assistance. Publisher, Bookstore transactions, account synchronization, paid subscriptions and native mobile apps are not released.

## Platform

| Experience | Purpose | Status |
| --- | --- | --- |
| [Dictionary](https://siamsil.org/zomidictionary) | English–Zomi lookup with sources and review labels | Available |
| [Translate](https://siamsil.org/zomitranslate) | Bidirectional stored translation retrieval | Available |
| [Bible](https://siamsil.org/bible) | Scripture reading, search and parallel editions | Available |
| [Library](https://siamsil.org/library) | Books, archives and cultural resources | Available |
| [Learn](https://siamsil.org/learning) | Reviewed phrases and learning progress | Available |
| [Intelligence](https://siamsil.org/chat) | Source-grounded language assistance | Available |
| [Church Hub](https://siamsil.org/church-manager/index.html) | Private, browser-local community tools | Available |
| [Workspace](https://siamsil.org/workspace) | Saved words, reading history, notes and appearance | Browser-local |
| [Publisher](https://siamsil.org/publisher) | Author submissions, editorial review and rights licensing | In development |
| [Bookstore](https://siamsil.org/bookstore) | Digital sales, personal libraries and royalties | In development |

### Access & membership

Essential language and scripture tools remain free. Starter ($4.99/month) and Pro ($19.99/month) are planned memberships for expanded AI and professional tools. Billing, book purchases and author payouts are planned to use Siamsil Pay; no live subscription or marketplace checkout is implemented here. See the [pricing page](https://siamsil.org/pricing) and [Publisher architecture](docs/PUBLISHER_ARCHITECTURE.md).

## Architecture

```mermaid
flowchart TD
    Web["Next.js · Literature web app"] --> API["FastAPI · Versioned API"]
    API --> SQL["PostgreSQL · Identity and application records"]
    API --> Data["SQLite · Language and Bible databases"]
    Rights["Source rights and editorial governance"] --> Data
    Rights -.-> SI["Future licensed publishing and AI datasets"]
```

| Layer | Technologies |
| --- | --- |
| Web | Next.js, React, TypeScript |
| API | FastAPI, Python, OpenAPI |
| Storage | PostgreSQL, SQLAlchemy, Alembic, SQLite FTS5 |
| Language engineering | Python data pipelines, retrieval and model evaluation |
| Operations | Docker, GitHub Actions, Coolify, Contabo, Cloudflare |

The public language name is **Zomi**; internal APIs and data use ISO 639-3 identifiers for compatibility. The detailed design and service boundaries are in [Architecture](docs/ARCHITECTURE.md).

## Quick start

Prerequisites: Python 3.12, Docker with Compose, and Node.js 22 for frontend development. The source code is public; the full language datasets are not. Full local reference data requires authorized access to the private source repository or an approved local data release. See [Language data](data/README.md) before building anything from source.

From the repository root, with the authorized source data available:

```bash
python3 -m pip install -r ml_pipeline/requirements.txt
python3 ml_pipeline/scripts/build_language_db.py
python3 ml_pipeline/scripts/import_usx_bibles.py
docker compose up --build
```

| Local service | Address |
| --- | --- |
| Web application | [localhost:3002](http://localhost:3002) |
| API health | [localhost:8001/health](http://localhost:8001/health) |
| PostgreSQL | `localhost:55433` (local default) |

For production, follow the [Coolify deployment guide](docs/DEPLOY_COOLIFY.md). Keep the data bundle, release pins and credentials private; do not publish source material or enable blocked datasets.

### Development checks

With development dependencies installed, run the following from the repository root. Backend integration tests additionally require a dedicated test database, as configured in [CI](.github/workflows/ci.yml).

```bash
python -m unittest discover -s backend/tests -p 'test_*.py'
cd frontend
npm ci
npm run lint
npm run typecheck
npm test
npm run build
```

## Repository layout

```text
frontend/      Next.js application and shared UI
backend/       FastAPI, identity, services and migrations
ml_pipeline/   Language data preparation and model evaluation
data/          Source metadata, rights and build configuration
deploy/        Deployment configuration
docs/          Architecture, governance and product roadmap
```

## Documentation

| Area | Reference |
| --- | --- |
| Product and delivery | [Production rules](docs/PRODUCTION_MASTER_BUILD_PROMPT.md) · [Implementation roadmap](docs/IMPLEMENTATION_ROADMAP.md) · [Roadmap](docs/ROADMAP.md) |
| Engineering | [Architecture](docs/ARCHITECTURE.md) · [Mobile and AI](docs/MOBILE_AI_ARCHITECTURE.md) · [Identity](docs/IDENTITY_AND_AUTHORIZATION.md) |
| Publishing | [Publisher architecture](docs/PUBLISHER_ARCHITECTURE.md) |
| Language and quality | [Zomi Standard Form](docs/SZSF.md) · [Evaluation](docs/EVALUATION_SET.md) |
| Data governance | [Data rights](docs/DATA_RIGHTS.md) · [Rights policy](docs/RIGHTS_POLICY.md) · [Governance](docs/GOVERNANCE.md) · [Data releases](docs/DATA_RELEASES.md) |
| Operations | [Deployment](docs/DEPLOY.md) · [Coolify](docs/DEPLOY_COOLIFY.md) · [Release verification](docs/RELEASE_VERIFICATION.md) |

## Trust, governance & licensing

- Source permissions and linguistic quality are separate decisions. Human editorial authority determines verified language content; AI suggestions are not approvals.
- New publishing editions must have documented, edition-specific rights for authorized distribution, training and retrieval. Rights are not granted merely by uploading a work. Third-party provider use requires a separate cleared scope.
- Restricted corpora, scripture, manuscript originals and private review data are not public training assets. See the [rights policy](docs/RIGHTS_POLICY.md) and [data governance](docs/DATA_GOVERNANCE.md).
- The [MIT License](LICENSE) covers the source code only. Language data, Bible text, lyrics, brand assets and model weights are excluded; see [license scope](LICENSE-SCOPE.md).

Contributions are welcome within the [contribution guidelines](CONTRIBUTING.md), [code of conduct](CODE_OF_CONDUCT.md) and [security policy](SECURITY.md).

---

<div align="center">
  <strong>Siamsil Technologies</strong><br>
  Language → Literature → Knowledge → Learning → Intelligence → Research → Discovery
</div>
