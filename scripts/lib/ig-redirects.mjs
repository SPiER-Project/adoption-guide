/**
 * IG pages that moved to the Adoption Guide: the page's old file name, and the
 * guide route that has its content now. `scripts/add-ig-redirects.mjs` writes
 * one small page per entry into the published site, because GitHub Pages serves
 * files and cannot redirect.
 *
 * Add an entry whenever an IG page leaves; the address was published and other
 * sites may link it. `ig-redirects.test.mjs` holds each route to the guide's own
 * page list.
 */
export const IG_REDIRECTS = {
  'zero-suicide-mapping.html': { route: '/guide/pathway/zero-suicide', title: 'SPiER and Zero Suicide' },
}

/**
 * Relative to `<site>/ig/`, so it follows the site to any domain. A `replace`,
 * where scripts run, keeps the old address out of the Back button's way; the
 * `refresh` and the link are for where they do not.
 */
export function redirectPage({ route, title }) {
  const href = `../#${route}`
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${title}</title>
<meta name="robots" content="noindex">
<meta http-equiv="refresh" content="0; url=${href}">
<script>location.replace(${JSON.stringify(href)})</script>
</head>
<body>
<p>This page moved to the Adoption Guide: <a href="${href}">${title}</a>.</p>
</body>
</html>
`
}
