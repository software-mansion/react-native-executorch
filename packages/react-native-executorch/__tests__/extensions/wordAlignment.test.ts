/**
 * Word alignment against the implementations it ports: the fixtures hold
 * torchaudio's `forced_align` and `merge_tokens`, and transformers'
 * `_place_word_boundaries`, on small random inputs (exact ties and
 * infeasible placements included), generated once in Python.
 */
import {
  casefold,
  ctcLabelText,
  forcedAlign,
  isChineseOrJapaneseScript,
  mergeTokens,
  placeWordBoundaries,
} from '../../src/extensions/speech/utils/wordAlignment';
import fixtures from './wordAlignment.fixtures.json';

describe('forcedAlign', () => {
  it.each(fixtures.forcedAlign.map((c, i) => [i, c] as const))(
    'matches torchaudio on case %i',
    (_, c) => {
      const path = forcedAlign(
        Float32Array.from(c.logProbs),
        c.frames,
        c.classes,
        c.targets,
        c.blank
      );
      expect(Array.from(path)).toEqual(c.path);
      expect(mergeTokens(path, c.blank)).toEqual(c.spans);
    }
  );
});

describe('placeWordBoundaries', () => {
  it.each(fixtures.placeWordBoundaries.map((c, i) => [i, c] as const))(
    'matches transformers on case %i',
    (_, c) => {
      const got = placeWordBoundaries(
        Float64Array.from(c.start),
        Float64Array.from(c.end),
        c.anchors as [number, number][],
        c.window,
        0.05,
        c.minDuration
      );
      expect(got).toEqual(c.expected);
    }
  );
});

describe('casefold', () => {
  it('folds as Python does for the scripts these models write', () => {
    // cspell:disable
    expect(casefold('Straße')).toBe('strasse');
    expect(casefold('ΟΔΟΣ οδός')).toBe('οδοσ οδόσ');
    expect(casefold('Élève')).toBe('élève');
    // cspell:enable
  });
});

describe('isChineseOrJapaneseScript', () => {
  it('counts letters only', () => {
    expect(isChineseOrJapaneseScript('昨晩、50キロ離れた')).toBe(true);
    expect(isChineseOrJapaneseScript('Dr. Mala 医生')).toBe(false);
  });
});

describe('ctcLabelText', () => {
  it('drops what the word timestamp head does not label', () => {
    expect(ctcLabelText("what's")).toBe('whats');
    expect(ctcLabelText('a@b.c')).toBe('abc');
    expect(ctcLabelText('«bonjour»')).toBe('bonjour');
  });

  it('keeps a decimal point between digits', () => {
    expect(ctcLabelText('3.5')).toBe('3.5');
    expect(ctcLabelText('٣\u066B٥')).toBe('٣.٥');
    expect(ctcLabelText('end.')).toBe('end');
  });
});
