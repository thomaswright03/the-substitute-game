// Two recordings said as one line: a lead-in ("Is there a letter") and what it leads in to ("E").
// Each was recorded by itself, with a breath of silence at either end; played one after the
// other as they are, the join is a hole in the sentence. So the silence is taken off at the join
// (the end of each piece but the last, and the beginning of each but the first), the cut ends
// are faded over a few thousandths of a second so that nothing clicks, and the pieces are laid
// end to end with only as much of a gap as a speaker leaves between two words.
// Only the sums are here, on plain lists of samples, so that they can be tested without a
// browser (voice.js gives them the recordings and plays what comes back).

const QUIET = 0.015; // a sample no louder than this (of full scale) is silence
const WORD_GAP = 0.045; // seconds between one piece and the next
const FADE = 0.004; // seconds over which a cut end is faded
const KEEP = 0.012; // seconds of what was silence kept on either side of a piece: its own breath in and out

/**
 * Where the sound in a recording begins and ends: the first and last samples louder than silence
 * (`from` inclusive, `to` exclusive). An entirely silent one comes back as nothing: {0, 0}.
 * @param {Float32Array} samples
 */
export function soundIn(samples) {
  let from = 0, to = samples.length;
  while (from < to && Math.abs(samples[from]) <= QUIET) from++;
  while (to > from && Math.abs(samples[to - 1]) <= QUIET) to--;
  return { from, to };
}

/**
 * The pieces as one: the silence off at each join, the cut ends faded, a word's gap between.
 * @param {Float32Array[]} pieces each recording's samples, in the order they are said
 * @param {number} rate samples a second
 * @returns {Float32Array}
 */
export function splice(pieces, rate) {
  const keep = Math.round(KEEP * rate), gap = Math.round(WORD_GAP * rate), fade = Math.max(1, Math.round(FADE * rate));
  // (a piece with nothing in it is no piece)
  const heard = pieces.map((samples) => ({ samples, ...soundIn(samples) })).filter((piece) => piece.to > piece.from);
  // (the line's own beginning and end are left as they were recorded)
  const cuts = heard.map((piece, i) => ({
    samples: piece.samples,
    from: i === 0 ? 0 : Math.max(0, piece.from - keep),
    to: i === heard.length - 1 ? piece.samples.length : Math.min(piece.samples.length, piece.to + keep),
  }));
  const length = cuts.reduce((sum, cut) => sum + cut.to - cut.from, 0) + gap * Math.max(0, cuts.length - 1);
  const out = new Float32Array(length);
  let at = 0;
  cuts.forEach((cut, i) => {
    const long = cut.to - cut.from;
    out.set(cut.samples.subarray(cut.from, cut.to), at);
    const ramp = Math.min(fade, long);
    // (faded in where its beginning was cut, and out where its end was)
    if (i > 0) for (let k = 0; k < ramp; k++) out[at + k] *= k / ramp;
    if (i < cuts.length - 1) for (let k = 0; k < ramp; k++) out[at + long - 1 - k] *= k / ramp;
    at += long + gap;
  });
  return out;
}
