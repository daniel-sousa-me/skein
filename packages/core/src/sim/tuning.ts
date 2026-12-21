/**
 * Every tunable number of the simulator. Compliances are per substep and per unit mass:
 * 0 is rigid, and larger is softer. Tune the stitch table first and these second.
 */
export const TUNING = {
  substeps: 10,
  maxSteps: 1500,
  /** Steps for which a flat piece settles within its own plane before it may bend. */
  flatSteps: 100,
  /** Steps in which a piece that was pulled off the table comes to rest on it again. */
  settleBack: 20,
  /** How far around a pulled stitch the fabric leaves the table, as a multiple of its height. */
  lift: 1.5,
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
  /** Turning chains are made a little longer than the stitch they stand beside. */
  chainSlack: 1.15,
  /** How far a loop of chains stands out above the stitches beside it, in stitch widths. */
  loop: 1.5,
  /** A post stitch begins this far down the stitch it goes around, and stands out of the fabric by this much of a stitch width. */
  postDrop: 0.3,
  relief: 0.4,
  shear: 18,
  bend: 36,
  hub: 0.05,
  /** Radius of a magic ring that has been pulled shut, in stitch widths. */
  magicRing: 0.05,
  sew: 0.01,
  tie: 0.01,
  pin: 0.2,
  /** The most that a cue moves a stitch in one substep, in mm. Limits how hard cues can pull. */
  grip: 2,
  /** Extra compliance of a tie or pin as its strength goes from 1 to 0. */
  weak: 20,
  /** Pull of stuffing on the yarn, as mm of push per mm² at a radius of 1 mm. */
  stuffing: { light: 0.004, medium: 0.008, firm: 0.016 },
  /** Strain from which yarn is reported as overstretched. */
  strainLimit: 0.15,
} as const;
