**[SDCodex](https://github.com/LainStable/SDCodex)** is a modular web application built with Flask for exploring, organizing, and managing Stable Diffusion and Generative AI models. It provides a clean, fast interface to browse Civitai models, organize your local library, and dynamically extend functionality through a **Plugin System**.

---

## 🏛️ Core Features

- **Model Explorer & Civitai Browser:** Browse AI models by type (Checkpoint, LoRA, VAE, etc.), base model (SD 1.5, SDXL, Flux, Pony, Wan Video, etc.), and tags.
- **Library Management:** Organize downloaded models, scan local directories, and see when a newer Civitai version is available. Open the model card, select that version, and use **Download update** in its Files section; this queues a new download and leaves the existing file in place.
- **Creator Profiles:** Explore creators and see all models associated with them.
- **Download Queue:** Integrated background download manager for model weights and previews.
- **Plugin System:** Install, update, and manage official and community plugins directly from GitHub repositories.

---
## 🧩 Plugin System

SDCodex features an extensible plugin architecture. The core application provides Home, Models, and Library. All additional features are modular plugins that can be installed from within the app:

### Official Plugins

1. **[SDCodex-ComfyCaption](https://github.com/LainStable/SDCodex-ComfyCaption)**
   - Auto-captioning with vision LLMs and JoyCaption.
   - Custom ComfyUI nodes (`comfyui-sdcodex`) to browse and load SDCodex galleries in workflows.

2. **[SDCodex-GalleryDL](https://github.com/LainStable/SDCodex-GalleryDL)**
   - Automated batch image download tasks using `gallery-dl` and `yt-dlp`.
   - Single-URL quick download with real-time log streaming.
   - Slideshow kiosks and OAuth credential management for Reddit, DeviantArt, Tumblr, Flickr, and more.

3. **[SDCodex-RemBG](https://github.com/LainStable/SDCodex-RemBG)**
   - High-accuracy background removal and replacement powered by BiRefNet.
   - Quick BG Remove, BG Replace (custom colors/images), and Background Batch Processing.

4. **[SDCodex-Gallery](https://github.com/LainStable/SDCodex-Gallery)**
   - a disk-backed media gallery that scans folders directly from disk
   - reads image captions, SD prompts and ComfyUI workflows from the images' own metadata and lets you download  
     any ComfyUI workflow as JSON

5. **[SDCodex-AiRenamer](https://github.com/LainStable/SDCodex-AiRenamer)**
   - Stage image and video files, preview AI-generated filenames, then apply or undo batch renames.

## 🔐 Users & SSO (local auth + OpenID Connect)

- **First account setup:** Before the first launch, configure
  `SDCODEX_BOOTSTRAP_TOKEN` with a random value of at least 32 characters (in
  `.env` for Docker, or in the shell environment when using `start.sh`). Enter
  it on the first-run screen to create the administrator, then remove it from
  the environment and restart the app. Generate one with
  `python3 -c 'import secrets; print(secrets.token_urlsafe(32))'`. Without a
  configured token, server-backed first-user setup stays disabled.
- **Local users:** Passwords are hashed with scrypt. Login uses an httpOnly
  session cookie (`sameSite=lax`, `Secure` behind HTTPS); Civitai API keys are
  per-user settings rather than login credentials.
- **OpenID Connect:** Configure providers such as Keycloak, Authelia, Authentik,
  Azure AD, or Google. SDCodex verifies ID-token signatures using the provider's
  JWKS and checks issuer, audience, expiry, issued-at time, nonce, and authorized
  party before trusting identity or admin claims.

   
## 🛠️ Plugin Development

Any GitHub repository can be added as a plugin by including a `plugin.json` manifest at its root:

```json
{
  "id": "my-plugin",
  "name": "My Custom Plugin",
  "version": "1.0.0",
  "description": "Custom feature description",
  "author": "YourName",
  "repository": "https://github.com/username/my-plugin",
  "entrypoint": "plugin:init_plugin",
  "nav_items": [
    {
      "label": "My Feature",
      "url": "/my-feature",
    }
  ],
  "volumes": [
    {
      "env_var": "MY_DATA",
      "host_path": "./my_data",
      "container_path": "/data/my_data",
      "description": "Host storage directory for plugin data"
    }
  ]
} 

## 🛠️ **[Plugin Update Repository](https://github.com/LainStable/SDCodex-Updater)**

Example json

  ```json
  {
  "name": "SDCodex Plugin Updates",
  "description": "Official Index of SDCodex community plugins. Adding a plugin here makes it installable through SDCodex Settings -> Plugins.",
  "version": "0.0.0",
  "plugins": [
    {
      "id": "comfy-caption",
      "name": "ComfyUI Captioning",
      "description": "Auto-captioning with LLMs/JoyCaption and ComfyUI custom workflow nodes. Captioning GGUF models can be downloaded from HuggingFace via the Caption Models settings page.",
      "repository": "https://github.com/LainStable/SDCodex-ComfyCaption",
      "version": "0.0.0"
    },
    {
      "id": "gallery",
      "name": "SDCodex Gallery",
      "description": "Disk-backed media gallery built into the SD Codex header. Scans folders directly, reads captions/.txt sidecars, SD prompts and ComfyUI workflows from image metadata, and downloads workflows as JSON.",
      "repository": "https://github.com/LainStable/SDCodex-Gallery",
      "version": "0.0.0"
    },
    {
      "id": "gallery-dl",
      "name": "GalleryDL & Tools",
      "description": "Background gallery-dl and yt-dlp task management, quick downloads, kiosks, OAuth configuration, and a persistent activity log.",
      "repository": "https://github.com/LainStable/SDCodex-GalleryDL",
      "version": "0.0.0"
    },
    {
      "id": "rembg",
      "name": "RemBG Background Tools",
      "description": "High-precision background removal, replacement, and batch processing powered by BiRefNet.",
      "repository": "https://github.com/LainStable/SDCodex-RemBG",
      "version": "0.0.0"
    }
  ]
}
 
  ```
 
---

## 📜 License
MIT License
