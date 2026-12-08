// Single source of "now" for time-based rules (quota days, brake, jobs), so
// tests can move time forward: `clock.now = () => new Date(...)`, restored with
// `clock.reset()`.
const systemNow = () => new Date();

export const clock = {
  now: systemNow,
  reset() {
    this.now = systemNow;
  },
};
