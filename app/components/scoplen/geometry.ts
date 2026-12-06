// SPDX-License-Identifier: Apache-2.0
export const markGeometry = {
  body: {
    top: 7,
    bottom: 58,
    halfWidth: 25,
    centerX: 32,
    waist: 0.57,
  },
  tilt: { angle: -10, x: 32, y: 33 },
  eyes: {
    open: { x: 18, y: 28, width: 9, height: 18 },
    wink: { x: 35, y: 38, width: 13, height: 7 },
  },
} as const;
