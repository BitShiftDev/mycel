import { MemoryVaultAdapter, VaultConfig, Workbench } from '@mycel/api-v2';
import { offerNewDesign } from './design-offer';

async function setup(files: Record<string, string> = {}) {
  const adapter = new MemoryVaultAdapter(files);
  const config = new VaultConfig(adapter);
  await config.load();
  const workbench = new Workbench({
    document,
    vault: adapter,
    config,
    ribbonEl: document.createElement('div'),
    statusBarEl: document.createElement('div'),
    isMac: false,
  });
  await workbench.appearance.start();
  const click = async (label: string) => {
    const buttons = [...document.querySelectorAll<HTMLButtonElement>('.notice-action')];
    const button = buttons.find((el) => el.textContent === label);
    if (!button) throw new Error(`Kein Knopf „${label}“`);
    button.click();
    await workbench.appearance.whenIdle();
  };
  return { workbench, config, click };
}

describe('offerNewDesign', () => {
  afterEach(() => {
    document.querySelector('.notice-container')?.remove();
    document.body.className = '';
  });

  it('schaltet mit „Ansehen“ um und bietet den Weg zurück an', async () => {
    const { workbench, config, click } = await setup();
    offerNewDesign(workbench);

    await click('Ansehen');
    expect(workbench.appearance.usesNewDesign).toBe(true);

    await click('Zurück');
    expect(workbench.appearance.usesNewDesign).toBe(false);
    expect(config.designDecided).toBe(true);
  });

  it('fragt nach „Nicht jetzt“ nicht wieder', async () => {
    const { workbench, click } = await setup();
    offerNewDesign(workbench);

    await click('Nicht jetzt');
    expect(workbench.appearance.usesNewDesign).toBe(false);
    expect(offerNewDesign(workbench)).toBeNull();
  });

  it('fragt nicht, wenn die Wahl steht oder ein Community-Theme gilt', async () => {
    const decided = await setup({ '.mycel/appearance.json': '{ "mycelDesign": "classic" }' });
    expect(offerNewDesign(decided.workbench)).toBeNull();

    const themed = await setup({ '.obsidian/appearance.json': '{ "cssTheme": "Mond" }' });
    expect(offerNewDesign(themed.workbench)).toBeNull();
  });
});
