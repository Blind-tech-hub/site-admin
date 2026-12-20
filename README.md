# Blind Tech Hub site admin

The page that changes the Blind Tech Hub website at https://blind-tech-hub.github.io/

It is a static page. It holds no password and no key: it works with a GitHub token
that the person pastes in, and that token stays in that browser.

## What it can do

- Show what is live now: each app's version, size and package, whether its page and
  its file answer on the public site, and whether the file size matches the page.
- Add an app, or change one. The version, version code, package name and size are
  read out of the APK file in the browser, never typed.
- Delete an app, with a confirmation that lists exactly what disappears.
- Change the words on the home, about, contact, tutorials and Jieshuo pages.

Every change is one commit to `Blind-tech-hub/Blind-tech-hub.github.io`, so the site
is never half-written.

## How the site is put together

- `apps.json` in the site repo is the list of apps.
- The app cards on `index.html` and `apps.html`, and each `app-<name>.html` page, are
  generated from that list by `build.js`. The places they go are marked in those two
  pages with `<!-- bth:cards start -->` and `<!-- bth:cards end -->`.
- The words that can be edited carry `data-edit="..."` and `data-edit-label="..."`
  attributes in the page itself. Nothing else on the page is touched.
- `search-index.js` is regenerated with the app entries.

`build.js` reproduces the three app pages that were hand-written byte for byte, so a
change through this page cannot quietly restyle the site.
