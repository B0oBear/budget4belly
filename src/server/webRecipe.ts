// Opens a recipe on another website for someone to look over and save (lib/webRecipe.ts reads it).
import { createServerFn } from "@tanstack/react-start";
import { checkLink, readPage, type WebRecipe } from "../lib/webRecipe";
import { authed } from "./auth";
import { rateLimit } from "./auth.server";
import { getItems } from "./items";

const MAX_BYTES = 5_000_000;

/** A page's HTML and where it ended up. Each redirect is checked like the link itself. */
async function openPage(link: string): Promise<{ html: string; url: string }> {
  const signal = AbortSignal.timeout(12_000);
  let url = link;
  for (let hop = 0; hop < 6; hop++) {
    const res = await fetch(url, { redirect: "manual", signal, headers: { accept: "text/html,application/xhtml+xml", "accept-language": "en-GB,en;q=0.9", "user-agent": "Mozilla/5.0 (compatible; RecipeImport/1.0)" } });
    const next = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
    if (next) {
      await res.body?.cancel();
      url = checkLink(new URL(next, url).href);
      continue;
    }
    if (!res.ok || !res.body) {
      await res.body?.cancel();
      if (res.status === 404 || res.status === 410) throw new Error("There's no page at that link. Check it and try again");
      throw new Error("That website wouldn't let us open the page. You can still type the recipe in with Add a recipe");
    }
    const charset = /charset=["']?([\w-]+)/i.exec(res.headers.get("content-type") ?? "")?.[1] ?? "utf-8";
    let decoder: TextDecoder;
    try {
      decoder = new TextDecoder(charset);
    } catch {
      decoder = new TextDecoder();
    }
    const reader = res.body.getReader();
    let html = "";
    for (let size = 0; ; ) {
      const { done, value } = await reader.read();
      if (done) return { html: html + decoder.decode(), url };
      size += value.byteLength;
      if (size > MAX_BYTES) {
        await reader.cancel();
        throw new Error("That page is too big for us to read");
      }
      html += decoder.decode(value, { stream: true });
    }
  }
  throw new Error("That link keeps sending us somewhere else. Try the recipe's own page");
}

export const readWebRecipe = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator((d: unknown) => ({ url: checkLink((d as { url?: unknown } | null)?.url) }))
  .handler(async ({ data, context }): Promise<WebRecipe> => {
    // the owner's recipes go to everyone, which would be publishing another website's words
    if (context.user.owner) throw new Error("Your recipes are shared with everyone, so you can't import them from other websites");
    await rateLimit("web-recipe", 30, 600);
    let page;
    try {
      page = await openPage(data.url);
    } catch (e) {
      // our own messages are plain Errors; the rest are fetch's: no such site, timed out, cut off
      if (e instanceof Error && e.constructor === Error && !("code" in e) && !/network|fetch|internal error/i.test(e.message)) throw e;
      throw new Error("We couldn't reach that website. Check the link, or try again in a minute");
    }
    const recipe = readPage(page.html, page.url, await getItems());
    if (!recipe) throw new Error("We couldn't find a recipe on that page. Some websites don't share theirs in a way we can read, so you'd need to type it in");
    return recipe;
  });
