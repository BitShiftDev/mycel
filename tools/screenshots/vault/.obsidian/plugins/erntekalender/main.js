// Beispiel-Plugin für die Bilder der Mycel-Doku. Es nutzt nur die öffentliche Plugin-API.
const { Notice, Plugin, requestUrl } = require('obsidian');

module.exports = class Erntekalender extends Plugin {
  async onload() {
    this.statusEl = this.addStatusBarItem();
    this.app.workspace.onLayoutReady(() => this.update());
    this.registerEvent(this.app.metadataCache.on('resolved', () => this.update()));

    this.addRibbonIcon('calendar', 'Letzte Ernte', () => new Notice(this.statusEl.getText()));
    this.addCommand({
      id: 'luftfeuchte-abrufen',
      name: 'Luftfeuchte vom Sensor abrufen',
      callback: async () => {
        const response = await requestUrl({ url: 'http://sensor.local/feuchte' });
        new Notice(`Luftfeuchte: ${response.text} %`);
      },
    });
  }

  update() {
    const harvests = this.app.vault
      .getMarkdownFiles()
      .filter((file) => file.path.startsWith('Tagebuch/'))
      .filter((file) => this.app.metadataCache.getFileCache(file)?.tags?.some((t) => t.tag === '#ernte'))
      .map((file) => file.basename)
      .sort();
    const last = harvests.at(-1);
    this.statusEl.setText(last ? `Letzte Ernte: ${last.split('-').reverse().join('.')}` : 'Noch keine Ernte');
  }
};
