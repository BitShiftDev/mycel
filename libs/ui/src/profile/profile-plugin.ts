import { profileSettingTab } from '@mycel/api-v2';
import type { CorePlugin } from '../session/core-plugin';

/** Tab „Profil“ in den Einstellungen; was er tut, steht in `profile-control.ts`. */
export const profilePlugin: CorePlugin = {
  id: 'profile',
  load(context) {
    const { document, settingTabs } = context.workbench;
    const tab = profileSettingTab(document, async (texts) => {
      const { profileControl } = await import('./profile-control');
      return profileControl(context, texts);
    });
    context.disposables.add(settingTabs.add(tab));
  },
};
