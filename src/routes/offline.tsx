// The page the service worker (public/sw.js) keeps for when there's no internet. It's saved as a signed-out visitor sees it, so nothing personal may be
// rendered on the server or loaded here: the list comes from localStorage.
import { createFileRoute } from "@tanstack/react-router";
import { OfflineList } from "../components/OfflineList";

export const Route = createFileRoute("/offline")({
  head: () => ({ meta: [{ title: "Shopping, offline | Budget for Your Belly" }] }),
  component: OfflineList,
});
