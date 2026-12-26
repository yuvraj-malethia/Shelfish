# Shelfish

A calm app for Windows and Linux for everything worth your free time: links from reels,
videos, podcasts, articles, courses, PDFs, screenshots, books and manga. You
open it **instead of scrolling**, and it hands you **one thing** to look at.
Books and manga get real covers, a ribbon that marks your place, a page each
for quotes and characters, and a Library that looks like a real bookshelf,
with every book at its true size.

> **Hi, I'm Yuvraj, a student.** I made Shelfish for myself, to stop
> doomscrolling and actually get to the things I save. I've used it every day
> and decided to share it, free and open source. It's made by one person, not
> a company, so if something breaks or feels wrong, please tell me
> ([Report a problem](https://github.com/yuvraj-malethia/Shelfish/issues/new/choose),
> or **Report a problem** at the top of the **...** menu). What it can't do
> yet is listed under [Known issues](#known-issues).

![Home in dark mode](docs/screenshots/dark-home.jpg)

## Get it

**[Download Shelfish for Windows](https://github.com/yuvraj-malethia/Shelfish/releases/latest/download/Shelfish-Setup.exe)**
(Windows 10 or 11, about 110 MB). It installs for your user only, so no admin
rights are needed, and puts Shelfish on your desktop and in the Start menu.

**On Linux:** [Shelfish.AppImage](https://github.com/yuvraj-malethia/Shelfish/releases/latest/download/Shelfish.AppImage) runs on almost any
distribution (Arch, Fedora, Ubuntu...), or use
[shelfish.deb](https://github.com/yuvraj-malethia/Shelfish/releases/latest/download/shelfish.deb) on Debian, Ubuntu and Mint. See
[Linux](#linux) for how to start it. On **Arch / EndeavourOS / Manjaro**,
[shelfish.pacman](https://github.com/yuvraj-malethia/Shelfish/releases/latest/download/shelfish.pacman) installs it like any app, and on
**Fedora** [shelfish.rpm](https://github.com/yuvraj-malethia/Shelfish/releases/latest/download/shelfish.rpm) does.

### "Run anyway": the warnings you'll see, and why

Windows warns about any app that isn't signed with a paid certificate and
hasn't been downloaded by many people yet. Shelfish is new and made by a
student, so you will most likely see one or two of these. They don't mean a
virus was found.

1. **Edge, while downloading**: "Shelfish-Setup.exe isn't commonly
   downloaded". Click the **...** next to it > **Keep** > **Show more** >
   **Keep anyway**. (Chrome may ask the same: choose **Keep**.)
2. **Windows, when you open it**: a blue box, **"Windows protected your PC"**.
   Click **More info**, then **Run anyway**.

Why it's safe to click: the installer isn't built on my PC. GitHub builds it
from the code in this repository ([release.yml](.github/workflows/release.yml)),
and every line of that code is here to read. The warnings fade as more people
install it, and I plan to get the installer code-signed later, which removes
them.

**Code signing:** the installer isn't code-signed yet. Free signing for
open-source projects usually needs a project with some history, so I'll
apply again later. Only the installer built by GitHub Actions from this
repository will ever be signed, and the maintainer, Yuvraj Malethia, is the
only person who approves a release. Full details: the
[code signing policy](https://yuvraj-malethia.github.io/Shelfish/code-signing.html).

On first start a few cards explain the app, and you choose an empty shelf or
a few examples. If you used Shelfish on another PC and backed up to OneDrive
or Google Drive, it offers to bring that shelf back.

## Why you can trust it

- **Your shelf stays on your PC**: no account, no ads, and nothing you save is
  ever sent to anyone. It's one folder, `%APPDATA%\Shelfish`, that you can
  export, back up or delete. The only thing Shelfish sends by itself is a few
  anonymous counts once a day, so its one developer knows what people use; you
  can read that code, turn it off or delete it (see [Privacy](#privacy)).
- **Open source** under the [GPL-3.0 license](LICENSE): every line is here to
  read. See [Privacy](#privacy) for exactly what goes out, and
  [SECURITY.md](SECURITY.md) for how it's locked down.
- **Light**: about 165 MB of memory on a normal shelf, and quick with 5,000
  things on it.
- **Updates**: the app checks for a new version every few hours and tells you.
  On Windows, **Update now** downloads it, checks its fingerprint against the
  one GitHub published, and installs it; your shelf stays as it is.
- **Your shelf is copied before every new version** (`shelf.json.before-3.2.0`),
  and a shelf saved by a newer Shelfish opens read-only, so nothing is lost.

> Until 2.3.0 the app was called **Shelf Bookmark**; the first start of
> Shelfish copies that shelf over (the old folder is only read).

## Contents

- [Get it](#get-it)
- [Why you can trust it](#why-you-can-trust-it)
- [Why it exists](#why-it-exists)
- [The screens at a glance](#the-screens-at-a-glance)
- [Home](#home)
- [Adding things](#adding-things)
- [Statuses: what each one means](#statuses-what-each-one-means)
- [Later: not now, but not never](#later-not-now-but-not-never)
- [Books](#books)
- [Library: your whole collection](#library-your-whole-collection)
- [A book's page](#a-books-page)
- [Shelf](#shelf)
- [Log](#log)
- [The Add / Edit dialog](#the-add--edit-dialog)
- [Backups](#backups)
- [Small things worth knowing](#small-things-worth-knowing)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [Install and update](#install-and-update)
- [Linux](#linux)
- [Your data](#your-data)
- [Privacy](#privacy)
- [For developers](#for-developers)
- [Known issues](#known-issues)
- [Troubleshooting](#troubleshooting)
- [Version history](#version-history)

---

## Why it exists

Saving things is easy; coming back to them is not. Most "read later" apps are
long lists that make you feel behind. Shelfish does the opposite:

- **It deals one card**, like a card from a deck, chosen for how much time
  you have tonight. Things saved long ago and never opened come up more
  often, so they surface instead of sinking.
- **It is meant to be fun to come back to**: bold colour cards, page-flag
  tabs, a ribbon you tap to move your place, a Library you enjoy looking at.
- **It stays out of the way**: no notifications by default, no streak guilt,
  no feed. A weekly goal (you pick how many days) is the only nudge.

## The screens at a glance

| | |
|---|---|
| **Home**: tonight's pick and rows to browse | **Books**: books and manga in progress |
| ![Home](docs/screenshots/light-home.jpg) | ![Books](docs/screenshots/dark-reading.jpg) |
| **Library**: every book, here as spines | **A book's page**: moments, characters, gallery |
| ![Library spines](docs/screenshots/dark-library-spines.jpg) | ![Book page](docs/screenshots/dark-book-page.jpg) |
| **Shelf**: everything saved, by category | **Log**: your week, a six-month calendar, finished things |
| ![Shelf](docs/screenshots/dark-shelf.jpg) | ![Log](docs/screenshots/dark-log.jpg) |

The dock at the bottom switches screens (keys **1 2 3 4**). Every screen has
the same header: a big condensed title, the **...** menu and the **+** (Add)
button. Light and dark follow your system, or can be fixed in the menu or in Settings. Each
place has a soft glow in its own colour: orange on Home, the category's colour
on the Shelf, and on a book's page a colour taken from its cover.

![A book's page in light mode](docs/screenshots/light-book-page.jpg)

---

## Home

![Home in light mode](docs/screenshots/light-home.jpg)

- **The title is the moment**: "Wednesday evening", "Sunday morning".
- **Tonight's pick** is a framed poster: category or Book/Manga chip, how long
  it takes (or your place in a book), for "today" if you put it off with
  Later, the title, why you saved it (or how many pages are left), and one row
  of buttons:
  - **Open** (opens the link, the file, or a manga at the exact chapter: "Read
    ch 217"), **Another** (Space), **Done** (D), **Later** (the hourglass, L)
    and **Edit** (E). Enter presses Open.
  - A long site name shortens with "..." so the buttons always stay on one row.
- **How long have you got?**: A few minutes / Half an hour / An evening /
  Surprise me. Picking one always deals a new card that fits.
- **How the deal works**: older and never-opened things weigh more, things in
  progress a little more, and the last few cards aren't repeated. Things you
  saved for today (Later) come first.
- **The weekly goal pill** (top right) shows "2 of your 7-day goal" as squares.
  Opening, finishing, moving your place in a book, or writing a note counts.

![Home rows](docs/screenshots/light-home-rows.jpg)

Rows under the poster (each item appears in only one row):

- **Keep going**: books and manga in progress, with their ribbons (tap a
  ribbon: +1 page or chapter, with Undo).
- **Also in progress**: other things you started (a course, a series), with a
  **+1** chip that turns "ep 4" into "ep 5".
- **Quick ones**: few-minute things, shuffled once a day.
- **Saved and forgotten**: saved a month or more ago and never opened.
- **Pick your next book**: appears only when you're reading nothing; it shows
  your Up next books in your order. While you are reading something, Up next
  books stay off Home on purpose.

Categories can be switched off for Home (Web design is off by default: it's
a toolbox, not something to scroll). References and books set to Not now never
come up on Home.

## Adding things

- **Copy a link, press N** (or **+**, or a drawer's **+ Add** on the Shelf):
  the link is already filled in. If it's already on your shelf, the box opens
  empty and says so.
- **Ctrl+Alt+S from any app** while Shelfish is open: adds the copied link, or a
  screenshot you just took with Win+Shift+S. It can be turned off in Keyboard
  shortcuts (Settings, Help), since it works inside other programs too.
- **Ctrl+V** in Shelfish: a copied screenshot becomes an item; a copied link opens
  Add. A copied chapter link of a manga you already track counts as saved.
- **Drop** a file (PDF, picture) or a link from the browser onto the window.
- **The link fills itself in**: title, picture, site name and description are
  read from the page (YouTube and Vimeo through oEmbed).
- **A new category on the spot**: "+ New" at the end of Add/Edit's
  Category row; type a name, press Enter, and it's made and picked (set its
  icon and colour later in Edit categories).
- **Category and length are guessed**, until you pick them yourself:
  - from the address (YouTube -> Watch, a podcast -> Listen, a course -> Learn,
    Dribbble/Figma -> Web design, and so on);
  - **from the title's words**: "Your first **guitar** chords" goes to your
    Guitar category, not Learn. Names of categories you made count most;
    built-in names like "learn" or "watch" count little (they're everyday
    words); words you've used in a category before count too, but only once
    they appear in two or more things there. When it isn't clear, it guesses
    nothing. It says what it guessed ("Put in Guitar, going by the title").
  - Adding inside a category (a drawer's + Add, Books' Add) keeps that
    category, whatever the link looks like.
- **Paste your list** (Books screen) adds many books or manga at once, one
  per line. See [Books](#books).
- **Import bookmarks** (Settings, Your data): from Chrome, Edge, Brave, Vivaldi, Opera,
  Yandex, Firefox and its cousins on this PC, or a bookmarks .html file. Tick
  the folders to bring in (links already on your shelf are left out), then
  sort them a folder at a time: every link shows where it will go (a guess
  at first). Tick some, pick a category, and those go there; tick the next
  lot and pick another. Nothing is saved until **Save N links** (Undo right
  after), so a wrong click only changes the plan. **Skip folder** leaves it
  for later ("Sort N links" on Home and the Shelf); **Delete** sends the
  ticked ones to the Trash.

  ![Sorting imported bookmarks](docs/screenshots/dark-import-sorter.jpg)

## Statuses: what each one means

| Status | Means | Where it shows |
|---|---|---|
| **Want to** | You'd like to get to it. For books: **Up next**, decided to read after the current one | Home, Shelf (Not done), Books (Up next), Library |
| **In progress** | Started | Home (Keep going), Shelf, Books, Library |
| **Done** | Finished | Shelf (Done), Library, Log |
| **Reference** | A bookmark you keep, nothing to do (docs, a cheat sheet) | Shelf (Reference) only; never on Home |
| **Not now** | A book you have and aren't reading now; never started, or paused part-way (it keeps your page). Books and manga only | Library only; never on Home, In progress or Not done. **Continue reading** brings it back |

Change a status from the chip on any card, the Book page, or Edit. A finished
card has a **Not done** quick action for a mis-click: it goes back to In
progress (if you'd got somewhere) or Want to, and if you marked it done today
that day stops counting in the Log.

## Later: not now, but not never

![Later menu](docs/screenshots/light-later-menu.jpg)

For "I want to watch this, but I'm studying for two days":

- On Home press the **hourglass** (or **L**): Tomorrow, This weekend, Next
  week, In a month, or Pick a day. Or set **Come back to it** in Edit, or pick
  many cards on the Shelf and press **Later** once for all of them.
  **Remove the day** (in the same menu) cancels it.
- Until that day it stays off Home and its card says "Back Sat 31 Oct".
- On the day it's **dealt first**, marked **For today**, even from a category
  that's switched off for Home (but never from a hidden one).
- Opening it, finishing it, or making it a Reference clears the day.

## Books

![Books](docs/screenshots/light-reading.jpg)

Three tabs: **In progress** (your books and manga being read, then **Up
next**), **Library** and **Gallery**. Filter **All / Books / Manga** at the top
right.

- **Search** (or press /) finds a book or manga by title or author as you
  type, in every tab. In the Gallery it also finds pictures by chapter or
  caption ("ch 162").

  ![Search in Books](docs/screenshots/dark-books-search.jpg)

- **The ribbon** on each cover is your place: its length is how far you are
  (when the total is known; a series still running gets a medium length), the
  number is where you are, and a tap moves you on by one, with Undo. A book you
  haven't started has no ribbon; it has **Start reading**.
- **- and +** under a cover step by exactly one page or chapter (never past the
  end); click the number to type it.
- **Reading link that follows you**: give a manga the link to the chapter
  you're on (".../one-punch-man-chapter-216/"); when you press +, the number in
  the link moves too, so the round play button on the cover always opens your
  chapter. Only the path changes, never the site's address. If a site puts no
  chapter number in its links, the Book page says the link won't follow.
- **Drag covers** to arrange Reading now and Up next.
- Hover a cover for **Edit** and **Choose a different cover**.
- **Covers are found for you** (no keys needed): Open Library for books (the
  most-read book of that title first, then its other English editions, with
  page counts), AniList for manga series. Want a sharper cover or your own
  edition? Copy a picture in your browser and press Paste under the covers.
  Covers are downloaded into your shelf, so they work offline.
- Monthly stats in one line: pages and chapters read this month, days you read.

**Paste your list** adds many at once, one per line:

![Paste your list](docs/screenshots/dark-paste-your-list.jpg)

- `Berserk - 120`, `Vagabond ch 180 / 327`, `X 120 of 310`, `vol 12 ch 85`,
  `Atomic Habits p. 45` (a line with "p." is always a book), `1984`.
- `Dune — Frank Herbert` fills in the author too.
- Choose **Reading now**, **Want to read**, **Already finished** (each line gets
  its own year: this year, past years or Earlier) or **Not now**.
- Covers are found for all of them afterwards.

## Library: your whole collection

The Library holds **every book and manga you have**, whatever its status:
finished, being read, Up next, and Not now. Statistics in one line: books
read, pages, chapters, and how many you haven't read yet.

**Three looks** (top right):

| By year | One shelf, by size |
|---|---|
| ![By year](docs/screenshots/light-library-by-year.jpg) | ![One shelf by size](docs/screenshots/dark-library-one-shelf-by-size.jpg) |

- **By year**: face-out covers on a shelf per section: **Reading now**, **Up
  next**, each year you finished books in, **Earlier** (before Shelf), and
  **Not now**. Under each book: its stars, "Reading, p. 65 of 471",
  "Up next", "Not now" or "Not now, p. 180 of 456". A finished book with no
  stars yet shows **Rate it**: click it for the stars.
- **One shelf**: everything together.
- **Spines**: books spine-out on real shelves, like a bookcase at home.

![Spines](docs/screenshots/dark-library-spines.jpg)

**Spines**, in detail:

- Each spine is painted in **its cover's main colour** (the colour covering
  most of the cover, strong colours preferred over greys), or a colour you
  pick yourself.
- The title runs down the spine in white or near-black, whichever has more
  contrast with that colour (measured, not guessed).
- Height and thickness come from the book's real size; thickness is drawn a
  little wider than life so the title fits.
- **Point at any book** and it rises, with its cover shown on it.
- **On the shelves** (View menu): **Let books fall** (books settle as real
  books do: some lean, some lie flat in a pile), **All standing**, or
  **Stacked**. Books settle once and then stay where they are.
- **Drag a book** (in Your order) and the others slide aside while you drag.
- One board runs the full width of every shelf.

![Spines with a cover shown on hover](docs/screenshots/dark-library-spine-hover.jpg)

**The View menu** holds the choices you set once, in three columns that never
need scrolling:

![View menu](docs/screenshots/dark-library-view-menu.jpg)

- **Show**: All books, Read, Reading now, Up next & Not now.
- **Order** (One shelf and Spines): Your order, Size (tallest first), Title
  ("The Housemaid" sorts under H), Author, Rating, Date finished. While
  sorted, **Make this my order** turns that order into Your order, so you can
  fine-tune it by dragging.
- **On the shelves** (Spines): Let books fall, All standing, or Stacked.

**Real book sizes**: every book is drawn at the same scale (1 cm = 10 px), so a
pocket book really stands smaller than a hardback.

- Presets: **Pocket** 17.5 x 11, **Paperback** 19.8 x 12.9, **Large** 23.4 x 15.3,
  **Hardback** 24 x 16, **Manga** 19 x 12.7 (cm).
- Or **paste Amazon's line** ("Dimensions : 19.5 x 12.5 x 1 cm"): any order,
  cm, mm or inches. The biggest number becomes the height, then the width,
  then the thickness.
- No size yet: it stands as a paperback (manga as a manga volume).
  Thickness, when not given, is guessed from the page count (456 pages is
  about 3.2 cm).

**Drag books** to arrange them (in Your order). In By year a finished book can
be dragged onto another year's shelf, which changes its "Finished in" year
(with Undo). A book never moves between a year and Reading now / Up next / Not
now by dragging; that's its status. Dragging with Books or Manga picked only
swaps the books you see, so the hidden ones keep their places.

## A book's page

Click any cover.

![Book page](docs/screenshots/dark-book-page.jpg)

- The cover with its ribbon, the stepper (or Start reading, or stars to rate),
  and **Read ch 217** / **Open site**, or **Add reading link**.
- Chips: Book or Manga, author, your place and percent, whether the link
  follows your chapter, Finished with stars.
- Three page-flag tabs:
  - **Moments**: a quote, a favourite chapter or a thought, with where you were
    and an optional photo. A favourite chapter can be just the chapter
    ("ch 120"), no words needed.
  - **Characters**: who is who, where they first appeared, with a picture.

    ![Characters](docs/screenshots/dark-book-characters.jpg)
  - **Gallery**: manga panels and pages you saved, grouped by chapter (the
    number after "ch", else the first number; none goes last). The chapter box
    starts at your place and the caption is optional. Paste a screenshot
    (Ctrl+V) or drop pictures on the page. Hover one to edit its
    chapter and caption or delete it; click one (or Tab to it and press Enter)
    to see it big (arrow keys for the next one, click around it to close).

    ![Book gallery](docs/screenshots/dark-book-gallery.jpg)
- A finished book's page has its **one line to remember it by**, right under
  the stars (Enter saves it, with Undo).
- **Cover, size and colour** (the small button under the cover) opens a card
  beside it: search another cover, set the real size, pick the book's own
  colour (used on the spine, and on the cover when it has no picture),
  or go back to automatic.

  ![Cover, size and colour card](docs/screenshots/dark-book-cover-size-colour.jpg)

The Books screen's **Gallery** tab shows every saved panel and page, one
section per book, in chapter order:

![Gallery](docs/screenshots/dark-gallery.jpg)

## Shelf

Everything you saved, in a drawer per category.

![Shelf in light mode](docs/screenshots/light-shelf.jpg)

- **Category page flags** across the top (All, then each category), with
  counts. **+ New** adds your own category (Bansuri, Rubik's cube...).
- In All, each drawer shows its first 6 cards and **See all N**.
- **Status filter**: Not done (Want to + In progress), Want to, In progress,
  Reference, Done, All. **Each category remembers its own choice** until the
  app closes; a category of only References opens on Reference. A tab's
  number is what it opens on, so the numbers don't jump when you filter.
- **Cards or a list**, chosen per category and remembered.

  ![List view](docs/screenshots/dark-shelf-list.jpg)
- **Search as you type** (press /), with the matching words highlighted. A
  search looks **everywhere**: every category and every status (Done and Not
  now too); pick a tab while searching to narrow it, and clearing the search
  takes you back to the tab you were on. `#maps` looks at tags only, so
  `#maps live` finds the tagged things with "live" in them.
- A category that holds only finished things opens on **Done**.

  ![Search](docs/screenshots/dark-shelf-search.jpg)
- **Hover a card** for quick actions: Open, Done (or Not done), Move to another
  category, Edit.

  ![Quick actions](docs/screenshots/dark-shelf-hover-actions.jpg)
- **Status and Move menus** from the chip on each card.

  ![Status menu](docs/screenshots/dark-status-menu.jpg)
- **Drag cards** to arrange a category, and **drag the category tabs** to
  reorder the categories themselves (All stays first).
- **+ Add** on a drawer adds straight into that category (and still picks up a
  copied link).
- **Select many**: **Select** (or Ctrl+click a card) puts a tick on every
  card. Click to pick, Shift+click to pick a run, Ctrl+A for everything
  showing. Then **Move to** a category, set a **Status**, or **Delete** (to
  the Trash) for all of them at once, each with Undo. Picking carries on
  (empty) after each change, so you can send some to Watch, then some to
  Read. Esc stops.

  ![Select many](docs/screenshots/dark-shelf-select.jpg)
- An empty filter says why: "Nothing to do here" with **Show 6 references**,
  or "All done here".

  ![References](docs/screenshots/dark-shelf-references.jpg)
- **Edit categories**: rename, recolour (any colour, from a picker), pick an
  icon, reorder, switch off for Home, or **hide** a category from every screen
  (for when someone else uses the app; the ... menu shows hidden ones again).

  ![Categories](docs/screenshots/dark-categories.jpg)

## Log

![Log](docs/screenshots/light-log.jpg)

- **This week**: days you picked something, against **your goal** (set 1 to 7
  days with - and + on the card), with the week's days as squares.
- Your **run of days**, how many things you **finished this month**, and how
  many you **opened this week**.
- A **six-month calendar** of the days you opened, read or finished something.
  **Click a day** to see it whole, from midnight to midnight, as a washing line:
  what you saved, opened, read (pages per book), noted and finished, and when.
  Arrows (or the arrow keys) step a day or a week; **Go to a date** jumps
  anywhere. Many links saved together hang as one pile you can open.

  ![A day in the Log](docs/screenshots/dark-log-day.jpg)
- **Finished**: everything you finished, with rating and one line to remember
  it by. **Recently opened** below.

## The Add / Edit dialog

Every field is there, laid out in two columns.

![Edit a book](docs/screenshots/dark-edit-book.jpg)

- **Left, "what it is"**: Link (with a status line: "Found it", "Already on
  your shelf as..."), Title, Why I saved it, then one row per choice with the
  name on the left and a hairline between rows: Category, Status, How long,
  Come back to it, Where I am (for non-books), File, Tags.
- **For books and manga**: Keep my place (No / Book / Manga), Counting (pages,
  chapters, volumes), I'm at / Out of, Author, Finished in (for the Library).

  ![Edit, lower half](docs/screenshots/dark-edit-book-bottom.jpg)
- **Rating** (whole stars) and **One line to remember it by** when it's done.
- **A new book or manga finds its own cover**: about a second after you stop
  typing its title (or once a link's page title arrives), the best match's
  cover, author and length come in. A typed title only takes a book with that
  title; change the title and a cover that no longer fits goes again. It never
  replaces a picture you gave or numbers you typed.
- Tags are saved without a leading `#`.
- **Right, "how it looks"**: the card's preview, **Change picture**, **Paste
  picture**, **No picture**, **Trim edges** (cuts a white margin off a cover
  screenshot; never automatic, since some covers have a light edge by design;
  Undo puts the picture back), **Open link**,
  and for books **Cover, size and colour**: cover search, size presets or
  Amazon's line, and colour.
- Ctrl+Enter saves; Esc closes. Clicking outside closes only if the press
  started outside (dragging a text selection out of a field doesn't close it).
  The dialog opens in place with a fade (no jump).

A link's Edit looks the same without the book parts:

![Edit a link](docs/screenshots/dark-edit-link.jpg)

## Backups

![Backups](docs/screenshots/dark-backups.jpg)

All in **Settings** (the ... menu), under **Sync** and **Backups**.

![Sync in Settings](docs/screenshots/dark-settings-sync.jpg)

- **Backups**, on with no setup: a dated copy every day, even offline; the
  last 30 days kept; attached files copied once. When the PC has **OneDrive**,
  the copies go there and reach the cloud by themselves; **Back up to OneDrive
  / Google Drive** moves them with one click (Google Drive for Desktop must be
  installed). With neither, they go to Documents, or any folder you pick (a USB
  drive works). If a backup fails or hasn't run for 7 days, Shelfish says so.
  **Restore** puts your shelf back from any day's copy (your
  shelf as it was is kept aside first).
- **Google Drive, no app needed**: **Sign in with Google** in Backups, and a
  copy goes to your own Drive every day Shelfish is open (folder "Shelfish
  backups", newest 30 kept, pictures uploaded once). Shelfish can only see
  the files it makes there (Google's `drive.file` permission). **Restore**
  brings back the newest copy; **Sign out** stops it, and the copies stay.
- **A new PC**: install Shelfish, and the welcome finds your shelf in OneDrive
  or a Google Drive folder and offers to restore it, or **Restore from Google
  Drive** signs in and brings back the newest copy there.
- **Sync**: one shelf on all your computers (Windows and Linux, even two
  systems on one PC). Sign in with Google on each, then turn on **Sync**. A
  change goes up a few seconds after you make it and the others see it within
  two minutes while they're open. Everything on your shelf syncs: items,
  notes, characters, pictures, the Log, the Trash, categories, the Library's
  look, your weekly goal, the hints you've seen. Each computer keeps its own
  theme, language, window and backup folder. Shelves are merged item by item,
  so working on two computers loses nothing: for the same field changed on
  both, the newer change wins, and your page in a book never goes back
  because of an older edit elsewhere. Deletions go to the other computers'
  Trash (30 days to put back), and a sync that would move more than 10 things
  to the Trash asks first. Your shelf as it was is kept as
  `shelf.json.before-sync` before every change. A shelf from a newer
  Shelfish is never changed: that computer is asked to update.
- **Password lock** (optional, off at first): under Google Drive, **Lock with
  a password** locks everything Shelfish keeps in your Drive (the synced
  shelf, the daily copies, the pictures), so only your computers can read it,
  not even Google. Each computer asks for the password once. You get a
  **recovery code** once: keep it outside Shelfish. Forgot the password? Any
  computer that is already unlocked can set a new one without the old one;
  a new computer can use the recovery code. Without both, and with no
  computer still unlocked, what's in Drive can't be opened by anyone (your
  computers still have their own shelf). Standard methods only: PBKDF2-SHA256
  (600,000 rounds) and AES-256-GCM ([`src/sync/lock.js`](src/sync/lock.js)).

## Small things worth knowing

- **The window reopens the way you left it**: same size and place, maximized
  if it was (a place on a screen that's no longer connected is ignored).
- **Undo** after a ribbon tap, a status change, a move, a deleted item, a
  Later, or dragging a book to another year. **Done** has Undo too: it puts
  back the status, your place, the reading link and the Later day, and the
  Log forgets it. Next to it, **Rate it** gives the stars at once.
- **The Trash** (... menu): whatever you delete (links, books, files,
  imported bookmarks, and a book's pictures, moments and characters) waits
  there for 30 days with its notes, pictures and place. **Restore** puts it back as it was; **Delete for good** and **Empty
  the Trash** ask first. After 30 days it goes by itself.

  ![Trash](docs/screenshots/dark-trash.jpg)
- **Hidden categories** stay out of every screen and every reminder until
  "Show hidden categories" in the menu (not saved, off again on restart).
- **A manga mirror changed its address** (w9 -> w10)? Edit the link once; it
  keeps following your chapter.
- **Light**: no GPU process (about half the memory), no tray icon; closing the
  window quits the app, so Ctrl+Alt+S works only while it's open.
- **Hints**: a few small bubbles point at things the first time you meet
  them. Each one shows once, ever.
- **The ... menu** stays short, in three groups: your shelf (Edit categories,
  Trash), Sync, Settings and About, and help, with **Report a problem** in
  orange and **Tell us what you think** under it.
- **Settings** has six parts: Look and language (theme, language), Sync,
  Backups, Your data (import bookmarks or a file, export, the data file,
  refresh link previews), Anonymous counts, and Help (how Shelfish works,
  keyboard shortcuts).

  ![Settings](docs/screenshots/dark-settings-look.jpg) If
  something goes wrong in the app, Shelfish offers to report it (once per
  start).
- **Messages to the developer**: Report a problem, Suggest an idea (in About)
  and Tell us what you think are small windows inside the app; no GitHub
  account is needed. After a week of use, Home asks once "How is Shelfish
  working for you?" with five faces: one tap is enough. Closing it brings it
  back a week later; from the second time it also offers "Don't ask again".

  ![The ... menu](docs/screenshots/dark-menu.jpg)
- **No emoji, no clutter**: one orange accent, condensed caps titles,
  everything clickable is a button with a clear border.
- **First launch**: a few welcome cards explain the app, and the last one asks
  **Start empty** or **Keep the examples** (a few example links and a book).
  Every empty screen shows what will go there and how to start ("Copy a link,
  then press + or Ctrl+V"). "How Shelfish works" in Settings (Help) shows the
  cards again. A new shelf starts in dark mode.
- **Updating never resets your shelf**: your data lives in
  `%APPDATA%\Shelfish`, outside the app, so installing a newer version
  keeps everything; the welcome only appears when there's no shelf at all.

## Keyboard shortcuts

| Key | Does |
|---|---|
| 1 2 3 4 | Home, Books, Shelf, Log |
| N | Add (uses a copied link) |
| Ctrl+V | Add a copied screenshot or link (on a Book page: a gallery picture) |
| Space | Another card (Home) |
| Enter | Open the card (Home) |
| D / E / L | Done / Edit / Later (Home) |
| / | Search (the Shelf, or Books when you're there) |
| Left / Right | The tab before / after: Shelf categories, Books tabs, a book's tabs. A sideways two-finger swipe on a touchpad does the same, one tab per swipe |
| Ctrl+click | Start selecting on the Shelf (then click, Shift+click, Ctrl+A, Delete) |
| Esc | Close a menu, card or dialog; back from a Book page |
| Ctrl+Enter | Save in Add / Edit, and a folder in the bookmarks sorter |
| 1-9 | Bookmarks sorter: put the ticked links in that category |
| Ctrl+Alt+S | Add from any app (while Shelfish is open; can be turned off in Keyboard shortcuts) |

## Install and update

The installer is on the [Releases page](https://github.com/yuvraj-malethia/Shelfish/releases/latest)
(see [Get it](#get-it)). Shelfish tells you when there is a new version; on
Windows, **Update now** (in the message or in About) downloads it, checks it
and installs it, then opens Shelfish again. You can also download the new
installer and run it over the old one. Either way your shelf is kept.

**Test versions early**: tick "Get test versions early" in About to be offered
pre-releases (marked beta) before everyone else. Leave it off for only the
finished versions.

To uninstall: Windows Settings > Apps > Shelfish. Your shelf stays in
`%APPDATA%\Shelfish` until you delete that folder yourself.

**Building it yourself** (needs [Node.js](https://nodejs.org) 22):

```
npm install
npm run dist
```

Then run `dist\Shelfish-Setup.exe`, or `npm start` to run from
source.

**Releases** are built by GitHub: push a tag that matches the version
(`git tag v2.5.0`, `git push origin v2.5.0`) and `.github/workflows/release.yml`
puts the installer on a draft release. Publishing the draft makes every
Shelfish see it under Check for updates.

## Linux

Shelfish runs on Linux too, from the same code as on Windows.

- **Arch, EndeavourOS, Manjaro**: download `shelfish.pacman`, then
  `sudo pacman -U ~/Downloads/shelfish.pacman`. Shelfish is then in your app
  menu with its icon, like any other app; `sudo pacman -R shelfish` removes it.
- **Fedora**: download `shelfish.rpm`, then
  `sudo dnf install ~/Downloads/shelfish.rpm`. Shelfish is then in your app
  menu; `sudo dnf remove shelfish` removes it.
- **AppImage** (any distribution): download `Shelfish.AppImage`, make it
  runnable (`chmod +x Shelfish.AppImage`, or Properties > Allow executing as
  a program), then open it from your file manager. To have it in your app
  menu, use a tool made for that, such as **Gear Lever** or
  **AppImageLauncher**. If it doesn't start, install `fuse2` once (Arch:
  `sudo pacman -S fuse2`). Browsers won't run it straight from the download
  bar; that's a safety rule, not a fault.
- Started from a terminal, Shelfish keeps that terminal busy while it's
  open (that's normal: closing the terminal closes Shelfish). Use the app
  menu instead.
- **.deb** (Debian, Ubuntu, Mint): `sudo apt install ./shelfish.deb`. It
  adds Shelfish to your app menu. On Ubuntu 24.04 and newer, use the .deb:
  Ubuntu blocks the sandbox an AppImage needs.
- Your shelf is kept in `~/.config/Shelfish` instead of `%APPDATA%\Shelfish`.
- **Backups**: a folder of your choice, or Sign in with Google for Drive.
  There is no official OneDrive app for Linux; if you sync one with an
  unofficial tool into `~/OneDrive`, Shelfish offers it like on Windows.
- **Import bookmarks** reads Chrome, Chromium, Brave, Edge, Vivaldi, Opera,
  Yandex, Firefox (also Snap and Flatpak), Zen, LibreWolf and Waterfox.
- **Ctrl+Alt+S** from other apps works on X11 desktops; most Wayland
  desktops don't let apps listen for keys outside their window.
- Updates: Shelfish tells you when a new version is out; download the new
  AppImage, .deb, .pacman or .rpm the same way (Update now is Windows only).

The Linux builds aren't code-signed (Linux doesn't ask for it). A Mac
version may come later.

## Your data

- Everything lives in `%APPDATA%\Shelfish\`: `shelf.json` (with the
  previous version kept as `shelf.json.bak`) and `files\` (covers, screenshots,
  PDFs, gallery pictures), plus `logs\shelfish.log` (errors only, never your
  items).
- The first start of every new version copies `shelf.json` to
  `shelf.json.before-<version>` first (the newest three are kept), so you can
  always go back.
- A shelf saved by a newer version of Shelfish (for example after a restore)
  opens **read-only**: you can look, but nothing is written until you update.
- Writes go to a temporary file first, then replace the old one; an unreadable
  file is set aside as `.broken-<time>` and the backup is used.
- Settings (Your data) has **Export**, **Import** and **Show data file**. Exports hold
  your items (not attached files) and never include the bot key.
- Files nothing uses any more are deleted at startup, and only when they're
  more than a day old (so Undo still works). Things in the Trash keep theirs.
- Deleted things stay in the Trash (inside `shelf.json`) for 30 days.
  Exports leave the Trash out.
- Nothing personal is in this repository: the data folder is outside it.

---

## Privacy

- No account and no ads. Your shelf is a file on your PC
  (`%APPDATA%\Shelfish\shelf.json`), and nothing in it is ever sent to me.
- **Anonymous counts** (on unless you turn them off; a letter says so the
  first time): once a day Shelfish sends a random number made on your PC
  (not linked to you), its version, Windows or Linux, how many times each
  part was opened (Home, Books, Library, Shelf, Log, Add...) and roughly how
  many things you saved (0, 1-10, 11-100, 100+). Never titles, links, notes,
  pictures, files, your name, email, IP address or anything you typed. All
  of it is one small file, [`src/counting/counting.js`](src/counting/counting.js),
  which Shelfish runs in a closed box that can't read your shelf or files and
  can only send those numbers to one address. In Settings, Anonymous
  counts shows exactly what was sent, the code itself, and a switch. You can
  also delete the file: Shelfish then sends nothing and remembers that you
  deleted it. A changed file never runs. With Sync, turning counts off on one
  computer turns them off on all of them (turning them on only counts for the
  computer you're on). The service (`server/report`) keeps
  one row per random number per day, for 90 days, and no addresses.
- What goes out, and only when you use it: link previews and cover searches
  (the sites and AniList / Open Library are asked directly),
  the cloud folder you back up to, your
  own Google Drive if you sign in, for backups and Sync (only files Shelfish
  made, straight from your computer to your Drive, never through a server of
  mine; lock them with a password and not even Google can read them; see the
  [privacy policy](https://yuvraj-malethia.github.io/Shelfish/privacy.html)),
  and GitHub for updates (every few hours, nothing about you is sent; Update
  now downloads the installer from GitHub).
- Report a problem, Suggest an idea and Tell us what you think send nothing
  until you press Send (or tap a face on the Home card). Then your words, the
  version and your system go through a small message service
  (`server/report`) into a private inbox only the developer can read; the
  error log only if you tick it, after you've seen it. An email you leave is
  only used to answer you. Nothing from your shelf is sent. "Report on GitHub
  instead" lets you post a problem or an idea publicly yourself.

## For developers

### Stack and rules

- **Electron 45** with plain HTML, CSS and JavaScript: no framework, no
  bundler, no runtime dependencies. Dev-only packages (Phosphor icons,
  Fontsource fonts) feed `npm run assets`.
- The page talks to the main process only through `window.shelf.*`
  (`src/preload.js`, `contextIsolation` + `sandbox`).
- Icons are Phosphor SVGs generated into `src/renderer/icons.js` by
  `scripts/build-assets.js`: add a name there and run `npm run assets`; never
  hand-write SVG paths.
- Design rules the author holds to: no emoji; no "small text under big text"
  (eyebrows, subtitles, number-over-label tiles); one accent (`#ff6436`);
  Archivo font, `.cond` = condensed caps; 8px corners; tab rows never wrap; an
  active page flag joins its sheet with no line under it.

### Files

```
src/main.js           window (size memory), shortcuts, IPC handlers, link previews queue,
                      the shelf-file:// protocol, Later reminders, cover bytes for tools
src/preload.js        the only functions the page may call (window.shelf.*)
src/store.js          shelf.json + files/: load/normalise, saveItem rules, notes, characters,
                      reorder, spines, settings, watch for outside changes
src/seed.js           item defaults (makeItem), starter categories, default settings, upgrades
src/preview.js        a page's title and picture (<meta> tags; oEmbed for YouTube/Vimeo)
src/covers.js         cover search (AniList, Open Library) and download
src/cover-tools.js    trim a cover's white margin; a cover's colours for its spine and its page glow
src/bookmarks.js      read bookmarks from browsers on this PC (Chromium family, Firefox family)
src/edition.js        "Shelfish Test", a separate copy for trying things as a new user
src/backup.js         daily copy to a folder; OneDrive / Google Drive folders; restore lookup
src/gdrive.js         Sign in with Google: daily copy to your Drive, restore, sign out,
                      the synced shelf, the password lock on what's in Drive
src/sync/merge.js     how two shelves become one (per item, newest change wins)
src/sync/sync.js      when Sync runs (after a change, every 2 minutes, on quit)
src/sync/lock.js      the password lock (PBKDF2-SHA256 + AES-256-GCM)
src/counts.js         Anonymous counts: on/off, what was sent, runs counting.js in a closed box
src/counting/         counting.js, the only code that builds the counts message
src/google-app.js     Shelfish's Google client: not in the public code; release builds add it
src/log.js            the error log (logs\shelfish.log)
src/updates.js        Check for updates (GitHub releases, test versions) and Update now (download + sha512 check)
src/renderer/
  index.html          the page shell and dialogs
  rules.js            the rules every Shelfish app shares (what Home deals, Later days,
                      search, chapter order, sorting, the link that follows your chapter)
  i18n.js             the words, from src/locales/*.json
  app.js              state, navigation, every click (data-action), keys, drop/paste
  home.js             the deal, rows, Later menu, weekly goal
  reading.js          Books: In progress, Library (sizes, looks, spines, View menu), Gallery,
                      steppers, drag to arrange, Paste your list, lookFields()
  book.js             a book's page: moments, characters, gallery, viewer, the look card
  shelf.js            drawers, flags, per-category status filter, search, list view,
                      Select (pick many: move, status, delete)
  log.js              week, calendar, finished
  day.js              one day of the Log: the washing line, Go to a date
  swipe.js            touchpad swipes and the Left/Right keys between tabs
  editor.js           Add/Edit dialog, title guess, cover search, categories dialog
  import.js           Import bookmarks: browsers, folders, the sorter
  trash.js            the Trash: delete with Undo, restore, delete for good
  settings.js         the Settings window: look and language, Sync, Backups, your data, counts, help
  counts.js           the Anonymous counts window
  about.js            About, What's new, updates
  report.js           Report a problem, Suggest an idea, Tell us what you think
                      (sent to server/report), and the feedback card on Home
  welcome.js          the welcome cards (How Shelfish works)
  hints.js            one-time hint bubbles
  ui.js               helpers, cards, ribbons, popovers, toasts, Later helpers
  icons.js            generated Phosphor icons
  category-icons.js   generated: the category icon picker's icons and names
  styles.css          the whole look (light and dark)
  art/, fonts/        illustrations (shrunk), Archivo and Outfit
server/report/         the message service (a Cloudflare Worker) and how to set it up
build/                icon and full-size illustrations
scripts/              build-assets.js, make-icon.js, shots.js (screenshot walk)
docs/screenshots/     the pictures in this README
archive/              earlier versions of changed files (not in git)
```

### Data model (`shelf.json`)

```
{ version, categories: [...], items: [...], log: [...], settings: {...}, trash: [...] }
```

`trash` holds deleted items, whole, plus `deletedAt`, and deleted parts of a
book (`part: 'note' | 'character'`, with `itemId` and the `entry`); ones older
than 30 days are dropped when the shelf loads.

**Item** (defaults in `seed.js` `makeItem`; only fields in `EDITABLE` in
`store.js` can be changed through `saveItem`):

| Field | Meaning |
|---|---|
| `id`, `createdAt`, `updatedAt` | identity and times |
| `title`, `url`, `note`, `tags[]` | what it is, why you saved it |
| `category` | category id (`explore`, `listen`, `read`, `watch`, `learn`, `design`, or `cat-...` for your own) |
| `status` | `want`, `doing`, `done`, `ref` (Reference), `owned` (shown as **Not now**) |
| `time` | `quick`, `medium`, `long` |
| `image`, `icon`, `siteName`, `description` | picture (a web address or `shelf-file://files/<name>`), site details |
| `file`, `fileName` | an attached file in `files/` |
| `progress` | free text place ("ep 4"); for books it's derived ("ch 120") |
| `kind`, `unit`, `at`, `total` | books/manga: `book`/`manga`, `page`/`chapter`/`volume`, where you are, how many (0 = unknown) |
| `author`, `rating` (0-5), `takeaway` | book details, one line to remember |
| `doneAt`, `doneYear` | when finished; `doneYear` a year, -1 = Earlier, 0 = use doneAt |
| `openedAt`, `openCount` | opening history |
| `later` | `YYYY-MM-DD` put off until (Later) |
| `size` | `{ h, w, d }` in cm, or null |
| `color` | your own `#rrggbb` for the spine/cover, or '' |
| `spineColor`, `glowColor`, `spineFor` | the cover's main colour (spine), the colour its page glows in, and the cover (plus recipe version) they came from |
| `order`, `shelfOrder`, `libraryOrder` | drag positions on Books (In progress), a Shelf category, the Library (0 = not moved) |
| `notes[]` | `{ id, at, kind: quote/favorite/note/panel, text, where, photo }` |
| `characters[]` | `{ id, at, name, about, where, photo }` |
| `inbox` | arrived from the phone and not looked at yet |
| `toSort` | brought in from a browser and not sorted yet: the folder it came from |
| `fetchedAt` | when its preview was read |

**Log entries**: `{ at, type, itemId, ... }` with `type` `add`, `open`, `done`,
`progress` (`value`, `delta`, `unit`) or `note`. Open, done, progress and note
count as activity for the goal and calendar.

**Settings**: `theme`, `shelfViews` (grid/list per category), `weeklyGoal`,
`libraryLook` (`years`/`shelf`/`spines`), `librarySort`, `libraryShow`
(`all`/`read`/`reading`/`unread`), `libraryPiles`, `window` (bounds +
maximized), `laterReminded`, `hints` (seen), `quickAddKey` (Ctrl+Alt+S on),
`betaUpdates`, `lastRun` (version of the last start), `telegram`, `backup`, `google` (the sealed
Google sign-in, email, uploaded files). (`gdrive`, the old sign-in that needed
your own Google key, is dropped on load since 2.5.0.)

**Category**: `{ id, name, color, icon, home, hidden }`; `color` is one of the
named colours or any `#rrggbb`.

### Behaviour worth knowing before you change code

- `store.saveItem` derives `progress` for books, moves `want` to `doing` when
  `at` > 0, clamps `at` to `total`, logs progress, makes the reading link follow
  the chapter (`followChapter`), clears `later` on done/ref/owned, sets/clears
  `doneAt`, and drops a same-day `done` log entry when something is un-done.
- `homeItems()` (home.js) decides what Home can deal: not done/ref/owned, on
  Home (or due from Later), not parked by Later, and not an Up next book while
  something is being read.
- The Library (`libraryView` in reading.js) takes every book/manga
  (`readingItems()`), filtered by `libraryShow`.
- Dialogs never scroll themselves (`dialog { overflow: visible }`); only
  `.sheet-body` does. A moving entrance animation once made the dialog jump.
- The store watches `shelf.json`: when another program writes it, the app
  reloads and says so.

### Develop and test

```
npm start         # run from source
npm test          # run every check in tests/ on a throwaway copy of your shelf
npm run shots     # walk every screen with throwaway data; screenshots in ./shots
npm run assets    # rebuild icons.js, fonts and the shrunk illustrations
npm run icon      # redraw build/icon.png
npm run dist      # build the installer into dist/
```

`SHELF_DATA_FROM=path\to\shelf.json npm run shots` starts from a copy of a
real shelf. `SHELF_UPDATE_API` points the update
check at a fake server.

**Tests** live in `tests/`: `run.js` builds a sample shelf
(`sample-shelf.js`: public-domain books, well-known links, plain covers) in a
throwaway folder for each `*-test.js` (each one starts the real app and clicks
through it), then checks your real `shelf.json` was not touched.
`npm test -- week` runs only the files whose name contains "week";
`npm test -- --mine` runs on a copy of your own shelf instead.
`first-run-test.js` uses empty folders, as on a brand-new PC.
The `full-*-test.js` files click every button in the app like a person would,
and `zz-coverage-test.js` fails if any button, menu entry or key has no test.
`layout-test.js` opens every screen and window at three window sizes, light
and dark, and fails on anything cut off, covered, too small or sticking out.
`drill-test.js` backs up a full shelf, restores it on a "new PC" and compares
every file.
`speed-test.js` fills the shelf with 5,000 things and 20,000 log entries and
fails if a screen takes over 1.5 s to draw, search over 0.4 s (three times that
on GitHub, whose shared machines sometimes stall), or the app
over 500 MB of memory. GitHub runs
every test on each push and pull request (`.github/workflows/test.yml`).

## Known issues

Shelfish is new and made by one person, so it has rough edges. These are the
ones I know about. If you find another, please
[report it](https://github.com/yuvraj-malethia/Shelfish/issues/new/choose).

- **The Windows installer isn't code-signed yet**, so Edge and Windows warn
  before it runs (see ["Run anyway"](#run-anyway-the-warnings-youll-see-and-why)).
- **No Mac version and no phone app yet.**
- **Sync needs Google Drive.** OneDrive or a folder you choose isn't offered
  for sync yet. Sync only runs while Shelfish is open.
- **Ctrl+Alt+S only works while Shelfish is open**, and on Linux only on X11
  desktops (most Wayland desktops don't allow it).
- **Update now is Windows only.** On Linux, download the new version the same
  way as the first time.
- **Some books don't find a cover or page count**, mostly rare or local
  editions. Use Paste picture and type the pages yourself.
- **A manga link follows your chapter number**, which works on most reading
  sites. A site that writes chapters differently, or a half chapter like
  120.5, may need the link edited once.
- **Linux has been tried by hand only on EndeavourOS (KDE).** Other
  distributions are covered by the automatic tests, not by a person yet.
- **English only** for now (Shelfish is ready for translations).

## Troubleshooting

- **The terminal shows `handshake failed ... net_error -101`** while running
  from source: a picture's web address couldn't be loaded because the network
  reset the connection (for example `user-images.githubusercontent.com`, which
  some Indian internet providers block). Harmless; the card shows without that
  picture.
- **"Windows protected your PC"** on install: More info -> Run anyway.
- **A manga link stopped working**: the site moved to a new address; Edit the
  link once.

## Contributing

Bug reports and ideas are welcome: use Report a problem or Suggest an idea in
the app (private), or the issue forms on GitHub (public). Before sending code, read [CONTRIBUTING.md](CONTRIBUTING.md):
open an issue first, and on your first pull request a bot asks you to sign the
[Contributor License Agreement](CLA.md) with one comment.

## Version history

- **3.4.0**: **Sync**: one shelf on all your computers through your own Google
  Drive, with an optional **password lock** so not even Google can read it.
  **Click a day** in the Log's calendar to see what you read, saved, opened and
  finished. **Send a problem, an idea or what you think** from inside
  Shelfish, privately. **Anonymous counts**, with exactly what's sent shown in
  Settings and a switch. A short ... menu with everything else in **Settings**
  (with the language choice). **Library Spines** works like the phone: Let
  books fall, All standing or Stacked, and books slide aside while you drag.
  A **Fedora package** (shelfish.rpm). Also: Undo and Rate it after Done; search looks
  everywhere; Later has In a month and works on many cards at once; a typed
  book title finds its cover; manga links show the chapter they're at; more
  category icons with search; the welcome asks for a locked Drive copy's
  password itself; the AppImage no longer asks about the app menu; Edit offers Keep my place
  (book or manga) in every category.
- **3.3.0**: Shelfish is ready for other languages (it follows your system's
  language once a translation exists, and the ... menu can pick another).
  The dock's names always fit on one line; Backups has its own icon. The
  AppImage is packed so more AppImage tools can open it.
- **3.2.0**: a new look (warmer light mode, orange for what you pick, a soft
  glow in the colour of where you are; a book's page glows in its cover's
  colour; dark mode too). **Update now** on Windows: downloaded, checked and
  installed from the app. Reading is now **Books**, with **search** (also by
  chapter or caption in the Gallery). Deleted pictures, moments and characters
  go to the **Trash**. Your shelf is copied before every new version, and a
  shelf from a newer version opens read-only. A tidier ... menu with **Report a
  problem**, and an offer to report when something goes wrong. Empty screens
  show how to start; hints show once, ever; Ctrl+Alt+S can be turned off; test
  versions early (beta). Fixes: windows no longer blink, full-size close
  buttons, the Library keeps hidden books in place when you reorder, the
  picture viewer's arrow keys keep working, a cover search never moves your
  place back, Gallery pictures work with the keyboard.
- **3.1.5**: fixes from first use on another PC: a new category made in Add
  gets the item; Edit categories won't delete a category whose name you
  cleared; a copied chapter link of a manga you track counts as saved; the
  first start fills a big screen; new shelves start in dark mode.
- **3.1.4**: a new version is hard to miss: Shelfish checks every 6 hours,
  the message stays until you close it, and the ... button gets an orange dot.
  Smoother screens: pages and the dock no longer shift when a scrollbar
  appears, How Shelfish works and About don't blink, Refresh link previews
  no longer stutters. On the Log, "Add a line to remember it by" takes you to
  that line. Clearer words when GitHub can't be reached. The phone inbox
  (Telegram bot) is removed.
- **3.1.3**: **Check for updates works.** In 3.0.0 to 3.1.2 it always said
  "No release page is set up", so if you have one of those, download the new
  version from the website once; from 3.1.3 on, Shelfish tells you itself.
- **3.1.2**: a link pasted into Title (easy to do, since Add opens with the
  copied link already in Link) no longer stops the page's real title from
  filling in. Shelfish is now under the GPL-3.0 license.
- **3.1.1**: Linux feels like a real app: an Arch package (`.pacman`), the
  AppImage offers to add itself to your app menu, and the taskbar shows
  Shelfish's icon.
- **3.1.0**: Shelfish for **Linux** (AppImage and .deb), built from the same
  code by GitHub next to the Windows installer. Nothing changes on Windows.
- **3.0.0** (the first public release): **Trash** for everything you delete
  (30 days, Restore, Delete for good); **Select** many things on the Shelf to
  move, change or delete at once; **Import bookmarks** from your browsers,
  sorted a folder at a time with nothing saved until you press Save; **Sign
  in with Google** for daily Drive backups (no key or setup); restore on a
  new PC from OneDrive or Google Drive; one-time hints; keyboard-friendly
  menus; the new name and icon; update checks and Report a problem.

- **2.3.0**: a second click on a menu's button closes it (every menu used to
  reopen); backups on with no setup (Documents), a warning when they stop, and
  Restore from a backup; Make this my order (Library); a brand-new shelf gets
  welcome cards and the choice Start empty / Keep the examples; "How Shelf
  works" in the menu; the tests now live in the project (`npm test`).
- **2.2.0** (after a week of real use): Done fills the page count; a status
  you choose is never overruled (Want to on a half-read book used to snap back
  to In progress); "On my shelf" became **Not now**, which keeps your page and
  offers Continue reading; I'm at follows Out of as you type (and its limit
  moves with it); Book counts pages, Manga chapters; Trim edges is never
  automatic and has Undo; a new cover's spine colour is worked out at once;
  "Remove the day" (was "Not later after all"); Reference hides How long;
  **+ New** category right in Add/Edit; drag the Shelf's category tabs to
  reorder them; a quiet grey frame for dialogs and the dock in dark mode; no
  sideways scrollbar in Spines.
- **2.1.0**: the Library holds every book (Show: All, Read, Reading now, Not
  read yet); Not now; real book sizes and three Library looks (By year,
  One shelf, Spines) with cover colours, piles and hover covers; the View menu;
  your own book colour; Trim edges; Later with a day; category from the title;
  per-category filters; Library drag across years; Edit reorganised into two
  columns with every field; window size memory; drawer Add uses the copied
  link; Not done on finished cards; adjustable weekly goal; many small fixes
  (no dialog jump, Enter on Home, menus that don't close on scroll).
- **2.0**: the Bookmark look (Archivo, page flags, ribbons, colour cards, the
  face-out Library), as a separate app next to Shelf 1.7.
- **1.0-1.7** (the original Shelf): Home deal, reading tracker with covers,
  book pages, phone inbox, backups, Google Drive, reading links
  that follow your chapter.

---

Copyright (C) 2026 Yuvraj Malethia. Open source under the [GPL-3.0 license](LICENSE):
you may use, change and share Shelfish, and any changed copy you share must
stay open source under the same license and keep this notice. The name
"Shelfish" and its logo belong to Yuvraj Malethia: a changed copy must use a
different name and logo. Icons:
[Phosphor](https://phosphoricons.com) (MIT). Fonts: Archivo and Outfit (SIL
Open Font License).
