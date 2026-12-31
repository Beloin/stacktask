describe('signed-out local flows', () => {
  beforeEach(() => {
    cy.on('window:confirm', () => true);
    cy.clearAppState();
  });

  it('seeds default group and restores selected state after reload', () => {
    cy.contains('h1', 'Default').should('be.visible');
    cy.contains('No tasks yet. Add one to get started.').should('be.visible');

    cy.addTask('First task');
    cy.reload();
    cy.contains('h1', 'Default').should('be.visible');
    cy.contains('h3', 'First task').should('be.visible');

    cy.createGroup('Work');
    cy.contains('.group-row', 'Work').find('button').first().click();
    cy.contains('h1', 'Work').should('be.visible');

    cy.reload();
    cy.contains('h1', 'Work').should('be.visible');
  });

  it('creates, renames, protects default, and deletes group', () => {
    cy.createGroup('Work');

    cy.contains('.group-row', 'Work').within(() => {
      cy.get('button[title="Rename group"]').click();
    });
    cy.get('input[aria-label="Rename group"]').clear().type('Work2');
    cy.contains('button', 'Save').click();
    cy.contains('.group-row', 'Work2').should('be.visible');

    cy.contains('.group-row', 'Default').within(() => {
      cy.get('button[title="Rename group"]').should('not.exist');
      cy.get('button[title="Delete group"]').should('not.exist');
    });

    cy.contains('.group-row', 'Work2').within(() => {
      cy.get('button[title="Delete group"]').click();
    });
    cy.contains('.group-row', 'Work2').should('not.exist');
    cy.contains('.group-row', 'Default').should('be.visible');
  });

  it('adds, edits, completes, ignores, and restores tasks', () => {
    cy.addTask('Alpha', 'Alpha description');
    cy.addTask('Beta');

    cy.editTask('Alpha', 'Alpha edited');
    cy.contains('h3', 'Alpha edited').should('be.visible');

    cy.contains('article', 'Alpha edited').within(() => {
      cy.contains('button', 'Complete').click();
    });
    cy.contains('h3', 'Alpha edited').should('not.exist');

    cy.selectArchive();
    cy.get('select[aria-label="Archive status"]').should('have.value', 'done');
    cy.contains('article', 'Alpha edited').within(() => {
      cy.contains('button', 'Restore').click();
    });
    cy.contains('article', 'Alpha edited').should('not.exist');
    cy.contains('.group-row', 'Default').find('button').first().click();
    cy.contains('h3', 'Alpha edited').should('be.visible');

    cy.contains('article', 'Beta').within(() => {
      cy.contains('button', 'Ignore').click();
    });
    cy.selectArchive();
    cy.get('select[aria-label="Archive status"]').select('ignored');
    cy.contains('article', 'Beta').should('be.visible').within(() => {
      cy.contains('button', 'Delete').should('not.exist');
    });
  });

  it('filters archive by group', () => {
    cy.addTask('Default done');
    cy.contains('article', 'Default done').within(() => {
      cy.contains('button', 'Complete').click();
    });

    cy.createGroup('Work');
    cy.contains('.group-row', 'Work').find('button').first().click();
    cy.addTask('Work done');
    cy.contains('article', 'Work done').within(() => {
      cy.contains('button', 'Complete').click();
    });

    cy.get('button[aria-label="Open archive"]').should('contain.text', '2');

    cy.selectArchive();
    cy.get('select[aria-label="Archive group filter"]').should('have.value', '');
    cy.contains('article', 'Work done').should('be.visible');
    cy.contains('article', 'Default done').should('be.visible');
    cy.get('select[aria-label="Archive group filter"]').select('All groups');
    cy.contains('article', 'Work done').should('be.visible');
    cy.contains('article', 'Default done').should('be.visible');
    cy.get('select[aria-label="Archive group filter"]').select('Default');
    cy.contains('article', 'Default done').should('be.visible');
    cy.contains('article', 'Work done').should('not.exist');
    cy.get('select[aria-label="Archive group filter"]').select('Work');
    cy.contains('article', 'Work done').should('be.visible');
    cy.contains('article', 'Default done').should('not.exist');

    cy.get('select[aria-label="Archive group filter"]').select('All groups');
    cy.get('select[aria-label="Archive status"]').select('ignored');
    cy.get('button[aria-label="Open archive"]').should('contain.text', '2');
    cy.contains('.group-row', 'Work').find('button').first().click();
    cy.addTask('Work ignored');
    cy.contains('article', 'Work ignored').within(() => {
      cy.contains('button', 'Ignore').click();
    });
    cy.get('button[aria-label="Open archive"]').should('contain.text', '3');
  });

  it('reorders tasks and notes', () => {
    cy.addTask('Task 1');
    cy.addTask('Task 2');
    cy.get('button[aria-label="Move task up"]').should('not.exist');
    cy.get('button[aria-label="Move task down"]').should('not.exist');
    cy.dragTask('Task 2', 'Task 1');
    cy.get('article h3').then(($els) => {
      const titles = [...$els].map((el) => el.textContent?.trim());
      expect(titles.indexOf('Task 2')).to.be.lessThan(titles.indexOf('Task 1'));
    });

    cy.addNote('Note A', 'A content');
    cy.addNote('Note B', 'B content');
    cy.get('button[aria-label="Move note up"]').should('not.exist');
    cy.get('button[aria-label="Move note down"]').should('not.exist');
    cy.dragNote('Note B', 'Note A');
    cy.get('aside').filter(':visible').find('.font-medium').then(($els) => {
      const titles = [...$els].map((el) => el.textContent?.trim());
      expect(titles.indexOf('Note B')).to.be.lessThan(titles.indexOf('Note A'));
    });

    cy.contains('aside .font-medium', 'Note B').parents('.subcard').first().within(() => {
      cy.contains('button', 'Edit').click();
    });
    cy.contains('h2', 'Notes').parents('aside').find('form').filter(':visible').first().within(() => {
      cy.get('input').eq(0).clear().type('Note B edited');
      cy.contains('button', 'Save').click();
    });
    cy.contains('aside .font-medium', 'Note B edited').should('be.visible');

    cy.contains('aside .font-medium', 'Note B edited').parents('.subcard').first().within(() => {
      cy.contains('button', 'Delete').click();
    });
    cy.contains('aside .font-medium', 'Note B edited').should('not.exist');
  });

  it('renders markdown inline in task cards and notes list', () => {
    cy.addTask('Markdown task', '**bold** and `inline` and [docs](https://example.com)');
    cy.contains('article', 'Markdown task').within(() => {
      cy.get('.task-markdown-compact strong').should('have.text', 'bold');
      cy.get('.task-markdown-compact code').should('have.text', 'inline');
      cy.get('.task-markdown-compact a').should('have.attr', 'href', 'https://example.com').and('have.text', 'docs');
    });

    cy.addNote('Markdown note', '*italic* and `note-code`');
    cy.contains('aside .font-medium', 'Markdown note').parents('.subcard').first().within(() => {
      cy.get('.task-markdown-compact em').should('have.text', 'italic');
      cy.get('.task-markdown-compact code').should('have.text', 'note-code');
    });
  });
});
