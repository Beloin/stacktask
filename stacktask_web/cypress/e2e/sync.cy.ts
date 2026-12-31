describe('signed-in sync E2E (seeded session, no Google)', () => {
  const user = { id: '11111111-1111-4111-8111-111111111111', email: 'e2e@example.com', name: 'E2E User' };
  const taskId = '44444444-4444-4444-8444-444444444444';
  type Tokens = { access_token: string; refresh_token: string; user: typeof user; default_group_id: string };
  type ServerGroupRow = { id: string; user_id: string; name: string; is_default: boolean };

  beforeEach(() => {
    cy.task<null>('resetDb');
  });

  function seedRemoteTask(title = 'From server') {
    return cy.task<Tokens>('seedSession', user).then((tokens) => {
      return cy.task<string>('getGroupIdByName', { userId: user.id, name: 'Default' }).then((groupId: string) => {
        return cy
          .task('insertServerTask', {
            id: taskId,
            userId: user.id,
            groupId,
            title,
            description: 'pulled from backend',
            tag: 'srv',
            status: 'doing',
            position: 0,
            version: 1,
          })
          .then(() => ({ tokens, groupId }));
      });
    });
  }

  it('reconciles server groups and pulls remote tasks', () => {
    cy.task<Tokens>('seedSession', user).then((tokens) => {
      cy.task<string>('createServerGroup', { userId: user.id, name: 'Server Group', version: 1 });
      cy.task<string>('getGroupIdByName', { userId: user.id, name: 'Default' }).then((groupId: string) => {
        cy.task<string>('insertServerTask', {
          id: taskId,
          userId: user.id,
          groupId,
          title: 'From server',
          status: 'doing',
          position: 0,
          version: 1,
        });
      });

      cy.visitWithSession(tokens);
      cy.syncNow();
      cy.contains('h3', 'From server').should('be.visible');
      cy.contains('.group-row', 'Server Group').should('be.visible');
      cy.task<ServerGroupRow[]>('listGroups').then((groups) => {
        expect(groups.map((g) => g.name)).to.include('Server Group');
      });
    });
  });

  it('pushes local task changes into Postgres', () => {
    cy.seedSignedInSession(user).then((tokens) => {
      cy.visitWithSession(tokens);
      cy.syncNow();
      cy.addTask('Local pushed', 'created in browser');
      cy.syncNow();
      cy.task<string>('sql', "SELECT title, description FROM tasks WHERE title='Local pushed' AND deleted=false;").then((out) => {
        expect(out).to.contain('Local pushed');
        expect(out).to.contain('created in browser');
      });
    });
  });

  it('pulls a server-side task update into the UI', () => {
    seedRemoteTask().then(({ tokens, groupId }) => {
      cy.visitWithSession(tokens);
      cy.syncNow();
      cy.contains('h3', 'From server').should('be.visible');

      cy.task<number>('getGroupVersion', { groupId }).then((version: number) => {
        cy.task<null>('updateServerTaskTitle', { id: taskId, title: 'From server updated', version: version + 1 });
      });
      cy.syncNow();
      cy.contains('h3', 'From server updated').should('be.visible');
    });
  });

  it('shows a task conflict and keeps the server version', () => {
    seedRemoteTask().then(({ tokens, groupId }) => {
      cy.visitWithSession(tokens);
      cy.syncNow();
      cy.contains('h3', 'From server').should('be.visible');

      cy.task<number>('getGroupVersion', { groupId }).then((version: number) => {
        cy.task<null>('updateServerTaskTitle', { id: taskId, title: 'Server conflict title', version: version + 1 });
      });
      cy.editTask('From server', 'Local conflict title');
      cy.syncNow();

      cy.contains('button', /Conflicts \(/).click();
      cy.contains('h2', 'Sync conflicts').should('be.visible');
      cy.get('[role="dialog"]').contains('button', 'Keep server').click();
      cy.get('[role="dialog"] button[aria-label="Close"]').click();
      cy.contains('h3', 'Server conflict title').should('be.visible');
      cy.task<string>('getTaskTitle', { id: taskId }).then((title: string) => {
        expect(title).to.eq('Server conflict title');
      });
    });
  });

  it('shows a task conflict and keeps the local version after another sync', () => {
    seedRemoteTask().then(({ tokens, groupId }) => {
      cy.visitWithSession(tokens);
      cy.syncNow();
      cy.contains('h3', 'From server').should('be.visible');

      cy.task<number>('getGroupVersion', { groupId }).then((version: number) => {
        cy.task<null>('updateServerTaskTitle', { id: taskId, title: 'Server loses', version: version + 1 });
      });
      cy.editTask('From server', 'Local kept title');
      cy.syncNow();

      cy.contains('button', /Conflicts \(/).click();
      cy.contains('h2', 'Sync conflicts').should('be.visible');
      cy.get('[role="dialog"]').contains('button', 'Keep local').click();
      cy.get('[role="dialog"] button[aria-label="Close"]').click();
      cy.contains('h3', 'Local kept title').should('be.visible');

      cy.syncNow();
      cy.task<string>('getTaskTitle', { id: taskId }).then((title: string) => {
        expect(title).to.eq('Local kept title');
      });
    });
  });
});
