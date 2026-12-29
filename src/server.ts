// Server entry: every response the server makes goes through here, so its headers are set here. Middleware in start.ts would miss the ones TanStack
// Start answers by itself (a redirect for "//path"). Built files and public/ don't come through the server: Cresslet serves those.
import handler, { type ServerEntry } from "@tanstack/react-start/server-entry";
import { app } from "cresslet";
import { secured } from "./lib/headers";

const entry: ServerEntry = {
  async fetch(request, ...rest) {
    // "dev" is `npm run dev` and Cresslet Studio, whose preview shows the app in a frame. A deployed app's is an id
    return secured(await handler.fetch(request, ...rest), { https: new URL(request.url).protocol === "https:", framed: app.deployId === "dev" });
  },
};
export default entry;
