import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const profile: TranslationOf<typeof de>['profile'] = {
  title: 'Profile',
  hint: 'Applies to this vault. “Studies” has courses, lectures and exams; “Work” has projects, meetings and deadlines, without study plan and flashcards. “Blank” uses neutral terms such as areas, meetings and deadlines. Your files stay as they are; the vault reloads.',
  question: 'What do you use Mycel for?',
  study: 'Studies',
  studyText: 'Courses, lectures, exams',
  work: 'Work',
  workText: 'Projects, meetings, deadlines',
  blank: 'Blank',
  later: 'You can change this later for each vault in the settings.',
  saveFailed: 'Could not save the profile',
  rejected: '“{{name}}” from profile.json is not available:',
  gone: '“{{id}}” is no longer in profile.json.',
  notObject: 'Name, template and terms are missing here.',
  idTaken: '“{{id}}” is reserved for a template.',
  nameEmpty: 'The name is missing.',
  templateUnknown: 'There is no such template. Available: {{templates}}.',
  termEmpty: 'The term is missing.',
  termPair: 'The term needs a singular and a plural.',
  termWithoutLetters: 'A term needs letters or digits.',
  termCharacter: '“{{character}}” is not allowed in terms.',
  termHidden: 'A term must not start with a period.',
  termTaken: '“{{word}}” already matches another column in “{{note}}”.',
  propertyTaken: 'The property “{{property}}” that this term creates is already in use.',
  notSwitch: 'Only true and false are allowed.',
};
