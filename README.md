# SDCodex

<p align="center"><img src="app/public/sdcodex.svg" alt="SDCodex" width="120"></p>

**SDCodex is a self-hosted workstation for discovering, managing, and using generative AI models.** Browse Civitai, index local model folders, manage downloads, and add focused tools from the plugin catalog.

| Model Explorer | Caption studio |
|---|---|
| ![Archived SDCodex model browser](docs/images/legacy-model-explorer.jpg) | ![Archived SDCodex caption studio](docs/images/legacy-caption-studio.jpg) |

*These archived screenshots reuse graphics from the original SDCodex README. The current interface has since evolved.*

## Features

- **Model Explorer:** Search Civitai models by type, base model, tags, and creator; inspect versions, files, metadata, and images.
- **Local Library:** Scan configured model directories, group files by category, read sidecar metadata, and explicitly identify unmatched models by hash.
- **Download queue:** Start and monitor model downloads, including previews and model updates.
- **Authentication:** Local accounts with administrator controls and optional OpenID Connect providers.
- **Assistant and MCP:** Configure an OpenAI-compatible assistant, use plugin actions, or expose the shared tool registry through the core MCP endpoint.
- **Plugins:** Install and update modular tools from Plugin Hub, with plugin pages, settings, storage mounts, and background task status integrated into the app.
- **Themes:** Choose built-in themes, save custom color themes, and set an optional login background.

## Install with Docker

Requirements: Docker Engine, Docker Compose v2, and OpenSSL. Clone the repository and run the CPU setup script:

```bash
git clone https://github.com/LainStable/SDCodex.git
cd SDCodex
./scripts/initial-build.sh
```

The script prepares `.env`, builds the image, and starts the app. Open [http://localhost:5000](http://localhost:5000). Use the printed bootstrap token to create the first administrator. Then remove `SDCODEX_BOOTSTRAP_TOKEN` from `.env` and recreate the service with the same Compose files. Keep any generated `docker-compose.override.yml` in the command if it contains plugin volume mounts.

For NVIDIA GPU access, install a compatible host driver and NVIDIA Container Toolkit, confirm `nvidia-smi` works, then run `./scripts/initial-build-gpu.sh`. The GPU compose override grants the container GPU access; individual plugins still need compatible libraries and model providers to use it.

The scripts are intended for a fresh installation and refuse to replace an existing `sdcodex` container or `sdcodex:latest` image. Update an existing installation through **Settings → Plugins & updates**. The container needs access to the Docker socket for in-app self-updates; treat access to the SDCodex host as trusted-administrator access.

Persistent data defaults to `./db` and `./models`. Plugin storage folders are declared by each plugin and can be adjusted from the plugin settings in SDCodex. Back up these folders and `.env` before moving the installation.

## Run from source

Use Python 3 and Node.js/npm. From the repository root:

```bash
./start.sh
```

This starts Flask at `http://localhost:5000` and the Vite development server at `http://localhost:5173`. Options include `--backend-only`, `--frontend-only`, and `--no-install`. For frontend-only development, from `app/` run `npm install` and `npm run dev`.

## First account and sign-in

The first server-backed account is created with the bootstrap token generated during initial setup. Remove the token after creating the administrator. Local passwords are stored as hashes and sessions use secure HTTP-only cookies when served over HTTPS. Administrators can configure OIDC providers under the authentication settings.

## Official plugins

Install plugins from the in-app **Plugin Hub**. Each plugin repository has setup details, storage options, and feature documentation:

| Plugin | Purpose |
|---|---|
| [ComfyCaption](plugins/ComfyCaption/README.md) | Caption images with vision-language models, process selected files in batches, and use ComfyUI custom nodes. |
| [Gallery](plugins/Gallery/README.md) | Browse disk-backed images and videos, inspect embedded prompts/workflows, and manage media. |
| [GalleryDL](plugins/GalleryDL/README.md) | Manage gallery-dl and yt-dlp downloads, OAuth, scheduled tasks, kiosks, and logs. |
| [Llamaccp](plugins/Llamaccp/README.md) | Manage local GGUF models and llama.cpp, chat, and configure agent skills and MCP servers. |
| [RemBG](plugins/RemBG/README.md) | Remove or replace image backgrounds, with preview and batch processing. |
| [AI Renamer](plugins/sdcodex-airenamer/README.md) | Review and apply AI-generated image or video filenames with safe batch rename and undo. |

See [SDCodex Plugin Hub](https://github.com/LainStable/SDCodex-Plugin-Hub) for the catalog and [Plugin Hub README](Plugin-Hub/README.md) for publishing information.

## Plugin development

A plugin is a Git repository with a `plugin.json` manifest and a Python entrypoint. The core can host static plugin pages, register Flask blueprints, mount persistent data directories, publish background task state, and expose declared assistant actions. See the individual plugin repositories for examples and the core project guide in `AGENTS.md` for the manifest and development conventions.

## Repositories

- [Core application](https://github.com/LainStable/SDCodex)
- [Plugin Hub catalog](https://github.com/LainStable/SDCodex-Plugin-Hub)
- [ComfyCaption](https://github.com/LainStable/SDCodex-ComfyCaption) · [Gallery](https://github.com/LainStable/SDCodex-Gallery) · [GalleryDL](https://github.com/LainStable/SDCodex-GalleryDL)
- [Llamaccp](https://github.com/LainStable/SDCodex-Llamaccp) · [RemBG](https://github.com/LainStable/SDCodex-RemBG) · [AI Renamer](https://github.com/LainStable/SDCodex-AiRenamer)

## License

SDCodex core is released under the MIT License. See each plugin repository for its license and any third-party notices.
