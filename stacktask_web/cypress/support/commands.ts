export {};

interface SessionUser {
  id: string;
  email: string;
  name: string;
}

interface SessionTokens {
  access_token: string;
  refresh_token: string;
  user: SessionUser;
  default_group_id: string;
}

type E2EBridge = {
  setSession?: (tokens: { access_token: string; refresh_token: string; user?: SessionUser }) => void;
  clearSession?: () => void;
  closeDb?: () => void;
};

async function wipeBrowserState(win: Window): Promise<void> {
  win.localStorage.clear();
  win.sessionStorage.clear();
  await (win as Window & { __STACKTASK_E2E__?: E2EBridge }).__STACKTASK_E2E__?.closeDb?.();
  const names = win.indexedDB.databases
    ? (await win.indexedDB.databases()).map((d) => d.name).filter((name): name is string => !!name)
    : ['stacktasks'];
  await Promise.all(
    names.map(
      (name) =>
        new Promise<void>((resolve, reject) => {
          const req = win.indexedDB.deleteDatabase(name);
          req.onsuccess = () => resolve();
          req.onerror = () => reject(req.error ?? new Error(`Failed to delete IndexedDB ${name}`));
          req.onblocked = () => reject(new Error(`IndexedDB ${name} delete blocked`));
        }),
    ),
  );
}

Cypress.Commands.add('clearAppState', () => {
  cy.visit('/');
  cy.window({ log: false }).then(async (win) => {
    await wipeBrowserState(win);
  });
  cy.reload();
});

Cypress.Commands.add('seedSignedInSession', (user?: SessionUser) => {
  return cy.task<SessionTokens>('seedSession', user).then((tokens: SessionTokens) => cy.wrap(tokens));
});

Cypress.Commands.add('visitWithSession', (tokens: SessionTokens, path = '/') => {
  cy.clearAppState();
  cy.visit(path, {
    onBeforeLoad(win) {
      win.localStorage.setItem('stacktasks_refresh_token', tokens.refresh_token);
      win.localStorage.setItem('stacktasks_user', JSON.stringify(tokens.user));
    },
  });
  cy.window().then((win) => {
    const bridge = (win as Window & { __STACKTASK_E2E__?: E2EBridge }).__STACKTASK_E2E__;
    bridge?.setSession?.({
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
      user: tokens.user,
    });
  });
  return cy.wrap(tokens);
});

Cypress.Commands.add('visitSignedIn', (user?: SessionUser, path = '/') => {
  return cy.task<SessionTokens>('seedSession', user).then((tokens: SessionTokens) => {
    return cy.visitWithSession(tokens, path);
  });
});

Cypress.Commands.add('openGroups', () => {
  cy.get('body').then(($body) => {
    const button = $body.find('button:contains("Groups"):visible').first();
    if (button.length) cy.wrap(button).click();
  });
});

Cypress.Commands.add('openNotes', () => {
  cy.get('body').then(($body) => {
    const button = $body.find('button:contains("Notes"):visible').first();
    if (button.length) cy.wrap(button).click();
  });
});

Cypress.Commands.add('addTask', (title: string, description = '') => {
  cy.contains('button', 'Add task').first().click();
  cy.get('[role="dialog"] form').filter(':visible').first().within(() => {
    cy.get('input').eq(0).clear().type(title);
    if (description) cy.get('textarea').clear().type(description);
    cy.contains('button', 'Add task').click();
  });
  cy.contains('h3', title).should('be.visible');
});

Cypress.Commands.add('editTask', (currentTitle: string, nextTitle: string) => {
  cy.contains('article', currentTitle).within(() => {
    cy.contains('button', 'Edit').click();
  });
  cy.get('[role="dialog"] form').filter(':visible').first().within(() => {
    cy.get('input').eq(0).clear().type(nextTitle);
    cy.contains('button', 'Save task').click();
  });
  cy.contains('h3', nextTitle).should('be.visible');
});

Cypress.Commands.add('addNote', (title: string, content = '') => {
  cy.contains('h2', 'Notes').parents('aside').within(() => {
    cy.contains('button', 'Add').click();
    cy.get('form').filter(':visible').first().within(() => {
      cy.get('input').eq(0).clear().type(title);
      if (content) cy.get('textarea').clear().type(content);
      cy.contains('button', 'Create').click();
    });
  });
  cy.contains('aside .font-medium', title).should('be.visible');
});

Cypress.Commands.add('openConnection', () => {
  cy.get('body').then(($body) => {
    if ($body.find('.connection-popover').length === 0) {
      cy.get('button[aria-label="Connection status"]').click();
    }
  });
});

Cypress.Commands.add('selectArchive', () => {
  cy.openGroups();
  cy.get('header button[aria-label="Open archive"]').should('not.exist');
  cy.get('button[aria-label="Open archive"]').closest('nav[aria-label="Groups"]').should('not.exist');
  cy.get('button[aria-label="Add group"]').then(($add) => {
    cy.get('button[aria-label="Open archive"]').then(($archive) => {
      expect($add[0].compareDocumentPosition($archive[0]) & Node.DOCUMENT_POSITION_FOLLOWING).to.be.greaterThan(0);
    });
  });
  cy.get('button[aria-label="Open archive"]').click();
  cy.contains('h1', 'Archive').should('be.visible');
});

Cypress.Commands.add('createGroup', (name: string) => {
  cy.openGroups();
  cy.get('button[aria-label="Add group"]').click();
  cy.get('input[aria-label="New group"]').type(`${name}{enter}`);
  cy.contains('.group-row', name).should('be.visible');
});

