# SiteChalu

A free website check and the page for a website repair service.

- `check.js` looks at one public website as a visitor would: does it open, is the certificate valid, is there gambling spam, is it set up for phones, how fast does it answer.
- `server.js` serves the page and `/api/check?site=yourhotel.com`.

No packages to install. `node server.js` starts it on port 3000, `node --test` runs the tests.

The checker only connects to public addresses on ports 80 and 443, connects to the exact address it verified, checks every redirect again, and limits time, size and the number of checks per visitor.
