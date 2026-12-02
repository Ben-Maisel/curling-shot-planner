/** Unit helpers. The engine works in SI units: meters, seconds, kilograms, radians. */
export const FOOT = 0.3048
export const INCH = 0.0254

export const ft = (feet: number): number => feet * FOOT
export const inch = (inches: number): number => inches * INCH
export const deg = (degrees: number): number => (degrees * Math.PI) / 180
