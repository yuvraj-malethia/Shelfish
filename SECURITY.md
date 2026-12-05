# Security

If you find a security problem in Shelfish (for example a way for a link, a
file or a message from the phone inbox to run code or read files it
shouldn't), please don't open a public issue. Use GitHub's private report
instead: the **Security** tab of this repository, then **Report a
vulnerability**. You'll get an answer within a week.

What Shelfish does to stay safe:

- The window can't touch files or the network directly; it can only ask the
  app for the few things listed in `src/preload.js`.
- Links always open in your browser, never inside the app.
- Attached files that could run a program (.exe, .bat, .lnk, ...) are only
  shown in their folder, never opened.
- Secrets you give it (a Telegram bot key, an old Google sign-in) stay in
  `shelf.json` on your PC; the Google sign-in is sealed with Windows' own
  protection, and exports leave secrets out.
