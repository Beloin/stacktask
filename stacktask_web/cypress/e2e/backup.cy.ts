describe('backup round trip', () => {
  beforeEach(() => {
    cy.on('window:confirm', () => true);
    cy.clearAppState();
  });

  it('exports data, wipes IndexedDB, imports, and restores data', () => {
    cy.addTask('Task to backup', 'keep me');
    cy.addNote('Note to backup', 'note body');

    cy.contains('button', 'Backup').click();
    cy.contains('button', 'Export JSON').click();
    cy.contains('Exported stacktasks-backup-')
      .invoke('text')
      .then((message) => {
        const match = message.match(/Exported (\S+\.json)/);
        expect(match, `export message: ${message}`).not.to.eq(null);
        const filename = match![1];
        cy.readFile(`cypress/downloads/${filename}`).then((backup) => {
          expect(backup.format).to.eq('stacktasks-export');
          expect(backup.data.tasks.some((task: { title: string }) => task.title === 'Task to backup')).to.eq(true);
          expect(backup.data.notes.some((note: { title: string }) => note.title === 'Note to backup')).to.eq(true);

          cy.clearAppState();
          cy.contains('h3', 'Task to backup').should('not.exist');
          cy.contains('aside .font-medium', 'Note to backup').should('not.exist');

          cy.contains('button', 'Backup').click();
          cy.get('input[type="file"][accept="application/json,.json"]').selectFile(`cypress/downloads/${filename}`, { force: true });
          cy.contains(filename).should('be.visible');
          cy.contains('button', 'Import JSON').click();
          cy.contains('Imported.').should('be.visible');
          cy.get('[role="dialog"] button[aria-label="Close"]').click();

          cy.contains('h3', 'Task to backup').should('be.visible');
          cy.contains('aside .font-medium', 'Note to backup').should('be.visible');
        });
      });
  });
});
