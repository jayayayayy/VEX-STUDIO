import { describe, expect, it } from 'vitest';
import { parseAgenda } from './agendaNotes';

describe('pasted agendas', () => {
  it('puts a leading time in its own column, in the forms organizers write', () => {
    const lines = parseAgenda(
      [
        'Weeknight League Event Agenda',
        '4:00 pm   Venue Opens | Team Arrival and Load-in',
        '4:50 pm Matches begin',
        '08:30~09:10  Team registration & Inspection',
        '8:30 : Open',
        '12:00~13:00 Lunch',
        'Ranking Session 4 and Finals Schedule (December 2, 2026)',
        '9:30 am - Venue Opens',
      ].join('\n'),
    );
    expect(lines).toEqual([
      { time: null, text: 'Weeknight League Event Agenda' },
      { time: '4:00 pm', text: 'Venue Opens | Team Arrival and Load-in' },
      { time: '4:50 pm', text: 'Matches begin' },
      { time: '08:30~09:10', text: 'Team registration & Inspection' },
      { time: '8:30', text: 'Open' },
      { time: '12:00~13:00', text: 'Lunch' },
      { time: null, text: 'Ranking Session 4 and Finals Schedule (December 2, 2026)' },
      { time: '9:30 am', text: 'Venue Opens' },
    ]);
  });

  it('ignores blank lines and keeps a bare time as plain text', () => {
    expect(parseAgenda('\n  \n10:00\n')).toEqual([{ time: null, text: '10:00' }]);
  });
});
