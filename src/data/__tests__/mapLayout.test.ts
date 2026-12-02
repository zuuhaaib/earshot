import { areas } from '@/data/areas';
import { MAPS, mapFor, TORONTO_ON_AROUND } from '@/data/mapLayout';

describe('the city maps', () => {
  it('draw every GTA neighbourhood exactly once between them, and nothing else', () => {
    const drawn = [...MAPS.toronto.spots, ...MAPS.around.spots].map(([id]) => id).sort();
    expect(drawn).toEqual(areas.map((a) => a.id).sort());
  });

  it('keep every name clear of every other (on a ~330 by ~300 pt map)', () => {
    for (const { spots } of Object.values(MAPS)) {
      const marks = spots.map(([, label, x, y]) => ({ label, x: x * 330, y: y * 300, w: label.length * 7 }));
      if (spots === MAPS.around.spots) marks.push({ label: 'toronto', x: TORONTO_ON_AROUND.x * 330, y: TORONTO_ON_AROUND.y * 300, w: 56 });
      for (let i = 0; i < marks.length; i++)
        for (let j = i + 1; j < marks.length; j++) {
          const a = marks[i];
          const b = marks[j];
          const clash = Math.abs(a.x - b.x) < (a.w + b.w) / 2 + 4 && Math.abs(a.y - b.y) < 22;
          expect(clash ? `${a.label} hits ${b.label}` : 'clear').toBe('clear');
        }
    }
  });

  it('open where you are, else where you live', () => {
    expect(mapFor('va-vmc', 'Toronto')).toBe('around');
    expect(mapFor('to-annex', 'Vaughan')).toBe('toronto');
    expect(mapFor('town:st-catharines', 'Vaughan')).toBe('around');
    expect(mapFor(null, 'Toronto')).toBe('toronto');
  });
});
