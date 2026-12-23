// Cloudflare Pages Function voor GET /healthz.
import { json } from "../src/worker.js";

export const onRequestGet = () => json(200, { ok: true });
