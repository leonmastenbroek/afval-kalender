// Cloudflare Pages Function voor GET /api/ophaaldata.
// Wordt alleen gebruikt als het project als Cloudflare *Pages* is gekoppeld; als Worker gaat het via src/worker.js.
import { handleOphaaldata } from "../../src/worker.js";

export const onRequestGet = ({ request, env, waitUntil }) => handleOphaaldata(new URL(request.url), env, { waitUntil });
