describe('diary', () => {
  beforeEach(() => {
    cy.on('window:confirm', () => true);
    cy.clearAppState();
  });

  it('opens the diary from the sidebar footer without disturbing groups', () => {
    cy.openDiary();
    cy.contains('h1', 'Today').should('be.visible');
    cy.contains('No entries for this day').should('be.visible');
    cy.get('.group-row-active').should('not.exist');

    cy.get('button[aria-label="Add group"]').should('be.visible');
    cy.get('button[aria-label="Open diary"]').should('have.class', 'bg-accent-soft');
    cy.get('button[aria-label="Open archive"]').should('not.have.class', 'bg-accent-soft');
    cy.get('button[aria-label="Add group"]').then(($add) => {
      cy.get('button[aria-label="Open diary"]').then(($diary) => {
        cy.get('button[aria-label="Open archive"]').then(($archive) => {
          expect($add[0].compareDocumentPosition($diary[0]) & Node.DOCUMENT_POSITION_FOLLOWING).to.be.greaterThan(0);
          expect($diary[0].compareDocumentPosition($archive[0]) & Node.DOCUMENT_POSITION_FOLLOWING).to.be.greaterThan(0);
        });
      });
    });

    cy.createGroup('Work');
    cy.contains('.group-row', 'Work').find('button').first().click();
    cy.contains('h1', 'Work').should('be.visible');
    cy.get('button[aria-label="Open diary"]').should('not.have.class', 'bg-accent-soft');

    cy.openDiary();
    cy.createGroup('Personal');
    cy.contains('.group-row', 'Personal').should('be.visible');

    cy.get('button[aria-label="Open archive"]').click();
    cy.contains('h1', 'Archive').should('be.visible');
    cy.contains('.group-row', 'Work').find('button').first().click();
    cy.contains('h1', 'Work').should('be.visible');
  });

  it('sends entries: rejects empty, trims, renders markdown, and persists', () => {
    cy.openDiary();
    cy.get('textarea[aria-label="Diary entry"]').clear().type('   ');
    cy.get('button[aria-label="Send entry"]').click();
    cy.get('.diary-entry').should('not.exist');
    cy.contains('No entries for this day').should('be.visible');

    cy.addDiaryEntry('  **bold** and `code` and [docs](https://example.com)  ');
    cy.get('.diary-entry .task-markdown-compact strong').should('have.text', 'bold');
    cy.get('.diary-entry .task-markdown-compact code').should('have.text', 'code');
    cy.get('.diary-entry .task-markdown-compact a')
      .should('have.attr', 'href', 'https://example.com')
      .and('have.attr', 'rel', 'noopener noreferrer')
      .and('have.text', 'docs');
    cy.get('.diary-entry .text-xs span').first().invoke('text').should('match', /\d/);
    cy.get('textarea[aria-label="Diary entry"]').should('have.value', '');

    cy.reload();
    cy.openDiary();
    cy.get('.diary-entry .task-markdown-compact strong').should('have.text', 'bold');
  });

  it('navigates days with arrow buttons and horizontal swipes', () => {
    cy.openDiary();
    cy.get('button[aria-label="Previous day"]').should('be.visible');
    cy.get('button[aria-label="Next day"]').should('be.visible');

    cy.prevDiaryDay();
    cy.contains('h1', 'Yesterday').should('be.visible');
    cy.addDiaryEntry('yesterday note');
    cy.contains('.diary-entry', 'yesterday note').should('be.visible');

    cy.nextDiaryDay();
    cy.contains('h1', 'Today').should('be.visible');
    cy.contains('No entries for this day').should('be.visible');

    cy.prevDiaryDay();
    cy.contains('h1', 'Yesterday').should('be.visible');
    cy.contains('.diary-entry', 'yesterday note').should('be.visible');

    cy.swipeDiary('left');
    cy.contains('h1', 'Today').should('be.visible');
    cy.swipeDiary('right');
    cy.contains('h1', 'Yesterday').should('be.visible');

    cy.get('.diary-panel').then(($panel) => {
      const r = $panel[0].getBoundingClientRect();
      const startX = r.left + r.width / 2;
      const startY = r.top + r.height * 0.4;
      cy.wrap($panel[0]).trigger('pointerdown', { button: 0, pointerId: 2, isPrimary: true, clientX: startX, clientY: startY });
      cy.get('body').trigger('pointermove', { pointerId: 2, isPrimary: true, clientX: startX + 8, clientY: startY + 120 });
      cy.get('body').trigger('pointerup', { pointerId: 2, isPrimary: true, clientX: startX + 8, clientY: startY + 120 });
    });
    cy.contains('h1', 'Yesterday').should('be.visible');
  });

  it('edits and deletes entries inline with tombstone persistence', () => {
    cy.openDiary();
    cy.addDiaryEntry('diary edit me');
    cy.contains('.diary-entry', 'diary edit me').should('be.visible');

    cy.get('button[aria-label="Edit entry"]').click();
    cy.get('textarea[aria-label="Edit diary entry"]').should('have.value', 'diary edit me');
    cy.get('textarea[aria-label="Edit diary entry"]').clear().type('   ');
    cy.get('button[aria-label="Save entry"]').click();
    cy.contains('Entry content is required').should('be.visible');
    cy.get('textarea[aria-label="Edit diary entry"]').invoke('val').should('match', /^\s+$/);

    cy.get('textarea[aria-label="Edit diary entry"]').clear().type('updated diary entry');
    cy.get('button[aria-label="Save entry"]').click();
    cy.contains('.diary-entry', 'updated diary entry').should('be.visible');
    cy.get('.diary-entry .text-xs span').eq(1).should('have.text', 'edited');

    cy.get('button[aria-label="Delete entry"]').click();
    cy.get('.diary-entry').should('not.exist');
    cy.contains('No entries for this day').should('be.visible');

    cy.reload();
    cy.openDiary();
    cy.get('.diary-entry').should('not.exist');
    cy.contains('No entries for this day').should('be.visible');
  });

  it('keeps the diary usable on a narrow viewport', () => {
    cy.viewport(390, 844);
    cy.get('button[aria-label="Open groups"]').should('be.visible').click();
    cy.get('aside.sidebar-panel').should('have.class', 'drawer-open');
    cy.get('button[aria-label="Open diary"]').should('be.visible').click();
    cy.get('aside.sidebar-panel').should('not.have.class', 'drawer-open');
    cy.contains('h1', 'Today').should('be.visible');

    cy.get('.diary-panel').should('have.css', 'position', 'static');
    cy.get('.diary-composer').should('have.css', 'position', 'sticky');
    cy.get('.diary-list').should('have.css', 'touch-action', 'pan-y');
    cy.get('textarea[aria-label="Diary entry"]').should('be.visible');
    cy.get('button[aria-label="Send entry"]').should('be.visible');

    const longText = 'lorem ipsum dolor sit amet '.repeat(80);
    cy.get('textarea[aria-label="Diary entry"]').then(($textarea) => {
      const el = $textarea[0] as HTMLTextAreaElement;
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(el, longText);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    cy.get('button[aria-label="Send entry"]').click();
    cy.get('.diary-entry').should('be.visible');
    cy.get('.diary-list').then(($list) => {
      expect($list[0].scrollHeight).to.be.greaterThan($list[0].clientHeight);
    });

    cy.get('.diary-entry-actions').should('have.css', 'opacity', '0');
    cy.get('button[aria-label="Edit entry"]').focus();
    cy.get('.diary-entry-actions').should('have.css', 'opacity', '1');
  });
});
