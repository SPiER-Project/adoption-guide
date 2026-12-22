/**
 * The Adoption Guide's OLD address, answering with a redirect to its new one.
 *
 * The guide and the rendered IG moved to the project's own domain on 2026-12-22,
 * served by GitHub Pages (`deploy.yml`'s `build` and `deploy` jobs). This Worker
 * served both until then, and its workers.dev URL is in links and bookmarks this
 * repo cannot edit, so every request goes to the same path at the new address.
 * It holds no copy of either site: a second copy is one that can go stale.
 *
 * In-app routes need nothing here. They live after the `#`, which a browser
 * never sends and re-attaches to a redirect's target itself.
 *
 * ⚠️ **Deleting this Worker breaks those links**, and deleting it in the
 * Cloudflare dashboard alone does nothing lasting: the next deploy re-creates
 * it. Retiring it means removing this directory and its job together. See
 * `services/guide/README.md`.
 */
import origins from '../../../deploy-origins.json'

export default {
  fetch(request: Request): Response {
    const { pathname, search } = new URL(request.url)
    return Response.redirect(`${origins.guide}${pathname}${search}`, 301)
  },
}
