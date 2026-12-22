import { uncoveredModels } from '../src/coverage';
import { driverFor } from '../src/drivers';
import { REGISTRY_VARIANTS } from '../src/registry';

describe('benchmark coverage', () => {
  it('runs every published model', () => {
    const uncovered = uncoveredModels().map(({ id, reason }) => `${id}: ${reason}`);
    expect(uncovered).toEqual([]);
  });
  it('can collect a quality summary for every published variant', () => {
    const missing = REGISTRY_VARIANTS.filter((variant) => !driverFor(variant)?.quality);
    expect(missing.map(({ id }) => id)).toEqual([]);
  });
});
