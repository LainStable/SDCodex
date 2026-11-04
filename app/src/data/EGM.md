# SDCodex Seed Data (data)

## Overview

`data/` holds the static seed data the frontend uses when no live source is
available. It contains a single module: a fixed catalogue of model entries with
their kind, Civitai type, base model, parameters, hash, size, on-disk path and
socket state. There is no I/O, no state and no behaviour in this package — it
exists so that model cards can be rendered from a typed fixture.

## Interface

- [models.ts:ModelKind] — exported type alias:
  `'checkpoint' | 'lora' | 'sdxl' | 'flux'`.
- [models.ts:SocketState] — exported type alias: `'rw' | 'ro' | 'missing'`.
- [models.ts:ModelEntry] — exported interface with the required fields `id`,
  `title`, `kind`, `type`, `baseModel`, `params`, `hash`, `size`, `path`,
  `socket`.
- [models.ts:MODELS] — exported `ModelEntry[]` with six entries (`m1`–`m6`).

## Invariants

- `kind` must be one of the four literal values `'checkpoint' | 'lora' | 'sdxl' | 'flux'`
  ([models.ts:ModelKind]).
- `socket` must be one of the three literal values `'rw' | 'ro' | 'missing'`
  ([models.ts:SocketState]).
- Every field of `ModelEntry` is required and non-optional; all are strings
  except `kind` and `socket`, which are constrained by their aliases
  ([models.ts:ModelEntry]).
- `MODELS` is annotated as `ModelEntry[]`, so every object literal must satisfy
  the `ModelEntry` shape ([models.ts:MODELS]).

## Side Effects

- None.

## Verification

- Run: `npm run build` (from `app/`; this package has no test script —
  `npm run lint` is the lint target).
