interface SessionTokens {
  access_token: string;
  refresh_token: string;
  user: { id: string; email: string; name: string };
  default_group_id: string;
}

interface SeedUser {
  id: string;
  email: string;
  name: string;
}

const user: SeedUser = { id: '11111111-1111-4111-8111-111111111111', email: 'e2e@example.com', name: 'E2E User' };
const serverEntryId = '55555555-5555-4555-8555-555555555555';

function localDay(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

describe('diary sync E2E against live backend', () => {
  const today = localDay();

  beforeEach(() => {
    cy.task<null>('resetDb');
  });

  it('pushes a local diary entry into Postgres', () => {
    cy.seedSignedInSession(user).then((tokens: SessionTokens) => {
      cy.visitWithSession(tokens);
      cy.syncNow();
      cy.openDiary();
      cy.addDiaryEntry('local diary push');
      cy.contains('.diary-entry', 'local diary push').should('be.visible');
      cy.syncNow();
      cy.task<string>('sql', `SELECT content FROM diary_entries WHERE day='${today}' AND deleted=false;`).then((out) => {
        expect(out).to.contain('local diary push');
      });
      cy.task<number>('getDiaryDayVersion', { userId: user.id, day: today }).then((version: number) => {
        expect(version).to.be.greaterThan(0);
      });
    });
  });

  it('pulls a server-side diary entry and a later server edit into the UI', () => {
    cy.seedSignedInSession(user).then((tokens: SessionTokens) => {
      cy.task<null>('insertServerDiaryEntry', { id: serverEntryId, userId: user.id, day: today, content: 'server diary original', version: 1 });
      cy.visitWithSession(tokens);
      cy.openDiary();
      cy.syncNow();
      cy.contains('.diary-entry', 'server diary original').should('be.visible');

      cy.task<number>('getDiaryDayVersion', { userId: user.id, day: today }).then((version: number) => {
        cy.task<null>('updateServerDiaryEntryContent', { id: serverEntryId, content: 'server diary edited', version: version + 1 });
      });
      cy.syncNow();
      cy.contains('.diary-entry', 'server diary edited').should('be.visible');
      cy.contains('.diary-entry', 'server diary original').should('not.exist');
    });
  });

  it('shows a diary conflict and keeps the local version after another sync', () => {
    cy.seedSignedInSession(user).then((tokens: SessionTokens) => {
      cy.task<null>('insertServerDiaryEntry', { id: serverEntryId, userId: user.id, day: today, content: 'diary conflict base', version: 1 });
      cy.visitWithSession(tokens);
      cy.openDiary();
      cy.syncNow();
      cy.contains('.diary-entry', 'diary conflict base').should('be.visible');

      cy.task<number>('getDiaryDayVersion', { userId: user.id, day: today }).then((version: number) => {
        cy.task<null>('updateServerDiaryEntryContent', { id: serverEntryId, content: 'server diary wins', version: version + 1 });
      });

      cy.get('button[aria-label="Edit entry"]').click();
      cy.get('textarea[aria-label="Edit diary entry"]').clear().type('local diary wins');
      cy.get('button[aria-label="Save entry"]').click();
      cy.contains('.diary-entry', 'local diary wins').should('be.visible');

      cy.syncNow();
      cy.contains('button', /Conflicts \(/).click();
      cy.contains('h2', 'Sync conflicts').should('be.visible');
      cy.get('[role="dialog"]').contains('diary_entry').should('be.visible');
      cy.get('[role="dialog"]').contains('button', 'Keep local').click();
      cy.get('[role="dialog"] button[aria-label="Close"]').click();
      cy.contains('.diary-entry', 'local diary wins').should('be.visible');

      cy.syncNow();
      cy.task<string>('getDiaryEntryContent', { id: serverEntryId }).then((content: string) => {
        expect(content).to.eq('local diary wins');
      });
    });
  });

  it('shows a diary conflict and keeps the server version', () => {
    cy.seedSignedInSession(user).then((tokens: SessionTokens) => {
      cy.task<null>('insertServerDiaryEntry', { id: serverEntryId, userId: user.id, day: today, content: 'diary keep server base', version: 1 });
      cy.visitWithSession(tokens);
      cy.openDiary();
      cy.syncNow();
      cy.contains('.diary-entry', 'diary keep server base').should('be.visible');

      cy.task<number>('getDiaryDayVersion', { userId: user.id, day: today }).then((version: number) => {
        cy.task<null>('updateServerDiaryEntryContent', { id: serverEntryId, content: 'server diary kept', version: version + 1 });
      });

      cy.get('button[aria-label="Edit entry"]').click();
      cy.get('textarea[aria-label="Edit diary entry"]').clear().type('local diary rejected');
      cy.get('button[aria-label="Save entry"]').click();
      cy.contains('.diary-entry', 'local diary rejected').should('be.visible');

      cy.syncNow();
      cy.contains('button', /Conflicts \(/).click();
      cy.contains('h2', 'Sync conflicts').should('be.visible');
      cy.get('[role="dialog"]').contains('button', 'Keep server').click();
      cy.get('[role="dialog"] button[aria-label="Close"]').click();
      cy.contains('.diary-entry', 'server diary kept').should('be.visible');
      cy.contains('.diary-entry', 'local diary rejected').should('not.exist');
      cy.task<string>('getDiaryEntryContent', { id: serverEntryId }).then((content: string) => {
        expect(content).to.eq('server diary kept');
      });
    });
  });
});
