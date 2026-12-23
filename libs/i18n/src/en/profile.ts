import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const profile: TranslationOf<typeof de>['profile'] = {
  title: 'Profile',
  hint: 'Applies to this vault. “Studies” has courses, lectures and exams; “Work” has projects, meetings and deadlines, without study plan and flashcards. Your files stay as they are; the vault reloads.',
  question: 'What do you use Mycel for?',
  study: 'Studies',
  studyText: 'Courses, lectures, exams',
  work: 'Work',
  workText: 'Projects, meetings, deadlines',
  later: 'You can change this later for each vault in the settings.',
  saveFailed: 'Could not save the profile',
};
