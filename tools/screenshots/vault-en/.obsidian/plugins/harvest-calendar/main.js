// Beispiel-Plugin für die Bilder der Mycel-Doku. Es nutzt nur die öffentliche Plugin-API.
const { Notice, Plugin, requestUrl } = require('obsidian');

module.exports = class HarvestCalendar extends Plugin {
  async onload() {
    this.statusEl = this.addStatusBarItem();
    this.app.workspace.onLayoutReady(() => this.update());
    this.registerEvent(this.app.metadataCache.on('resolved', () => this.update()));

    this.addRibbonIcon('calendar', 'Last harvest', () => new Notice(this.statusEl.getText()));
    this.addCommand({
      id: 'fetch-humidity',
      name: 'Fetch humidity from the sensor',
      callback: async () => {
        const response = await requestUrl({ url: 'http://sensor.local/humidity' });
        new Notice(`Humidity: ${response.text}%`);
      },
    });
  }

  update() {
    const harvests = this.app.vault
      .getMarkdownFiles()
      .filter((file) => file.path.startsWith('Journal/'))
      .filter((file) => this.app.metadataCache.getFileCache(file)?.tags?.some((t) => t.tag === '#harvest'))
      .map((file) => file.basename)
      .sort();
    const last = harvests.at(-1);
    this.statusEl.setText(last ? `Last harvest: ${last}` : 'No harvest yet');
  }
};
