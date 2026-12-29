# Ewoosh (earlier SiteChalu)

A free website check and the page for a website repair service.

- `check.js` judges one page: does it open, is the certificate valid, is there gambling spam, is it set up for phones, how fast does it answer.
- `more.js` adds what can be told from the page's code: hidden from Google, dead call and WhatsApp buttons, leftover sample text, offers that have ended, spelling.
- `scan.js` reads a page once from start to end, so a page written to jam the checker cannot.
- `worker.js` and `wrangler.jsonc` run it on Cloudflare's free plan. `npx wrangler dev --persist-to <short folder>` tries it here (a long folder path breaks it on Windows), `npx wrangler deploy` publishes it.
- `public/about.html` is the founder page. Its words were approved by the founder: change them only with a yes.
- `public/hacked-website.html`, `public/not-secure.html` and `public/not-on-google.html` are guides for people searching Google; all lead to the free check.
- `server.js` does the same on any Node server.

`node --test` runs the tests. Nothing about a visitor or a checked address is stored, except the answer for one minute.

Before publishing under a new address, change it in `public/index.html` (og:url, og:image), `public/sitemap.xml`, `public/robots.txt` and `worker.js` (AGENT).

The checker only opens public addresses on ports 80 and 443, checks every redirect again, and limits time, size and the number of checks per visitor.
