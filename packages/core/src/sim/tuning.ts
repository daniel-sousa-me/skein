/**
 * Every tunable number of the simulator. Compliances are per substep and per unit mass:
 * 0 is rigid, and larger is softer. Tune the stitch table first and these second.
 */
export const TUNING = {
  substeps: 10,
  maxSteps: 1500,
  /** Steps for which a flat piece settles within its own plane before it may bend. */
  flatSteps: 100,
  /** The solve has settled when no stitch moves further than this in one step, in mm. */
  settledMm: 0.01,
  /** Velocity kept from one substep to the next. */
  damping: 0.9,
  /** Steps after which that starts to fade, and how many it takes to reach zero. */
  coolAfter: 300,
  coolFor: 300,
  jitterMm: 0.05,
  yarn: 0.02,
  post: 0.02,
  /** Extra compliance of the fabric when it is squeezed and not stretched. */
  bunch: 30,
  /** The same for free chains, which keep their length and push the corners of a square outward. */
  cord: 4,
  /** Turning chains are made a little longer than the stitch they stand beside. */
  chainSlack: 1.15,
  shear: 18,
  bend: 36,
  hub: 0.05,
  /** Radius of a magic ring that has been pulled shut, in stitch widths. */
  magicRing: 0.05,
  sew: 0.01,
  tie: 0.01,
  pin: 0.2,
  /** Extra compliance of a tie or pin as its strength goes from 1 to 0. */
  weak: 20,
  /** Pull of stuffing on the yarn, as mm of push per mm² at a radius of 1 mm. */
  stuffing: { light: 0.004, medium: 0.008, firm: 0.016 },
  /** Strain from which yarn is reported as overstretched. */
  strainLimit: 0.15,
} as const;
