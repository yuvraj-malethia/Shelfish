# Security

If you find a security problem in Shelfish (for example a way for a link, a
file or a message from the phone inbox to run code or read files it
shouldn't), please don't open a public issue. Use GitHub's private report
instead: the **Security** tab of this repository, then **Report a
vulnerability**. You'll get an answer within a week.

What Shelfish does to stay safe:

- The window can't touch files or the network directly; it can only ask the
  app for the few things listed in `src/preload.js`, and the app answers only
  its own page. The window is sandboxed, runs only its own scripts (a strict
  Content Security Policy), can't navigate away or open other windows, and
  every permission prompt (camera, microphone, notifications...) is refused.
- The installed program has Electron's "fuses" set: it can't be run as plain
  Node.js, ignores NODE_OPTIONS and debugging switches, and only loads its own
  checked app package.
- Links always open in your browser, never inside the app.
- Attached files that could run a program (.exe, .bat, .lnk, ...) are only
  shown in their folder, never opened.
- The one secret you may give it, a Telegram bot key, stays in
  `shelf.json` on your PC and is never handed to the window; exports leave
  it out. Photos from the phone inbox are saved only as picture files.
- Sign in with Google (Drive backups) asks only for `drive.file`: Shelfish
  sees the files it made, nothing else in your Drive. The sign-in Google
  gives back is encrypted with Windows' own protection (so a copied
  `shelf.json` can't use it), never handed to the window, and left out of
  exports. Signing in uses Google's page in your browser and PKCE; the
  client ID in `src/google-app.js` only names the app, as with every
  desktop app.
