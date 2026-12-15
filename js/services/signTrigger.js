// Pure state machine: turns per-frame sign guesses into a single fire event per deliberate hold.
// neutral -> holding -> (fires) -> waiting_release -> neutral. A different sign also needs a release first.

const MIN_FRAMES = 6;

export function createSignTrigger({ holdMs = 700, releaseMs = 500, minAgreement = 0.8 } = {}) {
  let state = 'neutral';
  let cand = null;      // sign being held
  let start = 0;        // time the hold began
  let total = 0;        // frames since hold began
  let agree = 0;        // frames in which the sign equalled cand
  let firedSign = null;
  let neutralSince = null;

  const resetHold = () => { cand = null; total = 0; agree = 0; };
  const out = (progress = 0, fired = false) =>
    ({ state, signId: state === 'waiting_release' ? firedSign : cand, progress, fired });

  return {
    update(sign, t) {
      if (state === 'waiting_release') {
        if (sign == null) {
          neutralSince ??= t;
          if (t - neutralSince >= releaseMs) { state = 'neutral'; neutralSince = null; firedSign = null; }
        } else {
          neutralSince = null;
        }
        return out(state === 'neutral' ? 0 : 1);
      }

      if (cand !== null) {
        total++;
        if (sign === cand) agree++;
        if (total >= MIN_FRAMES && agree / total < minAgreement) resetHold();
      }
      if (cand === null && sign != null) { cand = sign; start = t; total = 1; agree = 1; }
      if (cand === null) { state = 'neutral'; return out(); }

      state = 'holding';
      const progress = Math.min(1, (t - start) / holdMs);
      if (progress >= 1 && total >= MIN_FRAMES && agree / total >= minAgreement) {
        state = 'waiting_release';
        firedSign = cand;
        resetHold();
        neutralSince = null;
        return { state, signId: firedSign, progress: 1, fired: true };
      }
      return out(progress);
    }
  };
}
