describe('app <-> backend integration', () => {
  beforeEach(() => {
    cy.clearAppState();
  });

  it('allows real CORS fetch from the web origin and stays local-only on 401', () => {
    cy.window().then(async (win) => {
      const response = await win.fetch(`${Cypress.env('apiUrl')}/groups`, {
        method: 'GET',
        headers: { Authorization: 'Bearer bad-token' },
      });
      expect(response.status).to.eq(401);
    });

    cy.request({
      method: 'OPTIONS',
      url: `${Cypress.env('apiUrl')}/groups`,
      headers: {
        Origin: 'http://localhost:5173',
        'Access-Control-Request-Method': 'GET',
        'Access-Control-Request-Headers': 'Authorization,Content-Type',
      },
      failOnStatusCode: false,
    }).then((res) => {
      expect(res.status).to.eq(204);
      expect(res.headers['access-control-allow-origin']).to.eq('http://localhost:5173');
      expect(res.headers['access-control-allow-methods']).to.contain('GET');
    });

    cy.openConnection();
    cy.contains('Online — signed out, data stored locally').should('be.visible');
    cy.addTask('Local after 401');
    cy.contains('h3', 'Local after 401').should('be.visible');
  });

  it('keeps signed-in UI usable when backend rejects refresh', () => {
    cy.visit('/', {
      onBeforeLoad(win) {
        win.localStorage.setItem('stacktasks_refresh_token', 'not-a-real-refresh-token');
        win.localStorage.setItem('stacktasks_user', JSON.stringify({ id: 'x', email: 'x@example.com', name: 'X' }));
      },
    });

    cy.openConnection();
    cy.get('.connection-popover').should('be.visible').invoke('text').then((t) => { expect(t).to.include('Online — signed out, data stored locally'); });
    cy.contains('Signed out (session expired). Local data kept.').should('exist');
    cy.addTask('Still local');
    cy.contains('h3', 'Still local').should('be.visible');
    cy.openConnection();
    cy.contains('Online — signed out, data stored locally').should('be.visible');
  });
});
