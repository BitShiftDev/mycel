import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const git: TranslationOf<typeof de>['git'] = {
  missing: 'Mycel cannot find Git. Install it from https://git-scm.com and then restart Mycel.',
  outdated: 'To sync, Mycel needs Git {{needed}} or later; {{installed}} is installed.',
  reported: 'Git reports: {{reason}}',
  offline:
    'The server cannot be reached. Your changes are saved on this computer; sync again when you are back online.',
  staleLock:
    'There is still a Git lock in this vault, probably left over from a crash. Close other Git programs, then remove it.',
  otherOwner:
    'The vault folder belongs to another user of this computer. Git only works in it once you allow it with “git config --global --add safe.directory <folder>”.',
  noRepository:
    'This vault is not connected to a Git repository yet. You can do that under “Settings → Sync”.',
  unknownHost:
    'This computer does not know the server yet. Connect once in the terminal with “git fetch” and confirm the server’s key.',
  loginRefused:
    'The server rejected the sign-in. Sign in once in the terminal with “git push” or with a Git program, Mycel uses the same credentials; or sign in again under “Settings → Sync” if you had signed in there.',
  repositoryNotFound:
    'The repository was not found on the server. Check the address and whether your account has access.',
  fileTooLarge:
    'The server does not accept a file because it is too large. It is part of an earlier commit, which Mycel does not change.',
  branchProtected:
    'The server does not accept changes on this branch, for example because it is protected.',
  unrelated:
    'This vault and the repository on the server have no common starting point. Mycel does not merge them on its own.',
  locked: 'Another Git program is working in this vault right now. Try again in a moment.',
  signingFailed:
    'Git could not sign the commit. Check your signing key in the terminal with “git commit”.',
  bareRepository: 'This folder belongs to a Git repository without a working folder.',
  subfolder:
    'This vault is only a subfolder of a Git repository. Mycel only syncs whole repositories; open the top folder as your vault.',
  insideRepository:
    'This vault is inside a folder that is a Git repository itself. Mycel only syncs whole repositories; open the top folder as your vault or move this one.',
  noBranch:
    'The repository is currently on a single commit instead of a branch. Switch to your branch with “git switch” first.',
  noServer: 'This Git repository does not have a server yet. Connect it under “Settings → Sync”.',
  manyServers:
    'This Git repository has several servers. Choose which one to use in the terminal with “git branch --set-upstream-to”.',
  addressUnchecked: 'This address has not been checked yet.',
  alreadyConnected: 'This vault is already connected to a repository.',
  changedMeanwhile:
    'Another program was working in the repository during the sync. Nothing is lost, just sync again.',
  notPrepared: 'The sync has not been prepared.',
  alreadyRunning: 'This vault is already syncing.',
  unfinished:
    'The repository has an unfinished {{operation}}. Complete or abort it in the terminal, then Mycel can sync.',
  partlyStaged:
    'The staged version of “{{file}}” in Git differs from the one in the folder. Commit it or unstage it with “git reset”, otherwise it would be lost.',
  commit: 'Sync from {{device}}',
  mergeCommit: 'Sync from {{device}}: merged',
  onlyThisDevice: 'Mycel: only for this device',
  nestedRepository:
    '“{{file}}” is a separate Git repository and differs between the two devices. Mycel cannot merge it; resolve this in the terminal with “git merge”.',
  otherDevice: 'other device',
  thisDevice: 'this device',
  fileNotTaken:
    '“{{file}}” could not be updated ({{reason}}). The file may be open in another program. The next sync continues from there.',
  folderInTheWay: 'There is a folder in this place.',
  folderIsLink: 'The folder “{{folder}}” is only a link.',
  othersBusy:
    'Other devices keep uploading changes right now. Everything here is saved; sync again in a few minutes.',
  signInAgain:
    'You are not signed in to GitHub, or your sign-in has expired. Sign in again under “Settings → Sync”.',
  signInCancelled: 'You cancelled the sign-in on GitHub.',
  codeExpired: 'The code has expired. Request a new one.',
  signInUnavailable: 'This build of Mycel cannot sign in to GitHub.',
  gitHubTrouble: 'GitHub is not responding properly right now (status {{status}}).',
  signInFailed: 'Signing in to GitHub failed: {{reason}}',
  noVault: 'No vault is open.',
  nameMissing: 'The name is missing.',
  addressMissing: 'The address is missing.',
  copyAddress:
    '{{problem}} Copy it from the page of the repository, for example https://github.com/name/notes.',
  notOnGitHub: 'This is not the address of a repository on GitHub.',
  addressUnknown: 'Mycel does not understand this address.',
  addressHasPassword:
    'The address contains a password or token. It would be readable in the vault folder; use the address without credentials, Mycel signs in separately.',
  addressInsecure: 'This address transmits credentials unencrypted. Use the address with https://.',
};
