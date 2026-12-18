describe('signed-out local flows', () => {
  beforeEach(() => {
    cy.on('window:confirm', () => true);
    cy.clearAppState();
  });

  it('seeds default group and restores selected state after reload', () => {
    cy.contains('h1', 'Default').should('be.visible');
    cy.contains('No doing tasks. Add one.').should('be.visible');

    cy.addTask('First task');
    cy.reload();
    cy.contains('h1', 'Default').should('be.visible');
    cy.contains('h3', 'First task').should('be.visible');

    cy.openGroups();
    cy.get('input[placeholder="Group name"]').type('Work');
    cy.contains('button', 'Create group').click();
    cy.contains('.group-row', 'Work').find('button').first().click();
    cy.contains('h1', 'Work').should('be.visible');

    cy.reload();
    cy.contains('h1', 'Work').should('be.visible');
  });

  it('creates, renames, protects default, and deletes group', () => {
    cy.openGroups();
    cy.get('input[placeholder="Group name"]').type('Work');
    cy.contains('button', 'Create group').click();
    cy.contains('button', 'Work').should('be.visible');

    cy.contains('.group-row', 'Work').within(() => {
      cy.get('button[title="Rename group"]').click();
    });
    cy.get('input[aria-label="Rename group"]').clear().type('Work2');
    cy.contains('button', 'Save').click();
    cy.contains('button', 'Work2').should('be.visible');

    cy.contains('.group-row', 'Default').within(() => {
      cy.get('button[title="Rename group"]').should('not.exist');
      cy.get('button[title="Delete group"]').should('not.exist');
    });

    cy.contains('.group-row', 'Work2').within(() => {
      cy.get('button[title="Delete group"]').click();
    });
    cy.contains('button', 'Work2').should('not.exist');
    cy.contains('button', 'Default').should('be.visible');
  });

  it('adds, edits, completes, ignores, restores, and deletes tasks', () => {
    cy.addTask('Alpha', 'Alpha description');
    cy.addTask('Beta');

    cy.editTask('Alpha', 'Alpha edited');
    cy.contains('h3', 'Alpha edited').should('be.visible');

    cy.contains('article', 'Alpha edited').within(() => {
      cy.contains('button', 'Complete').click();
    });
    cy.contains('h3', 'Alpha edited').should('not.exist');
    cy.contains('section', 'Archive').within(() => {
      cy.get('select[aria-label="Archive status"]').should('have.value', 'done');
      cy.contains('.font-medium', 'Alpha edited').should('be.visible');
      cy.contains('button', 'Restore').click();
    });
    cy.contains('h3', 'Alpha edited').should('be.visible');

    cy.contains('article', 'Beta').within(() => {
      cy.contains('button', 'Ignore').click();
    });
    cy.contains('section', 'Archive').within(() => {
      cy.get('select[aria-label="Archive status"]').select('ignored');
      cy.contains('.font-medium', 'Beta').should('be.visible');
      cy.contains('.font-medium', 'Beta').parents('.border').first().within(() => {
        cy.contains('button', 'Delete').click();
      });
      cy.contains('.font-medium', 'Beta').should('not.exist');
    });
  });

  it('filters archive by group', () => {
    cy.addTask('Default done');
    cy.contains('article', 'Default done').within(() => {
      cy.contains('button', 'Complete').click();
    });

    cy.openGroups();
    cy.get('input[placeholder="Group name"]').type('Work');
    cy.contains('button', 'Create group').click();
    cy.contains('.group-row', 'Work').find('button').first().click();
    cy.addTask('Work done');
    cy.contains('article', 'Work done').within(() => {
      cy.contains('button', 'Complete').click();
    });

    cy.contains('section', 'Archive').within(() => {
      cy.get('select[aria-label="Archive group filter"]').select('Current group');
      cy.contains('.font-medium', 'Work done').should('be.visible');
      cy.contains('.font-medium', 'Default done').should('not.exist');
      cy.get('select[aria-label="Archive group filter"]').select('Default');
      cy.contains('.font-medium', 'Default done').should('be.visible');
      cy.contains('.font-medium', 'Work done').should('not.exist');
    });
  });

  it('reorders tasks and notes', () => {
    cy.addTask('Task 1');
    cy.addTask('Task 2');
    cy.contains('article', 'Task 2').within(() => {
      cy.get('button[aria-label="Move task up"]').click({ force: true });
    });
    cy.get('article h3').then(($els) => {
      const titles = [...$els].map((el) => el.textContent?.trim());
      expect(titles.indexOf('Task 2')).to.be.lessThan(titles.indexOf('Task 1'));
    });

    cy.addNote('Note A', 'A content');
    cy.addNote('Note B', 'B content');
    cy.contains('aside .font-medium', 'Note B').parents('.border').first().within(() => {
      cy.get('button[aria-label="Move note up"]').click();
    });
    cy.get('aside').filter(':visible').find('.font-medium').then(($els) => {
      const titles = [...$els].map((el) => el.textContent?.trim());
      expect(titles.indexOf('Note B')).to.be.lessThan(titles.indexOf('Note A'));
    });

    cy.contains('aside .font-medium', 'Note B').parents('.border').first().within(() => {
      cy.contains('button', 'Edit').click();
    });
    cy.contains('h2', 'Notes').parents('aside').find('form').filter(':visible').first().within(() => {
      cy.get('input').eq(0).clear().type('Note B edited');
      cy.contains('button', 'Save').click();
    });
    cy.contains('aside .font-medium', 'Note B edited').should('be.visible');

    cy.contains('aside .font-medium', 'Note B edited').parents('.border').first().within(() => {
      cy.contains('button', 'Delete').click();
    });
    cy.contains('aside .font-medium', 'Note B edited').should('not.exist');
  });
});
