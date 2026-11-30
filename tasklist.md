# Security and stability task list

Prioritized source-review findings for SDCodex core and its checked-out plugin repositories. Work through these in order; mark each item complete only after its remediation and focused verification are done.

## Critical

- [ ] **Reduce Docker socket access.** `docker-compose.yml` mounts `/var/run/docker.sock` into the web app, which gives a compromised app or plugin broad host control. Replace direct access with a host-side updater or tightly scoped Docker API proxy while retaining the update workflow.

## High

- [x] **Expose downloads for newer model versions in local model details.** The Library already shows newer Civitai versions, but the local modal hid all download actions. Allow downloading an unowned version from the modal.
- [x] **Protect first-user bootstrap.** Require a high-entropy, operator-configured one-time token before the unauthenticated endpoint can create the first admin. Add setup UI and deployment instructions. Implemented in this work.
- [x] **Verify OIDC ID tokens fully.** Verify signatures through provider JWKS and require issuer, audience, expiry, and nonce before trusting identity or admin claims. Ensure UserInfo cannot replace security claims. Implemented in this work.
- [ ] **Constrain ComfyCaption filesystem access.** Caller-supplied `folderPath` currently becomes its own safety boundary; restrict reads/writes to the configured media roots after real-path resolution.
- [ ] **Constrain AI Renamer outbound requests.** Authenticated users can set a server-side `base_url`; validate destinations to prevent SSRF and unintended API-key/media disclosure, and restrict configuration changes to administrators.

## Medium

- [ ] **Define plugin trust and update integrity.** Plugin code loads in-process and plugin requirements are installed into the app environment. Document the trust boundary and add release pinning or integrity checks.
- [ ] **Make plugin initialization deterministic.** `updater.load_plugins` retries any `TypeError` with a second signature, which can repeat side effects after partial initialization. Detect supported signatures before calling or standardize one initializer contract.
- [ ] **Use shared login throttling for multi-worker deployments.** Current failed-login limits are in process memory and reset on restart; forwarded IPs are only safe when the proxy is explicitly trusted.
- [ ] **Audit plugin APIs with a common authorization and resource-limit policy.** Focus on destructive file operations, expensive media jobs, arbitrary service probes, and intentionally public kiosk/standalone behavior.

## Future

- [ ] **Add AMD GPU support for RemBG.** Detect ROCm-capable hosts, expose the required AMD devices to the container, select the ONNX Runtime ROCm provider, and verify reporting and CPU fallback.
