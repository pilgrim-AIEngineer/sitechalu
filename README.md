# Ewoosh (earlier SiteChalu)

A free website check and the page for a website repair service.

- `check.js` judges one page: does it open, is the certificate valid, is there gambling spam, is it set up for phones, how fast does it answer. A page that only tests whether the visitor is a person (`WALL`) is never taken for the website.
- `more.js` adds what can be told from the page's code: hidden from Google, dead call and WhatsApp buttons, leftover sample text, offers that have ended, spelling. It also judges the year beside the © sign, which `look.js` reads from the finished page: two years behind at any time, last year's only in January and February.
- `quantum.js` asks the server whether it has the quantum-safe key exchange that browsers already use. It sends one greeting, never a second visit to the page, and an unclear answer is left out of the result. Never a fault, only "Fine" or "Idea". Compared with a full OpenSSL handshake on 240 websites, and with the answers from Cloudflare's side on 16.
- `scan.js` reads a page once from start to end, so a page written to jam the checker cannot.
- `look.js` opens the page once more, in a real browser the size of a phone that Cloudflare lends for free (Browser Run: 600 seconds a day, one new browser every 20 seconds). Many new apps send only an empty frame and build the page in the visitor's browser; without this look nothing on them can be read. It also sees whether the edge of a phone cuts off words or buttons, and whether a form asks for an email address or phone number while the page has no word about what happens to it (English pages only; any hint or link in that direction keeps it silent). It brings back a picture of the page as the phone shows it, at the place where something is cut off, and the strip that lies beyond the edge. The result card draws both into the outline of a phone and can turn them into one picture to pass on; neither is kept longer than the answer, one minute. It types and presses nothing and lets no request through that could change something. On 21 websites with a known answer it gave the same one every time. When there is no browser left, the check says what it did not see.
- `eyes.js` and `eyes.jsonc` are the queue in front of that browser, a small program of its own without an address. Two checks that use one browser side by side lose the phone's size without a word, so one browser is at work at a time: whoever comes meanwhile waits a few seconds, and the next turn opens up to five pages together, each on a phone of its own. If the queue does not answer, `look.js` asks for a browser itself. When the day's 600 seconds are used up, the visitor reads when the phone is back.
- `worker.js` and `wrangler.jsonc` run it on Cloudflare's free plan. `npx wrangler dev --persist-to <short folder>` tries it here (a long folder path breaks it on Windows), `npx wrangler deploy` publishes it, `npx wrangler deploy -c eyes.jsonc` publishes the queue (first, whenever `eyes.js` or `look.js` changed).
- `public/about.html` is the founder page. Its words were approved by the founder: change them only with a yes.
- `public/example.json` is what "See an example" opens: this checker's answer for the page of a made-up hotel with two faults planted on purpose. Make it again when the checker's words change.
- `public/hacked-website.html`, `public/not-secure.html` and `public/not-on-google.html` are guides for people searching Google; all lead to the free check.
- `server.js` does the same on any Node server.

`node --test` runs the tests. Nothing about a visitor or a checked address is stored, except the answer for one minute.

Before publishing under a new address, change it in `public/index.html` (og:url, og:image), `public/sitemap.xml`, `public/robots.txt` and `worker.js` (AGENT).

The checker only opens public addresses on ports 80 and 443, checks every redirect again, and limits time, size and the number of checks per visitor.
