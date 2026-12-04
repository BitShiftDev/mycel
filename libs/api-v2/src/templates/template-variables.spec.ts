import moment from 'moment';
import { describe, expect, it } from 'vitest';
import { expandTemplate, type TemplateContext } from './template-variables';

const context: TemplateContext = {
  title: 'Projekt Mycel',
  date: moment('2026-12-04 09:05:30', 'YYYY-MM-DD HH:mm:ss'),
  dateFormat: 'YYYY-MM-DD',
  timeFormat: 'HH:mm',
};

describe('expandTemplate', () => {
  it('fills title, date and time with the default formats', () => {
    expect(expandTemplate('# {{title}}\n{{date}} {{ time }}', context)).toBe(
      '# Projekt Mycel\n2026-12-04 09:05',
    );
  });

  it('accepts own formats after a colon, including colons inside the format', () => {
    expect(expandTemplate('{{date:DD.MM.YYYY}} {{time:HH:mm:ss}} {{DATE: YYYY }}', context)).toBe(
      '04.12.2026 09:05:30 2026',
    );
  });

  it('shifts dates and knows yesterday and tomorrow', () => {
    expect(
      expandTemplate(
        '{{yesterday}} {{tomorrow}} {{date+1M}} {{date-2w:DD.MM.}} {{time+1m}}',
        context,
      ),
    ).toBe('2026-12-03 2026-12-05 2027-01-04 20.11. 09:06');
  });

  it('keeps unknown placeholders and does not change the context date', () => {
    expect(expandTemplate('{{query}} <% tp.date.now() %> {{title:x}}', context)).toBe(
      '{{query}} <% tp.date.now() %> {{title:x}}',
    );
    expandTemplate('{{date+3d}}', context);
    expect(context.date.format('YYYY-MM-DD')).toBe('2026-12-04');
  });
});