Cypress.Commands.add('dragTask', (sourceTitle: string, targetTitle: string) => {
  cy.contains('article', sourceTitle).then(($source) => {
    const title = $source.find('h3')[0];
    const s = title.getBoundingClientRect();
    const startX = s.left + s.width / 2;
    const startY = s.top + s.height / 2;
    cy.wrap(title).trigger('pointerdown', { button: 0, pointerId: 1, isPrimary: true, clientX: startX, clientY: startY });
    cy.contains('article', targetTitle).then(($target) => {
      const t = $target[0].getBoundingClientRect();
      const endX = t.left + t.width / 2;
      const endY = t.top + t.height / 2;
      cy.get('body').trigger('pointermove', { pointerId: 1, isPrimary: true, clientX: startX + 8, clientY: startY + 8 });
      cy.get('.task-card-dragging').should('exist');
      cy.get('body').trigger('pointermove', { pointerId: 1, isPrimary: true, clientX: endX, clientY: endY });
      cy.get('body').trigger('pointerup', { pointerId: 1, isPrimary: true, clientX: endX, clientY: endY });
    });
  });
});

Cypress.Commands.add('dragNote', (sourceTitle: string, targetTitle: string) => {
  cy.contains('aside .font-medium', sourceTitle).then(($title) => {
    const s = $title[0].getBoundingClientRect();
    const startX = s.left + s.width / 2;
    const startY = s.top + s.height / 2;
    cy.wrap($title).trigger('pointerdown', { button: 0, pointerId: 1, isPrimary: true, clientX: startX, clientY: startY });
    cy.contains('aside .font-medium', targetTitle).then(($target) => {
      const item = $target.closest('.note-item')[0];
      const t = item.getBoundingClientRect();
      const endX = t.left + t.width / 2;
      const endY = t.top + t.height / 2;
      cy.get('body').trigger('pointermove', { pointerId: 1, isPrimary: true, clientX: startX + 8, clientY: startY + 8 });
      cy.get('.note-item-dragging').should('exist');
      cy.get('body').trigger('pointermove', { pointerId: 1, isPrimary: true, clientX: endX, clientY: endY });
      cy.get('body').trigger('pointerup', { pointerId: 1, isPrimary: true, clientX: endX, clientY: endY });
    });
  });
});

Cypress.Commands.add('syncNow', () => {
  cy.openConnection();
  cy.contains('button', /Sync now|Ask leader to sync/).click();
  cy.contains('Online — synced just now', { timeout: 20000 }).should('be.visible');
});

Cypress.Commands.add('openDiary', () => {
  cy.openGroups();
  cy.get('button[aria-label="Open diary"]').click();
  cy.contains('h1', 'Today').should('be.visible');
});

Cypress.Commands.add('addDiaryEntry', (text: string) => {
  cy.get('textarea[aria-label="Diary entry"]').clear().type(text);
  cy.get('button[aria-label="Send entry"]').click();
});

Cypress.Commands.add('prevDiaryDay', () => {
  cy.get('button[aria-label="Previous day"]').click();
});

Cypress.Commands.add('nextDiaryDay', () => {
  cy.get('button[aria-label="Next day"]').click();
});

Cypress.Commands.add('swipeDiary', (direction: 'left' | 'right') => {
  cy.get('.diary-panel').then(($panel) => {
    const r = $panel[0].getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cyPos = r.top + r.height * 0.6;
    const dx = direction === 'left' ? -160 : 160;
    cy.wrap($panel[0]).trigger('pointerdown', { button: 0, pointerId: 1, isPrimary: true, clientX: cx, clientY: cyPos });
    cy.get('body').trigger('pointermove', { pointerId: 1, isPrimary: true, clientX: cx + Math.sign(dx) * 60, clientY: cyPos });
    cy.get('body').trigger('pointermove', { pointerId: 1, isPrimary: true, clientX: cx + dx, clientY: cyPos });
    cy.get('body').trigger('pointerup', { pointerId: 1, isPrimary: true, clientX: cx + dx, clientY: cyPos });
  });
});

declare global {
  namespace Cypress {
    interface Chainable {
      clearAppState(): Chainable<void>;
      seedSignedInSession(user?: SessionUser): Chainable<SessionTokens>;
      visitWithSession(tokens: SessionTokens, path?: string): Chainable<SessionTokens>;
      visitSignedIn(user?: SessionUser, path?: string): Chainable<SessionTokens>;
      openGroups(): Chainable<void>;
      openNotes(): Chainable<void>;
      openConnection(): Chainable<void>;
      selectArchive(): Chainable<void>;
      createGroup(name: string): Chainable<void>;
      addTask(title: string, description?: string): Chainable<void>;
      editTask(currentTitle: string, nextTitle: string): Chainable<void>;
      addNote(title: string, content?: string): Chainable<void>;
      dragTask(sourceTitle: string, targetTitle: string): Chainable<void>;
      dragNote(sourceTitle: string, targetTitle: string): Chainable<void>;
      syncNow(): Chainable<void>;
      openDiary(): Chainable<void>;
      addDiaryEntry(text: string): Chainable<void>;
      prevDiaryDay(): Chainable<void>;
      nextDiaryDay(): Chainable<void>;
      swipeDiary(direction: 'left' | 'right'): Chainable<void>;
    }
  }
}
