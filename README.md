<p align="center">
  <img src="build/icon.png" alt="" width="112" height="112">
</p>

<h1 align="center">Mycel</h1>

<p align="center">
  <b>The open-source notes app that opens your Obsidian vault.</b><br>
  Local, no account, with built-in features for studies and work.
</p>

<p align="center">
  <a href="https://github.com/BitShiftDev/mycel/releases/latest"><b>Download Mycel</b></a> ·
  <a href="https://bitshiftdev.de/en/#mycel">Small demo in the browser</a> ·
  <a href="https://bitshiftdev.de/en/mycel">Website</a> ·
  <a href="ROADMAP.md">Roadmap</a>
</p>

<p align="center">
  Windows, macOS, Linux and Android · English and German · MPL 2.0<br>
  <b>English</b> · <a href="README.de.md">Deutsch</a>
</p>

<p align="center">
  <a href="#see-it-in-action">See it in action</a> ·
  <a href="#what-mycel-can-do">What Mycel can do</a> ·
  <a href="#installation">Installation</a> ·
  <a href="#known-limitations">Limitations</a> ·
  <a href="#status">Status</a> ·
  <a href="#contributing">Contributing</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/en/editor-dunkel.png">
    <img src="docs/images/en/editor-hell.png" alt="Mycel with a note in live preview: on the left the dark green navigation with search, Today, Calendar, Inbox, Map and the file tree, in the middle properties with linked mushroom species and an editable table, on the right the context with a small map, outline and mentions.">
  </picture>
</p>

