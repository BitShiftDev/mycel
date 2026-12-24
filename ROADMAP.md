# Roadmap

**English** · [Deutsch](ROADMAP.de.md)

What is being worked on in Mycel and what comes next. There are deliberately no dates here, and the
order may change. What is finished is in the [CHANGELOG](CHANGELOG.md) (in German).

## Now

The way to version 1.0.

- **Plugins:** 85% of the 100 most downloaded community plugins should pass the automated test. The
  [README](README.md#status) has the current number. Individual views of Copilot, Git, TagFolder and
  Terminal are still open.
- **Manual test:** The top 20 plugins are checked by hand, one by one. The automated test only shows
  that they start and open their views.
- **Bases:** editing cells, plus the card and list views and the plugin interface.
- **Windows and macOS:** Mycel has mostly been tried on Linux. Its features should be checked on all
  three systems, spell checking for example.

## Next

- **Finding plugins:** a directory to browse, instead of having to know the address of the GitHub
  repository.
- **Spelling everywhere:** suggestions in table cells, canvas cards and properties too.
- **In-app updates on macOS**, as they already exist on Windows and Linux.
- **Very large vaults:** With 100,000 notes, the index takes around three minutes and the graph is
  barely usable. Both should get better.
- **Guides in English:** so far, the sync guide and the issue forms are only available in German.

## Later

Ideas where it is still open whether they will come, and in what form.

- Publishing notes
- A command line for Mycel
- A mobile app. Until then, Android works [through GitSync and Obsidian](docs/sync.md#android-handy)
  (in German).

## Not planned

- **An account or our own cloud.** Mycel syncs vaults through your own Git repository.
- **Code from Obsidian.** Compatibility stays an independent implementation, see
  [CONTRIBUTING](CONTRIBUTING.md#clean-room-regel) (in German). That is also why Mycel does not open
  `obsidian://` links.

## Have your say

Is something missing, or is one of these points especially important to you? Then
[describe it in an issue](https://github.com/BitShiftDev/mycel/issues/new?template=feature.yml). English
is fine, even though the form is in German. If a plugin does not work,
[this report](https://github.com/BitShiftDev/mycel/issues/new?template=plugin.yml) helps the most.
