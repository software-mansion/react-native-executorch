import { uncoveredModels } from '../src/coverage';

describe('benchmark coverage', () => {
  it('runs every published model', () => {
    const uncovered = uncoveredModels().map(({ id, reason }) => `${id}: ${reason}`);
    expect(uncovered).toEqual([]);
  });
});
