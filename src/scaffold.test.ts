// Scaffold smoke test — verifies vitest + jsdom environment is wired up correctly.
describe('scaffold', () => {
  it('vitest globals are available', () => {
    expect(true).toBe(true)
  })

  it('jsdom environment is active', () => {
    expect(typeof document).toBe('object')
    expect(typeof window).toBe('object')
  })
})
