/*
 * Testplugin für den Loader-Spike (Bauplan 12). Eigener Code, im Aufbau so, wie esbuild ein
 * TypeScript-Plugin nach der offiziellen Vorlage bündelt: CommonJS, `obsidian` als external,
 * Default-Export über `__toCommonJS`. Deckt die Teile der Vorlage ab: Ribbon-Icon, Hinweis,
 * Statusleiste, Befehle, Modal, Einstellungs-Tab, DOM-Event, Intervall, loadData/saveData.
 */
"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if ((from && typeof from === "object") || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// main.ts
var main_exports = {};
__export(main_exports, {
  default: () => SamplePlugin
});
module.exports = __toCommonJS(main_exports);
var import_obsidian = require("obsidian");
var DEFAULT_SETTINGS = {
  greeting: "Hallo aus dem Myzel"
};
var SamplePlugin = class extends import_obsidian.Plugin {
  async onload() {
    await this.loadSettings();
    const ribbonEl = this.addRibbonIcon("dice", "Beispiel-Plugin", (evt) => {
      new import_obsidian.Notice(this.settings.greeting);
    });
    ribbonEl.addClass("mycel-sample-ribbon");
    const statusEl = this.addStatusBarItem();
    statusEl.setText("Beispiel aktiv");
    this.addCommand({
      id: "open-greeting",
      name: "Gruß anzeigen",
      callback: () => {
        new GreetingModal(this.app, this.settings.greeting).open();
      }
    });
    this.addCommand({
      id: "open-greeting-if-set",
      name: "Gruß anzeigen, falls gesetzt",
      checkCallback: (checking) => {
        if (this.settings.greeting.length === 0) return false;
        if (!checking) new GreetingModal(this.app, this.settings.greeting).open();
        return true;
      }
    });
    this.addCommand({
      id: "insert-greeting",
      name: "Gruß einfügen",
      editorCallback: (editor) => {
        editor.replaceSelection(this.settings.greeting);
      }
    });
    this.addSettingTab(new SampleSettingTab(this.app, this));
    this.clicks = 0;
    this.registerDomEvent(document, "click", () => {
      this.clicks++;
    });
    this.registerInterval(window.setInterval(() => statusEl.setText("Beispiel aktiv"), 60 * 1e3));
  }
  onunload() {
  }
  async loadSettings() {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
  }
  async saveSettings() {
    await this.saveData(this.settings);
  }
};
var GreetingModal = class extends import_obsidian.Modal {
  constructor(app, greeting) {
    super(app);
    this.greeting = greeting;
  }
  onOpen() {
    this.setTitle("Beispiel");
    const { contentEl } = this;
    contentEl.createEl("p", { text: this.greeting, cls: "mycel-sample-greeting" });
  }
  onClose() {
    const { contentEl } = this;
    contentEl.empty();
  }
};
var SampleSettingTab = class extends import_obsidian.PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }
  display() {
    const { containerEl } = this;
    containerEl.empty();
    new import_obsidian.Setting(containerEl).setName("Gruß").setDesc("Text für Hinweis und Modal.").addText(
      (text) => text.setPlaceholder("Gruß eingeben").setValue(this.plugin.settings.greeting).onChange(async (value) => {
        this.plugin.settings.greeting = value;
        await this.plugin.saveSettings();
      })
    );
  }
};
