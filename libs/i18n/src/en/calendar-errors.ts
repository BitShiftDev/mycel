import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const calendarErrors: TranslationOf<typeof de>['calendarErrors'] = {
  incompleteLink: 'This is not a complete link. It starts with webcal:// or https://.',
  wrongLink: 'A calendar link starts with webcal:// or https://.',
  linkWithPassword: 'Mycel cannot fetch links with a user name and password.',
  noCalendar: 'This is not a calendar file.',
  damaged: 'The calendar file is damaged ({{reason}}).',
  eventGone: 'The event no longer exists in the file.',
  noEvents: 'It contains no events.',
  isSubscribed: '“{{name}}” is a subscription and stays up to date by itself.',
  badCertificate: 'The connection to {{host}} is not secure, the certificate is invalid.',
  noConnection: 'No connection to {{host}}.',
  noAnswer: '{{host}} is not responding.',
  refused: '{{host}} denies access. The link may no longer be valid.',
  unknownCalendar: '{{host}} does not know this calendar. The link may no longer be valid.',
  serverError: '{{host}} reports an error ({{status}}).',
  appOnly: 'Subscriptions are only available in the installed app.',
  noCalendarAtLink: '{{host}} does not provide a calendar at this link.',
};