**Mycel** is for everyone who wants to keep their notes as Markdown files and have events, documents and
tasks in the same place. It opens existing Obsidian vaults unchanged and runs many community plugins
through its own compatibility layer. For your **studies** it organizes slides, lecture notes and exams
by subject, at **work** it organizes presentations, minutes and deadlines by project. You choose which
one applies when you first start Mycel, and its [terms and views](#for-studies-and-work) follow that
choice.

<table>
  <tr>
    <td width="25%" align="center"><b>Plain Markdown</b><br>The files stay yours, in a folder of your choice.</td>
    <td width="25%" align="center"><b>Keep using plugins</b><br>All of the 100 most downloaded community plugins load, 88 pass the test even without internet.</td>
    <td width="25%" align="center"><b>Graph and canvas built in</b><br>Plus Bases, PDF, formulas and diagrams.</td>
    <td width="25%" align="center"><b>Runs locally</b><br>No account, no cloud, even offline.</td>
  </tr>
</table>

> [!IMPORTANT]
> The current version is **0.1.0**. Mycel writes to your notes and renames files, although links
> follow along. Make a backup before you open a vault for the first time, see
> [Installation](#installation) and [What Mycel writes to your vault](#what-mycel-writes-to-your-vault).

The name comes from mycelium, the fungal network that connects everything below the ground, just as
links connect notes. Myko, the mascot, stands on exactly such a network; in the app, Myko appears where
there would otherwise be an empty space and tells you what to do next.

<p align="center">
  <img src="build/mascot/myko-gross-winkt.svg" alt="Myko, a small pixel-art mushroom, stands on its network and waves." width="96" height="92">
</p>

## See it in action

**Open an existing vault.** It looks classic at first. One click takes you to the new interface with
“Today” and the context of your note; you can go back any time in the settings.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/en/vault-oeffnen-dunkel.gif">
  <img src="docs/images/en/vault-oeffnen-hell.gif" alt="On the start page, “Open vault …” opens an existing vault. It appears in the classic interface with an offer to look at the new one. Then “Today” shows the session and open tasks, and a note opens with its properties, a small map and its mentions.">
</picture>

<table>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/en/tabelle-bearbeiten-dunkel.gif">
        <img src="docs/images/en/tabelle-bearbeiten-hell.gif" alt="In a table, a missing weight is filled in, a row is added, filled and dragged to the top by its handle, and the column menu sorts the table by weight.">
      </picture>
      <p><b>Edit tables directly:</b> type in the cell, add rows, drag them by the handle and sort by a
      column. In the file it stays a Markdown table.</p>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/en/formatierungsleiste-dunkel.gif">
        <img src="docs/images/en/formatierungsleiste-hell.gif" alt="The formatting toolbar makes a sentence bold, turns a line into a heading and three lines into tasks; the first one is checked off.">
      </picture>
      <p><b>Format without knowing Markdown:</b> bold, headings and tasks with a click. You decide which
      buttons the toolbar has and where it sits.</p>
    </td>
  </tr>
</table>

## What Mycel can do

### Keep track of things

<table>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/en/heute-dunkel.png">
        <img src="docs/images/en/heute-hell.png" alt="The start view “Today”: at the top today’s lecture with the buttons “Start notes” and “Open folder”, below it a field for thoughts, open tasks, the next exam in 37 days and recently edited files.">
      </picture>
      <p><b>Today</b> is the start view: the next lecture, exams with the days left until then, what
      your study plan has in store for today, open tasks by due date and what you edited
      recently.</p>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/en/fach-dunkel.png">
        <img src="docs/images/en/fach-hell.png" alt="Page of the subject Mycology: one row per session with slides, notes, summary and exercise; “Create” adds what is missing. Open tasks are on the right.">
      </picture>
      <p><b>Folders have a page.</b> If files belong to sessions, every session gets a row, and you
      can see what is missing. Date and topic are readable in the note “Sessions”.</p>
    </td>
  </tr>
</table>

- **Inbox:** Drag new files onto “Inbox”. Mycel suggests a place for each file, such as “Mycology,
  session 5, slides”, and only files it there once you click.
- **Calendar:** Drag calendar files (`.ics`) in, for example from your timetable; the events then
  appear as a list, week or month, including recurring and canceled ones, together with exams and
  lectures from your notes. Subscribed through a webcal link, a calendar stays up to date by itself.
  You can also add your own events and series there.
  Once you assign the subjects of your timetable to your folders, time, room and exams also show up
  in “Today” and on the subject’s page. For calendars with a different structure there are custom
  rules, such as “Title contains BIO-204”.
- **New or classic:** The pictures show the new interface, which new vaults start with. Existing
  vaults stay classic until you switch under Settings → Appearance. “Today”, “Inbox”, “Map”, folder
  pages and columns are only available in the new one.

### For studies and work

When you first start Mycel, you choose what you use it for. With the profile **Studies**, Mycel looks
like the pictures above. With the profile **Work**, courses become projects, lectures become meetings,
lecture notes become minutes and exams become deadlines; study plan and flashcards are left out. If
neither fits, start with **Blank** and its neutral terms or create [your own profile](#your-own-profiles).

<table>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/en/arbeit-heute-dunkel.png">
        <img src="docs/images/en/arbeit-heute-hell.png" alt="“Today” in the vault of a company: at the top today’s meeting for the project “Website Linden Bakery” with a button to start the minutes, below it open tasks by project with the people responsible, more events of today, two projects with the days left until their deadline and recently edited files.">
      </picture>
      <p><b>Today at work:</b> all events of the day, deadlines with the days left until then and open
      tasks by project, including those from the minutes.</p>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/en/arbeit-projekt-dunkel.png">
        <img src="docs/images/en/arbeit-projekt-hell.png" alt="Page of the project “Website Linden Bakery”: one row per session with presentation, minutes, summary and task, above it the deadline and how many documents are missing.">
      </picture>
      <p><b>A project at a glance:</b> one row per session with presentation and minutes, above it the
      deadline. It is stored as <code>deadline</code> in the note “Sessions”.</p>
    </td>
  </tr>
</table>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/en/arbeit-vorlagen-dunkel.png">
  <img src="docs/images/en/arbeit-vorlagen-hell.png" alt="Choosing a template in the profile “Work”: Minutes, Project, Decision, Guide and Onboarding, each with a sentence on what it is for.">
</picture>

- **Templates** for minutes, projects, decisions, guides and onboarding come with “Work”. The button
  next to “New” creates a note from one, and “Project” a whole folder with sessions and a deadline.
  “Start minutes” uses its template by itself. To change them, copy them to the vault under
  Settings → Templates.
- **People** are mentioned in the task with <kbd>@</kbd>: `- [ ] Send the quote @Anna by 2026-12-24`,
  names with spaces as a link: `@[[Anna Berger]]`. While you type, Mycel suggests known names and notes
  from a “People” folder. You can also assign them by right-clicking the task.
  “Today” and the project pages can then show only the tasks of one person.

The profile applies per vault, and you can change it at any time under Settings → Profile. Changing
it leaves your files alone. If you already use Mycel, it keeps the profile Studies until you switch.

### Your own profiles

“Studies”, “Work” and “Blank” are templates. Under Settings → Profile you turn them into your own
profiles, such as “Building sites” with inspections and handovers instead of meetings and deadlines.

<table>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/en/profil-editor-dunkel.png">
        <img src="docs/images/en/profil-editor-hell.png" alt="Editor of the profile “Building sites”: name, terms in singular and plural such as Site, Inspection and Handover, below them the materials with “Report” instead of “Minutes”.">
      </picture>
      <p><b>Your own terms:</b> Empty fields use the template’s term. “Apply” checks what you
      entered and reloads the vault.</p>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/en/profil-liste-dunkel.png">
        <img src="docs/images/en/profil-liste-hell.png" alt="Settings, tab “Profile”: the templates Studies, Work and Blank with the button “Use”, below them the profile “Building sites” with buttons to edit, duplicate, save as template, export and delete it.">
      </picture>
      <p><b>Several profiles per vault:</b> switch, duplicate, save as a template or pass
      on as a file.</p>
    </td>
  </tr>
</table>

- **Your own columns:** Besides slides, notes, summaries and exercises, a profile can track more
  materials, such as “Invoice”. Folder pages show them for each session, and Mycel recognizes them by
  file name. Hide what you don’t need; the files are then listed under “More files”.
- **Features** are switched on and off one by one: study plan and flashcards, assignees, tasks by area,
  all events of the day and the built-in note templates.
- **Renaming and deleting** changes no notes. Mycel still recognizes what was created with the earlier
  terms.
- **For other vaults on this device:** “Save as template” makes the profile available under “New
  profile”. Start a new vault with it through “New vault with …” on the start page or in the menu for
  switching vaults. Each vault gets its own copy.
- **For other devices and people:** “Export …” saves the profile as a JSON file with its name, terms,
  columns and features, without any notes. “Import …” first shows it in the editor; it applies once you
  confirm with “Apply”.

### Write

The editor shows Markdown in a **live preview**: headings, links, tags, lists, tasks, callouts,
formulas, diagrams and embedded images appear formatted, and the source comes back as soon as the
cursor is inside. Wrapped list items are indented neatly.

- **Formatting toolbar** above the note: bold, headings, lists, quotes, links, images, tables and
  formulas with a click, in table cells too. Whatever applies at the cursor is highlighted. Choose
  its buttons, order and position under Settings → Formatting toolbar; it can also float at the
  selected text. You can add your own buttons: commands, including those of plugins, and snippets
  that put your text before and after the selection.
- **Suggestions as you type:** <kbd>[[</kbd> offers notes and their headings, <kbd>#</kbd> the tags
  of the vault.
- **Images** can be pasted from the clipboard or dragged into the note. You set the folder for them
  under Settings → Attachments, separated by semester and subject or by project if you
  like.
- **Tables** are edited right in the cells, with handles for rows and columns and bars to add
  more that appear once the pointer is over the table or the cursor is in it. Drag a handle to move
  a row or column; clicking it or right-clicking a cell opens the menu to sort, align and delete.
  Selected cells can be copied to Excel, Calc or Google Sheets and pasted from there.
- **Properties** from the frontmatter appear as a form above the note; links in them are clickable.
- **Spell checking** with suggestions in the context menu. Code, links, formulas and frontmatter are
  not checked; languages and your own words are under Settings → Spelling.
- **Saving is automatic**, once more when you quit, and a note that cannot be saved tells you so and
  offers “Try again”.
- Plus daily notes, templates, word count, footnotes, file recovery and Note Composer.

### Read

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/en/leseansicht-dunkel.png">
  <img src="docs/images/en/leseansicht-hell.png" alt="Reading view of a note with a Mermaid diagram, a numbered list and a callout; on the right the context with a small map and the mentions with their text passages.">
</picture>

Reading view (<kbd>Ctrl</kbd>+<kbd>E</kbd>) renders callouts, footnotes, formulas (MathJax),
diagrams (Mermaid), colored code and embedded notes, images and PDFs. “Context” on the right shows
the outline, links and where a note is mentioned, together with the text passage.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/en/nebeneinander-dunkel.png">
  <img src="docs/images/en/nebeneinander-hell.png" alt="On the left the notes for the fourth lecture, next to them the slides of the same lecture as a PDF.">
</picture>

Links open as a column alongside, including PDFs, so notes and slides sit side by side. Earlier files
on your path stay as narrow strips and come back with a click.

- **Quoting:** Select text in a PDF and “Quote” puts it into the note next to it, with its page
  number. The link below leads back and highlights the passage.
- **draw.io diagrams** (`.drawio`) open with zoom and page selection and appear embedded in notes.
  You still edit them in draw.io.
- **PDF and printing:** “Save note as PDF …” and “Print note …” output a note the way reading view
  shows it, in light colors and with callouts expanded.

### Study

Study plan and flashcards belong to the profile “Studies”.

- **Study today:** Notes whose name starts with “Study plan” decide what appears in “Today”. A unit
  is a task that starts with a date: `- [ ] **2026-12-23 (Wed) · 45 min** — Session 4`.
- **Flashcards:** Mycel quizzes you on cards from notes and CSV files whose name starts with
  “Flashcards”. In notes, a card is a callout `> [!question] Question` with the answer in a callout
  inside it; in CSV files it is a line `question,answer`. What you know comes back at increasingly
  longer intervals.

### Find

<table>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/en/suche-dunkel.png">
        <img src="docs/images/en/suche-hell.png" alt="Search field with the input “mycelium”: matching files at the top, below them matches in notes with the passage highlighted; the selection can be narrowed to files, notes, PDFs, folders or commands.">
      </picture>
      <p><b>One search field for everything</b>
      (<kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>O</kbd>): files, folders, commands and the text in notes
      and PDFs. A match in a PDF opens the right page straight away.</p>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/en/befehlspalette-dunkel.png">
        <img src="docs/images/en/befehlspalette-hell.png" alt="The same search field, set to commands, with the input “open” and the hotkeys of the matches.">
      </picture>
      <p><b>Command palette</b> (<kbd>Ctrl</kbd>+<kbd>P</kbd>): Every function is a command, found
      with fuzzy search and with <kbd>/</kbd> right in the editor. <kbd>Ctrl</kbd>+<kbd>O</kbd>
      searches files only.</p>
    </td>
  </tr>
</table>

For precise queries there is still the **full-text search** in the sidebar
(<kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>F</kbd>) with operators such as `path:`, `tag:`, `line:` and
`task:`.

### Connect and organize

<table>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/en/karte-dunkel.png">
        <img src="docs/images/en/karte-hell.png" alt="Map of the lecture notes “Lecture 4 Spores”: the note in the middle, next to it linked notes, the slides and the exercise of the same session, and their connections further out.">
      </picture>
      <p><b>Map</b> (<kbd>Ctrl</kbd>+<kbd>G</kbd>). What the open note is connected to: through links
      and through the shared session, so also to slides and exercises. A click moves another file to
      the center.</p>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/en/graph-dunkel.png">
        <img src="docs/images/en/graph-hell.png" alt="Graph view: notes as circles, colored by folder, with lines for links.">
      </picture>
      <p><b>Graph.</b> All notes of the vault and their links, drawn with WebGL, with color groups
      and filters based on search. In the new interface it is under “More”, in the classic one on
      <kbd>Ctrl</kbd>+<kbd>G</kbd>.</p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/en/canvas-dunkel.png">
        <img src="docs/images/en/canvas-hell.png" alt="Canvas with text cards, note cards, a group and labeled connections.">
      </picture>
      <p><b>Canvas.</b> Cards with text, notes, images and web links on an open surface, in the open
      format <a href="https://jsoncanvas.org/">JSON Canvas</a>.</p>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/en/bases-dunkel.png">
        <img src="docs/images/en/bases-hell.png" alt="Bases table with five notes, their properties, a formula column and an average.">
      </picture>
      <p><b>Bases.</b> <code>.base</code> files show notes as a table, with filters, formulas,
      sorting, groups and summaries.</p>
    </td>
  </tr>
</table>

And also:

- Wiki links, backlinks and outgoing links
- Tags, including nested ones, and all properties of the vault
- Outline with a filter, bookmarks with groups
- PDF view with page links (`[[File.pdf#page=3]]`)
- Tabs, splits and separate windows; <kbd>Ctrl</kbd>+<kbd>Tab</kbd> switches
- Workspaces for saving entire layouts
- Files without a view of their own open in the system’s default app

### Easier to use

Compatible does not mean copied. Only the classes and CSS variables that themes and plugins use are
fixed; the way you use the app is allowed to get better.

<table>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/en/umbenennen-dunkel.png">
        <img src="docs/images/en/umbenennen-hell.png" alt="The note “Mycelium” has been renamed to “Fungal network” in the file tree; the link in the text now has that name too. At the top right the message “Updated links in 7 notes” with the button “Undo”.">
      </picture>
      <p><b>Undo instead of asking.</b> Renaming, moving and deleting happen right away, links in
      other notes follow, and a message offers “Undo”. Mycel only asks when something really cannot
      be taken back.</p>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/en/neuer-tab-dunkel.png">
        <img src="docs/images/en/neuer-tab-hell.png" alt="Empty tab with Myko and the entries “New note”, “Search files …” with Ctrl+O, “Search commands …” with Ctrl+P and “Close tab”.">
      </picture>
      <p><b>Visible instead of hidden.</b> An empty tab shows where to go next, including hotkeys,
      instead of just “No file is open”. Handles in tables, buttons in the canvas and tools in the
      graph are where you need them.</p>
    </td>
  </tr>
</table>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/en/einstellungen-dunkel.png">
  <img src="docs/images/en/einstellungen-hell.png" alt="Settings with the input “font” in the search field: the matching settings, grouped by tab, each with its explanation.">
</picture>

- **Search the settings:** The search field finds settings in all tabs, also through their
  explanations, and jumps to the right row with a click.
- **Errors in plain language** with the next step: If the trash does not accept a file, Mycel says so
  and tells you how to get rid of it anyway, instead of showing a technical message.
- **Everything by keyboard**, with a visible focus; contrast according to WCAG AA; the system’s
  “reduce motion” setting applies throughout the app.
- **English or German:** Mycel follows your system’s language; you can switch under
  Settings → Appearance. What is already in your vault, such as the note “Sessions”, stays the way it
  is and works in both languages.
- **Window frame without a system title bar:** The tab bar is also the title bar.
- **File name follows the heading**, if you want (Settings → File tree): When the first heading
  `# Title` changes, the file gets the same name, and links follow.
- **Tidy file tree:** It only shows formats that Mycel can do something with; you choose for each
  format which others it shows.

### Plugins and themes

<table>
  <tr>
    <td width="50%">
      <img src="docs/images/en/plugins-vertrauen.png" alt="Dialog “Enable community plugins?” with the plugin Harvest Calendar and the note that it uses the network.">
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/en/plugins-einstellungen-dunkel.png">
        <img src="docs/images/en/plugins-einstellungen-hell.png" alt="Settings, tab Community plugins: restricted mode, a field for installing from GitHub, installed plugins with a switch and the result of the code analysis.">
      </picture>
    </td>
  </tr>
</table>

Community plugins run unchanged from `.obsidian/plugins/`. A vault may only load them once you trust
it; that decision is stored outside the vault, so that someone else’s vault cannot unlock itself.
Before that, Mycel shows what a plugin accesses (file system, network, processes, dynamic code).

You install new plugins under Settings → Community plugins from the latest release of a GitHub
repository: enter `owner/repo` or the address, review, install. “Check for updates” finds updates, and
uninstalling can be undone. There is no curated directory yet; nobody reviews plugins for Mycel.

Themes and CSS snippets from `.obsidian/themes/` and `.obsidian/snippets/` work as usual. Mycel comes
with six color themes; you create your own without CSS under Settings → Appearance. All colors of the
interface go through the same CSS variables; a preview page shows every color role with its current
value.

### When Mycel goes online

Notes, search and index stay on your computer, unless you sync the vault to your own Git repository.
Other than that, Mycel sends nothing about you or your vault. It only connects in these cases:

| Reason                                                    | Destination                                                           | When                                                                                                                                                                           | Turn off                      |
| --------------------------------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------- |
| Notice about new versions                                 | public release list on GitHub and, for a new version, its update file | on startup, at most once a day                                                                                                                                                 | Settings → About Mycel        |
| Downloading a new version (Windows and AppImage on Linux) | release on GitHub                                                     | only when you click                                                                                                                                                            | –                             |
| Dictionary for the spell checker (Windows, Linux)         | Google’s server, through Chromium                                     | once per language, the first one on the very first start                                                                                                                       | Settings → Spelling           |
| Connecting a vault                                        | the address you enter; GitHub for signing in                          | only when you click; Mycel renews a GitHub sign-in while syncing                                                                                                               | –                             |
| Syncing a vault                                           | the Git repository set as the remote in the vault                     | when you click; if you turn it on for the vault, also on opening, in pauses while writing, when you return to the window, otherwise about every half hour, and before quitting | Settings → Sync, off at first |
| Installing a plugin or checking for updates               | public GitHub API                                                     | only when you click                                                                                                                                                            | –                             |
| Community plugins                                         | whatever the plugin itself requests                                   | if you trust the vault                                                                                                                                                         | restricted mode               |

The notice about new versions works without signing in. The small update file lists the version and
checksums and is signed with a key that is not stored on GitHub. If the signature is wrong, Mycel does
not point out the version and says so under “About Mycel”. The spell checker is Chromium’s: after the
download it checks offline, Mycel itself sends no text, and your own words stay in the app’s profile.
On macOS the system does the checking, and Mycel downloads nothing.

## Installation

The packages are on the [releases page](https://github.com/BitShiftDev/mycel/releases). Pick the file
for your system:

| System                       | File                                                                | Note                                                                                                                           |
| ---------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Windows (x64)                | `Mycel-Setup-<version>-x64.exe`                                     | Installs per user, without administrator rights; you choose the folder.                                                        |
| macOS (Apple Silicon, Intel) | `Mycel-<version>-arm64.dmg`, `Mycel-<version>-x64.dmg`              | Drag the app from the image to “Applications”.                                                                                 |
| Linux (x64, arm64)           | `Mycel-<version>-x86_64.AppImage`, `Mycel-<version>-arm64.AppImage` | Make it executable (`chmod +x`) and start it. If `libfuse2` is missing, install it or start with `--appimage-extract-and-run`. |

The packages have **no certificate from Microsoft or Apple**. That is why a warning appears on the
first start:

- **Windows:** SmartScreen reports “Windows protected your PC”. Click “More info” and then “Run
  anyway”.
- **macOS:** Gatekeeper refuses to open the app the first time. Open System Settings → Privacy &
  Security and choose “Open Anyway” for Mycel.
- **Linux:** There is no warning.

### Android

Mycel runs on phones and tablets with Android 11 or later, starting with the version after 0.1.0. It is
not in the Play Store:

1. On your phone, download `Mycel-<version>-android.apk` from the releases page and open it.
2. Android asks whether the browser may install apps. Allow it; you can turn it off again afterwards.
3. On the first start, allow Mycel to access all files. Your vault is an ordinary folder, and this is
   the only way for the app to reach it.

You get your notes onto the phone [through Git](docs/sync.md#android-handy) (in German). The app brings
its own Git.

<details>
<summary><b>Verify the download:</b> checksum, attestation and package list</summary>

If you do not want to trust the file blindly, compare its checksum with `SHA256SUMS.txt` from the same
release:

```bash
sha256sum --check --ignore-missing SHA256SUMS.txt
```

On macOS the command is `shasum -a 256 --check --ignore-missing SHA256SUMS.txt`; on Windows,
`Get-FileHash <file>` in PowerShell prints the checksum to compare.

A signed attestation proves that a file really comes from the build of this repository. You verify it
with the [GitHub CLI](https://cli.github.com/):

```bash
gh attestation verify <file> --repo BitShiftDev/mycel
```

Next to the packages there is a list of all included npm packages in CycloneDX format
(`Mycel-<version>-sbom.cdx.json`).

</details>

### Updating

On **Windows** and **Linux**, Mycel updates itself, but never without asking: the notice about a new
version offers “Download”, and Settings → About Mycel shows the progress. Then you choose “Restart and
update” or “Update on quit”. Mycel saves your notes first and only installs what matches the signed
update file.

**Windows:** After you quit, the installer works without a window, usually for less than a minute, on
slow computers for a few minutes. It keeps the folder and your shortcuts and needs no administrator
rights. It requires about 1 GB of free space. If Windows does not start the installer, for example
because of Smart App Control, the current version keeps running and tells you the reason. If you
installed Mycel for all users or copied the program folder, you only get the link to the release.

**Linux:** The file name of the AppImage stays the same, so that your own launchers keep working. Until
the new version has started for the first time, the old one is next to it as
`<name>.vorher.AppImage`. If the new one does not start, open that file. If Mycel may not write to the
AppImage’s folder, you only get the link to the release.

On **macOS** and **Android**, you download new versions from the release page and install them like the
first time. On the phone, your vaults and settings stay in place. On every system, the same goes for moving on from 0.1.0-beta.1, which cannot download updates yet.

### The first start

On the first start, you choose a folder as your vault or create a new one.

<table>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/en/startseite-erststart-dunkel.png">
        <img src="docs/images/en/startseite-erststart-hell.png" alt="Start page on the first start: Myko, a small pixel mushroom, waves above the name; below is the question what you use Mycel for with Studies, Work and Blank, then two large cards “Open vault …” and “Create new vault …”, and below them four points about what makes Mycel special.">
      </picture>
      <p><b>First start.</b> Myko waves. Two cards say what a click does; below them, a bar sums up
      what makes Mycel special.</p>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/en/startseite-vaults-dunkel.png">
        <img src="docs/images/en/startseite-vaults-hell.png" alt="Start page with Myko next to the list “Recently opened”: the latest vault as a large card, three more below; one of them says that the folder was not found, with the button “Remove”.">
      </picture>
      <p><b>Recently opened.</b> Every vault shows its path and when it was last opened. A missing
      folder is grayed out with a hint and “Remove”.</p>
    </td>
  </tr>
</table>

After that, Mycel starts with the most recently used vault whose folder still exists. If the latest one
is missing, the next one on the list opens instead of failing with an error. If all folders are gone
(for example because a drive is not mounted), the start page stays, and every card says “Folder not
found”; when the folder returns, the list shows it as soon as the window gets the focus. You remove
entries from the list with a click (or with <kbd>Del</kbd>), and “Undo” puts them back in their place;
the folders themselves are not touched.

### What Mycel writes to your vault

| Place                                | What Mycel writes there                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Notes and files                      | Changes in the editor, automatically 2 seconds after the last input and on closing. When you rename or move files, Mycel updates links in other notes, unless `alwaysUpdateLinks` in `.obsidian/app.json` is `false`. If another program has changed the same passage, Mycel puts its version next to yours as “Note (Konflikt, device, date)”; the German word stays the same in every language so that all versions of Mycel recognize it. Deleted files go to the system’s trash, on Android to `.trash` in the vault. |
| `.mycel/`                            | All of its own settings and state (appearance, profile, your color themes, hotkeys, layout, bookmarks, workspaces, flashcard progress, origin of installed plugins). You can delete the folder without losing any notes.                                                                                                                                                                                                                                                                                                  |
| `.obsidian/`                         | Only `community-plugins.json`, the plugins’ `data.json` and the plugin folders you install, update or remove in Mycel. If you keep using the same vault with Obsidian, it keeps its settings.                                                                                                                                                                                                                                                                                                                             |
| The app’s profile (not in the vault) | File recovery snapshots, the list of recently opened vaults, the interface language, profiles saved as templates, when edited notes were created, which vaults you trust with plugins, encrypted plugin secrets, the state of the version check, and the spell checker with its dictionaries and your own words. These settings apply to every vault on this computer.                                                                                                                                                    |

**Make a backup before you open an important vault for the first time** (copy the folder or put it
under version control). That goes for any new software that rewrites files. Plugins run with full access
to your computer; that is why Mycel asks first whether you trust a vault.

### Known limitations

- **Two languages.** The interface is available in English and German. The sync guide, the changelog,
  the contribution guide and the issue forms on GitHub are only available in German so far.
- **Not all plugins work.** The 100 most downloaded community plugins all load. In the test run
  without internet, 88 pass. The other 12 only fail because the test environment lacks something:
  internet, an additional program (Agent Client, Media Extended) or some setup (LiveSync). None of
  this has been checked by hand yet. “Report a problem” includes a plugin’s missing functions in the
  report.
- **Bases:** `.base` files can be read, filtered and viewed as a table. Editing cells, card and list
  views and the plugin interface for Bases are missing.
- **Spell checker:** It only checks spelling, not grammar. Chromium marks mistakes in the paragraph
  with the cursor and in every other one you enter, not in the whole document right away. There is no
  “Ignore for this session”, only “Add to dictionary” (with “Undo”). The context menu with suggestions
  is available in the note editor, but not yet in canvas cards, table cells, property fields and
  reading view. Block IDs (`^abc123`) and the type in a callout’s header (`[!tip]`) are checked too.
  The feature has not been tried on Windows and macOS yet.
- **Large vaults:** With 10,000 notes, a vault is usable after about two seconds. The index for backlinks,
  search and graph is then built in the background (measured at about 15 seconds); until then, matches
  are missing there, and search tells you so. With 100,000 notes, opening takes about 16 seconds and
  the index about three minutes; the graph is hardly usable at that size. This has only been measured
  on Linux.
- **Sync only through Git.** Git 2.38 or later has to be installed on the computer. Under
  “Settings → Sync” you connect a vault to a repository, such as a private one on GitHub;
  [Sync einrichten](docs/sync.md) (in German) explains how, also for your phone. Sync does not transfer
  files over 100 MB or Git repositories inside the vault and tells you so; Git does not know empty
  folders. Which tabs are open stays separate for each device. Automatic sync only runs while Mycel is
  open.
- **Android is new.** Plugins that need a program on the computer do not run there. Printing, PDF
  export, separate windows and Mycel’s spell checker are missing, and sync only runs while the app is
  open. There is no app for iPhone and iPad.
- **No publishing of notes.** That will come [later or not at all](ROADMAP.md#later).
- **No in-app updates on macOS and Android.** Mycel points out new versions there and verifies their signature; you
  have to download and install them yourself.
- **No plugins from a directory**; plugins are installed from the latest release of a GitHub
  repository. Plugins without a release cannot be installed this way.
- **`obsidian://` links** do not open Mycel.
- **On Linux without a keyring**, Mycel does not store secrets for plugins or links of subscribed
  calendars (`safeStorage` needs a keyring service there) and tells you so.

You report problems and ideas in the app (command “Report a problem …”, also under Settings → About
Mycel). The report is created locally, and you see and edit it first; Mycel sends nothing by itself: it
puts the report on the clipboard and opens the matching issue form on GitHub. Please report security
vulnerabilities privately, see [SECURITY.md](SECURITY.md) (in German).

## Goals

- **Files are the truth.** Notes stay plain Markdown files in a folder. Index and search are only a
  cache that can be rebuilt at any time.
- **Open existing vaults.** Markdown, wiki links, frontmatter, JSON Canvas, `.base` files and the
  `.obsidian/` folder are read without rewriting anything. Mycel keeps its own settings in `.mycel/`,
  so that both apps can use the same vault.
- **Keep using plugins.** Community plugins should run without changes. The goal for version 1.0: 85%
  of the 100 most used plugins, with the top 20 checked one by one.
- **Handle plugins more safely.** Plugins are off by default, and Mycel first shows what they access.
- **Be more pleasant to use.** Important things are visible instead of hidden, harmless actions can be
  undone instead of being confirmed first, and everything can be reached by keyboard.
- **Stay open.** Open source, without an account and without depending on third-party servers.

## Status

Mycel measures its compatibility with an automated test of the 100 most downloaded community plugins:
every plugin starts in its own test vault, opens its views and is unloaded again. As of December 2026,
all 100 load. Without internet, **88** pass, and the other 12 only fail because of the test environment
(internet, additional program, setup).

Version 0.1.0 is the first one after the beta. Version 1.0 is reached when 85% of the 100 most downloaded
plugins pass the test and the top 20 have been checked by hand. The first condition is met, the second
is still open.

What is being worked on and what comes next is in the [roadmap](ROADMAP.md). What changes between
versions is in the [CHANGELOG](CHANGELOG.md) (in German).

## Running from source

You need [Node.js](https://nodejs.org/) 22.22 or later. In the cloned repository:

```bash
npm install
npm run dev
```

`npm run dev` starts the app in development mode. On the first start, Electron downloads its binary.

You build a package for your own system (AppImage on Linux, installer on Windows, DMG on macOS) with:

```bash
npm run package
```

It ends up in `release/`. The build is always for the system the command runs on.
`npm run package:android` builds the APK for Android, see [docs/android.md](docs/android.md) (in German).

## Technology

Electron, or a WebView on Android, with Angular in the renderer (without zone.js, with signals), CodeMirror 6 as the editor, a
custom Lezer grammar for the Markdown dialect, PixiJS for the graph, PDF.js, MathJax and Mermaid. Core,
Markdown, Mycel’s own plugin API and the compatibility layer are pure TypeScript without Angular. Every
built-in feature is an internal plugin on that API; community plugins only see the compatibility layer
on top of it.

```mermaid
flowchart TB
  plugins["Community plugins"] --> compat["compat-obsidian<br>module obsidian, plugin loader"]
  compat --> api["api-v2<br>own plugin API, views, editor"]
  ui["ui<br>Angular interface, internal plugins"] --> api
  api --> markdown["markdown<br>grammar, live preview, reading view"]
  api --> core["core<br>vault, index, layout, search"]
  markdown --> core
  worker["worker<br>index, search, graph layout"] --> core
  main["desktop-main<br>Electron"] --> host["host<br>files, sync, network"]
  android["android<br>Java, WebView"] --> host
  host --> core
```

[CONTRIBUTING.md](CONTRIBUTING.md#aufbau) describes the structure and layer boundaries (in German). The
icons, the app icon and Myko are original drawings ([icon set](libs/icons/README.md),
[app icon](build/README.md), [mascot](docs/maskottchen/README.md)).

## Contributing

The compatibility layer is an independent implementation. It is based on public sources only: the
MIT-licensed type definitions `obsidian.d.ts`, the public developer documentation, open source code of
community plugins within the terms of their licenses, and behavior that can be observed through the
public plugin API.

Contributions are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) (in German) first: Mycel
follows a strict clean-room rule and contains no code from Obsidian.

## License

[Mozilla Public License 2.0](LICENSE). If you change files of Mycel and pass them on, you have to
publish those changes under the same license. Plugins, themes and other independent files may use any
license.

Mycel is an independent project and is not affiliated with Obsidian. “Obsidian” is a trademark of its
respective owners and is only used here descriptively.
