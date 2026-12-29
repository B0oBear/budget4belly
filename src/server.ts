// Server entry: every response the server makes goes through here, so its headers are set here. Middleware in start.ts would miss the ones TanStack
// Start answers by itself (a redirect for "//path"). Built files and public/ don't come through the server: Cresslet serves those.
import handler, { type ServerEntry } from "@tanstack/react-start/server-entry";
import { app } from "cresslet";
import { secured } from "./lib/headers";
import { plainLogs } from "./lib/hideErrors";

// not in development, like `hide`
if (import.meta.env?.PROD) plainLogs(console);

const entry: ServerEntry = {
  async fetch(request, ...rest) {
    return secured(await handler.fetch(request, ...rest), app);
  },
};
export default entry;
