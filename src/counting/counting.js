// counting.js: all of Shelfish's anonymous counting is in this one file.
//
// Shelfish runs it only if it is exactly the official file for this version
// (a changed file never runs). It runs in a closed box: it can't read your
// shelf, your files or anything else. It gets the numbers below, and it can
// send them to one address only.
//
// You can read it, delete it (Shelfish then sends nothing, and remembers that
// you deleted it), or turn counting off in Shelfish: ... menu, Anonymous counts.

const ADDRESS = 'https://shelfish-reports.shelfish-contact.workers.dev/count';

// What Shelfish hands this file once a day:
//   id       a random number made on this device (not linked to you)
//   version  e.g. "3.4.0"     system  "windows", "linux" or "android"
//   shelf    "0", "1-10", "11-100" or "100+"  (how many things, roughly)
//   used     how many times each part was opened since the last message,
//            e.g. { "home": 4, "library": 3, "add": 2 }
function message({ id, version, system, shelf, used }) {
  return { id, version, system, shelf, used };
}

async function count(numbers, send) {
  const body = JSON.stringify(message(numbers));
  await send(ADDRESS, body); // the only thing it can do
  return body; //               kept for "See what was sent"
}
